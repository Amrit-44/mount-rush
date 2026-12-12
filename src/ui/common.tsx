import { ReactNode } from 'react';
import { audio } from '../game/audio';
import { RARITY_STYLE, Rarity } from '../game/data';

export const sfx = (n: string) => audio.play(n);

/* ------------------------------------------------------------------ */
/*  Proper drawn artwork: shared inline-SVG icon / scene set.          */
/*  No emoji anywhere — every glyph below is hand-drawn paths with     */
/*  shading, highlights and (where apt) a little scene around it.      */
/* ------------------------------------------------------------------ */
export type IconName =
  | 'skier' | 'trophy' | 'infinity' | 'players' | 'store' | 'gear' | 'chart'
  | 'pine' | 'mountain' | 'snowflake' | 'lock' | 'unlock' | 'heart' | 'star'
  | 'pause' | 'play' | 'check' | 'close' | 'back' | 'restart' | 'home'
  | 'fullscreen' | 'jacket' | 'hair' | 'goggles' | 'chevron-left' | 'chevron-right'
  | 'none' | 'coin' | 'bolt' | 'crown' | 'jump' | 'flag';

const ICON_ART: Record<IconName, ReactNode> = {
  skier: (<>
    <path d="M4 40 Q18 34 30 38 T46 34 L46 46 L4 46 Z" fill="#dff1ff" />
    <path d="M4 40 Q18 34 30 38 T46 34" fill="none" stroke="#9fd6ff" strokeWidth="2" />
    <path d="M12 38 L38 31" stroke="#e83030" strokeWidth="3" strokeLinecap="round" />
    <path d="M16 41 L42 34" stroke="#ffb347" strokeWidth="3" strokeLinecap="round" />
    <path d="M38 31 q4-1 4-4" fill="none" stroke="#e83030" strokeWidth="3" strokeLinecap="round" />
    <path d="M42 34 q4-1 4-4" fill="none" stroke="#ffb347" strokeWidth="3" strokeLinecap="round" />
    <path d="M24 26 L20 35 M28 27 L30 34" stroke="#14264d" strokeWidth="4.5" strokeLinecap="round" />
    <path d="M22 14 Q28 12 30 18 L28 27 L22 26 Q19 19 22 14Z" fill="#2b86ee" />
    <path d="M22 14 Q28 12 30 18 L29 21 L21 20 Q20 16 22 14Z" fill="#5cc0ff" />
    <path d="M28 17 L36 22 M23 18 L15 24" stroke="#2b86ee" strokeWidth="4" strokeLinecap="round" />
    <path d="M36 22 L39 33 M15 24 L11 35" stroke="#8a97ad" strokeWidth="2" strokeLinecap="round" />
    <circle cx="25" cy="9" r="5" fill="#f2c29b" />
    <path d="M20 9 a5 5 0 0 1 10 0 Z" fill="#ff6a1f" />
    <rect x="20" y="8" width="10" height="2.6" rx="1.3" fill="#14264d" />
    <path d="M8 30 q-3 1-4 4 M13 27 q-3 0-5 3" stroke="#fff" strokeWidth="2" fill="none" strokeLinecap="round" opacity=".85" />
  </>),
  trophy: (<>
    <path d="M14 6 h20 v8 a10 10 0 0 1-20 0 Z" fill="#ffc933" />
    <path d="M14 6 h7 v18 a10 10 0 0 1-7-10 Z" fill="#ffe08a" />
    <path d="M14 9 H8 a6 6 0 0 0 7 8 M34 9 h6 a6 6 0 0 1-7 8" fill="none" stroke="#e8a812" strokeWidth="3.4" />
    <path d="M24 11 l1.8 3.7 4 .6-2.9 2.8.7 4-3.6-1.9-3.6 1.9.7-4-2.9-2.8 4-.6Z" fill="#fff3c4" />
    <rect x="21.5" y="23" width="5" height="7" fill="#e8a812" />
    <path d="M15 36 h18 l-2-6 H17 Z" fill="#b97e0a" />
    <rect x="12" y="36" width="24" height="5" rx="1.6" fill="#8a5c06" />
    <circle cx="9" cy="30" r="1.6" fill="#ffe08a" /><circle cx="40" cy="26" r="1.4" fill="#ffe08a" /><circle cx="37" cy="38" r="1.2" fill="#ffe08a" />
  </>),
  infinity: (<>
    <path d="M4 42 Q16 36 26 40 T46 36 L46 46 L4 46Z" fill="#dff1ff" />
    <path d="M15 31 C6 31 4 20 11 15 C19 9 27 24 33 27 C40 31 45 24 41 17 C37 10 28 13 24 19 C19 26 22 31 15 31Z"
      fill="none" stroke="#5cc0ff" strokeWidth="5" strokeLinecap="round" />
    <path d="M15 31 C6 31 4 20 11 15 C19 9 27 24 33 27" fill="none" stroke="#c9ecff" strokeWidth="2" strokeLinecap="round" />
    <circle cx="10" cy="8" r="1.7" fill="#fff" /><circle cx="38" cy="7" r="1.4" fill="#fff" /><circle cx="26" cy="5" r="1.1" fill="#fff" />
  </>),
  players: (<>
    <path d="M3 42 Q15 37 26 40 T45 37 L45 46 L3 46Z" fill="#dff1ff" />
    <circle cx="17" cy="13" r="6" fill="#f2c29b" />
    <path d="M11 13 a6 6 0 0 1 12 0Z" fill="#2b86ee" /><rect x="11" y="12" width="12" height="3" rx="1.5" fill="#14264d" />
    <path d="M10 38 Q10 22 17 21 Q24 22 24 38Z" fill="#2b86ee" />
    <path d="M14 24 h6 v14 h-6Z" fill="#5cc0ff" opacity=".7" />
    <circle cx="33" cy="13" r="6" fill="#c98a5e" />
    <path d="M27 13 a6 6 0 0 1 12 0Z" fill="#ff6a1f" /><rect x="27" y="12" width="12" height="3" rx="1.5" fill="#3a1a05" />
    <path d="M26 38 Q26 22 33 21 Q40 22 40 38Z" fill="#ff6a1f" />
    <path d="M30 24 h6 v14 h-6Z" fill="#ffb347" opacity=".8" />
    <path d="M6 41 L26 41 M24 44 L44 44" stroke="#e83030" strokeWidth="2.6" strokeLinecap="round" />
  </>),
  store: (<>
    <path d="M14 4 L30 40 M34 4 L18 40" stroke="#e83030" strokeWidth="4.4" strokeLinecap="round" />
    <path d="M14 4 L30 40" stroke="#ff7a6a" strokeWidth="1.6" strokeLinecap="round" />
    <path d="M30 40 q5 1 6-3 M18 40 q-5 1-6-3" fill="none" stroke="#e83030" strokeWidth="4" strokeLinecap="round" />
    <rect x="17" y="19" width="14" height="6" rx="2" fill="#14264d" transform="rotate(24 24 22)" />
    <path d="M31 26 l10 6-4 8-9-5Z" fill="#ffc933" />
    <circle cx="35" cy="31" r="2" fill="#fff3c4" />
    <path d="M6 44 h36" stroke="#dff1ff" strokeWidth="3" strokeLinecap="round" />
  </>),
  gear: (<>
    <path d="M24 5 l3 6 6-2 2 6 6 1-1 6 5 4-4 5 3 6-6 2-1 6-6-1-4 5-5-4-6 2-2-6-6-1 1-6-5-4 4-5-3-6 6-2 1-6 6 1 4-5Z" fill="#8fb8d8" />
    <path d="M24 5 l3 6 6-2 2 6 6 1-1 6 5 4-4 5 3 6-6 2-1 6-6-1-4 5V5Z" fill="#6d9cc4" opacity=".55" />
    <circle cx="24" cy="24" r="8.5" fill="#12306b" />
    <circle cx="24" cy="24" r="5.5" fill="#dff1ff" />
    <circle cx="21.5" cy="21.5" r="1.8" fill="#fff" />
  </>),
  chart: (<>
    <path d="M7 5 v34 h36" fill="none" stroke="#9fd6ff" strokeWidth="3" strokeLinecap="round" />
    <rect x="12" y="26" width="6" height="13" rx="1.4" fill="#2b86ee" />
    <rect x="21" y="19" width="6" height="20" rx="1.4" fill="#5cc0ff" />
    <rect x="30" y="12" width="6" height="27" rx="1.4" fill="#ffb347" />
    <path d="M12 24 L24 16 L36 8" fill="none" stroke="#ff6a1f" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
    <path d="M30 7 h7 v7" fill="none" stroke="#ff6a1f" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
    <circle cx="24" cy="16" r="2.4" fill="#fff" />
  </>),
  pine: (<>
    <path d="M4 43 Q16 38 28 41 T45 39 L45 46 L4 46Z" fill="#eaf6ff" />
    <rect x="21.5" y="34" width="5" height="8" rx="1" fill="#7a4a26" />
    <path d="M24 3 L33 17 H27 L37 30 H11 L21 17 H15Z" fill="#1f7a4d" />
    <path d="M24 3 L33 17 H27 L37 30 H24Z" fill="#155c39" />
    <path d="M24 3 L28 10 H20Z M18 17 h12 l3 5 H15Z" fill="#fff" opacity=".9" />
    <circle cx="9" cy="12" r="1.4" fill="#fff" /><circle cx="40" cy="9" r="1.2" fill="#fff" /><circle cx="37" cy="20" r="1" fill="#fff" />
  </>),
  mountain: (<>
    <circle cx="37" cy="10" r="5" fill="#ffd23d" /><circle cx="37" cy="10" r="7.5" fill="#ffd23d" opacity=".25" />
    <path d="M2 42 L18 14 L27 28 L33 18 L46 42Z" fill="#3a5f8f" />
    <path d="M18 14 L27 28 L33 18 L46 42 H24Z" fill="#2b4a73" />
    <path d="M18 14 l4.5 7-3-1.6-2.4 2.4-2.6-2.8L12 21Z" fill="#fff" />
    <path d="M33 18 l3.4 5-2.4-1-2 1.8-1.8-2-1.7 1.4Z" fill="#eaf6ff" />
    <path d="M2 42 Q14 38 26 41 T46 40 L46 46 L2 46Z" fill="#dff1ff" />
    <path d="M8 40 l3-7 3 7Z M36 41 l3-7 3 7Z" fill="#1f7a4d" />
  </>),
  snowflake: (<>
    <g stroke="#aee2ff" strokeWidth="3.4" strokeLinecap="round">
      <path d="M24 4 v40 M7 14 l34 20 M41 14 L7 34" />
      <path d="M17 8 l7 6 7-6 M17 40 l7-6 7 6" fill="none" />
      <path d="M8 22 l8 1-3-7 M40 26 l-8-1 3 7" fill="none" />
      <path d="M40 22 l-8 1 3-7 M8 26 l8-1-3 7" fill="none" />
    </g>
    <circle cx="24" cy="24" r="4" fill="#eaf6ff" />
    <circle cx="24" cy="24" r="1.8" fill="#5cc0ff" />
  </>),
  lock: (<>
    <path d="M15 21 v-5 a9 9 0 0 1 18 0 v5" fill="none" stroke="#c9d4e0" strokeWidth="5" />
    <rect x="10" y="20" width="28" height="22" rx="5" fill="#ffb347" />
    <rect x="10" y="20" width="28" height="9" rx="4.5" fill="#ffcf7d" />
    <circle cx="24" cy="29" r="4" fill="#7a3d05" />
    <rect x="22.4" y="29" width="3.2" height="7" rx="1.6" fill="#7a3d05" />
  </>),
  unlock: (<>
    <path d="M15 21 v-5 a9 9 0 0 1 17.5-3" fill="none" stroke="#c9d4e0" strokeWidth="5" strokeLinecap="round" />
    <rect x="10" y="20" width="28" height="22" rx="5" fill="#44e08a" />
    <rect x="10" y="20" width="28" height="9" rx="4.5" fill="#8ff0b8" />
    <circle cx="24" cy="29" r="4" fill="#0a4a2a" />
    <rect x="22.4" y="29" width="3.2" height="7" rx="1.6" fill="#0a4a2a" />
  </>),
  heart: (<>
    <path d="M24 42 C10 31 5 22 8.5 14.5 C11.5 8 20 7 24 13.5 C28 7 36.5 8 39.5 14.5 C43 22 38 31 24 42Z" fill="#ff4a5e" />
    <path d="M24 42 C10 31 5 22 8.5 14.5 C11.5 8 20 7 24 13.5Z" fill="#ff7a8a" opacity=".8" />
    <ellipse cx="16" cy="16" rx="4" ry="2.6" fill="#fff" opacity=".75" transform="rotate(-28 16 16)" />
  </>),
  star: (<>
    <path d="M24 4 l5.7 12.4 13.6 1.6-10 9.3 2.7 13.4L24 34l-12 6.7 2.7-13.4-10-9.3 13.6-1.6Z" fill="#ffc933" />
    <path d="M24 4 l5.7 12.4 13.6 1.6-10 9.3 2.7 13.4L24 34Z" fill="#f0a812" opacity=".65" />
    <path d="M24 9 l3 6.5-3 2-3-2Z" fill="#ffe08a" />
  </>),
  pause: (<>
    <rect x="11" y="8" width="9" height="32" rx="3" fill="currentColor" />
    <rect x="28" y="8" width="9" height="32" rx="3" fill="currentColor" />
  </>),
  play: (<>
    <path d="M14 7 L40 24 L14 41Z" fill="currentColor" />
    <path d="M14 7 L40 24 L14 24Z" fill="#fff" opacity=".28" />
  </>),
  check: (<>
    <circle cx="24" cy="24" r="19" fill="#1fae62" />
    <circle cx="24" cy="24" r="19" fill="none" stroke="#8ff0b8" strokeWidth="2.5" />
    <path d="M14 25 l7 7 L35 16" fill="none" stroke="#fff" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />
  </>),
  close: (<>
    <circle cx="24" cy="24" r="19" fill="#d92d3a" />
    <circle cx="24" cy="24" r="19" fill="none" stroke="#ff9aa2" strokeWidth="2.5" />
    <path d="M16 16 L32 32 M32 16 L16 32" stroke="#fff" strokeWidth="5" strokeLinecap="round" />
  </>),
  back: (<>
    <path d="M30 8 L14 24 L30 40" fill="none" stroke="currentColor" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" />
  </>),
  restart: (<>
    <path d="M38 24 a14 14 0 1 1-4.2-10" fill="none" stroke="currentColor" strokeWidth="5" strokeLinecap="round" />
    <path d="M39 5 v11 H28" fill="none" stroke="currentColor" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />
  </>),
  home: (<>
    <path d="M6 24 L24 7 L42 24" fill="none" stroke="#ffb347" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />
    <path d="M12 21 v19 h24 V21" fill="#2b86ee" />
    <rect x="20" y="28" width="8" height="12" rx="1.5" fill="#dff1ff" />
    <path d="M12 21 h24 v5 H12Z" fill="#5cc0ff" />
  </>),
  fullscreen: (<>
    <path d="M7 18 V7 h11 M30 7 h11 v11 M41 30 v11 H30 M18 41 H7 V30" fill="none" stroke="currentColor" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />
  </>),
  jacket: (<>
    <path d="M17 7 Q24 12 31 7 L40 13 L35 24 L33 22 V42 H15 V22 L13 24 L8 13Z" fill="#2b86ee" />
    <path d="M17 7 Q24 12 31 7 L33 12 Q24 17 15 12Z" fill="#14264d" />
    <path d="M24 15 v27" stroke="#dff1ff" strokeWidth="2.6" />
    <path d="M15 34 h18" stroke="#ffb347" strokeWidth="3.4" />
    <path d="M17 9 L15 42 H24 V15 Q19 13 17 9Z" fill="#5cc0ff" opacity=".55" />
  </>),
  hair: (<>
    <circle cx="24" cy="27" r="13" fill="#f2c29b" />
    <path d="M10 28 Q7 8 24 7 Q41 8 38 28 Q36 17 30 15 Q24 20 17 15 Q12 18 10 28Z" fill="#4a2a10" />
    <path d="M14 13 Q20 8 28 10" fill="none" stroke="#8a5a2a" strokeWidth="2.6" strokeLinecap="round" />
    <circle cx="19" cy="28" r="1.7" fill="#26221e" /><circle cx="29" cy="28" r="1.7" fill="#26221e" />
    <path d="M19 35 Q24 38 29 35" fill="none" stroke="#b96a4a" strokeWidth="2.2" strokeLinecap="round" />
    <path d="M36 10 l2.4 5 M41 16 l-5 1" stroke="#9fd6ff" strokeWidth="2.4" strokeLinecap="round" />
  </>),
  goggles: (<>
    <path d="M3 20 h42 v6 H3Z" fill="#14264d" />
    <path d="M8 15 h32 q4 0 4 5 v6 q0 7-7 7 H26 q-2 0-2-2 q0 2-2 2 H11 q-7 0-7-7 v-6 q0-5 4-5Z" fill="#1a1c24" />
    <path d="M10 19 h28 q2 0 2 3 v3 q0 4-4 4 H27 q-3 0-3-3 q0 3-3 3 H12 q-4 0-4-4 v-3 q0-3 2-3Z" fill="#ff9a2a" />
    <path d="M12 28 L24 19 h7 L19 28Z" fill="#fff" opacity=".55" />
  </>),
  'chevron-left': (<path d="M31 7 L15 24 L31 41" fill="none" stroke="currentColor" strokeWidth="7" strokeLinecap="round" strokeLinejoin="round" />),
  'chevron-right': (<path d="M17 7 L33 24 L17 41" fill="none" stroke="currentColor" strokeWidth="7" strokeLinecap="round" strokeLinejoin="round" />),
  none: (<>
    <circle cx="24" cy="24" r="17" fill="none" stroke="#8fa8c4" strokeWidth="4.5" />
    <path d="M12 36 L36 12" stroke="#8fa8c4" strokeWidth="4.5" strokeLinecap="round" />
  </>),
  bolt: (<>
    <path d="M27 3 L10 27 h10 L17 45 L38 19 H27Z" fill="#ffd23d" />
    <path d="M27 3 L10 27 h10 L17 45 L24 24 H15Z" fill="#fff3c4" opacity=".85" />
    <path d="M27 3 L38 19 H27Z" fill="#f0a812" opacity=".7" />
  </>),
  crown: (<>
    <path d="M6 36 L4 16 L16 25 L24 10 L32 25 L44 16 L42 36Z" fill="#ffc933" />
    <path d="M24 10 L32 25 L44 16 L42 36 H24Z" fill="#f0a812" opacity=".65" />
    <rect x="6" y="36" width="36" height="6" rx="2" fill="#b97e0a" />
    <circle cx="24" cy="29" r="3" fill="#e83030" /><circle cx="13" cy="31" r="2.2" fill="#2b86ee" /><circle cx="35" cy="31" r="2.2" fill="#44e08a" />
    <circle cx="4" cy="14" r="3" fill="#ffe08a" /><circle cx="24" cy="8" r="3.4" fill="#ffe08a" /><circle cx="44" cy="14" r="3" fill="#ffe08a" />
  </>),
  jump: (<>
    <path d="M8 30 L24 14 L40 30" fill="none" stroke="#ffb347" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" />
    <path d="M8 42 L24 26 L40 42" fill="none" stroke="#ff7a1f" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" opacity=".75" />
  </>),
  flag: (<>
    <rect x="10" y="4" width="4" height="40" rx="2" fill="#c9d4e0" />
    <path d="M14 6 h24 l-6 8 6 8 H14Z" fill="#e83030" />
    <path d="M14 6 h24 l-6 8 H14Z" fill="#ff7a6a" opacity=".8" />
  </>),
  coin: (<>
    <circle cx="24" cy="24" r="19" fill="#f5b81e" />
    <circle cx="24" cy="24" r="19" fill="none" stroke="#b97e0a" strokeWidth="3" />
    <circle cx="24" cy="24" r="14.5" fill="#ffc933" stroke="#ffe08a" strokeWidth="2" />
    <path d="M13 31 L21 19 L26 26 L30 21 L35 31Z" fill="#b97e0a" />
    <path d="M21 19 l2.4 3.4-1.6-.8-1.2 1.2-1.3-1.4-1.3 1Z" fill="#fff3c4" />
    <ellipse cx="17" cy="14" rx="5" ry="2.6" fill="#fff" opacity=".65" transform="rotate(-30 17 14)" />
  </>),
};

