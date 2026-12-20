// Procedural WebAudio: music sequencer + synthesized SFX. No external assets.
import { clamp } from './util';

type MusicKind = 'menu' | 'race';

class AudioEngine {
  ctx: AudioContext | null = null;
  master!: GainNode; sfxG!: GainNode; musicG!: GainNode;
  sfxVol = 0.8; musicVol = 0.5;
  noiseBuf: AudioBuffer | null = null;
  ski: { src: AudioBufferSourceNode; filt: BiquadFilterNode; gain: GainNode } | null = null;
  wind: { src: AudioBufferSourceNode; filt: BiquadFilterNode; gain: GainNode } | null = null;
  musicKind: MusicKind | null = null; musicTimer: number | null = null;
  verbSend: GainNode | null = null;
  ambienceWanted = false;
  ambience: { src: AudioBufferSourceNode; filt: BiquadFilterNode; gain: GainNode; lfo: OscillatorNode; lfoG: GainNode; timer: number } | null = null;
  nextTime = 0; step = 0; bpm = 120; root = 0;
  enabledSki = false;

  init() {
    if (this.ctx) { if (this.ctx.state === 'suspended') void this.ctx.resume(); return; }
    try {
      const AC = window.AudioContext || (window as any).webkitAudioContext;
      if (!AC) return;
      const ctx = new AC();
      this.ctx = ctx;
      this.master = ctx.createGain(); this.master.gain.value = 0.9;
      const comp = ctx.createDynamicsCompressor();
      this.master.connect(comp); comp.connect(ctx.destination);
      this.sfxG = ctx.createGain(); this.sfxG.gain.value = this.sfxVol; this.sfxG.connect(this.master);
      this.musicG = ctx.createGain(); this.musicG.gain.value = this.musicVol * 0.5; this.musicG.connect(this.master);
      const len = ctx.sampleRate * 2;
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const d = buf.getChannelData(0);
      let b0 = 0;
      for (let i = 0; i < len; i++) { const w = Math.random() * 2 - 1; b0 = 0.97 * b0 + 0.03 * w; d[i] = w * 0.6 + b0 * 3; }
      this.noiseBuf = buf;
      this.ski = this.loop(900, 'bandpass', 1.2);
      this.wind = this.loop(500, 'lowpass', 0.7);
      // Small generated-impulse reverb send for fanfares/UI chimes (depth
      // without assets). Wet level is deliberately low.
      try {
        const conv = ctx.createConvolver();
        const irLen = Math.floor(ctx.sampleRate * 1.4);
        const ir = ctx.createBuffer(2, irLen, ctx.sampleRate);
        for (let ch = 0; ch < 2; ch++) {
          const dch = ir.getChannelData(ch);
          for (let i = 0; i < irLen; i++) dch[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / irLen, 2.6);
        }
        conv.buffer = ir;
        const wet = ctx.createGain(); wet.gain.value = 0.16;
        this.verbSend = ctx.createGain(); this.verbSend.gain.value = 1;
        this.verbSend.connect(conv); conv.connect(wet); wet.connect(this.master);
      } catch { this.verbSend = null; }
      if (this.ambienceWanted) this.startAmbience();
      if (this.musicKind) { const k = this.musicKind; this.musicKind = null; this.playMusic(k, this.root); }
    } catch { this.ctx = null; }
  }
  private loop(freq: number, type: BiquadFilterType, q: number) {
    const ctx = this.ctx!;
    const src = ctx.createBufferSource(); src.buffer = this.noiseBuf; src.loop = true;
    const filt = ctx.createBiquadFilter(); filt.type = type; filt.frequency.value = freq; filt.Q.value = q;
    const gain = ctx.createGain(); gain.gain.value = 0;
    src.connect(filt); filt.connect(gain); gain.connect(this.sfxG); src.start();
    return { src, filt, gain };
  }
  setVolumes(sfx: number, music: number) {
    this.sfxVol = sfx; this.musicVol = music;
    if (!this.ctx) return;
    this.sfxG.gain.setTargetAtTime(sfx, this.ctx.currentTime, 0.05);
    this.musicG.gain.setTargetAtTime(music * 0.5, this.ctx.currentTime, 0.05);
  }

