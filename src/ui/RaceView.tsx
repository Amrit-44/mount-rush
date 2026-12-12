import { ReactNode, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { audio } from '../game/audio';
import { CourseDef, EVENTS, itemById, levelFromXp, objectiveTargets } from '../game/data';
import { Track } from '../game/track';
import { input } from '../game/input';
import { RaceResult, Summary } from '../game/progression';
import { HudState, PlayerHud, Race, RaceConfig } from '../game/race';
import { useSave } from '../game/save';
import { RaceSetup } from '../game/setup';
import { clamp, fmtDist, fmtTime } from '../game/util';
import { Btn, Coin, Icon, Medal, Panel, sfx } from './common';
import { SettingsPanel } from './Menus';

// ---------------- touch controls ----------------
function TB({ label, onDown, onUp, size, className = '', style }: { label: ReactNode; onDown: () => void; onUp: () => void; size: number; className?: string; style?: React.CSSProperties }) {
  const [on, setOn] = useState(false);
  const down = (e: React.PointerEvent) => { e.preventDefault(); try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* ignore */ } setOn(true); onDown(); };
  const up = () => { setOn(false); onUp(); };
  return (
    <div className={`touch-btn select-none ${on ? 'on' : ''} ${className}`} style={{ width: size, height: size, fontSize: size * 0.28, ...style }}
      onPointerDown={down} onPointerUp={up} onPointerCancel={up} onLostPointerCapture={up} onContextMenu={(e) => e.preventDefault()}>{label}</div>
  );
}
function TouchPad({ slot, compact, tint }: { slot: number; compact: boolean; tint?: string }) {
  const t = input.touch[slot];
  const big = compact ? 62 : 84, mid = compact ? 58 : 72;
  const st = tint ? { borderColor: tint } : undefined;
  return (
    <>
      <div className="flex gap-3 items-end">
        <TB label={<Icon name="chevron-left" size={30} />} size={big} style={st} onDown={() => (t.left = true)} onUp={() => (t.left = false)} />
        <TB label={<Icon name="chevron-right" size={30} />} size={big} style={st} onDown={() => (t.right = true)} onUp={() => (t.right = false)} />
      </div>
      <div className="flex gap-2 items-end">
        <TB label="BRAKE" size={mid} style={{ fontSize: compact ? 10 : 13 }} onDown={() => (t.brake = true)} onUp={() => (t.brake = false)} />
        <TB label="BOOST" size={mid} style={{ fontSize: compact ? 11 : 13, ...st }} className="!bg-orange-500/40" onDown={() => (t.boost = true)} onUp={() => (t.boost = false)} />
        <TB label="JUMP" size={big + 8} style={{ fontSize: compact ? 13 : 17, ...st }} className="!bg-sky-500/40" onDown={() => input.pressJump(slot)} onUp={() => undefined} />
      </div>
    </>
  );
}

// ---------------- HUD pieces (reference layout: clean corners, arc speedo,
// circular minimap, segmented boost) ----------------
const ord = (n: number) => (n % 10 === 1 && n !== 11 ? 'ST' : n % 10 === 2 && n !== 12 ? 'ND' : n % 10 === 3 && n !== 13 ? 'RD' : 'TH');

/** Open arc speedometer, bottom-left in the reference: cyan->yellow gradient
 *  sweep, big italic number, KM/H under it. No boxy panel. */
function Speedo({ p, small }: { p: PlayerHud; small?: boolean }) {
  const f = clamp(p.speed01 / 1.2, 0, 1);
  const cx = 84, cy = 88, r = 66, a0 = 168, sweep = 204; // degrees, from lower-left over the top to lower-right
  const pt = (deg: number, rad = r) => { const a = (deg * Math.PI) / 180; return [cx + rad * Math.cos(a), cy - rad * Math.sin(a)] as const; };
  const arc = (from: number, to: number) => { const [x1, y1] = pt(from), [x2, y2] = pt(to); return `M${x1.toFixed(1)},${y1.toFixed(1)} A${r},${r} 0 ${Math.abs(to - from) > 180 ? 1 : 0} 1 ${x2.toFixed(1)},${y2.toFixed(1)}`; };
  const gid = small ? 'spd-g-s' : 'spd-g';
  return (
    <div className={`speedo hud-clean ${small ? 'speedo-sm' : 'speedo-lg'} ${p.boosting ? 'speedo-boosting' : ''}`}>
      <svg viewBox="0 0 168 118" className="w-full block" aria-hidden="true">
        <defs>
          <linearGradient id={gid} x1="0" y1="0" x2="1" y2="0">
            <stop offset="0" stopColor="#19c8ff" /><stop offset=".45" stopColor="#2ee6c8" /><stop offset=".78" stopColor="#b6f34d" /><stop offset="1" stopColor="#ffd23d" />
          </linearGradient>
        </defs>
        <path d={arc(a0, a0 - sweep)} fill="none" stroke="rgba(190,228,255,.28)" strokeWidth="7" strokeLinecap="round" />
        {Array.from({ length: 11 }, (_, i) => {
          const [x1, y1] = pt(a0 - (sweep * i) / 10, r - 9), [x2, y2] = pt(a0 - (sweep * i) / 10, r - 14);
          return <line key={i} x1={x1} y1={y1} x2={x2} y2={y2} stroke={i >= 9 ? '#ff8a6a' : 'rgba(220,242,255,.65)'} strokeWidth="1.6" />;
        })}
        {f > 0.005 && (
          <path d={arc(a0, a0 - sweep * f)} fill="none" stroke={`url(#${gid})`} strokeWidth="8" strokeLinecap="round"
            style={{ filter: `drop-shadow(0 0 ${p.boosting ? 10 : 6}px ${p.boosting ? 'rgba(255,190,60,.95)' : 'rgba(40,200,255,.9)'})` }} />
        )}
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-end pb-1">
        <div className={`spd-num font-display font-black italic leading-none tabular-nums ${p.boosting ? 'text-amber-200' : 'text-white'}`}
          style={{ fontSize: small ? 40 : 60, textShadow: '0 3px 16px rgba(0,16,52,.75), 0 0 26px rgba(70,190,255,.35)' }}>{p.speed}</div>
        <div className="font-display font-extrabold tracking-[0.28em] text-sky-100/95" style={{ fontSize: small ? 11 : 14, textShadow: '0 2px 8px rgba(0,16,52,.8)' }}>KM/H</div>
      </div>
    </div>
  );
}

