// Race engine: owns renderer, scene, simulation loop, cameras, FX, audio hooks and HUD state.
import * as THREE from 'three';
import { CharacterBuild, CharacterMods, CharacterVisuals, CourseDef, ENVS, Look } from './data';
import { audio } from './audio';
import { input } from './input';
import { PlayerOutcome, RaceResult } from './progression';
import { Settings } from './save';
import { Sky, Snowfall, Sprays, Trail, WindStreaks } from './scenery';
import { AIDriver, Input, Personality, SkierSim } from './sim';
import { PoseMode, SkierModel } from './skierModel';
import { Track } from './track';
import { QUALITY, World } from './world';
import { clamp, damp, lerp } from './util';

export interface RacerCfg {
  name: string; look: Look; human: boolean; slot: number; color: string;
  personality?: Personality; skill?: number; top?: number; grip?: number; boost?: number;
  mods?: CharacterMods; build?: CharacterBuild; char?: CharacterVisuals;
}
export interface RaceConfig {
  mode: 'career' | 'quick' | 'endless' | 'versus';
  course: CourseDef; racers: RacerCfg[]; settings: Settings; eventId?: string; coinMul?: number;
}
export interface PlayerHud {
  slot: number; name: string; speed: number; speed01: number; boost: number; position: number; total: number;
  coins: number; progress: number; distance: number; crashes: number; finished: boolean; time: number;
  lives: number; multiplier: number; score: number; boosting: boolean; airborne: boolean; crashed: boolean; finalPos: number;
}
export interface HudState {
  phase: 'countdown' | 'racing' | 'finished'; countdown: number; go: boolean; time: number; players: PlayerHud[];
  racers: { name: string; color: string; progress: number; human: boolean; slot: number; position: number }[];
  toasts: { id: number; slot: number; text: string; kind: string }[]; fps: number; paused: boolean;
  length: number; mode: string; timeout: number | null; envName: string; courseName: string; best: number;
}
export interface RaceCallbacks { onHud: (h: HudState) => void; onEnd: (r: RaceResult) => void }

interface Racer {
  cfg: RacerCfg; sim: SkierSim; ai: AIDriver | null; model: SkierModel; trail: Trail | null;
  place: number; sprayAcc: number; pitch: number; poseT: number; finishClock: number | null; lastMistakes: number;
  grid: number; blob: THREE.Mesh; lives: number; cleanDist: number; mult: number; score: number; lastDist: number; nextLifeAt: number; dead: boolean; deadClock: number;
}

const AXIS_Z = new THREE.Vector3(0, 0, 1);
class CamRig {
  cam = new THREE.PerspectiveCamera(64, 1, 0.3, 3400);
  s = 0; d = 0; y = 0; ls = 0; ld = 0; ly = 0; fov = 64; shake = 0; roll = 0; init = false; offs = 0; fovPunch = 0;
  /** First-person: fp = preference, blend 0 (3rd) .. 1 (1st) smoothed.
   *  Head parts live on layer 2 while blend > 0.35; this camera disables
   *  layer 2 in FP, other split-screen cameras keep it enabled. */
  fp = false; blend = 0; private headHidden = false;
  private fpEuler = new THREE.Euler(0,0,0,'YXZ'); private fpPitch = 0.3; private fpRoll = 0; private fpYaw = 0; private fpInit = false;
  private tmpPos = new THREE.Vector3(); private tmpLook = new THREE.Vector3();
  private tmpMat = new THREE.Matrix4(); private q3 = new THREE.Quaternion();
  private eyePos = new THREE.Vector3(); private eyeQuat = new THREE.Quaternion();
  private qTmp = new THREE.Quaternion();
  constructor() { this.cam.layers.enable(2); }
  update(r: Racer, T: Track, dt: number, sens: number, time: number) {
    const sim = r.sim, v = sim.v;
    const front = r.finishClock !== null && r.finishClock > 1.2 && sim.state === 'finished';
    const back = front ? -8.5 : 2.9 + v * 0.014; // closer: skier big in frame like production target (camera only)
    const tS = sim.s - back;
    if (!this.init) { this.s = tS; this.d = sim.d * 0.8; this.y = sim.y + 3; this.ls = sim.s + 8; this.ld = sim.d; this.ly = sim.y; this.init = true; }
    this.s = damp(this.s, tS, front ? 2.2 : 10, dt);
    this.d = damp(this.d, sim.d * 0.8, 5, dt);
    const gC = T.groundH(this.s, this.d);
    const hOff = 1.78 + v * 0.005 + (front ? -0.6 : 0); // lower, over-the-shoulder
    const tY = (sim.grounded ? gC : lerp(gC, sim.y, 0.7)) + hOff;
    this.y = damp(this.y, tY, sim.grounded ? 8 : 4, dt);
    this.y = Math.max(this.y, gC + 1.15);
    const q = T.query(this.s);
    const px = q.x - q.tz * this.d, pz = q.z + q.tx * this.d;
    this.ls = damp(this.ls, front ? sim.s : sim.s + 7 + v * 0.06, 11, dt);
    this.ld = damp(this.ld, sim.d * 0.92, 6, dt);
    const gl = T.groundH(this.ls, this.ld);
    const tLy = front ? sim.y + 1.1 : lerp(gl, sim.y, 0.55) + 0.85;
    this.ly = damp(this.ly, tLy, 8, dt);
    const ql = T.query(this.ls);
    const lx = ql.x - ql.tz * this.ld, lz = ql.z + ql.tx * this.ld;
    this.shake = Math.max(0, this.shake - dt * 2.5);
    const sh = this.shake * 0.12;
    // --- third-person pose (unchanged framing) ---
    this.tmpPos.set(px + Math.sin(time * 61) * sh, this.y + Math.sin(time * 53) * sh, pz + Math.cos(time * 47) * sh);
    this.tmpLook.set(lx, this.ly, lz);
    const tRoll = -sim.steerSm * 0.05 * sens * clamp(v / 30, 0.3, 1.1);
    this.roll = damp(this.roll, tRoll, 5, dt);
    this.tmpMat.lookAt(this.tmpPos, this.tmpLook, this.cam.up.set(0, 1, 0));
    this.q3.setFromRotationMatrix(this.tmpMat);
    this.qTmp.setFromAxisAngle(AXIS_Z, this.roll);
    this.q3.multiply(this.qTmp);
    // --- first-person blend (finish celebration forces 3rd person) ---
    const target = this.fp && !front ? 1 : 0;
    this.blend = damp(this.blend, target, 5.5, dt);
    if (Math.abs(this.blend - target) < 0.002) this.blend = target;
    const b = this.blend * this.blend * (3 - 2 * this.blend); // smoothstep ease
    const hideHead = this.blend > 0.35;
    if (hideHead !== this.headHidden) {
      this.headHidden = hideHead;
      r.model.setHeadLayer(hideHead ? 2 : 0);
      if (hideHead) this.cam.layers.disable(2); else this.cam.layers.enable(2);
    }
    if (b > 0.001) {
      r.model.getEye(this.eyePos, this.eyeQuat);
      // FP orientation is computed explicitly from heading + slope, NOT from
      // the model lean quaternion: lean already carried slope pitch, torso
      // pitch and carve roll, and stacking a look-down on top pitched the
      // camera into the snow (no horizon, no skis — parent QA reject).
      const qs = T.query(sim.s);
      const th = qs.th + sim.phi * 0.85 + sim.psi * 0.1; // heading, matches model yaw
      const grad = (T.groundH(sim.s + 3, sim.d) - T.groundH(sim.s - 3, sim.d)) / 6;
      const slopeDown = Math.atan(clamp(-grad, -0.7, 0.7)); // + downhill
      // Gaze ~30deg down: horizon/mountains stay in the upper frame while
      // ski tips, boots and poles clear the boost bar at the bottom (the
      // previous shallower gaze left tips hidden behind that HUD element).
      // Only part of the slope pitch is followed so steep sections never
      // bury the horizon.
      const tPitch = 0.40 + slopeDown * 0.32 + clamp(v / 55, 0, 1) * 0.03
        + (sim.grounded ? 0 : 0.08) + (sim.boosting ? 0.02 : 0);
      const tRoll = clamp(-sim.steerSm * 0.16 * sens, -0.2, 0.2); // subtle lean, horizon readable
      if (!this.fpInit) { this.fpPitch = tPitch; this.fpRoll = tRoll; this.fpYaw = -th; this.fpInit = true; }
      this.fpPitch = damp(this.fpPitch, clamp(tPitch, 0.12, 0.62), 6, dt);
      this.fpRoll = damp(this.fpRoll, tRoll, 5, dt);
      // shortest-arc yaw smoothing (no spin glitch on toggle / sharp turns)
      let dy = -th - this.fpYaw;
      dy = Math.atan2(Math.sin(dy), Math.cos(dy));
      this.fpYaw += dy * (1 - Math.exp(-14 * dt));
      this.eyeQuat.setFromEuler(this.fpEuler.set(-this.fpPitch, this.fpYaw, this.fpRoll));
      // Eye a touch back and up from the goggles: the wider view cone puts
      // gloves/poles at the frame edges and ski tips above the boost bar,
      // while torso/head stay layer-hidden so nothing clips the near plane.
      this.eyePos.x += Math.sin(th) * -0.12;
      this.eyePos.z += -Math.cos(th) * -0.12;
      this.eyePos.y = Math.max(this.eyePos.y - 0.02, T.groundH(sim.s, sim.d) + 0.55);
      // small shake in FP too, scaled down so it never clips the body
      this.eyePos.x += Math.sin(time * 61) * sh * 0.35;
      this.eyePos.y += Math.sin(time * 53) * sh * 0.35;
      this.cam.position.lerpVectors(this.tmpPos, this.eyePos, b);
      this.cam.quaternion.slerpQuaternions(this.q3, this.eyeQuat, b);
    } else {
      this.cam.position.copy(this.tmpPos);
      this.cam.quaternion.copy(this.q3);
    }
    this.fovPunch = Math.max(0, this.fovPunch - dt * 2);
    const tFov = 58 + clamp(v / 62, 0, 1.3) * 14 + (sim.boosting || sim.padT > 0 ? 4 : 0) + this.fovPunch * 5 + b * 7; // FP: wider FOV for speed feel
    this.fov = damp(this.fov, tFov, 3.5, dt);
    this.cam.fov = this.fov;
    this.cam.near = lerp(0.3, 0.06, b); // FP near plane: skis/poles/hands never clip
    this.cam.updateProjectionMatrix();
  }
}