export function Icon({ name, size = 24, className = '' }: { name: IconName; size?: number; className?: string }) {
  return (
    <svg viewBox="0 0 48 48" width={size} height={size} className={`icon-svg ${className}`} aria-hidden="true" focusable="false">
      {ICON_ART[name]}
    </svg>
  );
}

/** Designed artwork tile: gradient disc + snow scene behind a drawn icon. */
export function ArtTile({ name, size = 52 }: { name: IconName; size?: number }) {
  return (
    <span className="art-tile" style={{ width: size, height: size }} aria-hidden="true">
      <Icon name={name} size={Math.round(size * 0.82)} />
    </span>
  );
}

export function Btn({ children, onClick, variant = 'primary', disabled, className = '', big, sound = 'click' }: {
  children: ReactNode; onClick?: () => void; variant?: 'primary' | 'hot' | 'ghost' | 'danger'; disabled?: boolean; className?: string; big?: boolean; sound?: string;
}) {
  return (
    <button
      disabled={disabled}
      className={`btn btn-${variant} ${big ? 'px-8 py-3.5 text-2xl' : 'px-4 py-2 text-lg'} ${className}`}
      onMouseEnter={() => !disabled && sfx('hover')}
      onClick={() => { if (disabled) return; sfx(sound); onClick?.(); }}
    >{children}</button>
  );
}