/** Glowing segmented boost bar (bottom-centre in the reference). */
function BoostBar({ p, compact = false }: { p: PlayerHud; compact?: boolean }) {
  const pct = clamp(p.boost, 0, 100), ready = pct >= 100 && !p.boosting;
  return (
    <div className={`boost-wrap ${compact ? 'boost-compact' : ''}`}>
      <div className="font-display font-black italic uppercase tracking-[0.3em] text-center leading-none"
        style={{ fontSize: compact ? 12 : 16, color: p.boosting ? '#ffe9a8' : ready ? '#aef3ff' : '#eaf7ff', textShadow: '0 2px 10px rgba(0,20,60,.85), 0 0 16px rgba(40,200,255,.55)' }}>
        {p.boosting ? 'Boosting' : ready ? 'Boost ready' : 'Boost'}
      </div>
      <div role="meter" aria-label="Boost" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(pct)}
        className={`boost-segs ${p.boosting ? 'boost-segs-on' : ''} ${ready ? 'boost-segs-ready' : ''}`}>
        <div className="boost-segs-fill" style={{ width: `${pct}%` }} />
        <div className="boost-segs-gaps" />
      </div>
    </div>
  );
}

/** Clean POS / COURSE typography, top-left in the reference (no panel).
 *  This game is point-to-point — there are no laps — so the second stat is
 *  real course progress instead of an invented LAP counter. */
function PosClean({ p, label }: { p: PlayerHud; label?: string }) {
  return (
    <div className="hud-clean flex items-stretch gap-3 sm:gap-4">
      <div>
        <div className="hud-label">POS</div>
        <div className="font-display font-black italic leading-none tabular-nums">
          <span className={`hud-pos-num ${p.position === 1 ? 'text-amber-300' : 'text-white'}`} style={{ fontSize: 'clamp(38px,6vw,58px)', textShadow: p.position === 1 ? '0 0 22px rgba(255,190,60,.65), 0 3px 14px rgba(0,16,52,.7)' : '0 3px 14px rgba(0,16,52,.75)' }}>{p.position}</span>
          <span className="text-white/85" style={{ fontSize: 'clamp(20px,3vw,30px)' }}> / {p.total}</span>
        </div>
        {label && <div className="font-display font-extrabold uppercase tracking-wider text-sky-100 text-sm mt-0.5">{label}</div>}
      </div>
      <div className="w-px bg-white/35 my-1" />
      <div>
        <div className="hud-label">COURSE</div>
        <div className="hud-pos-num font-display font-black italic leading-none tabular-nums text-white" style={{ fontSize: 'clamp(38px,6vw,58px)', textShadow: '0 3px 14px rgba(0,16,52,.75)' }}>
          {Math.round(clamp(p.progress, 0, 1) * 100)}<span className="text-white/85" style={{ fontSize: 'clamp(18px,2.6vw,26px)' }}>%</span>
        </div>
      </div>
    </div>
  );
}

const toastIcon = (t: { text: string; kind: string }) =>
  /BOOST|PAD/.test(t.text) ? 'bolt' : /TRICK|AIR|PERFECT/.test(t.text) ? 'star' : /LIFE/.test(t.text) ? 'heart'
  : /FINISH/.test(t.text) ? 'flag' : t.kind === 'bad' ? 'close' : 'jump';

/** Left-side toast chips with drawn SVG icons (reference: BOOST READY /
 *  BIG JUMP ENABLED / AIR TIME). Persistent chips reflect real state:
 *  boost full, or airborne. Event toasts come from the race as before. */
