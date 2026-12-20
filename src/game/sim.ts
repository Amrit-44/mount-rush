// Skier physics + AI controller. Pure logic, no rendering. Works in track space (s, d).
import { Track } from './track';
import { clamp, damp, lerp, mulberry32 } from './util';

export interface Input { steer: number; jump: boolean; boost: boolean; brake: boolean }
export type EvType = 'jump' | 'land' | 'hardland' | 'perfect' | 'crash' | 'hit' | 'bump' | 'barrier' | 'coin' | 'pad' | 'trick' | 'bush' | 'finish' | 'boostOn' | 'recover';
export interface SimEvent { t: EvType; v: number }

export const G = 21;
const TWO_PI = Math.PI * 2;

export class SkierSim {
  s = 0; d = 0; y = 0; vy = 0; v = 0; phi = 0; psi = 0; steerSm = 0;
  grounded = true; coyote = 0; jumpBuf = 0; airTime = 0; spin = 0; spinV = 0;
  boost = 60; padT = 0; crashT = 0; invuln = 0; hitCd = 0; barrierCd = 0; startT = 0;
  state: 'grid' | 'racing' | 'finished' = 'grid';
  time = 0; finishTime: number | null = null;
  coins = 0; crashes = 0; mistakes = 0; topSpeed = 0; dist = 0; jumps = 0;
  boosting = false; bushT = 0; surface = 0; // bit flags: 1 ice, 2 deep
  gY = 0; landT = 0; lastPad: unknown = null; lastLanding = 0; lastJumpBoost = false;
  events: SimEvent[] = [];
  topMul = 1; gripMul = 1; boostMul = 1;
  steerMul = 1; accelMul = 1; boostRegenMul = 1; boostDrainMul = 1; airMul = 1;
  crashDur = 1.9;

  place(s: number, d: number, T: Track) {
    this.s = s; this.d = d; this.y = T.groundH(s, d); this.gY = this.y; this.vy = 0; this.v = 0;
    this.phi = 0; this.psi = 0; this.state = 'grid'; this.grounded = true;
  }
  begin() { this.state = 'racing'; this.v = 3.5; this.startT = 2.8; }
  private ev(t: EvType, v = 0) { this.events.push({ t, v }); }

  lastCause = '';
  private crash(T: Track, power = 1, cause = '') {
    this.lastCause = cause;
    this.crashT = this.crashDur; this.crashes++; this.mistakes++;
    this.v *= 0.35 * (power > 1 ? 0.7 : 1);
    this.vy = Math.max(this.vy, 4.5); this.grounded = false; this.airTime = 0;
    this.boosting = false; this.padT = 0;
    this.ev('crash', this.v);
    void T;
  }