  // ----- continuous skiing sound -----
  updateSki(speed01: number, grounded: boolean, ice: boolean, boosting: boolean, active: boolean, carve = 0) {
    if (!this.ctx || !this.ski || !this.wind) return;
    const t = this.ctx.currentTime;
    const sp = clamp(speed01, 0, 1.4);
    const cv = clamp(carve, 0, 1);
    const g = active && grounded ? 0.05 + 0.34 * Math.min(1, sp) : 0;
    this.ski.gain.gain.setTargetAtTime(g * (ice ? 0.6 : 1) * (1 + cv * 0.3), t, 0.06);
    this.ski.filt.frequency.setTargetAtTime((ice ? 2600 : 800) + 2300 * sp + cv * 300, t, 0.08);
    // Wind carries speed feel: quadratic with speed, louder in the air (ski loop
    // is silent then), and boosting opens the filter so it reads as a rush.
    const air = active && !grounded ? 0.07 * Math.min(1, sp) : 0;
    this.wind.gain.gain.setTargetAtTime(active ? 0.015 + 0.3 * sp * sp + air + (boosting ? 0.15 : 0) : 0, t, boosting ? 0.05 : 0.1);
    this.wind.filt.frequency.setTargetAtTime(250 + 2150 * sp + (boosting ? 650 : 0) + (grounded ? 0 : 250 * sp), t, boosting ? 0.05 : 0.1);
    this.wind.filt.Q.setTargetAtTime(boosting ? 1.1 : 0.7, t, 0.1);
  }
  silenceLoops() { this.updateSki(0, false, false, false, false); }