/** Pooled instanced snow chunks: fake rigid-body feel (gravity, tumble,
 *  floor bounce + friction settle) with zero physics-engine cost. One
 *  InstancedMesh, fixed pool, no per-frame allocation. Floor height is
 *  captured at spawn (callers spawn at/just above the snow surface), so
 *  chunks bounce on the piste without terrain queries. Visual only —
 *  never touches the sim (PHYSICS LOCK). */
class SnowChunks {
  private mesh: THREE.InstancedMesh;
  private dummy = new THREE.Object3D();
  private n: number; private head = 0;
  private pos: Float32Array; private vel: Float32Array; private rot: Float32Array;
  private ang: Float32Array; private life: Float32Array; private size: Float32Array; private floor: Float32Array;
  constructor(scene: THREE.Scene, pool = 180) {
    this.n = pool;
    const geo = new THREE.DodecahedronGeometry(0.075, 0);
    const mat = new THREE.MeshStandardMaterial({ color: 0xdcebf9, roughness: 0.92, metalness: 0, flatShading: true });
    this.mesh = new THREE.InstancedMesh(geo, mat, pool);
    this.mesh.frustumCulled = false; this.mesh.castShadow = false; this.mesh.receiveShadow = false;
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.pos = new Float32Array(pool * 3); this.vel = new Float32Array(pool * 3);
    this.rot = new Float32Array(pool * 3); this.ang = new Float32Array(pool * 3);
    this.life = new Float32Array(pool); this.size = new Float32Array(pool); this.floor = new Float32Array(pool);
    for (let i = 0; i < pool; i++) this.write(i, 0);
    this.mesh.instanceMatrix.needsUpdate = true;
    scene.add(this.mesh);
  }
  private write(i: number, scale: number) {
    const d = this.dummy;
    d.position.set(this.pos[i * 3], this.pos[i * 3 + 1], this.pos[i * 3 + 2]);
    d.rotation.set(this.rot[i * 3], this.rot[i * 3 + 1], this.rot[i * 3 + 2]);
    d.scale.setScalar(Math.max(0.0001, scale));
    d.updateMatrix(); this.mesh.setMatrixAt(i, d.matrix);
  }
  spawn(x: number, y: number, z: number, vx: number, vy: number, vz: number, count: number, speed: number) {
    const k = Math.max(1, Math.round(count));
    for (let j = 0; j < k; j++) {
      const i = this.head; this.head = (this.head + 1) % this.n;
      const a = Math.random() * Math.PI * 2, r = Math.random();
      this.pos[i * 3] = x + Math.cos(a) * 0.18 * r;
      this.pos[i * 3 + 1] = y + Math.random() * 0.12;
      this.pos[i * 3 + 2] = z + Math.sin(a) * 0.18 * r;
      this.vel[i * 3] = vx + Math.cos(a) * speed * (0.25 + r * 0.75);
      this.vel[i * 3 + 1] = vy * (0.55 + Math.random() * 0.8);
      this.vel[i * 3 + 2] = vz + Math.sin(a) * speed * (0.25 + r * 0.75);
      this.rot[i * 3] = Math.random() * 3; this.rot[i * 3 + 1] = Math.random() * 3; this.rot[i * 3 + 2] = Math.random() * 3;
      this.ang[i * 3] = (Math.random() - 0.5) * 14; this.ang[i * 3 + 1] = (Math.random() - 0.5) * 14; this.ang[i * 3 + 2] = (Math.random() - 0.5) * 14;
      this.life[i] = 0.7 + Math.random() * 0.6;
      this.size[i] = 0.6 + Math.random() * 1.1;
      this.floor[i] = y - 0.16;
    }
  }
  update(dt: number) {
    if (dt <= 0) return;
    let any = false;
    for (let i = 0; i < this.n; i++) {
      if (this.life[i] <= 0) continue;
      any = true;
      this.life[i] -= dt;
      const ix = i * 3;
      this.vel[ix + 1] -= 17 * dt; // slightly soft gravity reads chunky, not floaty
      this.pos[ix] += this.vel[ix] * dt;
      this.pos[ix + 1] += this.vel[ix + 1] * dt;
      this.pos[ix + 2] += this.vel[ix + 2] * dt;
      const floorY = this.floor[i] + 0.04 * this.size[i];
      if (this.pos[ix + 1] < floorY) {
        this.pos[ix + 1] = floorY;
        if (this.vel[ix + 1] < -1.1) { this.vel[ix + 1] *= -0.34; this.vel[ix] *= 0.68; this.vel[ix + 2] *= 0.68; this.ang[ix] *= 0.6; this.ang[ix + 2] *= 0.6; }
        else { this.vel[ix + 1] = 0; const f = Math.exp(-6 * dt); this.vel[ix] *= f; this.vel[ix + 2] *= f; this.ang[ix] *= f; this.ang[ix + 1] *= f; this.ang[ix + 2] *= f; }
      }
      this.rot[ix] += this.ang[ix] * dt; this.rot[ix + 1] += this.ang[ix + 1] * dt; this.rot[ix + 2] += this.ang[ix + 2] * dt;
      const fade = clamp(this.life[i] / 0.3, 0, 1);
      this.write(i, this.size[i] * fade);
    }
    if (any) this.mesh.instanceMatrix.needsUpdate = true;
  }
  dispose() {
    this.mesh.parent?.remove(this.mesh);
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
    this.mesh.dispose();
  }
}