export function MenuBtn({ children, onClick, sub, icon, delay = 0, primary = false }: { children: ReactNode; onClick: () => void; sub?: string; icon?: ReactNode; delay?: number; primary?: boolean }) {
  return (
    <button className={`btn menu-btn slide-in ${primary ? 'menu-btn-primary' : ''}`} style={{ animationDelay: `${delay}ms` }} onMouseEnter={() => sfx('hover')} onClick={() => { sfx('click'); onClick(); }}>
      {icon}
      <span className="flex flex-col items-start leading-none min-w-0">
        <span>{children}</span>
        {sub && <span className="font-body text-[11px] font-normal normal-case tracking-normal menu-btn-sub mt-1">{sub}</span>}
      </span>
    </button>
  );
}

export function Coin({ n, className = '' }: { n: number; className?: string }) {
  return (
    <span className={`inline-flex items-center gap-1.5 font-display font-extrabold tracking-wide ${className}`}>
      <Icon name="coin" size={22} />
      {Math.floor(n).toLocaleString()}
    </span>
  );
}

export function RarityBadge({ rarity }: { rarity: Rarity }) {
  const s = RARITY_STYLE[rarity];
  return (
    <span className="inline-flex items-center shrink-0 px-2 py-0.5 rounded-full text-[10px] font-display font-extrabold uppercase tracking-wider"
      style={{ color: s.color, border: `1px solid ${s.border}`, background: s.glow, boxShadow: `0 0 8px ${s.glow}` }}>
      {s.label}
    </span>
  );
}