  update(dt: number, inp: Input, T: Track, human: boolean) {
    this.events.length = 0;
    if (this.state === 'grid') { this.y = T.groundH(this.s, this.d); this.gY = this.y; return; }
    T.ensure(this.s + 600);
    this.time += this.state === 'racing' ? dt : 0;
    let { steer, jump, boost, brake } = inp;
    const finished = this.state === 'finished';
    if (finished) { steer = clamp(-this.d * 0.1 - this.phi * 1.0, -1, 1); brake = true; boost = false; jump = false; }
    if (this.crashT > 0) { steer = 0; boost = false; brake = false; jump = false; }
    if (this.invuln > 0) this.invuln -= dt;
    if (this.hitCd > 0) this.hitCd -= dt;
    if (this.barrierCd > 0) this.barrierCd -= dt;
    if (this.landT > 0) this.landT -= dt;
    this.startT = Math.max(0, this.startT - dt);

    const q = T.query(this.s);
    const hw = q.hw, kap = q.k, slope = q.slope;
    const zf = T.zoneFlags(this.s, this.d);
    this.surface = zf;
    const ice = (zf & 1) !== 0, deep = (zf & 2) !== 0;

    // --- steering ---
    const sRate = Math.abs(steer) > Math.abs(this.steerSm) && steer * this.steerSm >= 0 ? 7.5 : 12;
    this.steerSm += clamp(steer - this.steerSm, -sRate * this.steerMul * dt, sRate * this.steerMul * dt);
    const v = this.v;
    const maxAng = lerp(0.62, 0.34, clamp((v - 8) / 38, 0, 1)) * (brake ? 1.18 : 1);
    if (this.grounded) {
      const grip = 4.3 * this.gripMul * (ice ? 0.3 : 1) * (deep ? 0.75 : 1) * (brake ? 1.15 : 1);
      this.psi = this.steerSm * maxAng;
      this.phi += (grip * (this.psi - this.phi) - v * kap) * dt;
      this.spin *= Math.exp(-6 * dt); this.spinV = 0;
    } else {
      this.psi = this.steerSm * 0.32;
      this.phi += (1.3 * this.airMul * (this.psi - this.phi) - v * kap) * dt;
      const target = Math.abs(this.steerSm) > 0.6 ? this.steerSm * 7.2 * this.airMul : 0;
      this.spinV += clamp(target - this.spinV, -30 * dt, 30 * dt);
      this.spin += this.spinV * dt;
    }
    this.phi = clamp(this.phi, -1.25, 1.25);

    // --- boost ---
    const wantBoost = boost && this.boost > 0.5 && this.crashT <= 0;
    if (wantBoost && !this.boosting) this.ev('boostOn');
    this.boosting = wantBoost;
    if (this.boosting && this.padT <= 0) this.boost = Math.max(0, this.boost - 26 * this.boostDrainMul * dt);
    else if (!this.boosting && this.grounded) this.boost = Math.min(100, this.boost + 2.5 * this.boostRegenMul * dt);
    this.padT = Math.max(0, this.padT - dt);

    // --- longitudinal ---
    let a = (2.4 + 22 * slope) * this.accelMul;
    if (this.boosting) a += 11 * this.boostMul;
    if (this.padT > 0) a += 12;
    if (this.startT > 0) a += 4.5;
    const k = 0.0062 * (ice ? 0.78 : 1) * (deep ? 2.7 : 1) / (this.topMul * this.topMul);
    const sinP = Math.sin(this.phi);
    if (this.grounded) {
      this.v += (a - k * v * v - 0.25) * dt;
      this.v *= 1 - 0.85 * sinP * sinP * dt;
      if (brake) this.v -= 21 * dt;
      if (deep) this.v -= 2.5 * dt;
    } else {
      this.v -= 0.5 * k * v * v * dt;
      if (this.boosting) this.v += 5 * dt;
    }
    if (this.crashT > 0) this.v *= Math.exp(-1.6 * dt);
    if (finished) this.v -= 12 * dt;
    if (this.bushT > 0) { this.v *= Math.exp(-3.2 * dt); this.bushT -= dt; }
    this.v = Math.max(0, this.v);
    if (this.v > this.topSpeed) this.topSpeed = this.v;

    // --- move ---
    const oldS = this.s, oldD = this.d;
    this.s += this.v * Math.cos(this.phi) * dt;
    this.d += this.v * Math.sin(this.phi) * dt;
    this.dist += this.v * dt;
    const maxS = T.maxS - 4;
    if (this.s > maxS) { this.s = maxS; this.v = 0; }

    // --- barrier ---
    const lim = hw - 0.3;
    if (Math.abs(this.d) > lim) {
      const sg = this.d > 0 ? 1 : -1;
      this.d = sg * lim;
      const lat = this.v * Math.sin(this.phi) * sg;
      if (lat > 0) {
        if (lat > 15 && this.crashT <= 0 && this.invuln <= 0) { this.crash(T, 1, 'barrier'); this.ev('barrier', lat); }
        else if (lat > 7) {
          if (this.barrierCd <= 0) { this.mistakes += 1; this.barrierCd = 1; this.ev('barrier', lat); }
          this.v *= 1 - 0.12 * Math.min(1, lat / 12);
          this.phi = -sg * Math.abs(this.phi) * 0.35;
        } else {
          this.v *= 1 - 0.5 * dt;
          this.phi = Math.abs(this.phi) * 0.3 * -sg;
        }
      }
    }

    // --- vertical ---
    let gNew = T.groundH(this.s, this.d);
    if (this.grounded && gNew - this.y > 0.55) {
      // ran into the side of a ramp
      this.s = oldS + (this.s - oldS) * 0.5; this.d = oldD; this.phi *= -0.3; this.v *= 0.92;
      gNew = T.groundH(this.s, this.d);
      this.ev('bump', 0.5);
    }
    const gV = (gNew - this.gY) / dt;
    if (jump) this.jumpBuf = 0.14; else this.jumpBuf -= dt;
    this.coyote = this.grounded ? 0.1 : this.coyote - dt;
    if (this.crashT <= 0 && this.jumpBuf > 0 && (this.grounded || this.coyote > 0)) {
      this.vy = clamp(this.grounded ? gV : this.vy, -9, 14) + 8.2 + (this.boosting ? 3.0 : 0); // Amrit tuning 2026-12-12: boosted jump +4.5 -> +3.0, normal unchanged
      this.grounded = false; this.jumpBuf = 0; this.coyote = 0; this.airTime = 0; this.spin = 0; this.spinV = 0;
      this.lastJumpBoost = this.boosting;
      this.jumps++; this.ev('jump', this.boosting ? 2 : 1);
    } else if (this.grounded) {
      if (gV - this.vy < -(G * dt + 0.3) && gNew < this.y - 0.001) { this.grounded = false; this.airTime = 0; this.spin = 0; this.spinV = 0; }
      else { this.y = gNew; this.vy = clamp(gV, -35, 14); }
    }
    if (!this.grounded) {
      this.vy -= G * dt; this.y += this.vy * dt; this.airTime += dt;
      if (this.y <= gNew) this.land(gV, gNew, T);
    }
    this.gY = gNew;

    // --- zones ---
    const pad = T.padAt(this.s, this.d);
    if (pad && pad !== this.lastPad) {
      this.lastPad = pad; this.padT = 1.3; this.boost = Math.min(100, this.boost + 18); this.v += 3; this.ev('pad');
    } else if (!pad) this.lastPad = null;

    // --- obstacles ---
    if (this.invuln <= 0 && this.crashT <= 0) this.collide(T, gNew);

    // --- coins ---
    if (human) {
      for (let i = T.lbCoin(this.s - 2.5); i < T.coins.length; i++) {
        const c = T.coins[i];
        if (c.s > this.s + 2.5) break;
        if (c.taken) continue;
        if (Math.abs(c.s - this.s) < 1.7 && Math.abs(c.d - this.d) < 1.7 && Math.abs(this.y - (T.groundH(c.s, c.d) + c.y)) < 2.2) {
          c.taken = true; this.coins++; this.boost = Math.min(100, this.boost + 2); this.ev('coin', i);
        }
      }
    }

    // --- crash timer / recovery ---
    if (this.crashT > 0) {
      this.crashT -= dt;
      if (this.crashT <= 0) {
        this.v = Math.max(this.v, 7); this.phi = 0; this.psi = 0; this.steerSm = 0; this.invuln = 2.4;
        this.d = T.freeSpot(this.s, this.d);
        this.ev('recover');
      }
    }

    // --- finish ---
    if (this.state === 'racing' && !T.endless && this.s >= T.finishS) {
      const over = (this.s - T.finishS) / Math.max(this.v, 1);
      this.finishTime = this.time - over; this.state = 'finished'; this.ev('finish');
    }
  }