export class Race {
  canvas: HTMLCanvasElement; cfg: RaceConfig; cb: RaceCallbacks;
  renderer: THREE.WebGLRenderer; scene = new THREE.Scene(); track: Track; world: World; sky: Sky;
  sun: THREE.DirectionalLight; sunDir: THREE.Vector3;
  racers: Racer[] = []; locals: { r: Racer; rig: CamRig; snow: Snowfall; wind: number; streaks: WindStreaks }[] = [];
  sprays: Sprays; chunks: SnowChunks; q = QUALITY.medium;
  phase: 'countdown' | 'racing' | 'finished' = 'countdown'; clock = 0; raceTime = 0; countT = -3.2; lastCount = 4; goT = 0;
  paused = false; disposed = false; ended = false; raf = 0; last = 0; acc = 0; hudT = 0; time = 0;
  toasts: { id: number; slot: number; text: string; kind: string; t: number }[] = []; toastId = 1;
  fps = 60; frameDt = 0.016; private frameN = 0; private fwdTmp = new THREE.Vector3(); fpsAcc = 0; fpsN = 0; dynScale = 1; dynFloor = 0.75; baseRatio = 1;
  private dynLow = 0; private dynHigh = 0; private dynCooldown = 0; private dynWarmup = 4; // dynamic-resolution hysteresis state
  endClock = 0; versusTimeout: number | null = null;
  sens = 1; maxSpeed = 0; viewW = 1; viewH = 1; resizeObs: ResizeObserver | null = null;
  endless: boolean;
  shot = typeof location !== 'undefined' && new URLSearchParams(location.search).has('shot'); // screenshot-only: auto-start + autopilot, never in normal play