export function Medal({ m, size = 28 }: { m: number; size?: number }) {
  const cols = ['#3a4a6a', '#cd7f32', '#c9d4e0', '#ffc933'];
  const dark = ['#232f47', '#8a521c', '#7d8ea3', '#b97e0a'];
  return (
    <span className="inline-flex shrink-0" style={{ width: size, height: size }} aria-hidden="true">
      <svg viewBox="0 0 48 48" width={size} height={size}>
        <path d="M17 2 L24 16 L31 2 L37 5 L27 20 H21 L11 5Z" fill={m ? '#2b86ee' : 'rgba(255,255,255,0.14)'} />
        <path d="M21 4 L24 16 L27 4 L30 6 L26 18 H22 L18 6Z" fill={m ? '#e83030' : 'rgba(255,255,255,0.1)'} />
        <circle cx="24" cy="31" r="14" fill={m ? cols[m] : 'rgba(255,255,255,0.08)'} stroke={m ? dark[m] : 'rgba(255,255,255,0.25)'} strokeWidth="2.5" />
        <circle cx="24" cy="31" r="10" fill="none" stroke={m ? '#ffffff88' : 'rgba(255,255,255,0.18)'} strokeWidth="1.6" />
        <ellipse cx="18.5" cy="24.5" rx="4.5" ry="2.4" fill="#fff" opacity={m ? 0.55 : 0.12} transform="rotate(-30 18.5 24.5)" />
        <text x="24" y="37" textAnchor="middle" fontFamily="inherit" fontWeight="900" fontSize="15" fill={m ? '#1a1200' : '#5d708f'}>{m ? ['', 'B', 'S', 'G'][m] : '–'}</text>
      </svg>
    </span>
  );
}