  private land(gV: number, gNew: number, T: Track) {
    const imp = this.vy - gV;
    this.y = gNew; this.vy = gV; this.grounded = true; this.landT = 0.45;
    const air = this.airTime;
    if (this.crashT > 0) { this.ev('land', 0.5); return; }
    if (imp < -34 && this.invuln <= 0) { this.crash(T, 1.2, 'land'); return; }
    if (imp < -16) { this.v *= 0.9; this.ev('hardland', -imp); }
    else {
      this.ev('land', -imp);
      if (imp > -5 && air > 0.5) { this.boost = Math.min(100, this.boost + 10); this.ev('perfect', air); }
    }
    if (air > 0.6) this.boost = Math.min(100, this.boost + air * 8);
    if (Math.abs(this.spin) > 1.2) {
      const n = Math.round(this.spin / TWO_PI);
      const err = Math.abs(this.spin - n * TWO_PI);
      if (n !== 0 && err < 0.95) { this.boost = Math.min(100, this.boost + 24 * Math.abs(n)); this.ev('trick', Math.abs(n)); this.spin = 0; }
      else if (err > 1.5) { this.v *= 0.82; this.mistakes++; this.ev('hit', 0.4); this.spin = Math.round(this.spin / TWO_PI) * TWO_PI; }
    }
    this.lastLanding = imp;
  }

  private collide(T: Track, gNew: number) {
    const h = this.y - gNew;
    const pr = 0.5;
    const obs = T.obstacles;
    for (let i = T.lbObs(this.s - 3.8); i < obs.length; i++) {
      const o = obs[i];
      if (o.s > this.s + 3.8) break;
      if (o.kind === 'log') {
        if (Math.abs(o.s - this.s) < 0.55 + 0.25 && this.d > o.d - o.w / 2 - 0.3 && this.d < o.d + o.w / 2 + 0.3 && h < o.h) {
          if (this.v > 15) { this.crash(T, 1, 'log'); return; }
          this.v *= 0.5; this.s = o.s - 0.9; this.mistakes++; this.ev('hit', 0.8); this.invuln = 0.6; return;
        }
        continue;
      }
      const dx = this.d - o.d, ds = this.s - o.s;
      const rr = o.r + pr;
      const dist2 = dx * dx + ds * ds;
      if (dist2 >= rr * rr) continue;
      if (h >= o.h) continue;
      const dist = Math.sqrt(dist2) || 0.01;
      const push = () => { this.d = o.d + (dx / dist) * rr * 1.02; this.s = o.s + (ds / dist) * rr * 1.02; };
      switch (o.kind) {
        case 'pine':
          if (this.v > 13) { this.crash(T, 1, 'pine'); push(); return; }
          this.v *= 0.4; this.mistakes++; push(); this.ev('hit', 1); this.invuln = 0.5; return;
        case 'rock':
          if (this.v > 9) { this.crash(T, 1, 'rock'); push(); return; }
          this.v *= 0.45; this.mistakes++; push(); this.ev('hit', 1); this.invuln = 0.5; return;
        case 'smallRock':
          if (this.hitCd <= 0) {
            this.v *= 0.8; this.vy += 3.6; this.grounded = false; this.mistakes++; this.hitCd = 0.5; this.ev('bump', 1);
          }
          break;
        case 'bush':
          if (this.bushT <= 0) this.ev('bush');
          this.bushT = 0.12; break;
      }
    }
  }
}

// ================= AI =================
// Bot driver: 4 skill tiers differentiated by DECISION quality only.
// Every tier emits the same Input {steer,jump,boost,brake} a player can, into
// the identical SkierSim (no top-speed/accel/grip multipliers here — race.ts
// owns racer multipliers and this class never touches them). Tiers differ in
// reaction delay, lookahead, racing-line quality, braking points, boost/jump
// timing, traffic craft (overtake/defend), mistake rate and recovery.
//
// Structure (gamedev_threejs_aaa refs): a small FSM (cruise / overtake /
// defend / avoid / recover / mistake / air) with hysteresis entry/exit
// thresholds + minimum commit time (disciplines/game-ai fsm-perception-
// steering), over a utility-scored lateral-target field: each candidate line
// is scored by normalized considerations (obstacle clearance, curvature apex,
// corridor, zones/pads/ramps, traffic) and the incumbent line gets a
// commitment bonus so the bot does not flip-flop on near-ties
// (disciplines/ai-behavior-trees-utility-ai utility-ai-system: argmax with
// hysteresis). Perception is ticked on a timer with tier-scaled interval and
// application delay (sensor-tick pattern from the same FSM ref).
//
// Tier comes from the existing skill value, preserving the career mapping:
// setup.ts feeds skill = clamp(opponent.skill*0.45 + diff*0.55 + 0.1, .3, .97)
// (career diff 0.08..1.0, quick easy/normal/hard = .2/.5/.85), so early
// career fields are beginner/intermediate and the finale / hard is elite.
export interface Personality { skill: number; aggr: number; caution: number; jump: number; boost: number }

export type BotTier = 'beginner' | 'intermediate' | 'advanced' | 'elite';
export type BotState = 'cruise' | 'overtake' | 'defend' | 'avoid' | 'recover' | 'mistake' | 'air';

export function tierForSkill(skill: number): BotTier {
  return skill < 0.55 ? 'beginner' : skill < 0.72 ? 'intermediate' : skill < 0.86 ? 'advanced' : 'elite';
}