  constructor(canvas: HTMLCanvasElement, cfg: RaceConfig, cb: RaceCallbacks) {
    this.canvas = canvas; this.cfg = cfg; this.cb = cb;
    const st = cfg.settings;
    this.q = { ...QUALITY[st.quality] };
    if (!st.shadows) this.q.shadows = false;
    if (!st.particles) this.q.particles = 0.0001;
    this.sens = st.camSens;
    this.endless = cfg.mode === 'endless';
    const env = ENVS[cfg.course.env];

    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: this.q.antialias, powerPreference: 'high-performance' });
    this.baseRatio = Math.min(window.devicePixelRatio || 1, this.q.pixelCap) * st.resScale;
    // Dynamic resolution floor by quality: High stays near-native, Low may
    // scale further. Capable devices (sustained >=55fps) never scale down.
    this.dynFloor = st.quality === 'high' ? 0.85 : st.quality === 'low' ? 0.6 : 0.75;
    this.renderer.setPixelRatio(this.baseRatio);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08; // golden-hour grade: warm highlights, ACES roll-off
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.shadowMap.enabled = this.q.shadows; this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.shadowMap.autoUpdate = false; this.renderer.shadowMap.needsUpdate = true; // refreshed every 2nd frame in render()
    this.renderer.setClearColor(0xd9e4f2);
    this.scene.fog = new THREE.FogExp2(0xd8e2f0, env.fogDensity * 0.68); // pale warm haze, mountains stay layered
    this.scene.add(new THREE.HemisphereLight(0xeaf2ff, 0x9a8a76, env.hemiInt * 1.0)); // warm snow bounce from below
    this.sunDir = new THREE.Vector3(env.sunDir[0], 0.34, env.sunDir[2]).normalize(); // low sun, long shadows
    this.sun = new THREE.DirectionalLight(0xffc07d, env.sunInt * 1.28);
    this.sun.castShadow = this.q.shadows;
    this.sun.shadow.mapSize.set(this.q.shadowSize, this.q.shadowSize);
    const sc = this.sun.shadow.camera; sc.left = -45; sc.right = 45; sc.top = 45; sc.bottom = -45; sc.near = 1; sc.far = 260;
    this.sun.shadow.bias = -0.0004; this.sun.shadow.normalBias = 0.22; this.sun.shadow.radius = 2; // tighter contact, less peter-panning
    this.sun.shadow.camera.layers.enable(2); // FP-hidden head still casts its shadow
    this.scene.add(this.sun, this.sun.target);
    // cool fill/rim light from opposite the sun so shaded slope faces are not black (no shadows)
    const rim = new THREE.DirectionalLight(0x9fc2ff, 0.7);
    rim.position.set(-this.sunDir.x * 80, 40, -this.sunDir.z * 80);
    this.scene.add(rim);
    this.sky = new Sky(env); this.scene.add(this.sky.group);

    this.track = new Track({
      envId: cfg.course.env, seed: cfg.course.seed + (this.endless ? Math.floor(Math.random() * 100000) : 0), length: cfg.course.length,
      curve: cfg.course.curve, density: cfg.course.density, endless: this.endless, coinMul: cfg.coinMul,
    });
    this.track.ensure(this.endless ? 900 : 600);
    this.world = new World(this.scene, this.track, this.q);
    this.sprays = new Sprays(Math.round(3400 * this.q.particles) + 80);
    this.scene.add(this.sprays.points);
    this.chunks = new SnowChunks(this.scene, Math.round(280 * Math.min(1, this.q.particles + 0.25))); // pooled fake-rigid snow chunks

    // racers + grid
    const humans = cfg.racers.filter((r) => r.human);
    const prefer = this.endless ? [1] : humans.length > 1 ? [0, 2] : [1];
    const used = new Set<number>(); let nextFree = 0;
    cfg.racers.forEach((rc) => {
      let g: number;
      if (rc.human) { g = prefer[rc.slot] ?? prefer[0]; if (used.has(g)) g = -1; } else g = -1;
      if (g < 0) { while (used.has(nextFree)) nextFree++; g = nextFree; }
      used.add(g);
      const sim = new SkierSim();
      const m = rc.mods;
      sim.topMul = (rc.top ?? 1) * (m?.top ?? 1);
      sim.gripMul = (rc.grip ?? 1) * (m?.grip ?? 1);
      sim.boostMul = rc.boost ?? 1;
      sim.steerMul = m?.steer ?? 1; sim.accelMul = m?.accel ?? 1;
      sim.boostRegenMul = m?.boostRegen ?? 1; sim.boostDrainMul = m?.boostDrain ?? 1;
      sim.airMul = m?.air ?? 1; sim.crashDur = 1.9 * (m?.crashDur ?? 1);
      const row = Math.floor(g / 3), col = g % 3;
      sim.place(this.endless ? 12 : 10 - row * 4.2, (col - 1) * 3.5 * (this.endless ? 0 : 1), this.track);
      const model = new SkierModel(rc.look, rc.build, rc.char); model.root.rotation.order = 'YXZ'; this.scene.add(model.root);
      const ai = rc.human ? null : new AIDriver(rc.personality!, rc.skill ?? 0.6, 1000 + g * 17 + cfg.course.seed);
      const trail = rc.human && this.q.trails ? new Trail(0x9db6d4) : null; if (trail) this.scene.add(trail.mesh);
      // soft contact blob: grounds the skier even when shadow maps are off/low
      const blob = new THREE.Mesh(new THREE.CircleGeometry(0.62, 20),
        new THREE.MeshBasicMaterial({ color: 0x1a2c4a, transparent: true, opacity: 0.22, depthWrite: false }));
      blob.rotation.x = -Math.PI / 2; blob.renderOrder = 2; this.scene.add(blob);
      this.racers.push({ cfg: rc, sim, ai, model, trail, place: 1, blob, sprayAcc: 0, pitch: 0, poseT: Math.random() * 10, finishClock: null, lastMistakes: 0, grid: g,
        lives: 3, cleanDist: 0, mult: 1, score: 0, lastDist: 0, nextLifeAt: 2000, dead: false, deadClock: 0 });
    });
    for (const r of this.racers) if (r.cfg.human) {
      const rig = new CamRig(); const wind = env.id === 'peak' ? 7 : 2;
      const snow = new Snowfall(Math.round(900 * this.q.snow * env.snow) + 60, wind);
      const streaks = new WindStreaks(Math.round(140 * this.q.particles) + 10);
      this.scene.add(snow.points, streaks.lines); this.locals.push({ r, rig, snow, wind, streaks });
    }
    this.locals.sort((a, b) => a.r.cfg.slot - b.r.cfg.slot);

    // First-person preference (own storage key: Settings/save schema is not
    // part of this workstream; camera-only, physics untouched).
    // Keys: C = player 1, Slash (/) = player 2 in versus.
    const fpShot = typeof location !== 'undefined' && new URLSearchParams(location.search).has('fp');
    let fpPref: boolean[] = [false, false];
    try { const raw = localStorage.getItem('mount-rush-fp'); if (raw) fpPref = JSON.parse(raw); } catch { /* private mode */ }
    for (const l of this.locals) {
      l.rig.fp = fpShot ? l.r.cfg.slot === 0 : !!fpPref[l.r.cfg.slot];
      if (fpShot && l.rig.fp) l.rig.blend = 1;
    }
    window.addEventListener('keydown', this.onCamKey);
    if (this.shot) (window as unknown as { __mrRace?: Race }).__mrRace = this; // screenshot scripts only
    this.toast(0, cfg.mode === 'versus' ? 'C / Slash — first-person camera' : 'Press C — first-person camera', 'info');

    if (this.shot) this.countT = -0.01;
    input.versus = cfg.mode === 'versus'; input.capture = true; input.reset();
    input.attach();
    this.resize();
    this.resizeObs = new ResizeObserver(() => this.resize()); this.resizeObs.observe(canvas);
    window.addEventListener('resize', this.onResize);
    // build initial chunks
    for (const l of this.locals) this.world.update(l.r.sim.s, l.r.sim.s, 99);
    for (const l of this.locals) { l.rig.update(l.r, this.track, 0.016, this.sens, 0); }
    this.syncVisuals(0.016, true);
    audio.init(); audio.playMusic('race', env.root, env.bpm);
  }

  private onCamKey = (e: KeyboardEvent) => {
    if (e.repeat || this.disposed) return;
    const slot = e.code === 'KeyC' ? 0 : e.code === 'Slash' ? 1 : -1;
    if (slot < 0) return;
    const l = this.locals.find((x) => x.r.cfg.slot === slot);
    if (!l) return;
    l.rig.fp = !l.rig.fp;
    const pref = [false, false];
    for (const x of this.locals) pref[x.r.cfg.slot] = x.rig.fp;
    try { localStorage.setItem('mount-rush-fp', JSON.stringify(pref)); } catch { /* private mode */ }
    this.toast(slot, l.rig.fp ? 'FIRST PERSON' : 'THIRD PERSON', 'info');
    this.emitHud(true);
  };
  private onResize = () => this.resize();
  resize() {
    const w = Math.max(2, this.canvas.clientWidth), h = Math.max(2, this.canvas.clientHeight);
    this.viewW = w; this.viewH = h;
    this.renderer.setSize(w, h, false);
  }
  applySettings(s: Settings) {
    this.sens = s.camSens; audio.setVolumes(s.sfx, s.music);
  }

  start() {
    this.last = performance.now();
    // Warm shader compilation during the countdown overlay instead of
    // hitching on the first rendered frame.
    const cam = this.locals[0]?.rig.cam;
    if (cam) this.renderer.compileAsync?.(this.scene, cam).catch(() => { /* first frame compiles */ });
    const loop = (now: number) => {
      if (this.disposed) return;
      this.raf = requestAnimationFrame(loop);
      try { this.frame(now); } catch (e) { console.error(e); }
    };
    this.raf = requestAnimationFrame(loop);
  }
  setPaused(p: boolean) {
    this.paused = p;
    if (p) audio.silenceLoops();
    this.last = performance.now();
    this.emitHud(true);
  }

  private toast(slot: number, text: string, kind = 'info') {
    this.toasts.push({ id: this.toastId++, slot, text, kind, t: this.time });
    if (this.toasts.length > 8) this.toasts.shift();
  }

  // ---------------- frame ----------------
  private frame(now: number) {
    let dt = (now - this.last) / 1000; this.last = now;
    dt = clamp(dt, 0, this.shot ? 0.25 : 0.05); this.frameDt = dt;
    this.time += this.paused ? 0 : dt;
    // fps + dynamic resolution
    if (dt > 0) { this.fpsAcc += dt; this.fpsN++; }
    if (this.fpsAcc > 1) { this.fps = this.fpsN / this.fpsAcc; this.fpsAcc = 0; this.fpsN = 0;
      // Dynamic resolution with hysteresis (fixes random blurry quality):
      // 1s fps windows; step DOWN only after 3 consecutive windows <30fps,
      // step UP after 2 windows >55fps (faster recovery), 0.05 steps,
      // cooldown after every change, quality floor, warmup grace for
      // shader compile / countdown. 30-55fps band = no change, no oscillation.
      if (!this.paused) {
        if (this.dynWarmup > 0) this.dynWarmup--;
        else if (this.dynCooldown > 0) this.dynCooldown--;
        else if (this.fps < 30) {
          this.dynHigh = 0;
          if (++this.dynLow >= 3 && this.dynScale > this.dynFloor) {
            this.dynScale = Math.max(this.dynFloor, +(this.dynScale - 0.05).toFixed(2));
            this.renderer.setPixelRatio(this.baseRatio * this.dynScale);
            this.dynLow = 0; this.dynCooldown = 4;
          }
        } else if (this.fps > 55) {
          this.dynLow = 0;
          if (++this.dynHigh >= 2 && this.dynScale < 1) {
            this.dynScale = Math.min(1, +(this.dynScale + 0.05).toFixed(2));
            this.renderer.setPixelRatio(this.baseRatio * this.dynScale);
            this.dynHigh = 0; this.dynCooldown = 2;
          }
        } else { this.dynLow = 0; this.dynHigh = 0; }
      } }
    if (!this.paused) {
      this.advance(dt);
      this.syncVisuals(dt, false);
    }
    this.render();
    this.hudT -= dt;
    if (this.hudT <= 0) { this.hudT = 0.06; this.emitHud(false); }
  }

  private advance(dt: number) {
    const T = this.track;
    // countdown
    if (this.phase === 'countdown') {
      this.countT += dt;
      const shown = clamp(Math.ceil(-this.countT), 0, 3);
      if (this.countT < 0 && shown !== this.lastCount) { this.lastCount = shown; if (shown > 0) audio.play('beep'); }
      if (this.countT >= 0) {
        this.phase = 'racing'; this.goT = 0; audio.play('go');
        for (const r of this.racers) r.sim.begin();
      }
    } else this.goT += dt;
    if (this.phase !== 'countdown' && !this.ended) this.raceTime += dt;

    // inputs
    const inputs = new Map<Racer, Input>();
    const sims = this.racers.map((r) => r.sim);
    const stepDt = 1 / 90;
    this.acc += dt;
    let steps = 0, first = true;
    const humanInputs = new Map<Racer, Input>();
    for (const r of this.racers) if (r.cfg.human) humanInputs.set(r, input.read(r.cfg.slot));
    while (this.acc >= stepDt && steps < (this.shot ? 48 : 8)) {
      this.acc -= stepDt; steps++;
      for (const r of this.racers) {
        let inp: Input;
        if (r.cfg.human && this.shot) inp = { steer: clamp(-r.sim.d * 0.07 - r.sim.phi * 1.1, -1, 1), jump: false, boost: r.sim.v > 18, brake: false };
        else if (r.cfg.human) { const h = humanInputs.get(r)!; inp = { ...h, jump: h.jump && first }; if (this.endless && r.dead) inp = { steer: 0, jump: false, boost: false, brake: true }; }
        else inp = r.ai!.control(r.sim, T, sims, stepDt);
        inputs.set(r, inp);
        r.sim.update(stepDt, inp, T, r.cfg.human);
        if (r.sim.events.length) this.handleEvents(r);
        if (r.sim.v > this.maxSpeed && r.cfg.human) this.maxSpeed = r.sim.v;
      }
      first = false;
      this.collideRacers(stepDt);
      if (this.endless) this.endlessStep(stepDt);
    }
    if (steps >= (this.shot ? 48 : 8)) this.acc = 0;
    this.updateRanks();
    this.checkEnd(dt);
  }

  private collideRacers(dt: number) {
    const rs = this.racers;
    for (let i = 0; i < rs.length; i++) for (let j = i + 1; j < rs.length; j++) {
      const a = rs[i].sim, b = rs[j].sim;
      if (a.state === 'grid' || b.state === 'grid') continue;
      const ds = a.s - b.s, dd = a.d - b.d;
      if (Math.abs(ds) < 1.7 && Math.abs(dd) < 1.0) {
        const push = (1.0 - Math.abs(dd)) * 0.5 + 0.02;
        const sg = dd >= 0 ? 1 : -1;
        const hwA = this.track.query(a.s).hw - 0.4;
        a.d = clamp(a.d + sg * push, -hwA, hwA); b.d = clamp(b.d - sg * push, -hwA, hwA);
        const rear = ds < 0 ? a : b; rear.v *= 1 - 0.8 * dt;
      }
    }
  }

  private endlessStep(dt: number) {
    const r = this.racers[0], s = r.sim;
    if (r.dead) return;
    const dd = s.dist - r.lastDist; r.lastDist = s.dist;
    if (s.mistakes > r.lastMistakes) { r.lastMistakes = s.mistakes; r.cleanDist = 0; r.mult = 1; }
    else if (s.state === 'racing') { r.cleanDist += dd; r.mult = Math.min(8, 1 + Math.floor(r.cleanDist / 400)); }
    r.score += dd * r.mult * (s.boosting ? 1.5 : 1);
    // difficulty ramps speed
    s.topMul = (r.cfg.top ?? 1) * (1 + 0.14 * Math.min(1, s.s / 9000));
    if (s.s > r.nextLifeAt && r.lives < 3) { r.lives++; this.toast(0, '+1 LIFE', 'good'); audio.play('levelup'); }
    if (s.s > r.nextLifeAt) r.nextLifeAt = s.s + 2000;
    void dt;
  }

  private handleEvents(r: Racer) {
    const sim = r.sim, human = r.cfg.human, slot = r.cfg.slot;
    const pos = new THREE.Vector3();
    const q = this.track.query(sim.s);
    pos.set(q.x - q.tz * sim.d, sim.y, q.z + q.tx * sim.d);
    for (const e of sim.events) {
      const heavy = human;
      switch (e.t) {
        case 'jump': if (heavy) audio.play(e.v === 2 ? 'boostjump' : 'jump'); this.burst(pos, e.v === 2 ? 20 : 8, e.v === 2 ? 6 : 3, e.v === 2 ? 0.6 : 0.4, e.v === 2 ? [0.55, 0.9, 1] : [1, 1, 1]); if (e.v === 2 && human) this.locals.forEach((l) => { if (l.r === r) { l.rig.shake = Math.max(l.rig.shake, 0.4); l.rig.fovPunch = 1; } }); break;
        case 'land': if (heavy) audio.play('land', e.v); this.burst(pos, Math.min(30, 6 + e.v * 1.5), 5, 0.5, [1, 1, 1]); this.chunks.spawn(pos.x, pos.y + 0.15, pos.z, 0, 2.2, 0, Math.min(16, 4 + e.v), 4.5); if (human) this.locals.forEach((l) => { if (l.r === r) l.rig.shake = Math.max(l.rig.shake, clamp(e.v / 14, 0, 0.7)); }); break;
        case 'hardland': if (heavy) { audio.play('hardland'); this.toast(slot, 'HARD LANDING', 'bad'); } this.burst(pos, 40, 8, 0.6, [1, 1, 1]); this.chunks.spawn(pos.x, pos.y + 0.2, pos.z, 0, 3.4, 0, 22, 6); this.locals.forEach((l) => { if (l.r === r) l.rig.shake = 1; }); break;
        case 'perfect': if (human) { this.toast(slot, 'PERFECT LANDING +BOOST', 'good'); } break;
        case 'trick': if (human) { audio.play('trick'); this.toast(slot, `TRICK x${e.v}  +BOOST`, 'good'); this.burst(pos, 30, 7, 0.5, [1, 0.9, 0.3]); } break;
        case 'crash': if (human) { audio.play('crash'); this.toast(slot, 'CRASH!', 'bad'); this.locals.forEach((l) => { if (l.r === r) l.rig.shake = 1.4; }); if (this.endless) this.endlessCrash(r); } else if (this.nearHuman(r, 60)) audio.play('hit', 0.5); this.burst(pos, 50, 9, 0.7, [1, 1, 1]); this.chunks.spawn(pos.x, pos.y + 0.3, pos.z, 0, 4.2, 0, 30, 7.5); break;
        case 'hit': if (human) { audio.play('hit'); this.toast(slot, 'OUCH!', 'bad'); this.locals.forEach((l) => { if (l.r === r) l.rig.shake = Math.max(l.rig.shake, 0.6); }); } this.burst(pos, 24, 6, 0.5, [1, 1, 1]); break;
        case 'bump': if (human) audio.play('bump'); this.burst(pos, 10, 4, 0.4, [1, 1, 1]); break;
        case 'bush': if (human) audio.play('bush'); this.burst(pos, 14, 4, 0.5, [0.9, 1, 0.95]); break;
        case 'barrier': if (human) { audio.play('barrier'); this.toast(slot, 'BARRIER HIT', 'bad'); } this.burst(pos, 20, 6, 0.5, [1, 0.6, 0.3]); break;
        case 'coin': if (human) { audio.play('coin'); const c = this.track.coins[e.v]; if (c) this.world.takeCoin(c); this.burst(pos, 4, 3, 0.25, [1, 0.85, 0.2]); } break;
        case 'pad': if (human) { audio.play('pad'); this.toast(slot, 'BOOST PAD!', 'good'); } this.burst(pos, 26, 8, 0.4, [0.4, 0.9, 1]); break;
        case 'boostOn': if (human) audio.play('boost'); this.burst(pos, 26, 7, 0.5, [0.55, 0.9, 1]); if (human) this.locals.forEach((l) => { if (l.r === r) { l.rig.shake = Math.max(l.rig.shake, 0.35); l.rig.fovPunch = 1; } }); break;
        case 'recover': if (human) audio.play('recover'); break;
        case 'finish':
          r.finishClock = 0;
          if (human) { audio.play('finish'); this.toast(slot, 'FINISH!', 'good'); this.confetti(pos); }
          break;
      }
    }
  }
  private nearHuman(r: Racer, dist: number) { return this.locals.some((l) => Math.abs(l.r.sim.s - r.sim.s) < dist); }

  private endlessCrash(r: Racer) {
    r.lives--;
    if (r.lives <= 0) { r.dead = true; r.deadClock = 0; }
  }

  private updateRanks() {
    const rs = [...this.racers];
    const key = (r: Racer) => (r.sim.state === 'finished' ? 1e7 - (r.sim.finishTime ?? 0) : r.sim.s);
    rs.sort((a, b) => key(b) - key(a));
    rs.forEach((r, i) => (r.place = i + 1));
  }

  private checkEnd(dt: number) {
    if (this.ended) return;
    for (const r of this.racers) if (r.finishClock !== null) r.finishClock += dt;
    const humans = this.racers.filter((r) => r.cfg.human);
    if (this.endless) {
      const r = humans[0];
      if (r.dead) { r.deadClock += dt; if (r.deadClock > 2.2) this.finishRace(); }
      return;
    }
    const done = humans.filter((r) => r.sim.state === 'finished');
    if (this.cfg.mode === 'versus') {
      if (done.length === humans.length) { if (done.every((r) => (r.finishClock ?? 0) > 2.4)) this.finishRace(); this.versusTimeout = null; }
      else if (done.length > 0) {
        const first = Math.max(...done.map((r) => r.finishClock ?? 0));
        this.versusTimeout = Math.max(0, 25 - first);
        if (first > 25) this.finishRace();
      }
    } else {
      if (done.length === humans.length && done.every((r) => (r.finishClock ?? 0) > 2.6)) this.finishRace();
    }
    if (this.raceTime > 420) this.finishRace();
    if (done.length > 0 && this.phase === 'racing') this.phase = 'finished';
  }

  private finishRace() {
    if (this.ended) return;
    this.ended = true; this.phase = 'finished';
    audio.silenceLoops();
    const humans = this.racers.filter((r) => r.cfg.human);
    const total = this.racers.length;
    const ordered = [...this.racers].sort((a, b) => {
      const fa = a.sim.state === 'finished', fb = b.sim.state === 'finished';
      if (fa && fb) return (a.sim.finishTime ?? 0) - (b.sim.finishTime ?? 0);
      if (fa) return -1; if (fb) return 1;
      return b.sim.s - a.sim.s;
    });
    ordered.forEach((r, i) => (r.place = i + 1));
    const players: PlayerOutcome[] = humans.map((r) => ({
      slot: r.cfg.slot, position: r.place, total, time: r.sim.finishTime, finished: this.endless ? true : r.sim.state === 'finished',
      coins: r.sim.coins, crashes: r.sim.crashes, mistakes: r.sim.mistakes, topSpeed: r.sim.topSpeed, distance: r.sim.dist, jumps: r.sim.jumps,
    }));
    const res: RaceResult = {
      mode: this.cfg.mode, courseId: this.cfg.course.id, eventId: this.cfg.eventId, players, duration: this.raceTime,
      standings: ordered.map((r) => ({ name: r.cfg.name, time: r.sim.finishTime, human: r.cfg.human, slot: r.cfg.slot, color: r.cfg.color, position: r.place })),
    };
    if (this.cfg.mode === 'versus') {
      const fin = humans.filter((r) => r.sim.state === 'finished').sort((a, b) => (a.sim.finishTime ?? 0) - (b.sim.finishTime ?? 0));
      res.winnerSlot = fin.length ? fin[0].cfg.slot : (humans.sort((a, b) => b.sim.s - a.sim.s)[0]?.cfg.slot ?? 0);
    }
    if (this.endless) {
      const r = humans[0];
      res.endless = { distance: r.sim.s - 12, score: Math.round(r.score + r.sim.coins * 10), coins: r.sim.coins, maxSpeed: r.sim.topSpeed };
      res.players[0].distance = r.sim.s - 12;
    }
    const best = humans.find((r) => r.place === Math.min(...humans.map((h) => h.place)))!;
    const winSound = this.endless ? true : this.cfg.mode === 'versus' ? true : best.place <= 3;
    audio.play(winSound ? 'win' : 'lose');
    this.emitHud(true);
    this.cb.onEnd(res);
  }

  // ---------------- visuals ----------------
  private syncVisuals(dt: number, snap: boolean) {
    const T = this.track;
    let minS = Infinity, maxS = -Infinity;
    for (const l of this.locals) { minS = Math.min(minS, l.r.sim.s); maxS = Math.max(maxS, l.r.sim.s); }
    this.world.update(minS, maxS, snap ? 99 : 2);
    this.world.animateCoins(this.time, minS);
    const sprayPx = this.viewH / (2 * Math.tan((64 * Math.PI) / 360));
    for (const r of this.racers) {
      const sim = r.sim, q = T.query(sim.s);
      const near = this.locals.some((l) => Math.abs(l.r.sim.s - sim.s) < 110);
      r.model.root.visible = near;
      if (!near) continue;
      const px = q.x - q.tz * sim.d, pz = q.z + q.tx * sim.d;
      const th = q.th + sim.phi * 0.9 + sim.psi * 0.1;
      // pitch from ground gradient / flight path
      const g = (T.groundH(sim.s + 1.4, sim.d) - T.groundH(sim.s - 1.4, sim.d)) / 2.8;
      const tp = sim.grounded ? -Math.atan(g) : -Math.atan2(sim.vy, Math.max(sim.v, 5)) * 0.8;
      r.pitch = damp(r.pitch, tp, sim.grounded ? 14 : 5, dt);
      r.model.root.position.set(px, sim.y, pz);
      { const gy = T.groundH(sim.s, sim.d); const air = Math.max(0, sim.y - gy);
        r.blob.visible = near; r.blob.position.set(px, gy + 0.04, pz);
        const bs = 1 + Math.min(air, 6) * 0.14; r.blob.scale.set(bs, bs * 1.35, 1);
        (r.blob.material as THREE.MeshBasicMaterial).opacity = 0.22 * Math.max(0.25, 1 - air / 9); }
      r.model.root.rotation.set(r.pitch, -th, 0);
      r.poseT += dt;
      let mode: PoseMode = 'ski';
      const fin = sim.state === 'finished';
      if (sim.state === 'grid') mode = 'idle';
      else if (sim.crashT > 0) mode = 'crash';
      else if (fin && sim.v < 5) mode = r.place <= 3 ? 'victory' : 'lose';
      else if (!sim.grounded) mode = sim.airTime < 0.18 ? 'jump' : 'air';
      else if (sim.landT > 0.28) mode = 'land';
      else if (sim.invuln > 1.6 && sim.v < 16) mode = 'recover';
      else if (sim.boosting || sim.padT > 0) mode = 'boost';
      else if (Math.abs(sim.steerSm) > 0.68 && sim.v > 14) mode = 'deep';
      else if (Math.abs(sim.steerSm) > 0.28 && sim.v > 8) mode = 'carve';
      r.model.update({ mode, lean: sim.steerSm, speed01: clamp(sim.v / 45, 0, 1.2), crashP: sim.crashT > 0 ? 1 - sim.crashT / sim.crashDur : 1, t: r.poseT, squash: (sim.landT > 0 ? sim.landT / 0.45 : 0) * (sim.lastJumpBoost ? 1.4 : 1), spin: sim.spin, boosted: !sim.grounded && sim.lastJumpBoost, airTime: sim.airTime }, dt);
      // invulnerability blink
      r.model.root.visible = near && !(sim.invuln > 0 && sim.crashT <= 0 && Math.floor(this.time * 14) % 2 === 0 && sim.invuln < 1.8);
      if (r.trail) { const c = Math.cos(th), s2 = Math.sin(th); r.trail.setBoost(sim.boosting || sim.padT > 0); r.trail.add(px, sim.y, pz, c, s2, sim.grounded && sim.state !== 'grid'); }
      if (!this.paused && sim.state !== 'grid') this.emitSpray(r, dt, px, pz, th);
    }
    this.sprays.update(this.paused ? 0 : dt, sprayPx);
    if (!this.paused) this.chunks.update(dt);
    // local cams + audio
    for (const l of this.locals) l.rig.update(l.r, T, dt, this.sens, this.time);
    const p0 = this.locals[0];
    if (p0 && !this.paused) {
      const s = p0.r.sim;
      audio.updateSki(s.v / 42, s.grounded && s.crashT <= 0, (s.surface & 1) !== 0, s.boosting, s.state !== 'grid' && !this.ended, Math.abs(Math.sin(s.phi)));
    }
  }

  private emitSpray(r: Racer, dt: number, px: number, pz: number, th: number) {
    const sim = r.sim; if (!sim.grounded || sim.v < 5 || sim.crashT > 0) return;
    const near = this.locals.some((l) => Math.abs(l.r.sim.s - sim.s) < 60);
    if (!near) return;
    const slide = Math.abs(Math.sin(sim.phi)) * sim.v;
    // reference plume: dense, large, soft — rate/size scale with speed+carve+boost
    const rate = (sim.v * 3.4 + slide * 8.5 + (sim.boosting ? 170 : 0)) * this.q.particles * (r.cfg.human ? 1 : 0.45);
    r.sprayAcc += rate * dt;
    const fx = Math.sin(th), fz = -Math.cos(th), rx = Math.cos(th), rz = Math.sin(th);
    const ice = (sim.surface & 1) !== 0, boost = sim.boosting || sim.padT > 0;
    let n = 0;
    while (r.sprayAcc >= 1 && n < 24) {
      r.sprayAcc -= 1; n++;
      const side = Math.random() < 0.5 ? -1 : 1, sl = Math.sign(Math.sin(sim.phi)) || side;
      const warm = 0.98 + Math.random() * 0.02;
      // ~40% dense blue-shadow grains: white mist alone vanishes against white
      // snow in stills; target spray reads via shaded crystalline chunks.
      const grain = Math.random() < 0.55;
      const col: [number, number, number] = grain ? [0.58 + Math.random() * 0.14, 0.71 + Math.random() * 0.12, 0.96] : boost ? [0.9, 0.96, 1] : ice ? [0.88, 0.96, 1] : [warm, warm * 0.98, 0.95];
      this.sprays.emit(
        px - fx * (0.4 + Math.random() * 0.8) + rx * 0.35 * side, sim.y + 0.08 + Math.random() * 0.3, pz - fz * (0.4 + Math.random() * 0.8) + rz * 0.35 * side,
        fx * sim.v * (0.6 + Math.random() * 0.22) + rx * ((Math.random() - 0.5) * 4.6 - sl * slide * 0.55), 0.7 + Math.random() * 2.4 + slide * 0.2, fz * sim.v * (0.6 + Math.random() * 0.22) + rz * ((Math.random() - 0.5) * 4.6 - sl * slide * 0.55),
        grain ? 0.16 + Math.random() * 0.22 : 0.36 + Math.random() * 0.5, grain ? 0.7 + Math.random() * 0.7 : 0.9 + Math.random() * 0.9, col[0], col[1], col[2]);
    }
    r.sprayAcc = Math.min(r.sprayAcc, 10);
    if (slide > 4 && Math.random() < dt * (slide > 7 ? 46 : 22) * this.q.particles) this.chunks.spawn(px - fx * 0.6, sim.y + 0.12, pz - fz * 0.6, fx * sim.v * 0.58 - rx * Math.sign(Math.sin(sim.phi)) * slide * 0.35, 2.6, fz * sim.v * 0.58 - rz * Math.sign(Math.sin(sim.phi)) * slide * 0.35, slide > 7 ? 3 : 2, 2.8);
  }

  private burst(p: THREE.Vector3, n: number, speed: number, size: number, c: [number, number, number]) {
    if (!this.nearAny(p)) return;
    const k = Math.round(n * this.q.particles);
    for (let i = 0; i < k; i++) {
      const a = Math.random() * 6.283, u = Math.random();
      this.sprays.emit(p.x, p.y + 0.2, p.z, Math.cos(a) * speed * u, 1 + Math.random() * speed * 0.8, Math.sin(a) * speed * u, size * (0.8 + Math.random() * 0.8), 0.6 + Math.random() * 0.6, c[0], c[1], c[2]);
    }
  }
  private nearAny(p: THREE.Vector3) { return this.locals.some((l) => l.rig.cam.position.distanceToSquared(p) < 150 * 150); }
  private confetti(p: THREE.Vector3) {
    const cols: [number, number, number][] = [[1, 0.3, 0.3], [0.3, 0.6, 1], [1, 0.85, 0.2], [0.4, 1, 0.5], [1, 0.5, 0.9]];
    for (let i = 0; i < 140 * Math.min(1, this.q.particles + 0.2); i++) {
      const a = Math.random() * 6.283, c = cols[i % cols.length];
      this.sprays.emit(p.x, p.y + 1, p.z, Math.cos(a) * 6 * Math.random(), 5 + Math.random() * 9, Math.sin(a) * 6 * Math.random(), 0.45, 1.6 + Math.random(), c[0], c[1], c[2]);
    }
  }

  private render() {
    if (++this.frameN % 2 === 0) this.renderer.shadowMap.needsUpdate = true;
    const r = this.renderer, n = this.locals.length, W = this.viewW, H = this.viewH;
    const pr = r.getPixelRatio();
    r.setScissorTest(n > 1);
    const horizontal = W >= H;
    this.locals.forEach((l, i) => {
      let x = 0, y = 0, w = W, h = H;
      if (n > 1) { if (horizontal) { w = W / 2; x = i * w; } else { h = H / 2; y = (1 - i) * h; } }
      r.setViewport(x, y, w, h); if (n > 1) r.setScissor(x, y, w, h);
      l.rig.cam.aspect = w / h; l.rig.cam.updateProjectionMatrix();
      const sim = l.r.sim, cp = l.rig.cam.position;
      const q = this.track.query(sim.s);
      const ppx = q.x - q.tz * sim.d, ppz = q.z + q.tx * sim.d;
      this.sun.target.position.set(ppx, sim.y, ppz);
      this.sun.position.set(ppx + this.sunDir.x * 120, sim.y + this.sunDir.y * 120, ppz + this.sunDir.z * 120);
      this.sun.target.updateMatrixWorld();
      this.sky.follow(l.rig.cam);
      l.snow.setCamera(l.rig.cam, this.time, h * pr);
      // snowfall streaks with speed: base wind up to ~2.5x at top speed, +0.5x on boost
      l.snow.setWind(l.wind * (1 + clamp(sim.v / 45, 0, 1.5) + (sim.boosting || sim.padT > 0 ? 0.5 : 0)));
      l.rig.cam.getWorldDirection(this.fwdTmp);
      l.streaks.update(this.paused ? 0 : this.frameDt, l.rig.cam.position, this.fwdTmp, clamp(sim.v / 45, 0, 1.3), sim.boosting || sim.padT > 0);
      void cp;
      r.render(this.scene, l.rig.cam);
    });
  }

  // ---------------- HUD ----------------
  emitHud(force: boolean) {
    void force;
    const total = this.racers.length, len = this.track.length;
    const players: PlayerHud[] = this.locals.map(({ r }) => {
      const s = r.sim;
      return {
        slot: r.cfg.slot, name: r.cfg.name, speed: Math.round(s.v * 3.6), speed01: clamp(s.v / 50, 0, 1.2), boost: s.boost, position: r.place, total,
        coins: s.coins, progress: this.endless ? 0 : clamp(s.s / len, 0, 1), distance: Math.max(0, s.s - (this.endless ? 12 : 0)), crashes: s.crashes,
        finished: s.state === 'finished', time: s.state === 'finished' ? (s.finishTime ?? s.time) : s.time, lives: r.lives, multiplier: r.mult,
        score: Math.round(r.score + s.coins * 10), boosting: s.boosting || s.padT > 0, airborne: !s.grounded, crashed: s.crashT > 0, finalPos: r.place,
      };
    });
    const racers = this.racers.map((r) => ({ name: r.cfg.name, color: r.cfg.color, progress: this.endless ? 0 : clamp(r.sim.s / len, 0, 1), human: r.cfg.human, slot: r.cfg.slot, position: r.place }));
    const toasts = this.toasts.filter((t) => this.time - t.t < 1.8).map(({ id, slot, text, kind }) => ({ id, slot, text, kind }));
    const hud: HudState = {
      phase: this.phase, countdown: clamp(Math.ceil(-this.countT), 0, 3), go: this.phase !== 'countdown' && this.goT < 0.9, time: this.raceTime,
      players, racers, toasts, fps: Math.round(this.fps), paused: this.paused, length: len, mode: this.cfg.mode, timeout: this.versusTimeout,
      envName: ENVS[this.cfg.course.env].name, courseName: this.cfg.course.name, best: 0,
    };
    this.cb.onHud(hud);
  }

  dispose() {
    this.disposed = true; cancelAnimationFrame(this.raf);
    this.resizeObs?.disconnect(); window.removeEventListener('resize', this.onResize); window.removeEventListener('keydown', this.onCamKey);
    input.capture = false; input.reset();
    audio.silenceLoops();
    for (const r of this.racers) { r.model.dispose(); r.trail?.dispose(); r.blob.geometry.dispose(); (r.blob.material as THREE.Material).dispose(); }
    for (const l of this.locals) { l.snow.dispose(); l.streaks.dispose(); }
    this.sprays.dispose(); this.chunks.dispose(); this.world.dispose(); this.sky.dispose();
    this.renderer.dispose(); this.renderer.forceContextLoss();
  }
}