export function Panel({ children, className = '', title, right }: { children: ReactNode; className?: string; title?: string; right?: ReactNode }) {
  return (
    <div className={`glass rounded-2xl ${className}`}>
      {title && (
        <div className="flex items-center justify-between px-5 pt-4 pb-1">
          <h3 className="font-display font-extrabold uppercase tracking-wider text-xl text-sky-100">{title}</h3>{right}
        </div>
      )}
      {children}
    </div>
  );
}

export function Header({ title, onBack, right, sub }: { title: string; onBack: () => void; right?: ReactNode; sub?: string }) {
  return (
    <div className="flex items-center gap-3 px-3 sm:px-6 py-3 shrink-0">
      <Btn variant="ghost" sound="back" onClick={onBack}><Icon name="back" size={18} /> Back</Btn>
      <div className="flex-1 min-w-0">
        <h2 className="font-display font-black italic uppercase text-3xl sm:text-4xl logo-text leading-none truncate">{title}</h2>
        {sub && <div className="text-xs text-sky-200/70 mt-0.5 truncate">{sub}</div>}
      </div>
      {right}
    </div>
  );
}

export function Slider({ label, value, min, max, step, onChange, fmt }: { label: string; value: number; min: number; max: number; step: number; onChange: (v: number) => void; fmt?: (v: number) => string }) {
  return (
    <label className="block">
      <div className="flex justify-between text-sm font-semibold text-sky-100"><span>{label}</span><span className="text-sky-300">{fmt ? fmt(value) : value}</span></div>
      <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(parseFloat(e.target.value))} />
    </label>
  );
}

export function Toggle({ label, value, onChange, hint }: { label: string; value: boolean; onChange: (v: boolean) => void; hint?: string }) {
  return (
    <button className="flex items-center justify-between w-full py-2 text-left" onClick={() => { sfx('click'); onChange(!value); }}>
      <span><span className="text-sm font-semibold text-sky-100">{label}</span>{hint && <span className="block text-xs text-sky-300/60">{hint}</span>}</span>
      <span className={`w-12 h-7 rounded-full p-0.5 transition-colors ${value ? 'bg-sky-400' : 'bg-slate-600'}`}>
        <span className={`block w-6 h-6 rounded-full bg-white transition-transform ${value ? 'translate-x-5' : ''}`} />
      </span>
    </button>
  );
}

export function Segmented<T extends string>({ options, value, onChange }: { options: { id: T; label: string }[]; value: T; onChange: (v: T) => void }) {
  return (
    <div className="flex rounded-xl overflow-hidden border border-sky-300/30">
      {options.map((o) => (
        <button key={o.id} onClick={() => { sfx('click'); onChange(o.id); }}
          className={`flex-1 px-3 py-2 font-display font-extrabold uppercase tracking-wider text-sm transition-colors ${value === o.id ? 'bg-sky-400 text-navy' : 'bg-navy2/50 text-sky-100 hover:bg-navy2'}`}>{o.label}</button>
      ))}
    </div>
  );
}

export function Stars({ n, max = 5 }: { n: number; max?: number }) {
  return (
    <span className="inline-flex items-center gap-0.5" aria-label={`${n} of ${max} stars`}>
      {Array.from({ length: max }, (_, i) => (
        <span key={i} className={i < n ? '' : 'opacity-30 grayscale'}><Icon name="star" size={16} /></span>
      ))}
    </span>
  );
}

export function XpBar({ into, need }: { into: number; need: number }) {
  return (
    <div className="h-2.5 rounded-full bg-navy/70 overflow-hidden border border-sky-300/20">
      <div className="h-full bg-gradient-to-r from-sky-400 to-cyan-200 shine-bar" style={{ width: `${Math.min(100, (into / need) * 100)}%` }} />
    </div>
  );
}

/** MOUNT-RUSH wordmark with layered mountain mark (reference logo). */
export function MountainLogo({ compact = false }: { compact?: boolean }) {
  return (
    <div className="mountain-logo" aria-label="Mount Rush">
      <svg viewBox="0 0 220 62" className={compact ? 'w-36' : 'w-40 sm:w-64'} aria-hidden="true">
        <defs>
          <linearGradient id="ml-peak" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#ffffff" /><stop offset=".55" stopColor="#bfe4ff" /><stop offset="1" stopColor="#5aa8ff" />
          </linearGradient>
        </defs>
        <path d="M6 56 L52 14 L74 36 L96 8 L128 42 L146 24 L178 56Z" fill="url(#ml-peak)" />
        <path d="M96 8 L128 42 L146 24 L178 56 H96Z" fill="#2b6fc4" opacity=".45" />
        <path d="M96 8 l10 13-6-3-4.5 4.5L91 18l-5 4Z M52 14 l8 10-5-2.4L51.4 26 48 22.4l-4.4 3Z M146 24 l6.4 8-4-1.8-2.8 3-2.6-2.8-3.4 2.2Z" fill="#fff" />
        <path d="M2 58 H214" stroke="#7cc8ff" strokeWidth="2.4" strokeLinecap="round" opacity=".8" />
        <path d="M186 56 l7-16 7 16Z M198 56 l6-12 6 12Z" fill="#14532d" />
      </svg>
      <div className={`font-display font-black italic uppercase leading-none tracking-wide text-white ${compact ? 'text-3xl' : 'text-4xl sm:text-6xl'}`} style={{ textShadow: '0 3px 18px rgba(0,10,40,.75), 0 0 34px rgba(80,180,255,.35)' }}>
        Mount<span className="text-sky-300">-</span>Rush
      </div>
      {!compact && <div className="font-display font-extrabold tracking-[0.42em] text-sky-100/90 text-xs sm:text-sm mt-1.5" style={{ textShadow: '0 2px 10px rgba(0,10,40,.8)' }}>DOWNHILL SKI RACING</div>}
    </div>
  );
}