  // ----- SFX primitives -----
  private tone(f0: number, f1: number, dur: number, type: OscillatorType, vol: number, delay = 0, dest?: AudioNode, verb = 0) {
    const ctx = this.ctx; if (!ctx) return;
    const t = ctx.currentTime + delay;
    const o = ctx.createOscillator(); o.type = type;
    o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(dest ?? this.sfxG);
    if (verb > 0 && this.verbSend) { const vg = ctx.createGain(); vg.gain.value = verb; g.connect(vg); vg.connect(this.verbSend); }
    o.start(t); o.stop(t + dur + 0.05);
  }
  private noise(dur: number, f0: number, f1: number, type: BiquadFilterType, vol: number, delay = 0, q = 1) {
    const ctx = this.ctx; if (!ctx || !this.noiseBuf) return;
    const t = ctx.currentTime + delay;
    const s = ctx.createBufferSource(); s.buffer = this.noiseBuf;
    s.loop = true;
    const f = ctx.createBiquadFilter(); f.type = type; f.Q.value = q;
    f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(Math.max(30, f1), t + dur);
    const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f); f.connect(g); g.connect(this.sfxG); s.start(t, Math.random()); s.stop(t + dur + 0.05);
  }

  play(name: string, v = 1) {
    if (!this.ctx) return;
    switch (name) {
      case 'click': this.tone(760, 520, 0.07, 'triangle', 0.25); break;
      case 'hover': this.tone(1300, 1200, 0.025, 'sine', 0.06); break;
      case 'back': this.tone(520, 340, 0.09, 'triangle', 0.22); break;
      case 'deny': this.tone(160, 120, 0.2, 'sawtooth', 0.18); break;
      case 'buy': [880, 1175, 1568].forEach((f, i) => this.tone(f, f, 0.12, 'sine', 0.22, i * 0.07, undefined, 0.5)); break;
      case 'equip': this.tone(600, 900, 0.1, 'triangle', 0.22); break;
      case 'beep': this.tone(520, 520, 0.16, 'square', 0.18); this.tone(1040, 1040, 0.12, 'sine', 0.08); break;
      case 'go': this.tone(1040, 1040, 0.5, 'square', 0.2); this.tone(1560, 1560, 0.5, 'triangle', 0.15); break;
      case 'jump': this.noise(0.22, 600, 2400, 'bandpass', 0.22, 0, 1.5); this.tone(260, 520, 0.14, 'triangle', 0.12); break;
      case 'boostjump': this.noise(0.3, 500, 4000, 'bandpass', 0.3, 0, 1.5); this.tone(260, 780, 0.2, 'triangle', 0.16); this.noise(0.5, 400, 5000, 'highpass', 0.25, 0.05); break;
      case 'land': { const s = clamp(v / 12, 0.2, 1); this.noise(0.18, 900, 160, 'lowpass', 0.45 * s); this.tone(110, 50, 0.18, 'sine', 0.45 * s); this.noise(0.14, 3200, 900, 'bandpass', 0.16 * s, 0, 0.7); break; }
      case 'hardland': this.noise(0.3, 1000, 120, 'lowpass', 0.5); this.tone(90, 40, 0.3, 'sine', 0.5); this.noise(0.22, 2800, 500, 'bandpass', 0.22, 0.02, 0.7); this.tone(65, 32, 0.22, 'sine', 0.3, 0.07); break;
      case 'hit': { const s = clamp(v, 0.15, 1); this.noise(0.18, 1400, 200, 'bandpass', 0.4 * s, 0, 0.8); this.tone(150, 60, 0.2, 'square', 0.22 * s); break; }
      case 'bump': this.noise(0.1, 900, 300, 'lowpass', 0.3); this.tone(180, 90, 0.1, 'triangle', 0.2); break;
      case 'bush': this.noise(0.25, 2600, 900, 'highpass', 0.2); break;
      case 'barrier': this.noise(0.22, 1800, 400, 'bandpass', 0.35); this.tone(120, 70, 0.15, 'triangle', 0.25); break;
      case 'crash': this.noise(0.6, 1800, 100, 'lowpass', 0.6); this.tone(130, 40, 0.5, 'sawtooth', 0.3); this.tone(70, 35, 0.6, 'sine', 0.4, 0.05); this.noise(0.45, 3600, 700, 'bandpass', 0.2, 0.04, 0.6); this.noise(0.3, 900, 180, 'lowpass', 0.28, 0.16); break;
      case 'coin': this.tone(1318, 1318, 0.07, 'sine', 0.2); this.tone(1760, 1760, 0.14, 'sine', 0.2, 0.06); break;
      case 'boost': this.noise(0.6, 400, 5000, 'highpass', 0.3); this.tone(180, 700, 0.5, 'sawtooth', 0.14); this.noise(0.55, 500, 3400, 'bandpass', 0.18, 0.03, 1.2); break;
      case 'pad': this.noise(0.45, 600, 6000, 'highpass', 0.3); this.tone(300, 900, 0.4, 'sawtooth', 0.18); this.tone(450, 1350, 0.4, 'triangle', 0.14); break;
      case 'trick': [988, 1319, 1760, 2093].forEach((f, i) => this.tone(f, f, 0.1, 'sine', 0.18, i * 0.05, undefined, 0.45)); break;
      case 'recover': this.tone(400, 700, 0.15, 'triangle', 0.15); break;
      case 'finish': [523, 659, 784, 1047].forEach((f, i) => this.tone(f, f, 0.22, 'square', 0.14, i * 0.1, undefined, 0.6)); break;
      case 'win': [523, 659, 784, 1047, 784, 1047, 1319].forEach((f, i) => { this.tone(f, f, 0.28, 'square', 0.13, i * 0.13, undefined, 0.6); this.tone(f / 2, f / 2, 0.28, 'triangle', 0.16, i * 0.13, undefined, 0.4); }); this.noise(0.7, 5000, 9000, 'highpass', 0.07, 0.1); break;
      case 'lose': [440, 392, 349, 294].forEach((f, i) => this.tone(f, f * 0.97, 0.3, 'triangle', 0.2, i * 0.18, undefined, 0.35)); break;
      case 'levelup': [659, 784, 988, 1319, 1568].forEach((f, i) => this.tone(f, f, 0.16, 'triangle', 0.2, i * 0.08, undefined, 0.55)); break;
      // UI / showroom
      case 'screen': this.noise(0.28, 500, 2600, 'bandpass', 0.1, 0, 1.4); this.tone(420, 760, 0.18, 'sine', 0.05); break;
      case 'tab': this.tone(980, 1180, 0.05, 'triangle', 0.14); break;
      case 'rotate': this.noise(0.09, 1400, 700, 'bandpass', 0.06, 0, 2); break;
      case 'zoom': this.tone(600, 900, 0.08, 'sine', 0.08); break;
      // Race events available for race wiring (checkpoint / overtake / near miss)
      case 'checkpoint': this.tone(1047, 1047, 0.12, 'sine', 0.16, 0, undefined, 0.4); this.tone(1568, 1568, 0.16, 'sine', 0.14, 0.08, undefined, 0.4); break;
      case 'overtake': this.noise(0.3, 700, 3400, 'bandpass', 0.16, 0, 1.6); this.tone(660, 990, 0.16, 'triangle', 0.1, 0.04); break;
      case 'nearmiss': this.noise(0.22, 900, 4200, 'bandpass', 0.2, 0, 2.2); break;
      case 'countdown': this.tone(520, 520, 0.16, 'square', 0.18); this.tone(1040, 1040, 0.12, 'sine', 0.08); break;
    }
  }

  // ----- resort ambience (lobby/garage/menus): soft wind bed with slow
  // gusts + occasional distant lift bell / bird chirp. Routed through the
  // SFX bus so the existing persisted SFX volume controls it. -----
  setAmbience(on: boolean) {
    this.ambienceWanted = on;
    if (!this.ctx) return;
    if (on) this.startAmbience(); else this.stopAmbience();
  }
  private startAmbience() {
    if (!this.ctx || !this.noiseBuf || this.ambience) return;
    const ctx = this.ctx;
    const src = ctx.createBufferSource(); src.buffer = this.noiseBuf; src.loop = true;
    const filt = ctx.createBiquadFilter(); filt.type = 'bandpass'; filt.frequency.value = 420; filt.Q.value = 0.55;
    const gain = ctx.createGain(); gain.gain.value = 0;
    gain.gain.setTargetAtTime(0.05, ctx.currentTime, 1.2);
    const lfo = ctx.createOscillator(); lfo.frequency.value = 0.07;
    const lfoG = ctx.createGain(); lfoG.gain.value = 0.022;
    lfo.connect(lfoG); lfoG.connect(gain.gain);
    const lfo2 = ctx.createOscillator(); lfo2.frequency.value = 0.045;
    const lfo2G = ctx.createGain(); lfo2G.gain.value = 130;
    lfo2.connect(lfo2G); lfo2G.connect(filt.frequency);
    src.connect(filt); filt.connect(gain); gain.connect(this.sfxG);
    src.start(); lfo.start(); lfo2.start();
    const timer = window.setInterval(() => {
      if (!this.ambience || Math.random() > 0.55) return;
      if (Math.random() < 0.5) {
        // distant lift bell, two soft strikes through reverb
        this.tone(1568, 1560, 0.7, 'sine', 0.035, 0, undefined, 0.9);
        this.tone(2093, 2085, 0.5, 'sine', 0.02, 0.02, undefined, 0.9);
      } else {
        // bird chirp: quick pitch blips
        const f = 2600 + Math.random() * 900;
        for (let i = 0; i < 3; i++) this.tone(f, f * 1.25, 0.07, 'sine', 0.022, i * 0.11, undefined, 0.5);
      }
    }, 5200);
    this.ambience = { src, filt, gain, lfo, lfoG, timer };
  }
  private stopAmbience() {
    if (!this.ambience || !this.ctx) return;
    const a = this.ambience; this.ambience = null;
    clearInterval(a.timer);
    a.gain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.35);
    window.setTimeout(() => { try { a.src.stop(); a.lfo.stop(); } catch { /* already stopped */ } }, 1200);
  }

  // ----- music sequencer -----
  playMusic(kind: MusicKind, root = 0, bpm?: number) {
    if (this.musicKind === kind && this.root === root && this.musicTimer !== null) return;
    this.stopMusic();
    this.musicKind = kind; this.root = root;
    this.bpm = bpm ?? (kind === 'menu' ? 86 : 138);
    if (!this.ctx) return;
    this.step = 0; this.nextTime = this.ctx.currentTime + 0.1;
    this.musicTimer = window.setInterval(() => this.schedule(), 40);
  }
  stopMusic() {
    if (this.musicTimer !== null) { clearInterval(this.musicTimer); this.musicTimer = null; }
  }
  private schedule() {
    const ctx = this.ctx; if (!ctx || !this.musicKind) return;
    const spb = 60 / this.bpm / 4;
    while (this.nextTime < ctx.currentTime + 0.25) {
      this.musicStep(this.step, this.nextTime);
      this.nextTime += spb; this.step++;
    }
  }
  private mnote(semi: number, oct = 0) { return 220 * Math.pow(2, (semi + this.root) / 12 + oct); }
  private mtone(f: number, t: number, dur: number, type: OscillatorType, vol: number, lp = 0) {
    const ctx = this.ctx!;
    const o = ctx.createOscillator(); o.type = type; o.frequency.value = f;
    const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    let node: AudioNode = o;
    if (lp) { const f2 = ctx.createBiquadFilter(); f2.type = 'lowpass'; f2.frequency.value = lp; o.connect(f2); node = f2; }
    node.connect(g); g.connect(this.musicG); o.start(t); o.stop(t + dur + 0.05);
  }
  private mdrum(t: number, kind: 'kick' | 'hat' | 'snare') {
    const ctx = this.ctx!;
    if (kind === 'kick') {
      const o = ctx.createOscillator(); o.type = 'sine';
      o.frequency.setValueAtTime(150, t); o.frequency.exponentialRampToValueAtTime(40, t + 0.14);
      const g = ctx.createGain(); g.gain.setValueAtTime(0.9, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.2);
      o.connect(g); g.connect(this.musicG); o.start(t); o.stop(t + 0.25);
    } else {
      const s = ctx.createBufferSource(); s.buffer = this.noiseBuf;
      const f = ctx.createBiquadFilter(); f.type = kind === 'hat' ? 'highpass' : 'bandpass'; f.frequency.value = kind === 'hat' ? 7000 : 1800;
      const g = ctx.createGain(); const d = kind === 'hat' ? 0.05 : 0.14;
      g.gain.setValueAtTime(kind === 'hat' ? 0.25 : 0.5, t); g.gain.exponentialRampToValueAtTime(0.001, t + d);
      s.connect(f); f.connect(g); g.connect(this.musicG); s.start(t, Math.random()); s.stop(t + d + 0.02);
    }
  }
  private musicStep(n: number, t: number) {
    // minor progression: i - VI - III - VII
    const chords = [[0, 3, 7], [-4, 0, 3], [3, 7, 10], [-2, 2, 5]];
    const bar = Math.floor(n / 16) % 4, st = n % 16;
    const ch = chords[bar];
    if (this.musicKind === 'menu') {
      if (st === 0) ch.forEach((c, i) => this.mtone(this.mnote(c, -1 + (i === 2 ? 0 : 0)), t, 60 / this.bpm * 4 * 0.95, 'triangle', 0.1, 900));
      if (st % 2 === 0) this.mtone(this.mnote(ch[(st / 2) % 3] , 1), t, 0.5, 'sine', 0.08 + (st % 4 === 0 ? 0.03 : 0));
      if (st === 8) this.mtone(this.mnote(ch[0], -2), t, 1.2, 'sine', 0.2);
      if (st === 0 || st === 8) this.mdrum(t, 'kick');
      if (st === 4 || st === 12) this.mdrum(t, 'hat');
      if (bar % 2 === 1 && st === 6) this.mtone(this.mnote(ch[2], 2), t, 0.8, 'sine', 0.05);
    } else {
      if (st % 4 === 0) this.mdrum(t, 'kick');
      if (st === 4 || st === 12) this.mdrum(t, 'snare');
      if (st % 2 === 1) this.mdrum(t, 'hat');
      // bass
      if (st % 2 === 0) this.mtone(this.mnote(ch[0], -2), t, 0.16, 'sawtooth', 0.16, 500);
      // pad
      if (st === 0) ch.forEach((c) => this.mtone(this.mnote(c, -1), t, 60 / this.bpm * 3.8, 'triangle', 0.045, 1200));
      // lead arp
      const pat = [0, 2, 1, 2, 0, 1, 2, 1, 0, 2, 1, 2, 2, 1, 0, 1];
      if (st % 2 === 0 || bar % 2 === 1) this.mtone(this.mnote(ch[pat[st]], 1 + (st > 11 ? 1 : 0)), t, 0.14, 'square', 0.04, 3000);
    }
  }
}

export const audio = new AudioEngine();