function Toasts({ hud, slot, player, persistent = false }: { hud: HudState; slot: number; player?: PlayerHud; persistent?: boolean }) {
  const list = hud.toasts.filter((t) => t.slot === slot).slice(-3);
  const chips: { id: string; text: string; icon: string; kind: string; live?: boolean }[] = [
    ...(persistent && player && player.boost >= 100 && !player.boosting ? [{ id: 'boost-ready', text: 'Boost ready', icon: 'bolt', kind: 'good', live: true }] : []),
    ...(persistent && player?.airborne ? [{ id: 'air-time', text: 'Air time', icon: 'jump', kind: 'info', live: true }] : []),
    ...list.map((t) => ({ id: String(t.id), text: t.text, icon: toastIcon(t), kind: t.kind })),
  ].slice(-3);
  return (
    <div className="toast-stack pointer-events-none">
      {chips.map((c) => (
        <div key={c.id} className={`toast-chip ${c.live ? 'toast-chip-live' : 'toast'} ${c.kind === 'bad' ? 'toast-chip-bad' : c.kind === 'good' ? 'toast-chip-good' : ''}`}>
          <Icon name={c.icon as never} size={20} />
          <span className="font-display font-extrabold italic uppercase tracking-wider">{c.text}</span>
        </div>
      ))}
    </div>
  );
}

/** Circular minimap, bottom-right in the reference. The path is the real
 *  track centreline (same Track sampling the menu preview uses) and dots are
 *  placed by each racer's real progress. Endless has no finish/progress, so
 *  no minimap is shown there. */
const miniCache = new Map<string, [number, number][]>();
function minimapPts(course: CourseDef): [number, number][] | null {
  if (!isFinite(course.length)) return null;
  let pts = miniCache.get(course.id);
  if (pts) return pts;
  const T = new Track({ envId: course.env, seed: course.seed, length: course.length, curve: course.curve, density: course.density });
  T.ensure(course.length + 100);
  pts = [];
  for (let s = 0; s <= course.length; s += Math.max(10, course.length / 90)) { const q = T.query(s); pts.push([q.x, q.z]); }
  miniCache.set(course.id, pts);
  return pts;
}
function Minimap({ hud, course }: { hud: HudState; course: CourseDef }) {
  const pts = useMemo(() => minimapPts(course), [course]);
  if (!pts || pts.length < 2) return null;
  let a = 1e9, b = -1e9, c = 1e9, d = -1e9;
  for (const [x, z] of pts) { a = Math.min(a, x); b = Math.max(b, x); c = Math.min(c, z); d = Math.max(d, z); }
  const S = 100, pad = 13, sc = Math.min((S - pad * 2) / Math.max(10, b - a), (S - pad * 2) / Math.max(10, d - c));
  const tx = (x: number) => pad + (x - a) * sc + (S - pad * 2 - (b - a) * sc) / 2;
  const tz = (z: number) => pad + (z - c) * sc + (S - pad * 2 - (d - c) * sc) / 2;
  const path = pts.map(([x, z], i) => `${i ? 'L' : 'M'}${tx(x).toFixed(1)},${tz(z).toFixed(1)}`).join(' ');
  const at = (prog: number) => { const q = pts[Math.round(clamp(prog, 0, 1) * (pts.length - 1))]; return [tx(q[0]), tz(q[1])] as const; };
  const [fx, fy] = at(1);
  return (
    <div className="minimap" role="img" aria-label={`Course map, you are ${Math.round((hud.players[0]?.progress ?? 0) * 100)} percent through`}>
      <svg viewBox="0 0 100 100" className="w-full h-full block">
        <defs><clipPath id="mm-clip"><circle cx="50" cy="50" r="48" /></clipPath></defs>
        <circle cx="50" cy="50" r="48" fill="rgba(7,20,46,.62)" />
        <g clipPath="url(#mm-clip)">
          <path d={path} fill="none" stroke="rgba(0,0,0,.45)" strokeWidth="5.4" strokeLinecap="round" strokeLinejoin="round" />
          <path d={path} fill="none" stroke="#eaf7ff" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" style={{ filter: 'drop-shadow(0 0 3px rgba(120,220,255,.8))' }} />
          <circle cx={fx} cy={fy} r="3" fill="#fff" stroke="#111" strokeWidth="1.2" />
          {[...hud.racers].sort((x, y) => Number(x.human) - Number(y.human)).map((r, i) => {
            const [x, y] = at(r.progress);
            return <circle key={i} cx={x} cy={y} r={r.human ? 4.4 : 3} fill={r.human ? '#22d3ee' : r.color} stroke="#fff" strokeWidth={r.human ? 1.8 : 1.1}
              style={r.human ? { filter: 'drop-shadow(0 0 4px #22d3ee)' } : undefined} />;
          })}
        </g>
        <circle cx="50" cy="50" r="48" fill="none" stroke="rgba(220,242,255,.75)" strokeWidth="1.6" />
      </svg>
    </div>
  );
}