interface TierParams {
  react: number;      // s before a fresh decision is applied to steering
  decide: number;     // s between perception/decision ticks
  lookT: number;      // lookahead distance = 14 + v*lookT
  candidates: number; // lateral lines scored per decision
  curveSamples: number; // curvature samples shaping the racing line
  perceptErr: number; // m of obstacle-position misjudgement (scaled by range)
  margin: number;     // m clearance the bot tries to keep from obstacles
  mistakeRate: number; // mistakes per second at neutral pressure
  noiseAmp: number;   // steering wander amplitude
  steerRate: number;  // max steer-input change per second (hands speed)
  targetDamp: number; // how fast the lateral target is chased
  steerGain: number;  // lateral error -> desired lateral velocity gain
  latCap: number;     // max desired lateral velocity as a fraction of v
  curveFF: number;    // curvature feed-forward accuracy (1 = perfect)
  aLat: number;       // lateral accel the bot is willing to carry in a bend
  brakeOver: number;  // m/s above target speed before braking starts (late)
  boostSense: number; // 0..1 quality of boost timing/placement
  zoneSense: number;  // 0..1 awareness of ice/deep/pad zones
  padSeek: number;    // utility bonus for lining up a boost pad
  rampSeek: number;   // signed utility for ramps (+ seeks air, - avoids)
  jumpSkill: number;  // probability of attempting a log jump at all
  jumpErr: number;    // fractional timing error on jumps
  commit: number;     // utility hysteresis bonus for the incumbent line
  traffic: number;    // 0..1 overtake/defend craft
  hesitate: number;   // s of tentative driving after a crash
  lineTemp: number;   // softmax temperature for line choice (0 = pure argmax)
}

export const BOT_TIERS: Record<BotTier, TierParams> = {
  beginner:     { react: 0.18, decide: 0.16, lookT: 1.35, candidates: 9,  curveSamples: 1, perceptErr: 0.85, margin: 0.8,  mistakeRate: 0.03,  noiseAmp: 0.5,  steerRate: 2.5, targetDamp: 2.8, steerGain: 1.1,  latCap: 0.46, curveFF: 0.55, aLat: 14,   brakeOver: 4.5, boostSense: 0.15, zoneSense: 0.3,  padSeek: 1.5, rampSeek: -7, jumpSkill: 0.62, jumpErr: 0.8,  commit: 0.4, traffic: 0.15, hesitate: 0.9, lineTemp: 5.5 },
  intermediate: { react: 0.14, decide: 0.11, lookT: 1.6,  candidates: 13, curveSamples: 2, perceptErr: 1.1,  margin: 0.75, mistakeRate: 0.026, noiseAmp: 0.3,  steerRate: 3.2, targetDamp: 3.8, steerGain: 1.35, latCap: 0.54, curveFF: 0.72, aLat: 14,   brakeOver: 3.5, boostSense: 0.28, zoneSense: 0.6,  padSeek: 4,   rampSeek: -1, jumpSkill: 0.8,  jumpErr: 0.5,  commit: 0.9, traffic: 0.45, hesitate: 0.55, lineTemp: 5 },
  advanced:     { react: 0.075, decide: 0.075, lookT: 1.85, candidates: 19, curveSamples: 3, perceptErr: 0.42, margin: 0.95, mistakeRate: 0.02, noiseAmp: 0.15, steerRate: 4.6, targetDamp: 5.6, steerGain: 1.65, latCap: 0.64, curveFF: 0.88, aLat: 26,   brakeOver: 1.5, boostSense: 0.78, zoneSense: 0.85, padSeek: 6,   rampSeek: 3,  jumpSkill: 0.94, jumpErr: 0.26, commit: 1.2, traffic: 0.75, hesitate: 0.3, lineTemp: 1.8 },
  elite:        { react: 0.035, decide: 0.05, lookT: 1.95, candidates: 23, curveSamples: 5, perceptErr: 0.12, margin: 1.15, mistakeRate: 0.004, noiseAmp: 0.06, steerRate: 7,   targetDamp: 7,   steerGain: 1.8,  latCap: 0.7, curveFF: 1,    aLat: 30,   brakeOver: 0,   boostSense: 1,    zoneSense: 1,    padSeek: 7,   rampSeek: 4.5,  jumpSkill: 1,    jumpErr: 0.12, commit: 1.4, traffic: 1,    hesitate: 0.12, lineTemp: 0 },
};

export class AIDriver {
  dT = 0; timer = 0; mistakeT = 0; mistakeOff = 0; noise = 0; boostOn = false; best = 0; bestCost = 0;
  rng: () => number; p: Personality; skill: number; jumpCd = 0;
  tier: BotTier; tp: TierParams; state: BotState = 'cruise';
  private obs: { s: number; d: number; r: number; log: boolean; w: number }[] = [];
  private clock = 0;
  private pending: { at: number; d: number }[] = []; // reaction-delay queue
  private applied = 0;                                // delayed lateral target
  private steerOut = 0;
  private mistakeKind = 0; // 0 wrong line, 1 late brake, 2 panic brake, 3 boost waste, 4 freeze
  private wasCrashing = false;
  private recoverT = 0;
  private stateT = 0;          // time in current FSM state (min-commit)
  private overtakeSide = 1;
  private rivalD = 0;          // lateral pos of the racer being passed/covered
  private avoidT = 0;
  private curveVT = 99;        // target speed for bends ahead (from decision)
  private kAhead = 0;          // max |curvature| in the near horizon
  private slopeAhead = 0;
  private imminent = false;    // obstacle/crashed racer right in the path
  private boostHoldT = 0;      // min on/off time, avoids boost flicker
  private lastLogS = -1; private logAttempt = true; private logJit = 1;
  private trickDir = 0;
  private stuckT = 0;

  constructor(p: Personality, skill: number, seed: number) {
    this.p = p; this.skill = skill; this.rng = mulberry32(seed);
    this.tier = tierForSkill(skill);
    const base = BOT_TIERS[this.tier];
    // Small within-tier variation so two same-tier bots are not clones; the
    // tier table stays the dominant term.
    const w = clamp((skill - 0.3) / 0.67, 0, 1);
    this.tp = {
      ...base,
      mistakeRate: base.mistakeRate * (1.25 - 0.5 * w),
      noiseAmp: base.noiseAmp * (1.2 - 0.4 * w),
      perceptErr: base.perceptErr * (1.2 - 0.4 * w),
    };
    this.timer = this.rng() * base.decide; // stagger perception ticks
  }