/**
 * Procedural alpine-lodge vista backdrop (Phase 3B): golden-hour sun glow,
 * three faceted blue-grey mountain layers with jagged snow caps and warm
 * sun-side facets, a chalet village with lit windows, tiered snow pines,
 * a flag-lined piste winding to snow-drift foreground, seen through a slim
 * lodge window frame. Pure inline SVG/CSS gradients — no external assets.
 */
function VistaPine({ x, y, h, tone = 0 }: { x: number; y: number; h: number; tone?: number }) {
  const w = h * 0.46, dark = ['#0f3d27', '#14532d', '#1a5c38'][tone % 3], lite = ['#1c6b42', '#227a4b', '#2b8a56'][tone % 3];
  const tier = (top: number, bot: number, half: number) => `M${x} ${y - top} L${x + half} ${y - bot} H${x - half}Z`;
  return (
    <g>
      <rect x={x - h * 0.035} y={y - h * 0.1} width={h * 0.07} height={h * 0.12} rx="2" fill="#4a2c14" />
      <path d={tier(h, h * 0.58, w * 0.34)} fill={dark} />
      <path d={tier(h * 0.76, h * 0.34, w * 0.46)} fill={dark} />
      <path d={tier(h * 0.52, h * 0.06, w * 0.58)} fill={dark} />
      <path d={`M${x} ${y - h} L${x + w * 0.34} ${y - h * 0.58} H${x}Z M${x} ${y - h * 0.76} L${x + w * 0.46} ${y - h * 0.34} H${x}Z M${x} ${y - h * 0.52} L${x + w * 0.58} ${y - h * 0.06} H${x}Z`} fill={lite} opacity=".55" />
      {/* snow shelves on each tier */}
      <path d={`M${x - w * 0.2} ${y - h * 0.72} Q${x} ${y - h * 0.66} ${x + w * 0.22} ${y - h * 0.72} L${x + w * 0.13} ${y - h * 0.8} Q${x} ${y - h * 0.75} ${x - w * 0.12} ${y - h * 0.8}Z`} fill="#ffffff" opacity=".92" />
      <path d={`M${x - w * 0.3} ${y - h * 0.46} Q${x} ${y - h * 0.4} ${x + w * 0.32} ${y - h * 0.46} L${x + w * 0.2} ${y - h * 0.54} Q${x} ${y - h * 0.49} ${x - w * 0.18} ${y - h * 0.54}Z`} fill="#f4faff" opacity=".9" />
      <path d={`M${x - w * 0.42} ${y - h * 0.18} Q${x} ${y - h * 0.12} ${x + w * 0.44} ${y - h * 0.18} L${x + w * 0.3} ${y - h * 0.27} Q${x} ${y - h * 0.21} ${x - w * 0.28} ${y - h * 0.27}Z`} fill="#eaf5ff" opacity=".88" />
      <path d={`M${x} ${y - h} L${x + w * 0.13} ${y - h * 0.84} Q${x} ${y - h * 0.88} ${x - w * 0.13} ${y - h * 0.84}Z`} fill="#ffffff" />
    </g>
  );
}

