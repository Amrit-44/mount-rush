// Headless bot-tier simulation harness (no rendering).
// Usage: npx tsx scripts/botsim.ts [courseIds=f2,p2,v2] [seeds=4]
// Solo: one bot per tier per seed/course (neutral personality, isolates tier).
// Mixed: 8 racers (2 per tier) sharing a course, racer-vs-racer push mirrored
// from race.ts collideRacers. All bots get identical SkierSim multipliers (1.0):
// any time gap must come from decisions, not speed cheats.
import { COURSES } from '../src/game/data';
import { Track } from '../src/game/track';
import { AIDriver, Personality, SkierSim } from '../src/game/sim';
import { clamp } from '../src/game/util';

// Representative skill per tier. Career/quick feed skill =
// clamp(opponent.skill*0.45 + diff*0.55 + 0.1, 0.3, 0.97) (setup.ts), so
// early career ~0.4-0.55, mid ~0.6-0.75, finale/hard ~0.85-0.97.
export const TIERS = [
  { name: 'beginner', skill: 0.42 },
  { name: 'intermediate', skill: 0.62 },
  { name: 'advanced', skill: 0.78 },
  { name: 'elite', skill: 0.93 },
] as const;
const NEUTRAL: Personality = { skill: 0.5, aggr: 0.5, caution: 0.5, jump: 0.5, boost: 0.5 };
const DT = 1 / 90; // same fixed step as race.ts

interface Racer {
  tier: string; sim: SkierSim; ai: AIDriver;
  boostT: number; brakeT: number; states: Record<string, number>;
}
interface Result {
  tier: string; time: number | null; crashes: number; mistakes: number;
  topKmh: number; boostPct: number; brakePct: number; jumps: number;
  states: Record<string, number>; transitionsPerSec: number;
}

function makeRacer(tier: string, skill: number, seed: number, T: Track, s0: number, d0: number): Racer {
  const sim = new SkierSim(); // all multipliers stay 1.0 for every tier
  sim.place(s0, d0, T);
  return { tier, sim, ai: new AIDriver({ ...NEUTRAL, skill }, skill, seed), boostT: 0, brakeT: 0, states: {} };
}

function stepAll(racers: Racer[], T: Track) {
  const sims = racers.map((r) => r.sim);
  for (const r of racers) {
    const inp = r.ai.control(r.sim, T, sims, DT);
    if (inp.boost) r.boostT += DT;
    if (inp.brake) r.brakeT += DT;
    const st = (r.ai as unknown as { state?: string }).state;
    if (st) r.states[st] = (r.states[st] ?? 0) + DT;
    r.sim.update(DT, inp, T, false);
  }
  // mirror race.ts collideRacers (lateral push + rear slowdown)
  for (let i = 0; i < racers.length; i++) for (let j = i + 1; j < racers.length; j++) {
    const a = racers[i].sim, b = racers[j].sim;
    if (a.state === 'grid' || b.state === 'grid') continue;
    const ds = a.s - b.s, dd = a.d - b.d;
    if (Math.abs(ds) < 1.7 && Math.abs(dd) < 1.0) {
      const push = (1.0 - Math.abs(dd)) * 0.5 + 0.02;
      const sg = dd >= 0 ? 1 : -1;
      const hwA = T.query(a.s).hw - 0.4;
      a.d = clamp(a.d + sg * push, -hwA, hwA); b.d = clamp(b.d - sg * push, -hwA, hwA);
      const rear = ds < 0 ? a : b; rear.v *= 1 - 0.8 * DT;
    }
  }
}

function toResult(r: Racer, elapsed: number): Result {
  return {
    tier: r.tier, time: r.sim.finishTime, crashes: r.sim.crashes, mistakes: r.sim.mistakes,
    topKmh: r.sim.topSpeed * 3.6, jumps: r.sim.jumps,
    boostPct: 100 * r.boostT / Math.max(elapsed, 1), brakePct: 100 * r.brakeT / Math.max(elapsed, 1),
    states: r.states, transitionsPerSec: r.ai.transitions / Math.max(elapsed, 1),
  };
}

function runSolo(courseId: string, seedOff: number): Result[] {
  const c = COURSES.find((x) => x.id === courseId)!;
  const out: Result[] = [];
  for (const t of TIERS) {
    // fresh identical track per tier (coins/obstacles unmutated, same seed)
    const T = new Track({ envId: c.env, seed: c.seed + seedOff * 7919, length: c.length, curve: c.curve, density: c.density });
    T.ensure(c.length + 400);
    const r = makeRacer(t.name, t.skill, 5000 + seedOff * 131, T, 8, 0);
    r.sim.begin();
    let t2 = 0;
    while (t2 < 300 && r.sim.state !== 'finished') { stepAll([r], T); t2 += DT; }
    out.push(toResult(r, t2));
  }
  return out;
}