  transitions = 0; // FSM flicker check: should stay well under 2/s (game-ai ref)
  private setState(st: BotState) {
    if (st === this.state) return;
    // exit cleanup, like a BT node's Reset(): no stale branch state on re-entry
    if (this.state === 'air') this.trickDir = 0;
    if (this.state === 'overtake' || this.state === 'defend') this.rivalD = 0;
    this.state = st; this.stateT = 0; this.transitions++;
  }

  control(sim: SkierSim, T: Track, others: SkierSim[], dt: number): Input {
    const out: Input = { steer: 0, jump: false, boost: false, brake: false };
    if (sim.state === 'grid') return out;
    const { p, tp } = this;
    const rng = this.rng;
    this.clock += dt; this.stateT += dt;
    const q = T.query(sim.s);
    const hw = q.hw, s = sim.s, d = sim.d, v = sim.v;
    const lim = Math.max(1.5, hw - 1.5);
    this.jumpCd -= dt;
    this.boostHoldT -= dt;

    // --- crash / recovery bookkeeping ---
    if (sim.crashT > 0) {
      this.wasCrashing = true; this.boostOn = false; this.trickDir = 0;
      this.setState('recover');
      return out; // sim ignores input while crashing anyway
    }
    if (this.wasCrashing) { this.wasCrashing = false; this.recoverT = tp.hesitate; this.pending.length = 0; }
    if (this.recoverT > 0) this.recoverT -= dt;

    // --- traffic perception (cheap, every step) ---
    let ahead: SkierSim | null = null, aheadDs = 1e9;   // nearest racer ahead
    let behind: SkierSim | null = null, behindDs = 1e9; // nearest racer behind
    for (const o of others) {
      if (o === sim || o.state === 'grid') continue;
      const ds = o.s - s;
      if (ds > 0 && ds < aheadDs) { ahead = o; aheadDs = ds; }
      else if (ds < 0 && -ds < behindDs) { behind = o; behindDs = -ds; }
    }
    const closingAhead = ahead !== null && v - ahead.v > 1.5;
    const threatened = behind !== null && behind.v - v > 1 && behindDs < 13;

    // --- mistakes: rate grows under pressure (traffic, speed, narrow track) ---
    if (this.mistakeT > 0) this.mistakeT -= dt;
    else if (sim.grounded && this.recoverT <= 0) {
      const pressure = 1
        + (aheadDs < 14 || behindDs < 10 ? 0.9 : 0)
        + clamp((v - 34) / 26, 0, 1) * 0.7
        + clamp((8.5 - hw) / 3, 0, 1) * 0.6;
      if (rng() < tp.mistakeRate * pressure * dt) {
        const mag = 1.15 - this.skill; // beginner errors are big, elite tiny
        this.mistakeT = (0.45 + rng() * 0.55) * (0.7 + mag * 0.6);
        const roll = rng();
        this.mistakeKind = roll < 0.38 ? 0 : roll < 0.58 ? 1 : roll < 0.74 ? 2 : roll < 0.88 ? 3 : 4;
        this.mistakeOff = (rng() < 0.5 ? -1 : 1) * hw * (0.25 + rng() * 0.4) * mag;
      }
    }
    const mistake = this.mistakeT > 0;
    this.noise += (-this.noise * 2.2 * dt) + (rng() - 0.5) * 2 * 3 * dt * tp.noiseAmp;

    // --- FSM transitions (hysteresis: exit thresholds wider than entry) ---
    if (!sim.grounded) this.setState('air');
    else if (mistake) this.setState('mistake');
    else if (this.recoverT > 0) this.setState('recover');
    else if (this.imminent || this.avoidT > 0) { this.setState('avoid'); if (!this.imminent) this.avoidT -= dt; }
    else if (this.state === 'overtake' && this.stateT < 0.7) { /* commit */ }
    else if (ahead && aheadDs < 26 && closingAhead && Math.abs(ahead.d - d) < 4.5 && ahead.crashT <= 0
      && rng() < tp.traffic) {
      if (this.state !== 'overtake') {
        // pick the side with more room; skilled bots prefer the racing-line side
        const roomL = ahead.d + lim, roomR = lim - ahead.d;
        const lineSide = this.best >= ahead.d ? 1 : -1;
        this.overtakeSide = tp.traffic > 0.6 && Math.abs(roomL - roomR) < 3 ? lineSide : (roomR >= roomL ? 1 : -1);
      }
      this.rivalD = ahead.d;
      this.setState('overtake');
    } else if (this.state === 'defend' && this.stateT < 0.7) { /* commit */ }
    else if (threatened && behind && tp.traffic > 0.4 && p.aggr > 0.35) {
      this.rivalD = behind.d;
      this.setState('defend');
    } else this.setState('cruise');
    if (this.state === 'overtake' && (!ahead || aheadDs > 34 || aheadDs < -2)) this.setState('cruise');
    if (this.state === 'defend' && (!behind || behindDs > 18)) this.setState('cruise');

    // --- perception + utility decision tick ---
    this.timer -= dt;
    if (this.timer <= 0) {
      this.timer = tp.decide;
      this.decide(sim, T, others, lim);
      // reaction delay: the chosen line only reaches the hands after tp.react
      this.pending.push({ at: this.clock + tp.react, d: this.best });
      if (this.pending.length > 8) this.pending.shift();
    }
    while (this.pending.length > 0 && this.pending[0].at <= this.clock) {
      this.applied = this.pending.shift()!.d;
    }

    // --- lateral target by state ---
    let target = this.applied;
    if (this.state === 'mistake' && this.mistakeKind === 0) target = clamp(d + this.mistakeOff, -lim, lim);
    else if (this.state === 'mistake' && this.mistakeKind === 4) target = d; // freeze: hold line
    else if (this.state === 'recover') {
      const corr = T.corridorAt(Math.min(s + 30, T.maxS));
      const safe = clamp(corr ?? 0, -lim, lim);
      // tentative rejoin: blend from current position to the safe line
      const f = clamp(1 - this.recoverT / Math.max(tp.hesitate, 0.01), 0, 1);
      target = lerp(clamp(d, -lim, lim), safe, 0.35 + 0.65 * f);
    }
    this.dT = damp(this.dT, target, tp.targetDamp, dt);

    // --- steering controller (same Input range as the player) ---
    const vv = Math.max(v, 6);
    const err = this.dT - d;
    const gain = tp.steerGain * (this.state === 'recover' ? 0.65 : 1);
    const vdDes = clamp(err * gain, -tp.latCap * vv, tp.latCap * vv);
    const phiDes = Math.asin(clamp(vdDes / vv, -0.92, 0.92));
    const grip = 4.3 * sim.gripMul * (sim.surface & 1 ? 0.3 : 1);
    const maxAng = lerp(0.62, 0.34, clamp((v - 8) / 38, 0, 1));
    const psiDes = phiDes + tp.curveFF * (v * q.k) / grip;

    let steerWant = clamp(psiDes / maxAng + this.noise * 0.35, -1, 1);
    // airborne: align for landing; skilled bots may throw a trick on big air
    if (!sim.grounded) {
      const height = sim.y - sim.gY;
      if (this.trickDir === 0 && (tp.traffic > 0.85 || p.jump > 0.8) && p.jump > 0.45 && sim.airTime > 0.22 && sim.vy > 4.5 && height > 4.2) {
        this.trickDir = rng() < 0.5 ? -1 : 1;
      }
      if (this.trickDir !== 0) {
        const spun = Math.abs(sim.spin);
        // stop feeding spin early enough to land near a full rotation
        steerWant = spun < Math.PI * 2 - 0.55 - Math.abs(sim.spinV) * 0.12 ? this.trickDir : 0;
        if (sim.vy < -6) { steerWant = 0; this.trickDir = 0; }
      } else {
        const airCap = this.imminent ? 0.85 : 0.45; // dodge a bad landing, else stay calm
        steerWant = clamp(steerWant, -airCap, airCap);
      }
    } else this.trickDir = 0;
    // hands speed limit (decision quality, not a physics change)
    this.steerOut += clamp(steerWant - this.steerOut, -tp.steerRate * dt, tp.steerRate * dt);
    out.steer = this.steerOut;

    // --- jumping logs / ramp lip ---
    if (sim.grounded && this.jumpCd <= 0 && !(mistake && this.mistakeKind === 4)) {
      for (let i = T.lbObs(s); i < T.obstacles.length; i++) {
        const o = T.obstacles[i];
        const dist = o.s - s;
        if (dist > v * 0.7 + 6) break;
        if (o.kind !== 'log') continue;
        if (o.s !== this.lastLogS) { this.lastLogS = o.s; this.logAttempt = rng() < clamp(tp.jumpSkill + (p.jump - 0.5) * 0.25, 0.05, 1); this.logJit = 1 + (rng() - 0.5) * tp.jumpErr; }
        if (!this.logAttempt) continue;
        if (d > o.d - o.w / 2 - 1.1 && d < o.d + o.w / 2 + 1.1) {
          // skilled bots also check the flight/landing corridor for trees
          let blocked = false;
          if (tp.traffic > 0.6 && o.w < hw * 1.7) {
            for (let j = T.lbObs(s + dist); j < T.obstacles.length; j++) {
              const o2 = T.obstacles[j];
              if (o2.s > s + v * 0.85) break;
              if (o2.kind !== 'log' && o2.kind !== 'bush' && o2.kind !== 'smallRock' && Math.abs(o2.d - d) < 1.3) { blocked = true; break; }
            }
          }
          if (!blocked && dist < v * 0.43 * this.logJit && dist > v * 0.07 * this.logJit) { out.jump = true; this.jumpCd = 0.45; break; }
        }
      }
      // skilled, jump-happy bots pop off ramp lips (boosted if already boosting)
      if (!out.jump && tp.traffic > 0.6 && p.jump > 0.6) {
        for (let i = 0; i < T.ramps.length; i++) {
          const r = T.ramps[i];
          if (r.s + r.len < s) continue;
          if (r.s > s + v * 0.5 + 4) break;
          const lip = r.s + r.len - s;
          if (d >= r.d0 && d <= r.d1 && lip > 0 && lip < v * 0.14) { out.jump = true; this.jumpCd = 0.8; break; }
        }
      }
    }

    // --- stuck guard (game-ai ref): no progress -> repath to corridor + hop out ---
    if (sim.grounded && v < 3.5 && sim.state === 'racing') this.stuckT += dt; else this.stuckT = 0;
    if (this.stuckT > 1.4) {
      const corr = T.corridorAt(Math.min(s + 26, T.maxS));
      this.dT = clamp(corr ?? 0, -lim, lim);
      if (this.jumpCd <= 0) { out.jump = true; this.jumpCd = 0.8; }
      this.stuckT = 0.7; // retry cadence, not every step
    }

    // --- braking: target speed for bends/congestion ahead, tier braking point ---
    const lateBrake = mistake && this.mistakeKind === 1;
    const panicBrake = mistake && this.mistakeKind === 2;
    if (sim.grounded && !lateBrake) {
      let vT = this.curveVT;
      if (this.bestCost > 42) vT = Math.min(vT, 20 + tp.traffic * 14 + p.aggr * 4); // congested line
      if (this.state === 'overtake' && ahead && aheadDs < 4.5 && Math.abs(ahead.d - d) < 1.4) {
        vT = Math.min(vT, ahead.v + 2); // don't rear-end while setting up the pass
      }
      const excess = v - (vT + tp.brakeOver * (1.15 - p.caution * 0.5));
      if (panicBrake && v > 16) out.brake = true;
      else if (excess > 0) {
        // skilled bots feather the brake for small excess, beginners stomp late
        const duty = clamp(0.35 + excess / 9, 0.35, 1) * (0.45 + tp.traffic * 0.55);
        out.brake = duty >= 0.98 || (this.clock * 7) % 1 < duty;
      }
      // heading for the barrier
      if (Math.abs(d) > hw - 1.3 && Math.sign(sim.phi) === Math.sign(d) && Math.abs(sim.phi) > 0.3 && v > 24) {
        if (tp.traffic > 0.3 || rng() < 0.5) out.brake = true;
      }
      if (this.state === 'recover' && Math.abs(sim.phi) > 0.45 && v > 18) out.brake = true;
    }

    // --- boost: placement quality is the tier difference ---
    const straight = this.kAhead < 0.0045 + tp.boostSense * 0.0035 && Math.abs(sim.phi) < 0.34 - tp.boostSense * 0.14;
    const rampSoon = this.rampAhead(sim, T, 30);
    const wantBoost = (() => {
      if (mistake && this.mistakeKind === 3) return sim.boost > 4; // waste it in a bend
      if (this.state === 'recover' || this.state === 'avoid') return false;
      if (out.brake) return false;
      if (!sim.grounded) return this.boostOn && tp.boostSense > 0.6; // carry boost through air
      const sense = tp.boostSense;
      const meterGate = 78 - sense * 48 - p.boost * 22; // beginners hoard then dump; elite spends on exits
      if (this.state === 'overtake' && sense > 0.4 && straight) return sim.boost > 18;
      if (rampSoon && sense > 0.55 && p.jump > 0.4) return sim.boost > 14; // boosted jump off the ramp
      if (!straight) return sense < 0.3 && sim.boost > 72 && rng() < 0.02; // beginner dumps it in bends
      // straight: skilled bots boost at efficient speeds / on steeper pitches,
      // and save the meter when a bend is coming up
      const efficient = v < 40 + sense * 12 || this.slopeAhead > 0.19;
      const bendSoon = this.curveVT < v + 4;
      if (sense > 0.6 && bendSoon && sim.boost < 55) return false;
      return sim.boost > meterGate && (efficient || sense < 0.3);
    })();
    if (wantBoost !== this.boostOn && this.boostHoldT <= 0) {
      this.boostOn = wantBoost;
      this.boostHoldT = this.boostOn ? 0.55 : 0.3;
    }
    if (sim.boost < 5) this.boostOn = false;
    out.boost = this.boostOn && !out.brake;
    return out;
  }