function RaceBar({ hud }: { hud: HudState }) {
  return (
    <div className="w-[min(42vw,340px)]">
      <div className="relative h-3 rounded-full border border-sky-200/40 shadow-[0_2px_10px_rgba(0,10,40,.45)]" style={{ background: 'linear-gradient(90deg, rgba(10,26,58,.85), rgba(28,84,160,.75))' }}>
        <div className="absolute right-[-2px] top-[-4px] w-2 h-5 rounded-sm" style={{ background: 'repeating-linear-gradient(0deg,#fff 0 4px,#111 4px 8px)' }} />
        {[...hud.racers].sort((a, b) => Number(a.human) - Number(b.human)).map((r, i) => (
          <div key={i} className="absolute top-1/2 rounded-full border-2 border-white transition-[left] duration-100"
            style={{ left: `${r.progress * 100}%`, width: r.human ? 16 : 11, height: r.human ? 16 : 11, background: r.color, transform: 'translate(-50%,-50%)', zIndex: r.human ? 5 : 1, boxShadow: r.human ? '0 0 10px #fff' : 'none' }} />
        ))}
      </div>
    </div>
  );
}

function Hud({ hud, settings, versus, horizontal, touch, course, best }: {
  hud: HudState; settings: { showFps: boolean; speedFx: boolean }; versus: boolean; horizontal: boolean; touch: boolean;
  course: CourseDef; best: number;
}) {
  const endless = hud.mode === 'endless';
  const p0 = hud.players[0];
  const fxOp = settings.speedFx ? clamp((p0.speed01 - 0.55) * 1.5, 0, 0.55) + (p0.boosting ? 0.25 : 0) : 0;
  const board = [...hud.racers].sort((a, b) => a.position - b.position);
  return (
    <div className="absolute inset-0 pointer-events-none select-none">
      {fxOp > 0.02 && !versus && <div className="speed-fx" style={{ opacity: clamp(fxOp, 0, 0.8) }} />}
      {fxOp > 0.02 && !versus && <div className="speed-fx-streaks" style={{ opacity: clamp(fxOp * 0.8, 0, 0.6), animationDuration: `${clamp(2.2 - p0.speed01 * 1.5, 0.7, 2.2)}s` }} />}
      {hud.players.some((p) => p.crashed) && !versus && <div className="absolute inset-0" style={{ background: 'radial-gradient(circle, transparent 40%, rgba(255,40,40,.35))' }} />}

      {!versus && (
        <>
          {/* top-left: POS / COURSE, clean type */}
          <div className="hud-topleft absolute top-3 left-3 sm:top-5 sm:left-6 flex flex-col gap-2.5 z-10">
            {!endless && <PosClean p={p0} />}
            {endless && (
              <div className="hud-clean">
                <div className="hud-label">DISTANCE</div>
                <div className="font-display font-black italic leading-none text-white" style={{ fontSize: 'clamp(38px,6vw,58px)', textShadow: '0 3px 14px rgba(0,16,52,.75)' }}>{fmtDist(p0.distance)}</div>
                <div className="font-display font-extrabold tracking-wider text-sky-100 mt-1" style={{ textShadow: '0 2px 8px rgba(0,16,52,.8)' }}>
                  SCORE <span className="text-white">{p0.score.toLocaleString()}</span> · <span className="text-amber-300">×{p0.multiplier}</span>
                </div>
                <div className="flex gap-1 mt-1">{[0, 1, 2].map((i) => <span key={i} className={i < p0.lives ? '' : 'opacity-25 grayscale'}><Icon name="heart" size={24} /></span>)}</div>
              </div>
            )}
            {!endless && (
              <div className="hidden lg:flex glass rounded-xl p-1.5 flex-col gap-0.5 min-w-[148px] max-w-[170px]">
                {board.map((r) => (
                  <div key={r.name + r.slot} className={`flex items-center gap-2 text-[13px] px-2 py-0.5 rounded ${r.human ? 'bg-cyan-400/30 font-extrabold' : ''}`}>
                    <span className="w-4 text-sky-200 font-display font-black">{r.position}</span><span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ background: r.color }} /><span className="truncate">{r.name}</span>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* top-right: TIME / BEST / coins (pause button sits in the corner) */}
          <div className="hud-time absolute top-3 right-16 sm:top-5 sm:right-20 z-10 flex flex-col items-end hud-clean">
            <div className="hud-label">TIME</div>
            <div className="hud-time-num font-display font-black italic leading-none tabular-nums text-white" style={{ fontSize: 'clamp(30px,4.6vw,48px)', textShadow: '0 3px 16px rgba(0,16,52,.8), 0 0 24px rgba(80,190,255,.3)' }}>{fmtTime(hud.time)}</div>
            {best > 0 && !endless && (
              <div className="flex items-center gap-1.5 mt-1 font-display font-extrabold tracking-wider text-amber-200" style={{ fontSize: 'clamp(13px,1.8vw,18px)', textShadow: '0 2px 10px rgba(0,16,52,.85)' }}>
                <Icon name="crown" size={20} /> BEST <span className="tabular-nums text-white">{fmtTime(best)}</span>
              </div>
            )}
            <div className="mt-1.5"><Coin n={p0.coins} className="text-amber-200 text-lg sm:text-2xl" /></div>
            {settings.showFps && <div className="text-[11px] font-mono text-sky-100/90 mt-0.5">{hud.fps} FPS</div>}
          </div>

          {/* top-centre: finish countdown only */}
          {hud.timeout !== null && (
            <div className="absolute top-3 left-1/2 -translate-x-1/2 z-10">
              <div className={`glass rounded-lg px-3 py-0.5 font-display font-extrabold tracking-wider whitespace-nowrap ${hud.timeout <= 5 ? 'text-red-200 timeout-urgent' : 'text-amber-200'}`}>FINISH IN {Math.ceil(hud.timeout)}s</div>
            </div>
          )}

          {/* left toast chips */}
          <div className="hud-toasts absolute left-3 sm:left-6 top-[38%] lg:top-[47%] z-10"><Toasts hud={hud} slot={0} player={p0} persistent /></div>

          {/* bottom-left arc speedometer (above touch steer buttons on touch) */}
          <div className={`hud-speedo-wrap absolute z-10 ${touch ? 'hud-touch' : ''}`}>
            <Speedo p={p0} small={touch || (typeof window !== 'undefined' && window.innerHeight < 620)} />
          </div>

          {/* bottom-centre segmented boost */}
          <div className={`hud-boost-wrap absolute z-10 ${touch ? 'hud-touch' : ''}`}>
            <BoostBar p={p0} />
          </div>

          {/* bottom-right circular minimap (hidden on touch: jump buttons live there) */}
          {!endless && !touch && (
            <div className="hud-minimap-wrap absolute right-3 sm:right-6 bottom-3 sm:bottom-5 z-10 hidden sm:block"><Minimap hud={hud} course={course} /></div>
          )}
        </>
      )}

      {versus && (
        <div className="absolute top-2 left-1/2 -translate-x-1/2 flex flex-col items-center gap-1 z-10 max-w-[52vw]">
          <div className="hud-clean text-center">
            <div className="hud-label">TIME</div>
            <div className="font-display font-black italic leading-none tabular-nums text-white text-3xl" style={{ textShadow: '0 3px 14px rgba(0,16,52,.8)' }}>{fmtTime(hud.time)}</div>
          </div>
          {!endless && <RaceBar hud={hud} />}
          {hud.timeout !== null && <div className={`glass rounded-lg px-3 py-0.5 font-display font-extrabold tracking-wider whitespace-nowrap ${hud.timeout <= 5 ? 'text-red-200 timeout-urgent' : 'text-amber-200'}`}>FINISH IN {Math.ceil(hud.timeout)}s</div>}
          {settings.showFps && <div className="text-[11px] font-mono text-sky-100/90">{hud.fps} FPS</div>}
        </div>
      )}
      {versus && hud.players.map((p, i) => {
        const style: React.CSSProperties = horizontal ? { left: `${i * 50}%`, width: '50%', top: 0, bottom: 0 } : { top: `${i * 50}%`, height: '50%', left: 0, right: 0 };
        const col = i === 0 ? '#4db3ff' : '#ff8a3d';
        return (
          <div key={i} className="absolute" style={style}>
            <div className="absolute top-14 left-2 flex flex-col gap-1">
              <div className="rounded-lg px-2 py-0.5 font-display font-black italic uppercase text-lg w-fit" style={{ background: col, color: '#04122c' }}>{p.name}</div>
              <PosClean p={p} />
            </div>
            <div className="absolute top-14 right-2"><Coin n={p.coins} className="text-amber-200 text-lg" /></div>
            {p.finished && <div className="absolute inset-x-0 top-[38%] text-center font-display font-black italic text-4xl text-amber-200 pop" style={{ textShadow: '0 3px 12px #000a' }}>FINISHED · {fmtTime(p.time)}</div>}
            <div className="absolute left-2 top-[46%]"><Toasts hud={hud} slot={p.slot} player={p} /></div>
            <div className="absolute bottom-1 left-1"><Speedo p={p} small /></div>
            <div className="absolute bottom-2 left-1/2 -translate-x-1/2 hidden md:block"><BoostBar p={p} compact /></div>
          </div>
        );
      })}
      {versus && <div className="absolute bg-white/80" style={horizontal ? { left: '50%', top: 0, bottom: 0, width: 3, marginLeft: -1.5 } : { top: '50%', left: 0, right: 0, height: 3, marginTop: -1.5 }} />}

      {hud.phase === 'countdown' && hud.countdown > 0 && (
        <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
          <div key={hud.countdown} className="count-pop count-halo font-display font-black italic text-[22vmin] leading-none text-white">{hud.countdown}</div>
        </div>
      )}
      {hud.phase === 'countdown' && (
        <div className="absolute top-[30%] inset-x-0 text-center text-sm text-sky-100/90 hidden sm:block" style={{ textShadow: '0 2px 8px #000' }}>
          {touch ? (versus ? 'P1 left pad · P2 right pad — steer, JUMP, BOOST, BRAKE' : 'Left / Right steer · JUMP logs · BOOST on pads · spin in the air for tricks') : (versus ? 'P1: A/D · W jump · Shift boost    |    P2: Arrow keys steer · Up jump · R-Shift boost' : 'A/D or Arrow keys steer · SPACE jump · SHIFT boost · S brake · ESC pause')}
          <div className="text-xs mt-1 text-sky-200/70">Hit boost pads · jump logs · spin in the air for trick boosts</div>
        </div>
      )}
      {hud.go && <div className="absolute inset-0 flex items-center justify-center pointer-events-none"><div className="count-pop go-halo font-display font-black italic text-[20vmin] leading-none text-emerald-300">GO!</div></div>}
    </div>
  );
}

// ---------------- results ----------------
function CountUp({ n, className = '' }: { n: number; className?: string }) {
  const [v, setV] = useState(0);
  useEffect(() => {
    let raf = 0; const t0 = performance.now();
    const tick = (t: number) => { const k = Math.min(1, (t - t0) / 800); setV(Math.round(n * (1 - Math.pow(1 - k, 3)))); if (k < 1) raf = requestAnimationFrame(tick); };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [n]);
  return <span className={className}>{v.toLocaleString()}</span>;
}
function Results({ res, sum, setup, next, onContinue, onRetry, onMenu, onNext }: {
  res: RaceResult; sum: Summary | null; setup: RaceSetup; next: boolean; onContinue: () => void; onRetry: () => void; onMenu: () => void; onNext: () => void;
}) {
  const save = useSave();
  const p0 = res.players[0];
  const ev = setup.mode === 'career' ? EVENTS.find((e) => e.id === setup.eventId) : undefined;
  const lv = levelFromXp(save.xp);
  let headline = '', sub = '';
  if (res.mode === 'endless') { headline = sum?.bestDistance ? 'NEW RECORD!' : 'RUN OVER'; sub = `${Math.round(res.endless?.distance ?? 0)} m`; }
  else if (res.mode === 'versus') { headline = `PLAYER ${(res.winnerSlot ?? 0) + 1} WINS!`; sub = 'Great race!'; }
  else { headline = p0.position === 1 ? 'VICTORY!' : p0.position <= 3 ? 'PODIUM!' : 'FINISHED'; sub = p0.finished ? `${p0.position}${ord(p0.position).toLowerCase()} place · ${fmtTime(p0.time)}` : 'Did not finish'; }
  return (
    <div className="absolute inset-0 z-20 bg-navy/70 backdrop-blur-sm overflow-y-auto flex items-start sm:items-center justify-center p-3">
      <Panel className="w-full max-w-3xl p-5 sm:p-7 pop my-auto">
        <div className="text-center">
          <div className="font-display font-black italic uppercase text-5xl sm:text-7xl logo-text leading-none">{headline}</div>
          <div className="text-sky-200 mt-1 text-lg">{sub}</div>
          {ev && sum && (
            <div className="mt-3 flex flex-col items-center gap-1">
              <div className="pop inline-block" style={{ filter: 'drop-shadow(0 0 18px rgba(255,200,60,0.55))' }}><Medal m={sum.medal} size={56} /></div>
              <div className="font-display font-extrabold text-2xl uppercase">{sum.label}{sum.newMedal ? ' · NEW!' : ''}</div>
              <div className="text-xs text-sky-200/80">{ev.name} — Gold: {objectiveTargets(ev.objective)[0]} · Silver: {objectiveTargets(ev.objective)[1]} · Bronze: {objectiveTargets(ev.objective)[2]}</div>
            </div>
          )}
        </div>
        <div className="grid md:grid-cols-2 gap-4 mt-5">
          <div className="glass-light rounded-xl p-3">
            <div className="text-xs font-bold tracking-widest text-sky-300/80 mb-1">{res.mode === 'endless' ? 'RUN STATS' : 'STANDINGS'}</div>
            {res.mode === 'endless' ? (
              <div className="text-sm space-y-1">
                <div className="flex justify-between"><span>Distance</span><b>{fmtDist(res.endless?.distance ?? 0)}</b></div>
                <div className="flex justify-between"><span>Score</span><b>{(res.endless?.score ?? 0).toLocaleString()}</b></div>
                <div className="flex justify-between"><span>Coins</span><b>{p0.coins}</b></div>
                <div className="flex justify-between"><span>Top speed</span><b>{Math.round(p0.topSpeed * 3.6)} km/h</b></div>
                <div className="flex justify-between"><span>Best distance</span><b>{fmtDist(save.endlessBest.distance)}</b></div>
              </div>
            ) : (
              <div className="space-y-0.5">
                {res.standings.map((s) => (
                  <div key={s.name} className={`flex items-center gap-2 text-sm px-2 py-1 rounded ${s.human ? 'bg-sky-400/25 font-bold' : ''}`}>
                    <span className="w-5 font-display font-black text-sky-200">{s.position}</span><span className="w-3 h-3 rounded-full" style={{ background: s.color }} />
                    <span className="flex-1 truncate">{s.name}</span><span className="font-mono text-xs">{s.time ? fmtTime(s.time) : 'DNF'}</span>
                  </div>
                ))}
              </div>
            )}
            {res.mode !== 'endless' && (
              <div className="grid grid-cols-3 gap-1 text-center mt-3 text-xs">
                {res.players.map((p) => <div key={p.slot} className="bg-navy/50 rounded-lg p-1.5 col-span-3 sm:col-span-1"><div className="text-sky-300/80">{res.players.length > 1 ? `P${p.slot + 1} ` : ''}Coins / Crashes</div><b>{p.coins} / {p.crashes}</b></div>)}
              </div>
            )}
          </div>
          <div className="glass-light rounded-xl p-3">
            <div className="text-xs font-bold tracking-widest text-sky-300/80 mb-1">REWARDS</div>
            {sum ? (
              <div className="text-sm space-y-1">
                {sum.coinsRace > 0 && <div className="flex justify-between"><span>{res.mode === 'endless' ? 'Distance reward' : 'Race reward'}</span><Coin n={sum.coinsRace} className="text-amber-200" /></div>}
                <div className="flex justify-between"><span>Coins collected</span><Coin n={sum.coinsCollected} className="text-amber-200" /></div>
                {sum.coinsBonus > 0 && <div className="flex justify-between"><span>Bonuses</span><Coin n={sum.coinsBonus} className="text-amber-200" /></div>}
                <div className="flex justify-between border-t border-sky-300/20 pt-1 font-bold text-base"><span>Total</span><span className="inline-flex items-center gap-1.5 font-display font-extrabold tracking-wide text-amber-300"><Icon name="coin" size={24} /><CountUp n={sum.coinsTotal} /></span></div>
                <div className="flex justify-between"><span>XP earned</span><b className="text-cyan-200">+<CountUp n={sum.xp} /> XP</b></div>
                <div className="text-xs text-sky-200/70">Level {lv.level} · {lv.into}/{lv.need} XP</div>
                {sum.pb && <div className="text-emerald-300 font-bold flex items-center gap-1.5"><Icon name="star" size={20} /> New personal best time!</div>}
                {sum.bestDistance && <div className="text-emerald-300 font-bold flex items-center gap-1.5"><Icon name="star" size={20} /> New longest distance!</div>}
                {sum.levelUp && <div className="text-amber-300 font-display font-black text-xl pop flex items-center gap-1">LEVEL UP! <Icon name="chevron-right" size={20} /> {sum.levelUp} (+50 coins)</div>}
                {sum.unlocked.length > 0 && <div className="text-sky-100 flex items-center gap-1.5"><Icon name="unlock" size={20} /> Unlocked: {sum.unlocked.map((id) => itemById(id)?.name).join(', ')}</div>}
              </div>
            ) : <div className="text-sm text-sky-200/70">Calculating…</div>}
          </div>
        </div>
        <div className="mt-5 flex flex-wrap gap-2 justify-center">
          {next && <Btn big variant="hot" onClick={onNext}>Next event <Icon name="play" size={22} /></Btn>}
          <Btn big variant="primary" onClick={onContinue}>Continue</Btn>
          <Btn big variant="ghost" onClick={onRetry}>Retry</Btn>
          <Btn big variant="ghost" sound="back" onClick={onMenu}>Main menu</Btn>
        </div>
      </Panel>
    </div>
  );
}

// ---------------- race view ----------------
export function RaceView({ config, setup, onResult, onContinue, onRetry, onMenu, onNext, hasNext }: {
  config: RaceConfig; setup: RaceSetup; onResult: (r: RaceResult) => Summary; onContinue: () => void; onRetry: () => void; onMenu: () => void; onNext: () => void; hasNext: boolean;
}) {
  const save = useSave();
  const holder = useRef<HTMLDivElement>(null);
  const raceRef = useRef<Race | null>(null);
  const [hud, setHud] = useState<HudState | null>(null);
  const [paused, setPaused] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [res, setRes] = useState<{ r: RaceResult; s: Summary | null } | null>(null);
  const [size, setSize] = useState({ w: window.innerWidth, h: window.innerHeight });
  const pausedRef = useRef(false); const resRef = useRef(false);
  const onResultRef = useRef(onResult); onResultRef.current = onResult;
  const versus = config.mode === 'versus';
  const touch = input.hasTouch || (typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches);

  const setPause = useCallback((p: boolean) => {
    if (resRef.current || !raceRef.current) return;
    pausedRef.current = p; setPaused(p); if (!p) setShowSettings(false);
    raceRef.current.setPaused(p); sfx(p ? 'click' : 'back');
  }, []);

  useEffect(() => {
    const canvas = document.createElement('canvas');
    canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;touch-action:none';
    holder.current!.appendChild(canvas);
    let race: Race | null = null;
    try {
      race = new Race(canvas, config, {
        onHud: setHud,
        onEnd: (r) => { resRef.current = true; let s: Summary | null = null; try { s = onResultRef.current(r); } catch (e) { console.error(e); } setRes({ r, s }); },
      });
      raceRef.current = race; race.start();
    } catch (e) {
      console.error(e); setError(e instanceof Error ? e.message : String(e));
    }
    input.onPause = () => { if (!resRef.current) setPause(!pausedRef.current); };
    const vis = () => { if (document.hidden && !pausedRef.current && !resRef.current) setPause(true); };
    const rs = () => setSize({ w: window.innerWidth, h: window.innerHeight });
    document.addEventListener('visibilitychange', vis); window.addEventListener('resize', rs);
    const watchdog = setTimeout(() => { if (!raceRef.current) setError('The game failed to start (WebGL unavailable?).'); }, 6000);
    return () => {
      clearTimeout(watchdog); document.removeEventListener('visibilitychange', vis); window.removeEventListener('resize', rs);
      input.onPause = null; race?.dispose(); raceRef.current = null; canvas.remove();
    };
  }, [config, setPause]);

  useEffect(() => { raceRef.current?.applySettings(save.settings); }, [save.settings]);
  const horizontal = size.w >= size.h;

  return (
    <div className="absolute inset-0 bg-navy overflow-hidden" style={{ touchAction: 'none' }} onContextMenu={(e) => e.preventDefault()}>
      <div ref={holder} className="absolute inset-0" />
      {error && (
        <div className="absolute inset-0 z-50 flex items-center justify-center bg-navy p-6"><Panel className="p-6 max-w-md text-center">
          <div className="font-display font-black text-3xl uppercase">Couldn't start the race</div>
          <div className="text-sm text-sky-200 my-3 break-words">{error}</div><Btn onClick={onMenu}>Back to menu</Btn></Panel></div>
      )}
      {!hud && !error && <div className="absolute inset-0 flex items-center justify-center font-display font-black italic text-3xl uppercase text-sky-200 animate-pulse">Preparing the slope…</div>}
      {hud && !res && <Hud hud={hud} settings={save.settings} versus={versus} horizontal={horizontal} touch={touch} course={config.course} best={save.bestTimes[config.course.id] ?? 0} />}
      {hud && !res && (
        <button className="absolute top-2 right-2 sm:right-4 z-10 w-11 h-11 rounded-xl glass font-display font-black text-xl" onClick={() => setPause(true)} aria-label="Pause"><Icon name="pause" size={22} /></button>
      )}
      {touch && hud && !res && !paused && (
        versus ? (
          <>
            <div className="absolute bottom-3 left-3 flex flex-col gap-2 items-start"><TouchPad slot={0} compact tint="#4db3ff" /></div>
            <div className="absolute bottom-3 right-3 flex flex-col gap-2 items-end"><TouchPad slot={1} compact tint="#ff8a3d" /></div>
          </>
        ) : (
          <>
            <div className="absolute bottom-4 left-4 flex gap-3"><TB label={<Icon name="chevron-left" size={38} />} size={92} onDown={() => (input.touch[0].left = true)} onUp={() => (input.touch[0].left = false)} /><TB label={<Icon name="chevron-right" size={38} />} size={92} onDown={() => (input.touch[0].right = true)} onUp={() => (input.touch[0].right = false)} /></div>
            <div className="absolute bottom-4 right-4 flex gap-3 items-end">
              <div className="flex flex-col gap-2"><TB label="BOOST" size={70} style={{ fontSize: 13 }} className="!bg-orange-500/40" onDown={() => (input.touch[0].boost = true)} onUp={() => (input.touch[0].boost = false)} />
                <TB label="BRAKE" size={64} style={{ fontSize: 12 }} onDown={() => (input.touch[0].brake = true)} onUp={() => (input.touch[0].brake = false)} /></div>
              <TB label="JUMP" size={104} style={{ fontSize: 20 }} className="!bg-sky-500/40" onDown={() => input.pressJump(0)} onUp={() => undefined} />
            </div>
          </>
        )
      )}
      {paused && !res && (
        <div className="absolute inset-0 z-30 bg-navy/75 backdrop-blur-sm flex items-center justify-center p-3 overflow-y-auto">
          <Panel className="p-6 w-full max-w-lg pop my-auto">
            <div className="font-display font-black italic uppercase text-5xl logo-text text-center mb-4">Paused</div>
            {!showSettings ? (
              <div className="flex flex-col gap-2.5">
                <Btn big variant="primary" sound="back" onClick={() => setPause(false)}><Icon name="play" size={24} /> Resume</Btn>
                <Btn big variant="ghost" onClick={onRetry}><Icon name="restart" size={24} /> Restart</Btn>
                <Btn big variant="ghost" onClick={() => setShowSettings(true)}><Icon name="gear" size={26} /> Settings</Btn>
                <Btn big variant="danger" sound="back" onClick={onMenu}><Icon name="home" size={26} /> Return to menu</Btn>
              </div>
            ) : (
              <div><SettingsPanel compact onChange={() => undefined} /><div className="mt-4"><Btn variant="primary" className="w-full" sound="back" onClick={() => setShowSettings(false)}>Done</Btn></div></div>
            )}
          </Panel>
        </div>
      )}
      {res && <Results res={res.r} sum={res.s} setup={setup} next={hasNext} onContinue={onContinue} onRetry={onRetry} onMenu={onMenu} onNext={onNext} />}
    </div>
  );
}

export { audio };