function runMixed(courseId: string, seedOff: number) {
  const c = COURSES.find((x) => x.id === courseId)!;
  const T = new Track({ envId: c.env, seed: c.seed + seedOff * 7919, length: c.length, curve: c.curve, density: c.density });
  T.ensure(c.length + 400);
  const racers: Racer[] = [];
  // interleave tiers on the grid so nobody starts with a tier advantage
  const order = [0, 3, 1, 2, 2, 1, 3, 0];
  order.forEach((ti, g) => {
    const row = Math.floor(g / 3), col = g % 3;
    racers.push(makeRacer(TIERS[ti].name, TIERS[ti].skill, 9000 + seedOff * 977 + g * 17, T, 10 - row * 4.2, (col - 1) * 3.5));
  });
  racers.forEach((r) => r.sim.begin());
  // overtakes: pair order flips with 3 m hysteresis, both still racing
  const ahead = new Map<string, number>(); // "i,j" -> index currently ahead by >3m
  const overtakes: Record<string, number> = {};
  let t = 0;
  while (t < 300 && racers.some((r) => r.sim.state !== 'finished')) {
    stepAll(racers, T); t += DT;
    for (let i = 0; i < racers.length; i++) for (let j = i + 1; j < racers.length; j++) {
      const a = racers[i].sim, b = racers[j].sim;
      if (a.state !== 'racing' || b.state !== 'racing') continue;
      const key = `${i},${j}`, ds = a.s - b.s;
      const cur = ahead.get(key);
      if (ds > 3 && cur !== i) { if (cur === j) overtakes[racers[i].tier] = (overtakes[racers[i].tier] ?? 0) + 1; ahead.set(key, i); }
      else if (ds < -3 && cur !== j) { if (cur === i) overtakes[racers[j].tier] = (overtakes[racers[j].tier] ?? 0) + 1; ahead.set(key, j); }
    }
  }
  const sorted = [...racers].sort((a, b) => (a.sim.finishTime ?? 999) - (b.sim.finishTime ?? 999));
  const pos: Record<string, number[]> = {};
  sorted.forEach((r, i) => { (pos[r.tier] ??= []).push(i + 1); });
  return { results: racers.map((r) => toResult(r, t)), overtakes, pos };
}

const courseIds = (process.argv[2] ?? 'f2,p2,v2').split(',');
const seeds = parseInt(process.argv[3] ?? '4');
const solo: Result[] = [];
for (const id of courseIds) for (let s = 0; s < seeds; s++) solo.push(...runSolo(id, s));

const avg = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / Math.max(xs.length, 1);
console.log(`SOLO  courses=${courseIds.join(',')} seeds/course=${seeds} runs/tier=${courseIds.length * seeds} (neutral personality, identical sim multipliers)`);
console.log('tier          avg(s)  best  worst  gap%   crash/run mist/run topKmh boost% brake% jumps completion');
let prevAvg = 0;
for (const t of TIERS) {
  const rs = solo.filter((r) => r.tier === t.name);
  const times = rs.map((r) => r.time).filter((x): x is number => x !== null);
  const a = avg(times);
  console.log(
    `${t.name.padEnd(13)} ${a.toFixed(1).padStart(6)} ${Math.min(...times).toFixed(1).padStart(6)} ${Math.max(...times).toFixed(1).padStart(6)} ` +
    `${(prevAvg ? (100 * (prevAvg - a) / prevAvg).toFixed(1) : '  - ').padStart(5)}  ${avg(rs.map((r) => r.crashes)).toFixed(2).padStart(8)} ${avg(rs.map((r) => r.mistakes)).toFixed(1).padStart(8)} ` +
    `${avg(rs.map((r) => r.topKmh)).toFixed(0).padStart(6)} ${avg(rs.map((r) => r.boostPct)).toFixed(1).padStart(6)} ${avg(rs.map((r) => r.brakePct)).toFixed(1).padStart(6)} ` +
    `${avg(rs.map((r) => r.jumps)).toFixed(1).padStart(5)}  ${(100 * times.length / rs.length).toFixed(0)}%  trans/s=${avg(rs.map((r) => r.transitionsPerSec)).toFixed(2)}`);
  prevAvg = a;
  const st: Record<string, number> = {};
  for (const r of rs) for (const [k, v] of Object.entries(r.states)) st[k] = (st[k] ?? 0) + v;
  const tot = Object.values(st).reduce((x, y) => x + y, 0);
  if (tot > 0) console.log(`              states: ${Object.entries(st).sort((x, y) => y[1] - x[1]).map(([k, v]) => `${k} ${(100 * v / tot).toFixed(0)}%`).join('  ')}`);
}

const mixedRes: Result[] = []; const mixedOv: Record<string, number> = {}; const mixedPos: Record<string, number[]> = {};
let mixedRaces = 0;
for (const id of courseIds) for (let s = 0; s < seeds; s++) {
  const m = runMixed(id, s); mixedRaces++;
  mixedRes.push(...m.results);
  for (const [k, v] of Object.entries(m.overtakes)) mixedOv[k] = (mixedOv[k] ?? 0) + v;
  for (const [k, v] of Object.entries(m.pos)) (mixedPos[k] ??= []).push(...v);
}
console.log(`\nMIXED 8 racers (2/tier, interleaved grid) races=${mixedRaces}`);
console.log('tier          avg(s)  best  avgPos crash/run overtakes/race completion');
for (const t of TIERS) {
  const rs = mixedRes.filter((r) => r.tier === t.name);
  const times = rs.map((r) => r.time).filter((x): x is number => x !== null);
  console.log(
    `${t.name.padEnd(13)} ${avg(times).toFixed(1).padStart(6)} ${Math.min(...times).toFixed(1).padStart(6)} ${avg(mixedPos[t.name] ?? []).toFixed(2).padStart(6)} ` +
    `${avg(rs.map((r) => r.crashes)).toFixed(2).padStart(9)} ${((mixedOv[t.name] ?? 0) / mixedRaces).toFixed(1).padStart(14)}  ${(100 * times.length / rs.length).toFixed(0)}%`);
}