  private rampAhead(sim: SkierSim, T: Track, dist: number): boolean {
    for (let i = 0; i < T.ramps.length; i++) {
      const r = T.ramps[i];
      if (r.s + r.len < sim.s) continue;
      if (r.s > sim.s + dist) break;
      if (sim.d >= r.d0 - 1 && sim.d <= r.d1 + 1) return true;
    }
    return false;
  }

  // Perception tick: score candidate lateral lines (utility argmax with
  // incumbent hysteresis) and refresh bend/boost horizon facts.
  private decide(sim: SkierSim, T: Track, others: SkierSim[], lim: number) {
    const { p, tp } = this;
    const rng = this.rng;
    const s = sim.s, d = sim.d, v = sim.v;
    const q = T.query(s);
    const hw = q.hw;
    const Ls = 14 + v * tp.lookT * (1 + p.caution * 0.12);

    // bend target speed + horizon facts (braking point quality)
    let kMax = 0, kNear = 0;
    const brakeHorizon = 26 + v * (0.9 + tp.traffic * 0.9); // elite looks further to brake earlier/smoother
    for (let f = 0.15; f <= 1.001; f += 0.17) {
      const kk = Math.abs(T.query(Math.min(s + brakeHorizon * f, T.maxS)).k);
      // nearer bends matter sooner; far bends only for bots that plan ahead
      kMax = Math.max(kMax, kk * (1 - f * (0.55 - tp.traffic * 0.35)));
      if (f < 0.55) kNear = Math.max(kNear, kk);
    }
    const aLat = tp.aLat * (0.82 + p.aggr * 0.3) * (1.12 - p.caution * 0.24);
    this.curveVT = kMax > 0.0008 ? Math.sqrt(aLat / kMax) : 99;
    this.kAhead = kNear;
    this.slopeAhead = T.query(Math.min(s + 30, T.maxS)).slope;

    // gather obstacles in lookahead, with tier-scaled perception error
    const obs = this.obs; obs.length = 0;
    this.imminent = false;
    for (let i = T.lbObs(s - 1); i < T.obstacles.length; i++) {
      const o = T.obstacles[i];
      if (o.s > s + Ls) break;
      const rangeF = 0.35 + 0.65 * clamp((o.s - s) / Ls, 0, 1);
      obs.push({
        s: o.s, r: o.r, log: o.kind === 'log', w: o.w,
        d: o.d + (rng() - 0.5) * 2 * tp.perceptErr * rangeF,
      });
      if (o.s - s > 0 && o.s - s < Math.max(9, v * 0.5) && Math.abs(d - o.d) < o.r + 0.9 && o.kind !== 'bush') {
        this.imminent = true;
      }
    }
    for (const o of others) {
      if (o !== sim && o.crashT > 0 && o.s - s > 0 && o.s - s < Math.max(10, v * 0.55) && Math.abs(d - o.d) < 2) {
        this.imminent = true;
      }
    }
    if (this.imminent) this.avoidT = 0.35;

    // racing line from curvature samples (apex inside the bend) + width ahead
    let kLine = 0, wSum = 0;
    for (let i = 1; i <= tp.curveSamples; i++) {
      const f = i / (tp.curveSamples + 0.5);
      const w = 0.6 + f;
      kLine += T.query(Math.min(s + Ls * f, T.maxS)).k * w;
      wSum += w;
    }
    kLine /= Math.max(wSum, 0.001);
    const hwFar = T.query(Math.min(s + Ls * 0.7, T.maxS)).hw;
    const corr = T.corridorAt(Math.min(s + Ls * 0.5, T.maxS));
    let dLine = clamp(kLine * hw * 42, -hw * 0.62, hw * 0.62);
    if (hwFar < hw * 0.78) dLine *= 0.45; // track narrows: give up the apex, stay central
    if (corr !== null) dLine = lerp(dLine, clamp(corr, -lim, lim), 0.35 + tp.traffic * 0.3);
    const lineW = (0.05 + tp.traffic * 0.3) * (1.1 - p.aggr * 0.25);
    const marg = tp.margin + p.caution * 0.55;
    const vlat = Math.max(v, 9) * (0.16 + tp.latCap * 0.34); // reachable lateral speed
    const step = (2 * lim) / Math.max(tp.candidates - 1, 1);
    let best = Infinity, bd = d;
    const candD: number[] = []; const candC: number[] = [];

    for (let ci = 0; ci < tp.candidates; ci++) {
      const dc = -lim + ci * step;
      let cost = (corr === null ? 0 : 0.22 * Math.abs(dc - corr))
        + 2.6 * Math.pow(Math.abs(dc) / hw, 4)
        + Math.abs(dc - dLine) * lineW
        + Math.abs(dc - d) * (0.03 + tp.traffic * 0.05)          // prefer straighter lines
        - tp.commit * Math.exp(-Math.abs(dc - this.best) / 2.2);  // hysteresis
      for (let i = 0; i < obs.length; i++) {
        const o = obs[i];
        const fr = 1 - clamp((o.s - s) / Ls, 0, 1) * (0.25 + tp.traffic * 0.55); // skilled bots weight near hazards most
        const tt = Math.max(0, o.s - s) / Math.max(v, 9);
        const reach = vlat * Math.max(0, tt - 0.28); // phi build-up lag: line must be reachable, not just geometrically clear
        const pos = d + clamp(dc - d, -reach, reach);
        if (o.log) {
          if (pos > o.d - o.w / 2 - 0.6 && pos < o.d + o.w / 2 + 0.6) {
            cost += (tp.jumpSkill > 0.85 && p.jump > 0.3 ? 6 : tp.jumpSkill > 0.65 ? 16 : 46) * fr;
          }
        } else {
          const gap = Math.abs(pos - o.d) - (o.r + marg);
          if (gap < 0) cost += 62 * fr; else if (gap < 1.4) cost += (1.4 - gap) * 6.5 * fr;
        }
      }
      // zones & ramps (awareness/seeking scaled by tier)
      for (let i = 0, n = T.zones.length; i < n; i++) {
        const z = T.zones[i];
        if (z.s1 < s) continue;
        if (z.s0 > s + Ls) break;
        if (dc >= z.d0 && dc <= z.d1) {
          if (z.type === 'ice') cost += 8 * tp.zoneSense * (0.35 + p.caution);
          else if (z.type === 'deep') cost += 15 * tp.zoneSense;
          else cost -= tp.padSeek * (0.4 + p.aggr);
        }
      }
      for (let i = 0; i < T.ramps.length; i++) {
        const r = T.ramps[i];
        if (r.s + r.len < s) continue;
        if (r.s > s + Ls) break;
        if (dc >= r.d0 - 0.5 && dc <= r.d1 + 0.5) cost -= tp.rampSeek * (0.35 + p.jump);
      }
      // traffic: separation, crashed racers, overtake/defend positioning
      for (const o of others) {
        if (o === sim || o.state === 'grid') continue;
        const ds = o.s - s;
        if (ds > -3 && ds < 20) {
          const sep = o.crashT > 0 ? 2.6 : 1.35 + (1 - tp.traffic) * 0.7; // beginners flinch wide
          const gap = Math.abs(dc - o.d);
          if (gap < sep) cost += (o.crashT > 0 ? 46 : 7 + (1 - p.aggr) * 8) * (1 - Math.max(ds, 0) / 24) * (1 - gap / sep + 0.35);
        }
      }
      if (this.state === 'overtake') {
        const passD = clamp(this.rivalD + this.overtakeSide * 2.3, -lim, lim);
        cost -= (2 + tp.traffic * 7) * Math.exp(-Math.abs(dc - passD) / 1.8);
      } else if (this.state === 'defend') {
        // cover the inside: drift toward the challenger's line, if safe
        const coverD = clamp(this.rivalD * 0.82, -lim, lim);
        cost -= tp.traffic * 4.5 * Math.exp(-Math.abs(dc - coverD) / 2.4);
      }
      candD.push(dc); candC.push(cost);
      if (cost < best) { best = cost; bd = dc; }
    }
    // Lower tiers sample near-best lines (utility softmax: variety without
    // dumb choices); elite takes the argmax. A vetoed line (obstacle cost)
    // is exponentially unlikely even for beginners.
    if (tp.lineTemp > 0 && best < 30) {
      let sum = 0; const wts: number[] = [];
      for (let i = 0; i < candC.length; i++) { const w = Math.exp(-(candC[i] - best) / tp.lineTemp); wts.push(w); sum += w; }
      let roll = rng() * sum;
      for (let i = 0; i < candC.length; i++) { roll -= wts[i]; if (roll <= 0) { bd = candD[i]; break; } }
    }
    if (best > 30) { // every line looks bad: take the known corridor
      const cf = T.corridorAt(Math.min(s + Ls * 0.35, T.maxS));
      if (cf !== null) bd = clamp(cf, -lim, lim);
    }
    this.best = bd; this.bestCost = best;
  }
}
