import { Component, ReactNode, useCallback, useEffect, useRef, useState } from 'react';
import { audio } from './game/audio';
import { EVENTS, characterById, charVisualsOf } from './game/data';
import { LobbyScene } from './game/lobbyScene';
import { RaceConfig } from './game/race';
import { RaceResult, Summary, applyResult, eventUnlocked } from './game/progression';
import { getSave, updateSave, useSave } from './game/save';
import { RaceSetup, buildConfig } from './game/setup';
import { Garage } from './ui/Garage';
import { CareerMenu, EndlessMenu, MainMenu, QuickMenu, SettingsMenu, StatsMenu, VersusMenu } from './ui/Menus';
import { RaceView } from './ui/RaceView';
import { Btn, Panel } from './ui/common';

type Screen = 'main' | 'career' | 'quick' | 'endless' | 'versus' | 'garage' | 'settings' | 'stats' | 'race';

class Boundary extends Component<{ children: ReactNode; onReset: () => void }, { err: string | null }> {
  state = { err: null as string | null };
  static getDerivedStateFromError(e: unknown) { return { err: e instanceof Error ? e.message : String(e) }; }
  componentDidCatch(e: unknown) { console.error(e); }
  render() {
    if (this.state.err) {
      return (
        <div className="absolute inset-0 flex items-center justify-center bg-navy p-6 z-50"><Panel className="p-6 max-w-md text-center">
          <div className="font-display font-black text-3xl uppercase">Something went wrong</div>
          <div className="text-sm text-sky-200 my-3 break-words">{this.state.err}</div>
          <Btn onClick={() => { this.setState({ err: null }); this.props.onReset(); }}>Back to main menu</Btn></Panel></div>
      );
    }
    return this.props.children;
  }
}