function VistaChalet({ x, y, s = 1, flip = false }: { x: number; y: number; s?: number; flip?: boolean }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${flip ? -s : s} ${s})`}>
      <ellipse cx="0" cy="3" rx="58" ry="8" fill="#9fc6ee" opacity=".55" />
      <rect x="-46" y="-46" width="92" height="48" rx="3" fill="#6b4423" />
      <rect x="-46" y="-46" width="92" height="48" rx="3" fill="url(#lb-wall)" />
      {[-36, -26, -16, -6].map((yy) => <path key={yy} d={`M-46 ${yy} H46`} stroke="#3c2614" strokeWidth="2.4" opacity=".55" />)}
      <rect x="24" y="-78" width="11" height="26" fill="#5a4632" />
      <path d="M29 -82 q-8-10 2-16 q12-7 6-18" fill="none" stroke="#ffffff" strokeWidth="5" strokeLinecap="round" opacity=".5" />
      {/* roof: timber gable + thick snow cap */}
      <path d="M-58 -44 L0 -80 L58 -44Z" fill="#4a2c14" />
      <path d="M0 -80 L58 -44 H0Z" fill="#38200d" />
      <path d="M-60 -46 L0 -84 L60 -46 L48 -46 L0 -74 L-48 -46Z" fill="#ffffff" />
      <path d="M0 -84 L60 -46 L48 -46 L0 -74Z" fill="#d9ecff" />
      {/* lit windows with warm glow */}
      <circle cx="-24" cy="-24" r="17" fill="#ffbe55" opacity=".35" />
      <circle cx="22" cy="-24" r="17" fill="#ffbe55" opacity=".35" />
      <rect x="-34" y="-34" width="20" height="20" rx="2" fill="#ffd98a" stroke="#3c2614" strokeWidth="3" />
      <rect x="12" y="-34" width="20" height="20" rx="2" fill="#ffcf70" stroke="#3c2614" strokeWidth="3" />
      <path d="M-24 -34 V-14 M-34 -24 H-14 M22 -34 V-14 M12 -24 H32" stroke="#3c2614" strokeWidth="2.4" />
      <rect x="-7" y="-30" width="14" height="32" rx="2" fill="#38200d" />
      <circle cx="3" cy="-15" r="1.8" fill="#ffd98a" />
      <path d="M-46 2 Q0 -6 46 2 L46 6 L-46 6Z" fill="#ffffff" opacity=".9" />
    </g>
  );
}

/** One faceted peak: shadow facet, sun facet, jagged snow cap. */
function VistaPeak({ x, base, h, w, shadow, sun, cap = 0.21 }: { x: number; base: number; h: number; w: number; shadow: string; sun: string; cap?: number }) {
  const top = base - h, cy = base - h * (1 - cap);
  const capW = w * cap * 0.92;
  return (
    <g>
      <path d={`M${x - w / 2} ${base} L${x} ${top} L${x + w / 2} ${base}Z`} fill={shadow} />
      <path d={`M${x} ${top} L${x + w / 2} ${base} H${x + w * 0.08} L${x + w * 0.16} ${base - h * 0.42} L${x - w * 0.02} ${base - h * 0.62}Z`} fill={sun} />
      <path d={`M${x - w * 0.3} ${base} L${x - w * 0.1} ${base - h * 0.5} L${x + w * 0.04} ${base}Z`} fill="#ffffff" opacity=".14" />
      <path d={`M${x - w * 0.06} ${top + h * 0.16} L${x - w * 0.2} ${base - h * 0.3} L${x - w * 0.1} ${base - h * 0.28} L${x + w * 0.02} ${top + h * 0.2}Z M${x + w * 0.1} ${top + h * 0.2} L${x + w * 0.24} ${base - h * 0.34} L${x + w * 0.3} ${base - h * 0.3} L${x + w * 0.16} ${top + h * 0.18}Z`} fill="#ffffff" opacity=".28" />
      <path d={`M${x} ${top} L${x - w * 0.18} ${base - h * 0.38} M${x} ${top} L${x + w * 0.2} ${base - h * 0.44}`} stroke="rgba(10,30,60,.35)" strokeWidth="3" fill="none" />
      <path d={`M${x} ${top} L${x + capW} ${cy} L${x + capW * 0.55} ${cy - h * 0.045} L${x + capW * 0.2} ${cy + h * 0.03} L${x - capW * 0.15} ${cy - h * 0.05} L${x - capW * 0.5} ${cy + h * 0.025} L${x - capW} ${cy}Z`} fill="#ffffff" />
      <path d={`M${x} ${top} L${x + capW} ${cy} L${x + capW * 0.55} ${cy - h * 0.045} L${x + capW * 0.2} ${cy + h * 0.03} L${x} ${cy - h * 0.02}Z`} fill="#ffe9c4" opacity=".85" />
    </g>
  );
}

export function LodgeBackdrop() {
  const forest: [number, number, number][] = [
    [60, 612, 96], [140, 626, 128], [228, 610, 84], [318, 630, 118], [402, 614, 76],
    [884, 616, 82], [962, 632, 122], [1052, 612, 92], [1140, 628, 132], [1232, 614, 100],
    [470, 596, 54], [520, 604, 66], [812, 600, 58], [856, 608, 70],
  ];
  const sparkles: [number, number][] = [[180, 668], [360, 690], [540, 664], [700, 696], [880, 670], [1040, 692], [1180, 664], [460, 700], [790, 652], [250, 700]];
  return (
    <div className="lodge-backdrop" aria-hidden="true">
      <svg viewBox="0 0 1280 720" preserveAspectRatio="xMidYMid slice" className="absolute inset-0 w-full h-full">
        <defs>
          <linearGradient id="lb-sky" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#1d4486" /><stop offset=".34" stopColor="#5f97d8" /><stop offset=".58" stopColor="#b9d6f2" /><stop offset=".76" stopColor="#f6c98a" /><stop offset="1" stopColor="#ffe3b0" />
          </linearGradient>
          <radialGradient id="lb-sun" cx=".5" cy=".5" r=".5">
            <stop offset="0" stopColor="#fff9e2" /><stop offset=".28" stopColor="#ffe1a0" stopOpacity=".95" /><stop offset=".62" stopColor="#ffb968" stopOpacity=".42" /><stop offset="1" stopColor="#ff9a3d" stopOpacity="0" />
          </radialGradient>
          <linearGradient id="lb-snow" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#ffffff" /><stop offset=".55" stopColor="#e8f3ff" /><stop offset="1" stopColor="#aecdf2" /></linearGradient>
          <linearGradient id="lb-wall" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stopColor="#8a5c30" stopOpacity=".55" /><stop offset=".6" stopColor="#000000" stopOpacity="0" /><stop offset="1" stopColor="#1c0f05" stopOpacity=".45" /></linearGradient>
          <linearGradient id="lb-wood" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#5a3a20" /><stop offset=".5" stopColor="#3c2614" /><stop offset="1" stopColor="#241407" /></linearGradient>
          <linearGradient id="lb-floor" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#6b4423" /><stop offset=".4" stopColor="#402712" /><stop offset="1" stopColor="#1c0f05" /></linearGradient>
          <linearGradient id="lb-piste" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#f2f9ff" /><stop offset="1" stopColor="#c4def8" /></linearGradient>
        </defs>
        <rect width="1280" height="720" fill="url(#lb-sky)" />
        {/* sun + glow, upper right of the centre corridor */}
        <circle cx="905" cy="292" r="300" fill="url(#lb-sun)" />
        <circle cx="905" cy="292" r="46" fill="#fff6da" />
        <circle cx="905" cy="292" r="46" fill="none" stroke="#ffe9b8" strokeWidth="10" opacity=".5" />
        {/* wispy clouds catching the light */}
        <g opacity=".8">
          <ellipse cx="300" cy="128" rx="170" ry="13" fill="#ffffff" opacity=".32" /><ellipse cx="360" cy="116" rx="110" ry="10" fill="#ffffff" opacity=".28" />
          <ellipse cx="420" cy="104" rx="120" ry="10" fill="#ffe9c4" opacity=".4" />
          <ellipse cx="1020" cy="150" rx="190" ry="12" fill="#ffffff" opacity=".3" /><ellipse cx="960" cy="138" rx="110" ry="9" fill="#ffe9c4" opacity=".35" />
          <ellipse cx="700" cy="196" rx="140" ry="10" fill="#ffd9a8" opacity=".38" />
        </g>
        {/* far range: pale blue-grey, hazed */}
        <g opacity=".82">
          <VistaPeak x={90} base={452} h={215} w={340} shadow="#7d9fc6" sun="#a9c4e2" />
          <VistaPeak x={330} base={462} h={285} w={400} shadow="#7296bf" sun="#9db9da" />
          <VistaPeak x={590} base={450} h={230} w={360} shadow="#7d9fc6" sun="#aec8e4" />
          <VistaPeak x={830} base={458} h={300} w={420} shadow="#6d90ba" sun="#b6b3a4" />
          <VistaPeak x={1090} base={452} h={245} w={380} shadow="#7296bf" sun="#a9a894" />
          <VistaPeak x={1270} base={462} h={195} w={300} shadow="#7d9fc6" sun="#a9c4e2" />
        </g>
        {/* valley cloud sea */}
        <g fill="#ffffff">
          <ellipse cx="260" cy="452" rx="280" ry="30" opacity=".5" />
          <ellipse cx="700" cy="470" rx="330" ry="34" opacity=".55" />
          <ellipse cx="1120" cy="450" rx="260" ry="28" opacity=".5" />
          <ellipse cx="520" cy="438" rx="190" ry="20" opacity=".4" />
        </g>
        {/* mid range: deeper blue-grey, warm sun facets */}
        <VistaPeak x={40} base={560} h={240} w={380} shadow="#3d6396" sun="#6f97c2" />
        <VistaPeak x={300} base={572} h={320} w={440} shadow="#35598a" sun="#7ea3c9" />
        <VistaPeak x={575} base={558} h={255} w={390} shadow="#3d6396" sun="#8fa5ba" />
        <VistaPeak x={835} base={570} h={335} w={460} shadow="#2f517f" sun="#b09a7d" />
        <VistaPeak x={1115} base={560} h={270} w={410} shadow="#35598a" sun="#a38d72" />
        <VistaPeak x={1310} base={572} h={220} w={340} shadow="#3d6396" sun="#6f97c2" />
        {/* near forested ridges framing the valley */}
        <path d="M0 720 L0 520 Q170 470 330 545 Q430 592 470 720Z" fill="#274a73" />
        <path d="M0 720 L0 520 Q170 470 330 545 Q430 592 470 720Z" fill="#ffffff" opacity=".1" />
        <path d="M1280 720 L1280 505 Q1110 462 955 540 Q855 590 820 720Z" fill="#22436a" />
        <path d="M1280 505 Q1110 462 955 540 L1010 560 Q1140 500 1280 540Z" fill="#ffe1b0" opacity=".28" />
        {/* snowfield + winding piste to the village */}
        <path d="M0 720 L0 592 Q320 540 640 572 T1280 578 L1280 720Z" fill="url(#lb-snow)" />
        <path d="M612 566 Q660 610 618 648 Q580 682 640 720 L760 720 Q700 676 742 640 Q782 604 700 566Z" fill="url(#lb-piste)" opacity=".95" />
        <path d="M640 574 Q680 612 644 646 Q612 678 664 714 M688 574 Q722 606 688 640 Q656 672 712 712" fill="none" stroke="#9fc6ee" strokeWidth="3" opacity=".65" />
        {/* piste flags + fence */}
        {[[600, 586], [586, 624], [600, 668], [742, 590], [768, 630], [756, 674]].map(([x, y], i) => (
          <g key={i}><path d={`M${x} ${y} V${y - 26}`} stroke="#5a4632" strokeWidth="3" /><path d={`M${x} ${y - 26} l20 6-20 7Z`} fill={i % 2 ? '#2b86ee' : '#e83030'} /></g>
        ))}
        <path d="M470 640 Q560 622 640 636 M820 632 Q900 620 980 634" fill="none" stroke="#6b4423" strokeWidth="5" strokeLinecap="round" />
        {[492, 548, 604, 846, 902, 958].map((x, i) => <rect key={x} x={x} y={618 + (i % 3) * 5} width="7" height="30" rx="2" fill="#54341a" />)}
        {/* chalet village, centre corridor + flanks */}
        <VistaChalet x={540} y={600} s={0.72} />
        <VistaChalet x={798} y={596} s={0.66} flip />
        <VistaChalet x={668} y={578} s={0.5} />
        <VistaChalet x={438} y={624} s={0.9} />
        <VistaChalet x={922} y={622} s={0.88} flip />
        {/* pine forest band + big foreground pines */}
        {forest.map(([x, y, h], i) => <VistaPine key={x} x={x} y={y} h={h} tone={i} />)}
        <VistaPine x={26} y={706} h={196} tone={0} />
        <VistaPine x={1258} y={710} h={212} tone={1} />
        <VistaPine x={118} y={716} h={132} tone={2} />
        <VistaPine x={1168} y={718} h={140} tone={0} />
        {/* foreground drifts, blue shadow + sparkle */}
        <path d="M0 720 L0 668 Q240 632 520 664 Q820 696 1280 652 L1280 720Z" fill="#ffffff" opacity=".92" />
        <path d="M0 720 Q300 676 640 700 T1280 690 L1280 720Z" fill="#d9ecff" />
        <path d="M120 690 Q320 662 520 684 M760 700 Q980 676 1180 692" fill="none" stroke="#aecdf2" strokeWidth="5" strokeLinecap="round" opacity=".7" />
        {sparkles.map(([x, y], i) => (
          <path key={i} d={`M${x} ${y - 6} L${x + 2} ${y - 2} L${x + 6} ${y} L${x + 2} ${y + 2} L${x} ${y + 6} L${x - 2} ${y + 2} L${x - 6} ${y} L${x - 2} ${y - 2}Z`} fill="#ffffff" opacity=".9" />
        ))}
        {/* slim lodge window frame + floor sheen */}
        <rect x="0" y="0" width="1280" height="34" fill="url(#lb-wood)" />
        <rect x="0" y="32" width="1280" height="5" fill="#120a03" opacity=".6" />
        {[0, 428, 852, 1264].map((x) => <rect key={x} x={x} y="0" width="16" height="720" fill="url(#lb-wood)" opacity=".94" />)}
        {[3, 431, 855, 1267].map((x) => <rect key={`h${x}`} x={x} y="0" width="3" height="720" fill="#a06a34" opacity=".6" />)}
        <path d="M0 720 L0 676 L1280 676 L1280 720Z" fill="url(#lb-floor)" opacity=".96" />
        <path d="M0 676 H1280" stroke="#a06a34" strokeWidth="3" opacity=".85" />
        {[200, 460, 720, 980].map((x) => <path key={x} d={`M${x} 720 L${x + 110} 676`} stroke="#120a03" strokeWidth="3" opacity=".45" />)}
        <ellipse cx="905" cy="700" rx="320" ry="20" fill="#ffd98a" opacity=".18" />
        <rect width="1280" height="720" fill="none" stroke="rgba(20,10,2,.5)" strokeWidth="70" opacity=".3" />
      </svg>
      <div className="lodge-scrim" />
    </div>
  );
}