export default function App() {
  const save = useSave();
  const [screen, setScreen] = useState<Screen>('main');
  const [race, setRace] = useState<{ config: RaceConfig; setup: RaceSetup; key: number } | null>(null);
  const [preview, setPreview] = useState<LobbyScene | null>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const keyRef = useRef(0);

  // Preview scene (menu background + garage) is built AFTER the menu has
  // painted and the browser is idle: constructing the 3D lobby synchronously
  // blocked first paint / first click for seconds on modest hardware.
  useEffect(() => {
    let p: LobbyScene | null = null; let cancelled = false; let idle = 0; let raf = 0;
    const build = () => {
      if (cancelled || !canvasRef.current) return;
      try {
        const { build: b, char } = charVisualsOf(characterById(getSave().characters?.selected ?? 'rookie'));
        p = new LobbyScene(canvasRef.current, getSave().equipped, b, char);
        if (cancelled) { p.dispose(); p = null; return; }
        setPreview(p);
      } catch (e) { console.error('Lobby unavailable', e); }
    };
    raf = requestAnimationFrame(() => requestAnimationFrame(() => {
      const ric = (window as unknown as { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number }).requestIdleCallback;
      idle = ric ? ric(build, { timeout: 900 }) : window.setTimeout(build, 60);
    }));
    return () => {
      cancelled = true; cancelAnimationFrame(raf);
      const cic = (window as unknown as { cancelIdleCallback?: (id: number) => void }).cancelIdleCallback;
      if (cic) cic(idle); else clearTimeout(idle);
      p?.dispose(); setPreview(null);
    };
  }, []);
  useEffect(() => {
    if (!preview || screen === 'garage') return;
    const raf = requestAnimationFrame(() => {
      const { build, char } = charVisualsOf(characterById(save.characters?.selected ?? 'rookie'));
      preview.setLook(save.equipped, build, char);
    });
    return () => cancelAnimationFrame(raf);
  }, [preview, save.equipped, save.characters?.selected, screen]);
  useEffect(() => { preview?.setRunning(screen !== 'race'); }, [preview, screen]);
  useEffect(() => { preview?.setQuality(save.settings.quality, save.settings.shadows, save.settings.resScale); },
    [preview, save.settings.quality, save.settings.shadows, save.settings.resScale]);

  // audio unlock + volumes + menu music
  useEffect(() => {
    const unlock = () => { audio.init(); audio.setVolumes(getSave().settings.sfx, getSave().settings.music); };
    window.addEventListener('pointerdown', unlock); window.addEventListener('keydown', unlock);
    return () => { window.removeEventListener('pointerdown', unlock); window.removeEventListener('keydown', unlock); };
  }, []);
  useEffect(() => { audio.setVolumes(save.settings.sfx, save.settings.music); }, [save.settings.sfx, save.settings.music]);
  useEffect(() => {
    if (screen !== 'race') { audio.playMusic('menu', 0, 86); audio.setAmbience(true); }
    else audio.setAmbience(false);
  }, [screen]);

  const startRace = useCallback((setup: RaceSetup) => {
    const config = buildConfig(setup, getSave());
    keyRef.current++;
    setRace({ config, setup, key: keyRef.current });
    setScreen('race');
  }, []);

  const onResult = useCallback((r: RaceResult): Summary => {
    let sum: Summary | null = null;
    const ev = r.eventId ? EVENTS.find((e) => e.id === r.eventId) : undefined;
    updateSave((d) => { sum = applyResult(d, r, ev); });
    const s = sum as Summary | null;
    if (s?.levelUp) audio.play('levelup');
    return s as Summary;
  }, []);

  const toMenu = (s: Screen) => () => { audio.play('back'); setScreen(s); setRace(null); };
  const cont = () => {
    const m = race?.setup.mode;
    setScreen(m === 'career' ? 'career' : m === 'quick' ? 'quick' : m === 'endless' ? 'endless' : m === 'versus' ? 'versus' : 'main'); setRace(null);
  };
  let nextSetup: RaceSetup | null = null;
  if (race?.setup.mode === 'career') {
    const idx = EVENTS.findIndex((e) => e.id === (race.setup as { eventId: string }).eventId);
    const n = EVENTS[idx + 1];
    if (n && eventUnlocked(save, n)) nextSetup = { mode: 'career', eventId: n.id };
  }

  const dim = screen === 'main'
    ? 'bg-gradient-to-r from-navy/55 via-transparent to-navy/20'
    : screen === 'garage' ? 'bg-gradient-to-t from-navy/35 via-transparent to-navy/15'
    : 'bg-navy/60';
  return (
    <div className="fixed inset-0 text-frost overflow-hidden" style={{ background: 'linear-gradient(180deg,#2a5aa8 0%,#7fa8d8 42%,#d9e8f8 68%,#eef6ff 100%)' }}>
      <canvas ref={canvasRef} className="absolute inset-0 w-full h-full" style={{ display: screen === 'race' ? 'none' : 'block' }} />
      {screen !== 'race' && <div className={`absolute inset-0 pointer-events-none transition-colors duration-500 ${dim}`} />}
      <Boundary onReset={() => { setScreen('main'); setRace(null); }}>
        {screen !== 'race' && (
          <div className="absolute inset-0 z-10" key={screen}>
            {screen === 'main' && <MainMenu go={(s) => setScreen(s as Screen)} onQuick={() => setScreen('quick')} />}
            {screen === 'career' && <CareerMenu onBack={toMenu('main')} onStart={startRace} />}
            {screen === 'quick' && <QuickMenu onBack={toMenu('main')} onStart={startRace} />}
            {screen === 'endless' && <EndlessMenu onBack={toMenu('main')} onStart={startRace} />}
            {screen === 'versus' && <VersusMenu onBack={toMenu('main')} onStart={startRace} />}
            {screen === 'garage' && <Garage preview={preview} onBack={toMenu('main')} />}
            {screen === 'settings' && <SettingsMenu onBack={toMenu('main')} />}
            {screen === 'stats' && <StatsMenu onBack={toMenu('main')} />}
          </div>
        )}
        {screen === 'race' && race && (
          <RaceView key={race.key} config={race.config} setup={race.setup} onResult={onResult}
            onContinue={cont} onRetry={() => startRace(race.setup)} onMenu={toMenu('main')}
            hasNext={!!nextSetup} onNext={() => nextSetup && startRace(nextSetup)} />
        )}
      </Boundary>
    </div>
  );
}
