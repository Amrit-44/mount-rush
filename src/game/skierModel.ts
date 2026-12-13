// Procedural low-poly skier with cosmetics and pose animation.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { DEFAULT_LOOK, itemById } from './data';
import type { CharacterBuild, CharacterVisuals, FaceVariant, HairStyle, Look } from './data';
import { clamp, damp } from './util';

export type PoseMode = 'idle' | 'ski' | 'tuck' | 'air' | 'crash' | 'celebrate' | 'lose'
  | 'lobby' | 'carve' | 'deep' | 'jump' | 'land' | 'boost' | 'brake' | 'recover' | 'victory';
export interface Pose { mode: PoseMode; lean: number; speed01: number; crashP: number; t: number; squash: number; spin: number; boosted?: boolean; airTime?: number; brake?: boolean }

const lam = (c: number) => new THREE.MeshLambertMaterial({ color: c });

/** Shared procedural fabric weave used as a bump map on cloth surfaces.
 *  Module-level cached, never disposed (same rule as face textures). */
let fabricBumpTex: THREE.CanvasTexture | null = null;
function fabricBump(): THREE.CanvasTexture {
  if (fabricBumpTex) return fabricBumpTex;
  const c = document.createElement('canvas'); c.width = 64; c.height = 64;
  const g = c.getContext('2d')!;
  g.fillStyle = '#808080'; g.fillRect(0, 0, 64, 64);
  for (let y = 0; y < 64; y += 2) for (let x = 0; x < 64; x += 2) {
    const v = 104 + ((x + y) % 4 === 0 ? 44 : 0) + ((x * 7 + y * 13) % 17);
    g.fillStyle = `rgb(${v},${v},${v})`; g.fillRect(x, y, 2, 2);
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(3, 3);
  fabricBumpTex = t; return t;
}

/** Warm golden fresnel rim injected into a Standard/Physical material, so
 *  silhouettes catch sunset edge light (reference look) even where the
 *  scene rim light misses. One shared program per strength value. */
function warmRim<T extends THREE.MeshStandardMaterial>(m: T, strength = 0.15): T {
  m.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <emissivemap_fragment>',
      `#include <emissivemap_fragment>
       { float rimF = pow(1.0 - saturate(dot(normalize(normal), normalize(vViewPosition))), 3.0);
         totalEmissiveRadiance += vec3(1.0, 0.60, 0.30) * rimF * ${strength.toFixed(3)}; }`,
    );
  };
  m.customProgramCacheKey = () => 'warm-rim-' + strength.toFixed(3);
  return m;
}
const cyl = (r0: number, r1: number, h: number, seg = 8) => new THREE.CylinderGeometry(r0, r1, h, seg);

/** Deterministic RNG so rebuilt hair (messy/curly) looks identical every time. */
function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Shared geometries (e.g. one sphere for all curly puffs). Never registered in disposables. */
const sharedGeos = new Map<string, THREE.BufferGeometry>();
function sharedGeo<T extends THREE.BufferGeometry>(key: string, make: () => T): T {
  let g = sharedGeos.get(key) as T | undefined;
  if (!g) { g = make(); sharedGeos.set(key, g); }
  return g;
}

/**
 * Per-character face textures, lazy + module-level cached by skin/eye/face.
 * Cached textures are NEVER added to `disposables` (never disposed by clear()).
 *
 * UV note: the face plate is a SphereGeometry cap with flipY = false, so the
 * canvas is vertically flipped relative to the sphere: canvas top = chin,
 * canvas bottom = forehead. `fy(f)` maps face-space (0 = forehead, 1 = chin)
 * to canvas y accordingly.
 */
const faceTexCache = new Map<string, THREE.CanvasTexture>();
function faceTexture(skin: number, eyeColor: number, face: FaceVariant): THREE.CanvasTexture {
  const key = `${skin}-${eyeColor}-${face}`;
  const hit = faceTexCache.get(key);
  if (hit) return hit;
  const c = document.createElement('canvas'); c.width = 128; c.height = 128;
  const g = c.getContext('2d')!;
  const skinCss = '#' + new THREE.Color(skin).getHexString();
  const eyeCss = '#' + new THREE.Color(eyeColor).getHexString();
  const dark = '#' + new THREE.Color(skin).multiplyScalar(0.72).getHexString();
  const fy = (f: number) => (1 - f) * 128;
  g.fillStyle = skinCss; g.fillRect(0, 0, 128, 128);
  // cheek shading: soft darker wash toward the sides + jaw
  const shade = g.createRadialGradient(64, 64, 20, 64, 64, 95);
  shade.addColorStop(0, 'rgba(0,0,0,0)'); shade.addColorStop(1, 'rgba(120,50,20,0.22)');
  g.fillStyle = shade; g.fillRect(0, 0, 128, 128);
  if (face === 'round') { // rounder, rosier cheeks
    g.fillStyle = 'rgba(255,110,110,0.28)';
    g.beginPath(); g.ellipse(34, fy(0.62), 13, 9, 0, 0, 6.3); g.fill();
    g.beginPath(); g.ellipse(94, fy(0.62), 13, 9, 0, 0, 6.3); g.fill();
  }
  if (face === 'sharp') { // stronger jaw shading
    g.fillStyle = 'rgba(0,0,0,0.20)';
    g.beginPath(); g.moveTo(28, fy(0.55)); g.lineTo(100, fy(0.55)); g.lineTo(88, fy(1)); g.lineTo(40, fy(1)); g.closePath(); g.fill();
  }
  // brows
  g.fillStyle = '#2a1c12'; g.strokeStyle = '#2a1c12';
  for (const sx of [0, 1]) {
    const x0 = sx ? 76 : 30;
    g.save(); g.translate(x0 + 11, fy(0.2)); g.rotate(sx ? -0.12 : 0.12);
    g.fillRect(-11, -3, 22, 5); g.restore();
  }
  // eyes: white + iris (per-character eye colour) + pupil + glint
  for (const cx of [41, 87]) {
    const narrow = face === 'sharp' ? 0.7 : 1;
    g.fillStyle = '#ffffff';
    g.beginPath(); g.ellipse(cx, fy(0.35), 11, 7 * narrow, 0, 0, 6.3); g.fill();
    g.fillStyle = eyeCss;
    g.beginPath(); g.arc(cx, fy(0.35), 5, 0, 6.3); g.fill();
    g.fillStyle = '#14100c';
    g.beginPath(); g.arc(cx, fy(0.35), 2.4, 0, 6.3); g.fill();
    g.fillStyle = 'rgba(255,255,255,0.9)';
    g.beginPath(); g.arc(cx - 1.6, fy(0.35) - 1.8, 1.4, 0, 6.3); g.fill();
  }
  // nose shading + nostrils (a small modelled cone adds the silhouette)
  g.fillStyle = 'rgba(0,0,0,0.18)';
  g.fillRect(61, fy(0.58), 6, fy(0.42) - fy(0.58));
  g.fillStyle = dark;
  g.beginPath(); g.arc(58, fy(0.6), 2.2, 0, 6.3); g.fill();
  g.beginPath(); g.arc(70, fy(0.6), 2.2, 0, 6.3); g.fill();
  // mouth / lips
  if (face === 'bold') {
    g.fillStyle = '#8a2a30';
    g.beginPath(); g.ellipse(64, fy(0.8), 13, 4.5, 0, 0, 6.3); g.fill();
    g.fillStyle = '#5a1a20'; g.fillRect(53, fy(0.8) - 1, 22, 2);
  } else {
    g.strokeStyle = '#7a3a2a'; g.lineWidth = 2.5;
    g.beginPath(); g.moveTo(52, fy(0.8)); g.quadraticCurveTo(64, fy(0.8) + 5, 76, fy(0.8)); g.stroke();
  }
  if (face === 'freckles') { // deterministic dots across nose + cheeks
    const r = rng(0xf12ec5);
    g.fillStyle = 'rgba(120,60,20,0.55)';
    for (let i = 0; i < 26; i++) {
      const x = 38 + r() * 52, y = fy(0.52) + r() * (fy(0.68) - fy(0.52));
      g.beginPath(); g.arc(x, y, 1.3, 0, 6.3); g.fill();
    }
  }
  if (face === 'stubble') { // jaw stipple shading
    const r = rng(0x57ab1e);
    g.fillStyle = 'rgba(40,25,15,0.4)';
    for (let i = 0; i < 90; i++) {
      const x = 30 + r() * 68, y = fy(0.72) + r() * (fy(0.98) - fy(0.72));
      g.fillRect(x, y, 1.6, 1.6);
    }
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.flipY = false;
  faceTexCache.set(key, t);
  return t;
}

function skiTexture(color: number, kind: string): THREE.CanvasTexture {
  const c = document.createElement('canvas'); c.width = 64; c.height = 256;
  const g = c.getContext('2d')!;
  const col = new THREE.Color(color);
  g.fillStyle = '#' + col.getHexString(); g.fillRect(0, 0, 64, 256);
  const lum = col.r * 0.3 + col.g * 0.59 + col.b * 0.11;
  const acc = lum > 0.6 ? '#1a1c24' : '#ffffff';
  // lengthwise sheen: darker tail, brighter forebody; dark edge rails
  const grad = g.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0, 'rgba(255,255,255,0.20)'); grad.addColorStop(0.55, 'rgba(255,255,255,0)');
  grad.addColorStop(1, 'rgba(0,0,0,0.22)'); g.fillStyle = grad; g.fillRect(0, 0, 64, 256);
  g.fillStyle = 'rgba(10,12,18,0.55)'; g.fillRect(0, 0, 4, 256); g.fillRect(60, 0, 4, 256);
  g.fillStyle = acc; g.strokeStyle = acc;
  switch (kind) {
    case 'stripes': g.fillRect(18, 0, 8, 256); g.fillRect(38, 0, 8, 256); break;
    case 'checker': for (let y = 0; y < 16; y++) for (let x = 0; x < 4; x++) if ((x + y) % 2 === 0) g.fillRect(x * 16, y * 16, 16, 16); break;
    case 'chevron': g.lineWidth = 8; for (let y = 10; y < 256; y += 36) { g.beginPath(); g.moveTo(8, y + 18); g.lineTo(32, y); g.lineTo(56, y + 18); g.stroke(); } break;
    case 'flame': g.fillStyle = '#ff9a1a'; for (let i = 0; i < 6; i++) { g.beginPath(); g.moveTo(0, 256 - i * 30); g.lineTo(32, 256 - i * 30 - 70 - (i % 2) * 30); g.lineTo(64, 256 - i * 30); g.fill(); } g.fillStyle = '#ffe14a'; for (let i = 0; i < 4; i++) { g.beginPath(); g.moveTo(10, 256 - i * 40); g.lineTo(32, 256 - i * 40 - 50); g.lineTo(54, 256 - i * 40); g.fill(); } break;
    case 'stars': for (let i = 0; i < 24; i++) { g.beginPath(); g.arc((i * 37) % 64, (i * 53) % 256, 2 + (i % 3), 0, 6.3); g.fill(); } break;
    case 'camo': for (let i = 0; i < 18; i++) { g.fillStyle = i % 2 ? 'rgba(0,0,0,0.28)' : 'rgba(255,255,255,0.4)'; g.beginPath(); g.ellipse((i * 41) % 64, (i * 67) % 256, 14, 22, i, 0, 6.3); g.fill(); } break;
  }
  // design furniture over every kind: centre pinstripe, tip diamond,
  // dark binding zone mid-ski and a diagonal gloss streak
  g.globalAlpha = 0.5; g.fillStyle = acc; g.fillRect(30, 0, 4, 256); g.globalAlpha = 1;
  g.save(); g.translate(32, 30); g.rotate(Math.PI / 4); g.fillRect(-8, -8, 16, 16); g.restore();
  g.fillStyle = 'rgba(12,14,20,0.72)'; g.fillRect(8, 104, 48, 52);
  g.strokeStyle = acc; g.lineWidth = 2; g.strokeRect(10, 106, 44, 48);
  g.fillStyle = 'rgba(255,255,255,0.16)';
  g.beginPath(); g.moveTo(6, 256); g.lineTo(30, 60); g.lineTo(42, 60); g.lineTo(24, 256); g.closePath(); g.fill();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function jacketTexture(jacket: number, accent: number): THREE.CanvasTexture {
  const c = document.createElement('canvas'); c.width = 128; c.height = 128;
  const g = c.getContext('2d')!;
  const accCss = '#' + new THREE.Color(accent).getHexString();
  g.fillStyle = '#' + new THREE.Color(jacket).getHexString(); g.fillRect(0, 0, 128, 128);
  g.fillStyle = accCss;
  g.fillRect(60, 0, 8, 128); // centre zip
  g.fillStyle = 'rgba(255,255,255,0.14)'; g.fillRect(0, 0, 128, 16); // shoulder highlight
  g.fillStyle = 'rgba(0,0,0,0.12)'; g.fillRect(0, 112, 128, 16); // hem shade
  // pocket lines
  g.fillStyle = 'rgba(0,0,0,0.28)'; g.fillRect(12, 84, 26, 3); g.fillRect(90, 84, 26, 3);
  // seam stitching (dashed side seams)
  g.strokeStyle = 'rgba(255,255,255,0.35)'; g.lineWidth = 2; g.setLineDash([4, 4]);
  g.beginPath(); g.moveTo(20, 20); g.lineTo(20, 108); g.moveTo(108, 20); g.lineTo(108, 108); g.stroke(); g.setLineDash([]);
  // chest logo block
  g.fillStyle = accCss; g.fillRect(84, 26, 22, 14);
  g.fillStyle = 'rgba(0,0,0,0.35)'; g.fillRect(88, 30, 14, 6);
  // quilted shell bands + darker side panels (wrap shading baked in)
  g.fillStyle = 'rgba(0,0,0,0.10)';
  for (const y of [34, 58, 82]) g.fillRect(0, y, 128, 3);
  g.fillStyle = 'rgba(255,255,255,0.10)';
  for (const y of [37, 61, 85]) g.fillRect(0, y, 128, 2);
  const side = g.createLinearGradient(0, 0, 128, 0);
  side.addColorStop(0, 'rgba(0,0,0,0.26)'); side.addColorStop(0.28, 'rgba(0,0,0,0)');
  side.addColorStop(0.72, 'rgba(0,0,0,0)'); side.addColorStop(1, 'rgba(0,0,0,0.26)');
  g.fillStyle = side; g.fillRect(0, 0, 128, 128);
  // reflective chest stripe + fabric speckle
  g.fillStyle = 'rgba(255,255,255,0.55)'; g.fillRect(0, 46, 128, 3);
  const r = rng(0xfab12c);
  for (let i = 0; i < 260; i++) {
    g.fillStyle = r() > 0.5 ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.06)';
    g.fillRect(r() * 128, r() * 128, 1.6, 1.6);
  }
  // cuff bands
  g.fillStyle = 'rgba(0,0,0,0.18)'; g.fillRect(0, 100, 128, 6);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function pantsTexture(color: number, accent: number): THREE.CanvasTexture {
  const c = document.createElement('canvas'); c.width = 128; c.height = 128;
  const g = c.getContext('2d')!;
  g.fillStyle = '#' + new THREE.Color(color).getHexString(); g.fillRect(0, 0, 128, 128);
  const side = g.createLinearGradient(0, 0, 128, 0);
  side.addColorStop(0, 'rgba(0,0,0,0.30)'); side.addColorStop(0.3, 'rgba(0,0,0,0)');
  side.addColorStop(0.7, 'rgba(0,0,0,0)'); side.addColorStop(1, 'rgba(0,0,0,0.30)');
  g.fillStyle = side; g.fillRect(0, 0, 128, 128);
  // accent side stripe, stitched seams, knee scuff band, reflective hem line
  g.fillStyle = '#' + new THREE.Color(accent).getHexString(); g.fillRect(2, 0, 5, 128); g.fillRect(121, 0, 5, 128);
  g.strokeStyle = 'rgba(255,255,255,0.30)'; g.lineWidth = 2; g.setLineDash([4, 4]);
  g.beginPath(); g.moveTo(16, 0); g.lineTo(16, 128); g.moveTo(112, 0); g.lineTo(112, 128); g.stroke(); g.setLineDash([]);
  g.fillStyle = 'rgba(0,0,0,0.16)'; g.fillRect(0, 56, 128, 14);
  g.fillStyle = 'rgba(255,255,255,0.14)'; g.fillRect(0, 54, 128, 2);
  g.fillStyle = 'rgba(255,255,255,0.5)'; g.fillRect(0, 116, 128, 3);
  g.fillStyle = 'rgba(0,0,0,0.22)'; g.fillRect(0, 120, 128, 8);
  const r = rng(0x9a175);
  for (let i = 0; i < 200; i++) {
    g.fillStyle = r() > 0.5 ? 'rgba(255,255,255,0.045)' : 'rgba(0,0,0,0.06)';
    g.fillRect(r() * 128, r() * 128, 1.6, 1.6);
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export class SkierModel {
  root = new THREE.Group();
  private lean = new THREE.Group(); private tumble = new THREE.Group(); private rig = new THREE.Group();
  private hips = new THREE.Group(); private torso = new THREE.Group(); private head = new THREE.Group();
  private legs: { thigh: THREE.Group; knee: THREE.Group; boot: THREE.Mesh }[] = [];
  private arms: { sh: THREE.Group; el: THREE.Group }[] = [];
  private dyn: THREE.Group[] = [];
  private disposables: { dispose(): void }[] = [];
  private fpHide: THREE.Object3D[] = []; // head/neck/collar: moved to layer 2 in first-person
  private capePivot: THREE.Group | null = null; private scarfTail: THREE.Group | null = null; private tailPivot: THREE.Group | null = null;
  private skis: THREE.Group = new THREE.Group(); private skiGroups: THREE.Group[] = [];
  private poles: THREE.Group[] = [];
  private look: Look;
  private charBuild: CharacterBuild = { height: 1, bulk: 1 };
  private charV: CharacterVisuals | undefined;
  /** Leg length (0.96 * height); the IK in update() is parameterised on this. */
  private legLen = 0.96;
  private hairRest: THREE.Group | null = null;
  private hairPivots: THREE.Group[] = [];
  // animated state
  private st = { crouch: 0.3, pitch: 0.3, armUp: -0.5, armOut: 0.2, elbow: 1, roll: 0, bob: 0, split: 0, pole: -0.7, wedge: 0 };
  private tumbleX = 0;

  constructor(look: Look = DEFAULT_LOOK, build: CharacterBuild = { height: 1, bulk: 1 }, char?: CharacterVisuals) {
    this.look = look; this.charBuild = build; this.charV = char;
    this.root.add(this.lean); this.lean.add(this.tumble); this.tumble.position.y = 0.9;
    this.tumble.add(this.rig); this.rig.position.y = -0.9;
    this.build();
  }

  private lookKey = '';
  setLook(look: Look, build?: CharacterBuild, char?: CharacterVisuals) {
    // Skip the full rebuild when nothing visual changed (menu/garage effects
    // re-fire on unrelated save writes; rebuilding hundreds of meshes per
    // click was a visible stall).
    const key = JSON.stringify([look, build ?? this.charBuild, char ?? this.charV]);
    if (key === this.lookKey) return;
    this.lookKey = key;
    this.look = look;
    if (build) this.charBuild = build;
    if (char) this.charV = char;
    this.clear(); this.build();
  }
  private clear() {
    this.rig.clear(); this.skis = new THREE.Group(); this.skiGroups = []; this.legs = []; this.arms = []; this.poles = [];
    this.hips = new THREE.Group(); this.torso = new THREE.Group(); this.head = new THREE.Group();
    this.capePivot = this.scarfTail = this.tailPivot = null; this.fpHide = [];
    this.hairRest = null; this.hairPivots = [];
    this.disposables.forEach((d) => d.dispose()); this.disposables = []; this.matCache.clear();
  }
  private matCache = new Map<string, THREE.Material>();
  private mat(c: number) {
    const k = 'l' + c; let m = this.matCache.get(k);
    if (!m) { m = lam(c); this.matCache.set(k, m); this.disposables.push(m); }
    return m;
  }
  /** PBR material for hero surfaces (jacket/skin/boots/skis/lens); small
   *  accessories stay Lambert via mat() to keep per-racer cost modest. */
  private matStd(c: number, roughness: number, metalness = 0, rim = 0.14, fabric = false) {
    const ck = `s${c}|${roughness}|${metalness}|${rim}|${fabric ? 1 : 0}`;
    const hit = this.matCache.get(ck); if (hit) return hit as THREE.MeshStandardMaterial;
    // Lift near-black colours slightly toward warm grey so dark kit still
    // separates from shadow and picks up the golden rim (identity kept).
    const col = new THREE.Color(c);
    const lum = col.r * 0.3 + col.g * 0.59 + col.b * 0.11;
    if (lum < 0.16) col.lerp(new THREE.Color(0x9a7a5f), (0.16 - lum) * 0.55);
    const m = new THREE.MeshStandardMaterial({ color: col, roughness, metalness });
    if (fabric) { m.bumpMap = fabricBump(); m.bumpScale = 0.02; }
    warmRim(m, rim);
    this.matCache.set(ck, m); this.disposables.push(m); return m;
  }
  private geo<T extends THREE.BufferGeometry>(g: T): T { this.disposables.push(g); return g; }
  private mesh(g: THREE.BufferGeometry, m: THREE.Material, parent: THREE.Object3D, x = 0, y = 0, z = 0) {
    const me = new THREE.Mesh(this.geo(g), m); me.position.set(x, y, z); me.castShadow = true; parent.add(me); return me;
  }
  /** Mesh from a module-level shared geometry — the geometry is NOT registered in disposables. */
  private meshShared(g: THREE.BufferGeometry, m: THREE.Material, parent: THREE.Object3D, x = 0, y = 0, z = 0) {
    const me = new THREE.Mesh(g, m); me.position.set(x, y, z); me.castShadow = true; parent.add(me); return me;
  }

  private build() {
    const L = this.look;
    const ski = itemById(L.ski)?.d ?? { len: 1.7, w: 0.11 };
    const col = itemById(L.skiColor)?.d.color ?? 0xe83030;
    const design = itemById(L.skiDesign)?.d.kind ?? 'solid';
    // Jacket/pants split (falls back to the legacy outfit item during transition).
    const legacy = itemById((L as unknown as { outfit?: string }).outfit ?? '')?.d;
    const jk = itemById(L.jacket)?.d ?? legacy ?? { jacket: 0x2a62d6, pants: 0x1c2a4a, accent: 0xffffff, style: 'tech' };
    const pt = itemById(L.pants)?.d ?? { color: jk.pants ?? 0x1c2a4a, wide: false };
    const hm = itemById(L.helmet)?.d ?? { color: 0xffffff, style: 'classic' };
    const hw = itemById(L.headwear)?.d ?? { kind: 'none', color: 0xd64a4a };
    const hr = itemById(L.hair)?.d ?? { style: 'fade', color: 0x2a1c12 };
    const gg = itemById(L.goggles)?.d ?? { lens: 0xff9a2a, frame: 0x1a1c24 };
    const gs = itemById(L.glasses)?.d ?? { lens: 0, frame: 0 };
    const fa = itemById(L.faceAcc)?.d ?? { kind: 'none', color: 0x1a1c24 };
    const gl = itemById(L.gloves)?.d ?? { color: 0x1a1c24 };
    const bt = itemById(L.boots)?.d ?? { color: 0x24262e };
    const bk = itemById(L.back)?.d ?? { kind: 'none', color: 0x2f7be8 };
    const sp = itemById(L.special)?.d ?? { kind: 'none', color: 0xff4a3a };
    // Back/special split (falls back to the legacy accessory item during transition).
    const legacyAc = itemById((L as unknown as { accessory?: string }).accessory ?? '')?.d;
    const backD = bk.kind !== 'none' || !legacyAc ? bk : { kind: legacyAc.kind === 'backpack' || legacyAc.kind === 'cape' ? legacyAc.kind : 'none', color: legacyAc.color ?? 0x2f7be8 };
    const spD = sp.kind !== 'none' || !legacyAc ? sp : { kind: legacyAc.kind === 'scarf' || legacyAc.kind === 'antenna' || legacyAc.kind === 'tail' ? legacyAc.kind : 'none', color: legacyAc.color ?? 0xff4a3a };

    const h = this.charBuild.height, bulk = this.charBuild.bulk;
    this.legLen = 0.96 * h;
    const legSeg = 0.48 * h;
    const wide = pt.wide ? 1.15 : 1;

    // Character visuals: defaults when no character is selected.
    const ch = this.charV;
    const skinCol = ch?.skin ?? 0xf0c29a;
    const eyeCol = ch?.eyeColor ?? 0x3a2a1a;
    const faceVar: FaceVariant = ch?.face ?? 'soft';
    const hairCol = ch?.hairColor ?? hr.color ?? 0x2a1c12;

    const jacket = this.matStd(jk.jacket, 0.68, 0, 0.20, true), accent = this.matStd(jk.accent, 0.55, 0, 0.16, true);
    const skin = this.matStd(skinCol, 0.58, 0, 0.12), bootM = this.matStd(bt.color, 0.52, 0.02, 0.18), gloveM = this.matStd(gl.color, 0.85, 0, 0.16, true); // boot=matte rubber/plastic, glove=fabric
    const tex = skiTexture(col, design); this.disposables.push(tex);
    const skiTop = warmRim(new THREE.MeshPhysicalMaterial({ map: tex, roughness: 0.3, metalness: 0.05, clearcoat: 0.75, clearcoatRoughness: 0.22 }), 0.20); this.disposables.push(skiTop);
    const skiBase = this.matStd(new THREE.Color(col).multiplyScalar(0.7).getHex(), 0.45, 0.1);
    const poleM = this.matStd(0x9aa4b2, 0.32, 0.85);
    const darkM = this.matStd(0x1c1f26, 0.55, 0.1);

    const pantsTex = pantsTexture(pt.color, jk.accent); this.disposables.push(pantsTex);
    const pants = warmRim(new THREE.MeshPhysicalMaterial({ map: pantsTex, roughness: 0.86, sheen: 0.45, sheenRoughness: 0.85, bumpMap: fabricBump(), bumpScale: 0.02 }), 0.17);
    this.disposables.push(pants);
    // skis (stance ±0.15 matches thigh x below so boots sit centred on skis)
    const len = ski.len, w = ski.w;
    for (const sx of [-0.15, 0.15]) {
      const g = new THREE.Group(); g.position.set(sx, 0.03, -0.12);
      const body = this.mesh(new THREE.BoxGeometry(w, 0.035, len), [skiBase, skiBase, skiTop, skiBase, skiBase, skiBase] as any, g);
      body.castShadow = true; body.receiveShadow = true; // boot shadow grounds the contact
      const tip = this.mesh(new THREE.BoxGeometry(w, 0.03, 0.3), skiTop, g, 0, 0.045, -len / 2 - 0.05); tip.rotation.x = 0.38;
      const tail = this.mesh(new THREE.BoxGeometry(w, 0.028, 0.16), skiTop, g, 0, 0.028, len / 2 + 0.05); tail.rotation.x = -0.28;
      // binding plate + toe/heel blocks under the boot (boot centre z=-0.06 => local +0.06)
      this.mesh(new THREE.BoxGeometry(w * 0.82, 0.018, 0.42), darkM, g, 0, 0.027, 0.06);
      this.mesh(new THREE.BoxGeometry(0.09, 0.055, 0.09), darkM, g, 0, 0.05, -0.13);
      this.mesh(new THREE.BoxGeometry(0.09, 0.065, 0.08), accent, g, 0, 0.055, 0.24);
      // steel edges, tip protector cap and binding brake arms (metal = poleM)
      for (const ex of [-1, 1]) {
        this.mesh(new THREE.BoxGeometry(0.008, 0.02, len * 0.96), poleM, g, ex * (w / 2 - 0.004), -0.008, 0);
        const brakeArm = this.mesh(new THREE.BoxGeometry(0.012, 0.01, 0.16), poleM, g, ex * (w / 2 + 0.018), 0.012, 0.16);
        brakeArm.rotation.y = ex * 0.35;
      }
      const tipCap = this.mesh(new THREE.BoxGeometry(w * 1.02, 0.036, 0.07), darkM, g, 0, 0.082, -len / 2 - 0.17);
      tipCap.rotation.x = 0.4;
      // binding screws / DIN window detail
      this.mesh(new THREE.BoxGeometry(0.03, 0.012, 0.05), poleM, g, 0, 0.082, -0.13);
      this.skiGroups.push(g);
      this.skis.add(g);
    }
    this.rig.add(this.skis);

    // hips / legs
    this.rig.add(this.hips);
    const pantsDark = this.matStd(new THREE.Color(pt.color).multiplyScalar(0.78).getHex(), 0.85, 0, 0.14, true);
    for (const sx of [-0.15, 0.15]) {
      const thigh = new THREE.Group(); thigh.position.set(sx, 0, 0); this.hips.add(thigh);
      this.mesh(cyl(0.098 * wide, 0.078 * wide, legSeg, 10), pants, thigh, 0, -legSeg / 2, 0);
      const knee = new THREE.Group(); knee.position.y = -legSeg; thigh.add(knee);
      const kneeBall = this.meshShared(sharedGeo('knee', () => new THREE.SphereGeometry(0.08, 10, 8)), pantsDark, knee, 0, 0, -0.014);
      kneeBall.scale.set(wide, 0.9, 0.95);
      // articulated knee pad panel + thigh cargo pocket (front of leg)
      const kneePad = this.mesh(new THREE.BoxGeometry(0.11 * wide, 0.13, 0.025), accent, knee, 0, -0.02, -0.082);
      kneePad.rotation.x = 0.15;
      this.mesh(new THREE.BoxGeometry(0.1 * wide, 0.09, 0.02), pantsDark, thigh, 0, -legSeg * 0.42, -0.088);
      this.mesh(new THREE.BoxGeometry(0.1 * wide, 0.014, 0.012), accent, thigh, 0, -legSeg * 0.42 + 0.045, -0.096);
      this.mesh(cyl(0.076 * wide, 0.064 * wide, legSeg, 10), pants, knee, 0, -legSeg / 2, 0);
      // pants cuff gripping the boot shaft
      this.mesh(cyl(0.072 * wide, 0.078 * wide, 0.1, 10), pantsDark, knee, 0, -legSeg + 0.1 * h, 0);
      const boot = this.mesh(new THREE.BoxGeometry(0.16, 0.19, 0.39), bootM, knee, 0, -0.53 * h, -0.06);
      boot.scale.x = bulk; boot.userData.keep = true; // animated in update()
      // boot detail as children so pose rotation carries them: sole, toe cap,
      // forward-leaning shin cuff and two buckle straps in the jacket accent.
      this.mesh(new THREE.BoxGeometry(0.16, 0.028, 0.4), darkM, boot, 0, -0.088, 0); // sole bottom ≈ ski top
      const toe = this.meshShared(sharedGeo('bootToe', () => new THREE.SphereGeometry(0.075, 10, 8)), bootM, boot, 0, -0.045, -0.19);
      toe.scale.set(1, 0.72, 0.9);
      const cuff = this.mesh(new THREE.BoxGeometry(0.16, 0.17, 0.2), bootM, boot, 0, 0.12, 0.045);
      cuff.rotation.x = 0.18;
      for (const by of [0.02, 0.13]) {
        this.mesh(new THREE.BoxGeometry(0.175, 0.028, 0.21), accent, boot, 0, by, by > 0.1 ? 0.045 : -0.02);
        this.mesh(new THREE.BoxGeometry(0.05, 0.036, 0.03), poleM, boot, 0.085, by, by > 0.1 ? 0.02 : -0.05); // metal buckle clasp
      }
      this.mesh(new THREE.BoxGeometry(0.15, 0.05, 0.09), darkM, boot, 0, -0.07, 0.16); // heel block
      this.mesh(new THREE.BoxGeometry(0.13, 0.035, 0.05), poleM, boot, 0, -0.082, -0.19); // metal toe lug
      this.mesh(new THREE.BoxGeometry(0.13, 0.035, 0.045), poleM, boot, 0, -0.082, 0.185); // metal heel lug
      const spoiler = this.mesh(new THREE.BoxGeometry(0.15, 0.12, 0.025), bootM, boot, 0, 0.17, 0.145);
      spoiler.rotation.x = -0.22; // rear cuff spoiler
      const shinStripe = this.mesh(new THREE.BoxGeometry(0.045, 0.15, 0.012), accent, boot, 0, 0.12, -0.062);
      shinStripe.rotation.x = 0.18;
      const pull = this.mesh(new THREE.TorusGeometry(0.032, 0.009, 4, 10), accent, boot, 0, 0.2, 0.15);
      pull.rotation.x = 0.5;
      this.legs.push({ thigh, knee, boot });
    }
    // torso (tapered, textured jacket)
    this.hips.add(this.torso);
    const hipsBox = this.mesh(new THREE.BoxGeometry(0.39, 0.21, 0.24), pants, this.hips, 0, 0.04, 0);
    hipsBox.scale.x = bulk;
    const jacketTex = jacketTexture(jk.jacket, jk.accent); this.disposables.push(jacketTex);
    const jacketM = warmRim(new THREE.MeshPhysicalMaterial({ map: jacketTex, roughness: 0.72, sheen: 0.55, sheenRoughness: 0.8, bumpMap: fabricBump(), bumpScale: 0.02 }), 0.21); this.disposables.push(jacketM);
    const torsoM = this.mesh(cyl(0.235, 0.185, 0.5, 14), jacketM, this.torso, 0, 0.3, 0);
    torsoM.scale.set(bulk, 1, 0.72 * bulk);
    torsoM.receiveShadow = true;
    this.mesh(new THREE.BoxGeometry(0.39, 0.08, 0.26), accent, this.torso, 0, 0.12, 0);
    this.mesh(new THREE.BoxGeometry(0.11, 0.34, 0.01), accent, this.torso, 0, 0.35, -0.158);
    // chest volume so the jacket reads padded, not a tube
    const chest = this.meshShared(sharedGeo('chest', () => new THREE.SphereGeometry(0.21, 12, 10)), jacket, this.torso, 0, 0.38, -0.01);
    chest.scale.set(bulk * 1.02, 0.92, 0.72 * bulk);
    // modelled zipper: teeth strip, slider + pull tab, storm flap edge
    this.mesh(new THREE.BoxGeometry(0.022, 0.4, 0.014), darkM, this.torso, 0, 0.34, -0.17);
    this.mesh(new THREE.BoxGeometry(0.034, 0.045, 0.02), poleM, this.torso, 0, 0.5, -0.172);
    const pullTab = this.mesh(new THREE.BoxGeometry(0.016, 0.05, 0.008), accent, this.torso, 0, 0.46, -0.18);
    pullTab.rotation.x = 0.3;
    for (const sx of [-1, 1]) {
      // diagonal pocket zips + side panel seam + shoulder panel stripe
      const pz = this.mesh(new THREE.BoxGeometry(0.11, 0.016, 0.012), darkM, this.torso, sx * 0.13, 0.2, -0.145);
      pz.rotation.z = sx * 0.5;
      this.mesh(new THREE.BoxGeometry(0.014, 0.36, 0.012), accent, this.torso, sx * 0.205 * bulk, 0.32, -0.06);
      const shStripe = this.mesh(new THREE.BoxGeometry(0.13, 0.03, 0.1), accent, this.torso, sx * 0.21 * bulk, 0.535, 0);
      shStripe.rotation.z = -sx * 0.35;
    }
    // hem drawcord
    const hem = this.mesh(new THREE.TorusGeometry(0.19, 0.014, 6, 16), darkM, this.torso, 0, 0.075, 0);
    hem.rotation.x = Math.PI / 2; hem.scale.set(bulk, 0.72 * bulk, 1);
    // raised collar + shoulder caps so arms grow out of the jacket, not beside it
    const collar = this.mesh(new THREE.TorusGeometry(0.11, 0.045, 8, 14), jacket, this.torso, 0, 0.555, 0);
    collar.rotation.x = Math.PI / 2 - 0.18; collar.scale.set(bulk, 0.82, 1);
    this.fpHide.push(collar);
    for (const sx of [-1, 1]) {
      const cap = this.meshShared(sharedGeo('shoulder', () => new THREE.SphereGeometry(0.107, 10, 8)), jacket, this.torso, sx * 0.25 * bulk, 0.5, 0);
      cap.scale.set(1, 0.92, 0.95);
    }
    // jacket layering by style
    if (jk.style === 'puffer') {
      for (const y of [0.16, 0.3, 0.44]) {
        const ring = this.mesh(new THREE.TorusGeometry(0.22, 0.02, 6, 14), jacket, this.torso, 0, y, 0);
        ring.rotation.x = Math.PI / 2; ring.scale.set(1, 0.68, 1);
      }
    } else if (jk.style === 'hoodie') {
      const hood = this.mesh(new THREE.TorusGeometry(0.13, 0.05, 6, 12), jacket, this.torso, 0, 0.56, 0.05);
      hood.rotation.x = 0.5;
    } else if (jk.style === 'race') {
      const stripeCol = new THREE.Color(jk.accent).multiplyScalar(0.55).getHex();
      this.mesh(new THREE.BoxGeometry(0.07, 0.42, 0.015), this.mat(stripeCol), this.torso, 0, 0.3, -0.16);
    }
    // head
    this.head.position.set(0, 0.7, 0); this.torso.add(this.head);
    const skull = this.mesh(new THREE.SphereGeometry(0.15, 16, 12), skin, this.head, 0, 0.05, 0);
    skull.scale.set(0.94, 1.04, 0.98); // slightly oval head, less ball-like
    this.fpHide.push(this.mesh(cyl(0.055, 0.068, 0.12, 10), skin, this.torso, 0, 0.58, 0)); // neck (hidden in FP)
    this.buildFace(skin, skinCol, eyeCol, faceVar);
    const helmetStyle = hm.style ?? 'classic';
    if (helmetStyle !== 'none') {
      this.buildHelmet(hm);
    } else {
      // No hard helmet: hair + headwear show.
      this.buildHair(hr.style ?? 'fade', hairCol);
      const hwKind = hw.kind ?? 'none';
      if (hwKind === 'beanie' && this.hairRest) this.hairRest.visible = false; // fringe only under a beanie
      if (hwKind !== 'none') this.buildHeadwear(hwKind, hw.color ?? 0xd64a4a);
    }
    this.buildFacewear(gg, gs);
    this.buildFaceAcc(fa);
    // arms
    for (const sx of [-1, 1]) {
      const sh = new THREE.Group(); sh.position.set(sx * 0.275 * bulk, 0.5, 0); this.torso.add(sh);
      this.mesh(cyl(0.076, 0.062, 0.3, 10), jacket, sh, 0, -0.15, 0);
      const el = new THREE.Group(); el.position.y = -0.3; sh.add(el);
      this.meshShared(sharedGeo('elbow', () => new THREE.SphereGeometry(0.064, 10, 8)), jacket, el, 0, 0, 0);
      const elbowPad = this.mesh(new THREE.BoxGeometry(0.09, 0.11, 0.025), accent, el, 0, -0.02, 0.058);
      elbowPad.rotation.x = -0.2;
      this.mesh(cyl(0.061, 0.052, 0.3, 10), jacket, el, 0, -0.15, 0);
      this.mesh(cyl(0.06, 0.058, 0.045, 10), accent, el, 0, -0.2, 0); // forearm band
      // glove cuff + mitten with thumb, gripping the pole
      this.mesh(cyl(0.064, 0.068, 0.07, 10), accent, el, 0, -0.27, 0);
      const mitt = this.meshShared(sharedGeo('mitt', () => new THREE.SphereGeometry(0.075, 10, 8)), gloveM, el, 0, -0.35, -0.01);
      mitt.scale.set(0.9, 1.12, 1);
      const thumb = this.meshShared(sharedGeo('thumb', () => new THREE.SphereGeometry(0.032, 8, 6)), gloveM, el, -sx * 0.055, -0.33, -0.045);
      thumb.scale.set(0.8, 1.3, 0.8); thumb.rotation.z = sx * 0.5;
      // knuckle pad + finger grooves on the mitt front
      const knuckle = this.mesh(new THREE.BoxGeometry(0.1, 0.045, 0.03), accent, el, 0, -0.31, -0.062);
      knuckle.rotation.x = 0.35;
      for (const fx of [-0.032, 0, 0.032]) {
        const groove = this.mesh(new THREE.BoxGeometry(0.008, 0.07, 0.012), darkM, el, fx, -0.39, -0.068);
        groove.rotation.x = 0.25;
      }
      const pole = new THREE.Group(); pole.position.set(0, -0.35, -0.01); el.add(pole);
      this.mesh(cyl(0.021, 0.021, 0.17, 8), darkM, pole, 0, 0.02, 0); // rubber grip through the mitt
      for (const gy of [0.07, 0.02, -0.03]) this.mesh(new THREE.TorusGeometry(0.022, 0.005, 4, 10), accent, pole, 0, gy, 0).rotation.x = Math.PI / 2; // grip ridges
      const strapLoop = this.mesh(new THREE.TorusGeometry(0.045, 0.007, 4, 12), darkM, pole, sx * 0.035, 0.1, 0.02);
      strapLoop.rotation.set(0.4, sx * 0.5, sx * 0.4); // wrist strap loop
      this.mesh(cyl(0.011, 0.009, 1.25, 6), poleM, pole, 0, -0.55, 0);
      this.mesh(cyl(0.014, 0.014, 0.09, 8), accent, pole, 0, -0.32, 0); // shaft graphic band
      this.mesh(new THREE.TorusGeometry(0.058, 0.01, 4, 12), darkM, pole, 0, -1.08, 0).rotation.x = Math.PI / 2; // basket rim
      this.mesh(cyl(0.05, 0.058, 0.012, 10), darkM, pole, 0, -1.085, 0); // basket disc
      const spike = this.mesh(new THREE.ConeGeometry(0.014, 0.07, 6), poleM, pole, 0, -1.2, 0);
      spike.rotation.x = Math.PI;
      pole.rotation.x = -0.55;
      this.poles.push(pole);
      this.arms.push({ sh, el });
    }
    this.fpHide.push(this.head);
    this.buildAccessory(backD);
    this.buildAccessory(spD);
    this.mergeStatic();
    // Shadow pass cost: only parts big enough to register in a 1024-2048px
    // shadow map cast. Tiny detail (grip ridges, grooves, straps, buckles,
    // steel edges) was ~half the racer meshes re-drawn into the shadow map
    // for no visible shadow; body/limbs/head/skis/poles still cast.
    this.rig.traverse((o) => {
      const me = o as THREE.Mesh;
      if (!me.isMesh) return;
      const g = me.geometry;
      if (!g.boundingSphere) g.computeBoundingSphere();
      const r = (g.boundingSphere?.radius ?? 0) * Math.max(me.scale.x, me.scale.y, me.scale.z);
      me.castShadow = r >= 0.085;
    });
  }

  /** Merge each animated group's direct static meshes by material.
   *  A skier was ~80 draw calls (x6 racers + shadow pass = the bulk of the
   *  frame); merging per rig group keeps every joint animated while cutting
   *  calls several-fold. Subgroups (hair/cape pivots, boot) are untouched. */
  private mergeStatic() {
    const groups: THREE.Object3D[] = [];
    this.rig.traverse((o) => { if ((o as THREE.Group).isGroup) groups.push(o); });
    for (const g of groups) {
      const meshes = g.children.filter((c) => (c as THREE.Mesh).isMesh && !c.userData.keep) as THREE.Mesh[];
      if (meshes.length < 2) continue;
      const byMat = new Map<THREE.Material, THREE.Mesh[]>();
      for (const m of meshes) {
        const mat = m.material as THREE.Material;
        const arr = byMat.get(mat) ?? []; arr.push(m); byMat.set(mat, arr);
      }
      for (const [mat, arr] of byMat) {
        if (arr.length < 2) continue;
        const parts = arr.map((m) => {
          m.updateMatrix();
          const geo = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone();
          // normalise attribute sets so mergeGeometries accepts every part
          for (const name of Object.keys(geo.attributes))
            if (name !== 'position' && name !== 'normal' && name !== 'uv') geo.deleteAttribute(name);
          if (!geo.attributes.uv) {
            const n = geo.attributes.position.count;
            geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n * 2), 2));
          }
          geo.applyMatrix4(m.matrix);
          return geo;
        });
        const merged = mergeGeometries(parts);
        parts.forEach((p) => p.dispose());
        if (!merged) continue;
        const mesh = new THREE.Mesh(merged, mat);
        mesh.castShadow = true; mesh.receiveShadow = arr.some((m) => m.receiveShadow);
        this.disposables.push(merged);
        for (const m of arr) g.remove(m);
        g.add(mesh);
      }
    }
  }

  /** Face: textured spherical-cap plate + modelled nose, ears, brow ridges. */
  private buildFace(skin: THREE.Material, skinCol: number, eyeCol: number, faceVar: FaceVariant) {
    const tex = faceTexture(skinCol, eyeCol, faceVar); // cached texture: NOT added to disposables
    const faceM = warmRim(new THREE.MeshStandardMaterial({ map: tex, roughness: 0.58 }), 0.10); this.disposables.push(faceM);
    // Cap facing -z (phi 3π/2), forehead θ≈1.05 to chin θ≈2.10.
    const plate = this.mesh(new THREE.SphereGeometry(0.152, 14, 8, Math.PI * 1.5 - 0.55, 1.1, 1.05, 1.05), faceM, this.head, 0, 0.05, 0);
    plate.scale.set(0.94, 1.04, 0.98); // match the oval skull so the plate hugs it
    const nose = this.mesh(new THREE.ConeGeometry(0.022, 0.06, 6), skin, this.head, 0, 0.03, -0.155);
    nose.rotation.x = -Math.PI / 2;
    for (const sx of [-1, 1]) this.meshShared(sharedGeo('ear', () => new THREE.SphereGeometry(0.035, 8, 6)), skin, this.head, sx * 0.148, 0.05, 0);
    const browM = this.mat(new THREE.Color(skinCol).multiplyScalar(0.82).getHex());
    for (const sx of [-1, 1]) {
      const b = this.mesh(new THREE.BoxGeometry(0.055, 0.012, 0.02), browM, this.head, sx * 0.05, 0.115, -0.135);
      b.rotation.z = -sx * 0.1;
    }
  }

  /** 8 hair geometry variants. Root lives under the head; `fringe` (front hairline)
   *  + `rest` subgroups so a beanie can show the fringe only. Long/pony/braid tails
   *  hang from flutter pivots animated in update(). */
  private buildHair(style: HairStyle, color: number) {
    const root = new THREE.Group(); this.head.add(root);
    const fringe = new THREE.Group(); const rest = new THREE.Group();
    root.add(fringe); root.add(rest);
    this.hairRest = rest;
    const m = this.mat(color);
    // Front hairline cap, shared by every style.
    const fr = this.mesh(new THREE.SphereGeometry(0.158, 12, 6, Math.PI * 1.5 - 0.8, 1.6, 0.55, 0.75), m, fringe, 0, 0.05, 0);
    fr.scale.set(1, 0.9, 1);
    const puffGeo = sharedGeo('puff', () => new THREE.SphereGeometry(0.05, 8, 6));
    const capGeo = sharedGeo('hairCap', () => new THREE.SphereGeometry(0.162, 12, 8, 0, Math.PI * 2, 0, 1.35));
    switch (style) {
      case 'fade': {
        const cap = this.meshShared(capGeo, m, rest, 0, 0.06, 0); cap.scale.set(1, 0.72, 1); break;
      }
      case 'crop': {
        const bump = sharedGeo('bump', () => new THREE.SphereGeometry(0.07, 8, 6));
        for (const [x, y, z] of [[0, 0.19, -0.02], [-0.07, 0.16, 0.02], [0.07, 0.16, 0.02], [-0.04, 0.15, -0.07], [0.04, 0.15, -0.07]] as const)
          this.meshShared(bump, m, rest, x, y, z);
        break;
      }
      case 'curly': {
        const r = rng(0xc0121);
        for (let i = 0; i < 8; i++) {
          const a = (i / 8) * Math.PI * 2 + r() * 0.5;
          this.meshShared(puffGeo, m, rest, Math.cos(a) * 0.1, 0.16 + r() * 0.05, Math.sin(a) * 0.09 - 0.01);
        }
        break;
      }
      case 'long': {
        const cap = this.meshShared(capGeo, m, rest, 0, 0.06, 0); cap.scale.set(1, 0.72, 1);
        const p = new THREE.Group(); p.position.set(0, 0.18, 0.06); rest.add(p); this.hairPivots.push(p);
        const fall = this.meshShared(sharedGeo('longFall', () => new THREE.SphereGeometry(0.13, 10, 8)), m, p, 0, -0.18, 0.03);
        fall.scale.set(0.9, 1.6, 0.5); break;
      }
      case 'wavy': {
        const ring = sharedGeo('wavyRing', () => new THREE.TorusGeometry(0.15, 0.028, 6, 14));
        [0.12, 0.06, 0.0].forEach((y, i) => {
          const t = this.meshShared(ring, m, rest, 0, y, 0.01);
          t.rotation.x = Math.PI / 2; t.scale.setScalar(1 - i * 0.06);
        });
        break;
      }
      case 'messy': {
        const cone = sharedGeo('messyCone', () => new THREE.ConeGeometry(0.035, 0.09, 5));
        const r = rng(0x9e551);
        for (let i = 0; i < 7; i++) {
          const a = r() * Math.PI * 2, rad = 0.05 + r() * 0.07;
          const spike = this.meshShared(cone, m, rest, Math.cos(a) * rad, 0.18 + r() * 0.04, Math.sin(a) * rad);
          spike.rotation.set((r() - 0.5) * 1.2, 0, (r() - 0.5) * 1.2);
        }
        break;
      }
      case 'braid': {
        const cap = this.meshShared(capGeo, m, rest, 0, 0.06, 0); cap.scale.set(1, 0.72, 1);
        const p = new THREE.Group(); p.position.set(0, 0.16, 0.08); rest.add(p); this.hairPivots.push(p);
        const link = sharedGeo('braidLink', () => new THREE.TorusGeometry(0.045, 0.02, 6, 10));
        for (let i = 0; i < 5; i++) {
          const t = this.meshShared(link, m, p, 0, -0.05 * i, 0.02 * i);
          t.rotation.x = Math.PI / 2;
        }
        break;
      }
      case 'pony': {
        const cap = this.meshShared(capGeo, m, rest, 0, 0.06, 0); cap.scale.set(1, 0.72, 1);
        const p = new THREE.Group(); p.position.set(0, 0.2, 0.08); rest.add(p); this.hairPivots.push(p);
        const tail = this.mesh(cyl(0.045, 0.03, 0.3, 8), m, p, 0, -0.16, 0.02);
        tail.rotation.x = 0.25; break;
      }
      default: {
        const cap = this.meshShared(capGeo, m, rest, 0, 0.06, 0); cap.scale.set(1, 0.72, 1); break;
      }
    }
  }

  /** Headwear renders ONLY when the helmet style is 'none' (caller enforces). */
  private buildHeadwear(kind: string, color: number) {
    const m = this.mat(color);
    switch (kind) {
      case 'beanie': {
        const dome = this.mesh(new THREE.SphereGeometry(0.17, 12, 8, 0, Math.PI * 2, 0, 1.5), m, this.head, 0, 0.06, 0);
        dome.scale.set(1, 0.85, 1);
        this.mesh(new THREE.SphereGeometry(0.05, 8, 6), this.mat(0xffffff), this.head, 0, 0.24, 0); break;
      }
      case 'cap': {
        this.mesh(new THREE.CylinderGeometry(0.165, 0.165, 0.05, 12), m, this.head, 0, 0.19, 0);
        this.mesh(new THREE.BoxGeometry(0.2, 0.02, 0.14), m, this.head, 0, 0.17, -0.2); break;
      }
      case 'bandana': {
        const band = this.mesh(new THREE.TorusGeometry(0.158, 0.032, 6, 14), m, this.head, 0, 0.12, 0);
        band.rotation.x = Math.PI / 2;
        this.mesh(new THREE.BoxGeometry(0.06, 0.06, 0.04), m, this.head, 0, 0.12, 0.16); break;
      }
      case 'phones': {
        this.mesh(new THREE.TorusGeometry(0.175, 0.018, 6, 16), m, this.head, 0, 0.06, 0);
        for (const sx of [-1, 1]) {
          const cup = this.mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.04, 10), m, this.head, sx * 0.17, 0.05, 0);
          cup.rotation.z = Math.PI / 2;
        }
        break;
      }
    }
  }

  /** Goggles render first; glasses only when goggles are 'gg_none' (mutually exclusive).
   *  'gg_none' renders no frame/lens/strap at all. */
  private buildFacewear(gg: any, gs: any) {
    if (this.look.goggles !== 'gg_none') {
      const lc = document.createElement('canvas'); lc.width = 128; lc.height = 64;
      const lg = lc.getContext('2d')!;
      const base = new THREE.Color(gg.lens);
      const grad = lg.createLinearGradient(0, 0, 0, 64);
      grad.addColorStop(0, '#' + base.clone().lerp(new THREE.Color(0xffffff), 0.45).getHexString());
      grad.addColorStop(0.5, '#' + base.getHexString());
      grad.addColorStop(1, '#' + base.clone().multiplyScalar(0.45).getHexString());
      lg.fillStyle = grad; lg.fillRect(0, 0, 128, 64);
      lg.fillStyle = 'rgba(255,255,255,0.35)';
      lg.beginPath(); lg.moveTo(18, 64); lg.lineTo(58, 0); lg.lineTo(76, 0); lg.lineTo(40, 64); lg.closePath(); lg.fill();
      const lensTex = new THREE.CanvasTexture(lc); lensTex.colorSpace = THREE.SRGBColorSpace; this.disposables.push(lensTex);
      const lens = warmRim(new THREE.MeshPhysicalMaterial({
        map: lensTex, roughness: 0.06, metalness: 0.25,
        clearcoat: 1, clearcoatRoughness: 0.08, iridescence: 0.55, iridescenceIOR: 1.3,
        emissive: base.clone().multiplyScalar(0.14),
      }), 0.30);
      this.disposables.push(lens);
      const frame = this.matStd(gg.frame, 0.5, 0.05);
      // wraparound shell: centre panel + angled side wings, glossy lens proud of frame
      this.mesh(new THREE.BoxGeometry(0.26, 0.105, 0.06), frame, this.head, 0, 0.07, -0.14);
      this.mesh(new THREE.BoxGeometry(0.24, 0.088, 0.065), lens, this.head, 0, 0.068, -0.148);
      for (const sx of [-1, 1]) {
        const wing = this.mesh(new THREE.BoxGeometry(0.09, 0.095, 0.05), frame, this.head, sx * 0.155, 0.07, -0.105);
        wing.rotation.y = sx * 0.65;
        const wLens = this.mesh(new THREE.BoxGeometry(0.075, 0.08, 0.052), lens, this.head, sx * 0.158, 0.068, -0.108);
        wLens.rotation.y = sx * 0.65;
      }
      this.mesh(new THREE.BoxGeometry(0.2, 0.018, 0.02), frame, this.head, 0, 0.128, -0.155); // top vent bar
      this.mesh(new THREE.TorusGeometry(0.163, 0.02, 5, 14), frame, this.head, 0, 0.075, 0).rotation.x = Math.PI / 2;
      this.mesh(new THREE.BoxGeometry(0.05, 0.03, 0.02), frame, this.head, 0, 0.022, -0.152); // nose bridge notch
      for (const sx of [-1, 1]) this.mesh(new THREE.BoxGeometry(0.012, 0.045, 0.09), lens, this.head, sx * 0.168, 0.075, 0.02); // strap logo stripe
      return;
    }
    if (this.look.glasses !== 'gs_none') {
      const lens = this.matStd(gs.lens, 0.06, 0.3, 0.26); lens.emissive = new THREE.Color(gs.lens).multiplyScalar(0.18);
      const frame = this.matStd(gs.frame, 0.45, 0.2);
      for (const sx of [-1, 1]) {
        this.mesh(new THREE.BoxGeometry(0.082, 0.066, 0.012), frame, this.head, sx * 0.055, 0.07, -0.15);
        this.mesh(new THREE.BoxGeometry(0.074, 0.058, 0.016), lens, this.head, sx * 0.055, 0.07, -0.152);
        const temple = this.mesh(new THREE.BoxGeometry(0.012, 0.012, 0.15), frame, this.head, sx * 0.1, 0.085, -0.08);
        temple.rotation.y = -sx * 0.12;
      }
      this.mesh(new THREE.BoxGeometry(0.03, 0.012, 0.015), frame, this.head, 0, 0.078, -0.155);
    }
  }

  /** Face accessories sit below the goggle line and never cover the eyes. */
  private buildFaceAcc(fa: any) {
    const kind = fa.kind ?? 'none';
    if (kind === 'mask') {
      this.mesh(new THREE.BoxGeometry(0.22, 0.09, 0.06), this.mat(fa.color ?? 0x1a1c24), this.head, 0, -0.03, -0.125);
    } else if (kind === 'warmer') {
      const ring = this.mesh(new THREE.TorusGeometry(0.115, 0.04, 6, 12), this.mat(fa.color ?? 0x2f7be8), this.torso, 0, 0.58, 0);
      ring.rotation.x = Math.PI / 2;
    } else if (kind === 'paint') {
      for (const sx of [-1, 1]) {
        const s = this.mesh(new THREE.BoxGeometry(0.014, 0.07, 0.008), this.mat(fa.color ?? 0xd62a2a), this.head, sx * 0.055, 0.0, -0.148);
        s.rotation.z = -sx * 0.45;
      }
    }
  }

  private buildHelmet(hm: any) {
    const hmM = warmRim(new THREE.MeshPhysicalMaterial({ color: hm.color, roughness: 0.18, metalness: 0.08, clearcoat: 0.85, clearcoatRoughness: 0.16 }), 0.24); this.disposables.push(hmM);
    const dome = this.mesh(new THREE.SphereGeometry(0.175, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.62), hmM, this.head, 0, 0.07, 0.0);
    dome.scale.set(0.97, 1, 1.06);
    this.mesh(new THREE.BoxGeometry(0.3, 0.025, 0.14), hmM, this.head, 0, 0.16, -0.17); // visor peak
    // rim band, shell vents and chin strap (all styles; identity accents below unchanged)
    const rim = this.mesh(new THREE.TorusGeometry(0.168, 0.016, 6, 18), this.matStd(0x22262f, 0.6), this.head, 0, 0.015, 0);
    rim.rotation.x = Math.PI / 2; rim.scale.set(0.97, 1.06, 1);
    for (const vx of [-0.07, 0, 0.07]) {
      const vent = this.mesh(new THREE.BoxGeometry(0.032, 0.012, 0.11), this.matStd(0x22262f, 0.7), this.head, vx, 0.242 - Math.abs(vx) * 0.18, -0.02);
      vent.rotation.x = -0.25;
    }
    for (const sx of [-1, 1]) {
      const strap = this.mesh(new THREE.BoxGeometry(0.016, 0.13, 0.03), this.matStd(0x22262f, 0.8), this.head, sx * 0.145, -0.045, -0.02);
      strap.rotation.z = sx * 0.18;
      const earCover = this.meshShared(sharedGeo('earCover', () => new THREE.SphereGeometry(0.055, 10, 8)), hmM, this.head, sx * 0.152, 0.02, 0.01);
      earCover.scale.set(0.45, 1, 1.05);
    }
    this.mesh(new THREE.BoxGeometry(0.07, 0.03, 0.045), this.matStd(0x22262f, 0.8), this.head, 0, -0.115, -0.055); // chin cup
    this.mesh(new THREE.BoxGeometry(0.05, 0.06, 0.02), this.matStd(0x22262f, 0.6), this.head, 0, 0.1, 0.178); // rear goggle clip
    const shellStripe = this.mesh(new THREE.BoxGeometry(0.045, 0.014, 0.26), this.matStd(0x22262f, 0.35, 0.1), this.head, 0, 0.238, 0.01);
    shellStripe.rotation.x = 0.06;
    switch (hm.style) {
      case 'racer': this.mesh(new THREE.BoxGeometry(0.06, 0.04, 0.34), this.mat(0xe83030), this.head, 0, 0.245, 0); break;
      case 'fin': { const f = this.mesh(new THREE.ConeGeometry(0.1, 0.3, 4), hmM, this.head, 0, 0.36, 0.06); f.scale.set(0.25, 1, 1.4); f.rotation.x = 0.3; break; }
      case 'ears': for (const sx of [-1, 1]) { const e = this.mesh(new THREE.ConeGeometry(0.07, 0.15, 4), hmM, this.head, sx * 0.1, 0.3, 0); e.rotation.z = -sx * 0.25; this.mesh(new THREE.ConeGeometry(0.04, 0.09, 4), this.mat(0xffc0e0), this.head, sx * 0.1, 0.29, -0.02).rotation.z = -sx * 0.25; } break;
      case 'horns': for (const sx of [-1, 1]) { const h = this.mesh(new THREE.ConeGeometry(0.045, 0.3, 6), this.mat(0xeee6d0), this.head, sx * 0.19, 0.22, 0); h.rotation.z = -sx * 0.9; } break;
      default: for (const sx of [-1, 1]) this.mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.04, 8), this.mat(0x30343e), this.head, sx * 0.165, 0.03, 0).rotation.z = Math.PI / 2;
    }
  }

  private buildAccessory(ac: any) {
    switch (ac.kind) {
      case 'scarf': {
        const m = this.mat(ac.color);
        this.mesh(new THREE.TorusGeometry(0.11, 0.045, 6, 12), m, this.torso, 0, 0.58, 0).rotation.x = Math.PI / 2;
        const p = new THREE.Group(); p.position.set(0.06, 0.56, 0.1); this.torso.add(p);
        this.mesh(new THREE.BoxGeometry(0.07, 0.02, 0.5), m, p, 0, 0, 0.25); this.scarfTail = p; break;
      }
      case 'backpack': {
        const packM = this.matStd(ac.color, 0.78, 0, 0.18, true);
        const packDark = this.matStd(new THREE.Color(ac.color).multiplyScalar(0.62).getHex(), 0.82, 0, 0.14, true);
        const strapM = this.matStd(0x22262f, 0.85, 0, 0.12, true);
        const reflM = this.matStd(0xf2f5f8, 0.35, 0.1, 0.22);
        // main body + rounded lid + lower front pocket with zip line
        this.mesh(new THREE.BoxGeometry(0.33, 0.42, 0.17), packM, this.torso, 0, 0.3, 0.21);
        const lid = this.meshShared(sharedGeo('packLid', () => new THREE.SphereGeometry(0.165, 12, 8)), packDark, this.torso, 0, 0.51, 0.21);
        lid.scale.set(1, 0.42, 0.52);
        this.mesh(new THREE.BoxGeometry(0.22, 0.18, 0.055), packDark, this.torso, 0, 0.19, 0.305);
        this.mesh(new THREE.BoxGeometry(0.2, 0.014, 0.012), reflM, this.torso, 0, 0.265, 0.335); // pocket zip
        this.mesh(new THREE.BoxGeometry(0.24, 0.03, 0.012), reflM, this.torso, 0, 0.42, 0.3); // reflective band
        // compression straps down the back face + side pockets
        for (const sx of [-1, 1]) {
          this.mesh(new THREE.BoxGeometry(0.045, 0.4, 0.014), strapM, this.torso, sx * 0.1, 0.3, 0.3);
          this.mesh(new THREE.BoxGeometry(0.05, 0.045, 0.02), reflM, this.torso, sx * 0.1, 0.34, 0.305); // buckle
          this.mesh(new THREE.BoxGeometry(0.045, 0.16, 0.12), packDark, this.torso, sx * 0.185, 0.2, 0.21);
          // shoulder strap: over the shoulder and down the chest (reference look)
          const over = this.mesh(new THREE.BoxGeometry(0.055, 0.02, 0.3), strapM, this.torso, sx * 0.12, 0.545, 0.02);
          over.rotation.x = 0.12;
          const chest = this.mesh(new THREE.BoxGeometry(0.055, 0.34, 0.018), strapM, this.torso, sx * 0.12, 0.36, -0.158);
          chest.rotation.x = -0.06;
          this.mesh(new THREE.BoxGeometry(0.06, 0.05, 0.02), reflM, this.torso, sx * 0.12, 0.3, -0.168); // chest buckle
        }
        // grab handle on top
        const handle = this.mesh(new THREE.TorusGeometry(0.05, 0.012, 5, 12), strapM, this.torso, 0, 0.575, 0.21);
        handle.rotation.y = Math.PI / 2;
        break;
      }
      case 'antenna': {
        this.mesh(cyl(0.01, 0.01, 0.3, 4), this.mat(0x30343e), this.head, 0, 0.35, 0);
        this.mesh(new THREE.SphereGeometry(0.04, 8, 6), this.mat(ac.color), this.head, 0, 0.51, 0); break;
      }
      case 'tail': {
        const p = new THREE.Group(); p.position.set(0, 0.0, 0.14); this.hips.add(p);
        const t = this.mesh(new THREE.ConeGeometry(0.09, 0.5, 8), this.mat(ac.color), p, 0, 0.0, 0.22); t.rotation.x = Math.PI / 2 + 0.2;
        this.mesh(new THREE.SphereGeometry(0.07, 8, 6), this.mat(0xffffff), p, 0, 0.05, 0.5); this.tailPivot = p; break;
      }
      case 'cape': {
        const p = new THREE.Group(); p.position.set(0, 0.52, 0.13); this.torso.add(p);
        const m = new THREE.MeshLambertMaterial({ color: ac.color, side: THREE.DoubleSide }); this.disposables.push(m);
        this.mesh(new THREE.PlaneGeometry(0.42, 0.85), m, p, 0, -0.4, 0);
        this.capePivot = p; break;
      }
    }
  }

  /** Update pose each frame. */
  update(p: Pose, dt: number) {
    const s = this.st, sp = p.speed01;
    let crouch = 0.3, pitch = 0.3, armUp = -0.5, armOut = 0.2, elbow = 1.0, roll = 0;
    const wob = Math.sin(p.t * 9) * 0.03;
    switch (p.mode) {
      case 'idle': crouch = 0.14 + Math.sin(p.t * 1.6) * 0.02; pitch = 0.12; armUp = -0.25; armOut = 0.28; elbow = 0.6; break;
      case 'ski': { const sq = clamp(p.squash, 0, 1.4); crouch = 0.34 + 0.22 * sp + sq * 0.35 + wob; pitch = 0.3 + 0.4 * sp + sq * 0.14; armUp = -0.55 - 0.3 * sp + sq * 0.2; armOut = 0.28 + sq * 0.3; elbow = 1.0 + 0.4 * sp + sq * 0.25; roll = p.lean; break; }
      case 'tuck': crouch = 0.92 + p.squash * 0.1; pitch = 1.05; armUp = 0.65; armOut = 0.12; elbow = 1.7; roll = p.lean * 0.8; break;
      case 'air': { const takeoff = p.airTime !== undefined ? Math.max(0, 1 - p.airTime / 0.15) : 0; crouch = (p.boosted ? 0.95 : 0.88) - takeoff * 0.3; pitch = p.boosted ? 0.5 : 0.38; armUp = p.boosted ? -0.05 : -0.35; armOut = (p.boosted ? 1.35 : 1.15) + Math.sin(p.t * 12) * 0.06; elbow = p.boosted ? 0.15 : 0.3; roll = p.lean * 0.5; break; }
      case 'crash': crouch = 0.6 + Math.sin(p.t * 17) * 0.3; pitch = 0.6; armUp = Math.sin(p.t * 15) * 1.4; armOut = 1.0 + Math.sin(p.t * 19) * 0.5; elbow = 0.8 + Math.sin(p.t * 13) * 0.5; break;
      case 'celebrate': crouch = 0.22 + Math.abs(Math.sin(p.t * 6)) * 0.12; pitch = 0.0; armUp = -2.9; armOut = 0.45 + Math.sin(p.t * 8) * 0.15; elbow = 0.25; break;
      case 'lose': crouch = 0.5; pitch = 0.6; armUp = 0.2; armOut = 0.1; elbow = 0.5; break;
      case 'lobby': { // garage/menu showcase: breathing, weight shift, pole tap
        const sway = Math.sin(p.t * 0.9);
        crouch = 0.16 + Math.sin(p.t * 1.6) * 0.025; pitch = 0.1 + Math.sin(p.t * 1.6) * 0.02;
        armUp = -0.32 + Math.max(0, Math.sin(p.t * 1.8)) * 0.18; armOut = 0.34; elbow = 0.65;
        roll = sway * 0.07; break; }
      case 'carve': { const a = Math.min(1, Math.abs(p.lean)); crouch = 0.42 + 0.3 * a + 0.12 * sp; pitch = 0.38 + 0.3 * sp; armUp = -0.6 - 0.25 * sp; armOut = 0.34 + 0.18 * a; elbow = 1.05 + 0.3 * sp; roll = p.lean * 1.05; break; }
      case 'deep': { const a = Math.min(1, Math.abs(p.lean)); crouch = 0.62 + 0.28 * a; pitch = 0.5 + 0.25 * sp; armUp = -0.68; armOut = 0.48 + 0.22 * a; elbow = 1.2; roll = p.lean * 1.16; break; }
      case 'jump': crouch = 0.16; pitch = 0.22; armUp = -1.15; armOut = 0.85; elbow = 0.35; roll = p.lean * 0.4; break; // takeoff extension
      case 'land': { const sq = clamp(Math.max(p.squash, 0.55), 0, 1.4); crouch = 0.5 + sq * 0.42; pitch = 0.42 + sq * 0.18; armUp = -0.25; armOut = 0.55 + sq * 0.4; elbow = 1.15; roll = p.lean; break; }
      case 'boost': crouch = 0.98; pitch = 1.12; armUp = 0.8; armOut = 0.08; elbow = 1.85; roll = p.lean * 0.75; break;
      case 'brake': crouch = 0.58; pitch = 0.14; armUp = -0.15; armOut = 0.88; elbow = 0.45; roll = p.lean * 0.6; break; // upright wedge, arms wide
      case 'recover': { const w = Math.sin(p.t * 10) * 0.5; crouch = 0.52; pitch = 0.48; armUp = -0.6 + w; armOut = 0.95; elbow = 0.6; roll = p.lean * 0.5 + Math.sin(p.t * 7) * 0.08; break; }
      case 'victory': crouch = 0.2 + Math.abs(Math.sin(p.t * 6.5)) * 0.16; pitch = -0.06; armUp = -3.05; armOut = 0.5 + Math.sin(p.t * 9) * 0.18; elbow = 0.18; break;
    }
    if (p.brake && (p.mode === 'ski' || p.mode === 'carve')) { crouch = Math.max(crouch, 0.58); pitch = Math.min(pitch, 0.18); armOut = Math.max(armOut, 0.85); }
    const k = p.mode === 'crash' || p.mode === 'recover' ? 18 : p.mode === 'land' || p.mode === 'jump' ? 16 : 12;
    // Asymmetric rates: absorb fast (crouch/pitch rising = landing impact,
    // arms flaring), recover slower — springy, not mushy. Still frame-rate
    // independent exponential damping, no allocations.
    s.crouch = damp(s.crouch, crouch, crouch > s.crouch ? 20 : 8, dt);
    s.pitch = damp(s.pitch, pitch, pitch > s.pitch ? 16 : 9, dt);
    s.armUp = damp(s.armUp, armUp, k, dt);
    s.armOut = damp(s.armOut, armOut, armOut > s.armOut ? 18 : 9, dt);
    s.elbow = damp(s.elbow, elbow, k, dt); s.roll = damp(s.roll, roll, 10, dt);
    s.split = damp(s.split, p.mode === 'air' || p.mode === 'jump' ? (p.boosted ? 0.14 : 0.09) : 0, p.mode === 'air' || p.mode === 'jump' ? 10 : 14, dt);
    s.wedge = damp(s.wedge, p.mode === 'brake' || p.brake ? 0.34 : 0, 9, dt); // snowplough wedge

    // legs: symmetric 2-bone with vertical reach H (leg length parameterised by build height)
    const H = this.legLen - s.crouch * 0.34, a = Math.acos(clamp(H / this.legLen, -1, 1));
    this.hips.position.y = 0.2 + H;
    this.hips.position.x = -s.roll * 0.07; // hips drive inside the carve
    // air scissor: thighs stagger fore/aft, boots leave the bindings, damp back for landing
    this.legs.forEach((l, i) => {
      const sc = (i === 0 ? 1 : -1) * s.split;
      l.thigh.rotation.x = a + sc; l.knee.rotation.x = -2 * a - sc * 0.6; l.boot.rotation.x = a - sc * 0.4;
      l.thigh.rotation.y = (i === 0 ? 1 : -1) * s.wedge * 0.7;
    });
    this.skiGroups.forEach((g, i) => { g.rotation.y = (i === 0 ? 1 : -1) * s.wedge; });
    this.torso.rotation.x = -s.pitch;
    this.torso.rotation.z = s.roll * 0.22; // angulation: shoulders counter the hip lean
    this.torso.rotation.y = -s.roll * 0.16; // counter-rotate into the carve
    // landing squash-and-stretch on the torso only (hips/boots stay grounded)
    const sq = p.mode === 'ski' || p.mode === 'tuck' || p.mode === 'carve' || p.mode === 'deep' || p.mode === 'land' || p.mode === 'boost' ? clamp(Math.max(p.squash, p.mode === 'land' ? 0.55 : 0), 0, 1.4) : 0;
    this.torso.scale.set(1 + sq * 0.035, 1 - sq * 0.055, 1 + sq * 0.035);
    this.torso.position.y = p.mode === 'ski' ? Math.sin(p.t * 9) * 0.008 * sp : 0;
    this.head.rotation.x = s.pitch * 0.75 - 0.15;
    this.head.rotation.z = s.roll * 0.28; // counter-roll: gaze stays level in a carve
    // idle head-look (extra to the pitch line above)
    if (p.mode === 'idle' || p.mode === 'lobby') this.head.rotation.y = Math.sin(p.t * 0.7) * 0.25;
    else this.head.rotation.y = damp(this.head.rotation.y, s.roll * 0.38, 8, dt); // look into the turn
    const sg = [-1, 1];
    this.arms.forEach((ar, i) => {
      // carve asymmetry: inside arm lifts/opens, outside arm drives down-back
      const asym = p.mode === 'ski' || p.mode === 'tuck' || p.mode === 'carve' || p.mode === 'deep' || p.mode === 'boost' ? s.roll * (p.mode === 'deep' ? 1.15 : 1) : 0;
      ar.sh.rotation.x = s.armUp + sg[i] * asym * 0.22;
      ar.sh.rotation.z = sg[i] * (s.armOut + asym * 0.1);
      ar.el.rotation.x = -s.elbow * (p.mode === 'celebrate' || p.mode === 'victory' ? 0.3 : 0.68);
    });
    const poleBack = p.mode === 'celebrate' || p.mode === 'victory' ? -0.2 : p.mode === 'tuck' || p.mode === 'boost' ? -1.05 : p.mode === 'air' || p.mode === 'jump' ? -0.35 : p.mode === 'brake' ? -0.25 : p.mode === 'lobby' || p.mode === 'idle' ? -0.45 : -0.7 - 0.2 * sp;
    s.pole = damp(s.pole, poleBack, 8, dt);
    this.poles.forEach((pl, i) => {
      // alternating pole-plant sway while skiing, added after the damp so it never accumulates
      const sway = p.mode === 'ski' || p.mode === 'carve' || p.mode === 'deep' ? Math.sin(p.t * 9 + i * Math.PI) * 0.07 * sp : p.mode === 'lobby' ? Math.max(0, Math.sin(p.t * 1.8 + i * Math.PI)) * 0.12 : 0;
      pl.rotation.x = s.pole + sway;
    });

    // whole-body orientation
    this.lean.rotation.z = -s.roll * (p.mode === 'deep' ? 0.6 : 0.55);
    this.lean.rotation.y = p.spin;
    if (p.mode === 'crash') this.tumbleX += (10 * (1 - p.crashP * 0.75)) * dt;
    else this.tumbleX = damp(this.tumbleX, Math.round(this.tumbleX / (Math.PI * 2)) * Math.PI * 2, 12, dt);
    this.tumble.rotation.x = -this.tumbleX;
    this.tumble.rotation.z = p.mode === 'crash' ? Math.sin(p.t * 6) * 0.5 * (1 - p.crashP) : 0;
    if (p.mode === 'crash') this.rig.position.y = -0.9 + 0.0;

    const flutter = 0.15 + sp * 0.9;
    if (this.capePivot) this.capePivot.rotation.x = flutter * (0.85 + 0.15 * Math.sin(p.t * 22)) + (p.mode === 'tuck' ? 0.4 : 0);
    if (this.scarfTail) { this.scarfTail.rotation.x = -0.3 + flutter * 0.4 * Math.sin(p.t * 18) * 0.3; this.scarfTail.rotation.y = Math.sin(p.t * 15) * 0.2 * sp; }
    if (this.tailPivot) this.tailPivot.rotation.x = -0.1 + flutter * 0.3 + Math.sin(p.t * 10) * 0.08;
    // hair flutter (long / pony / braid pivots, same spring pattern as cape/scarf)
    for (let i = 0; i < this.hairPivots.length; i++) {
      const pv = this.hairPivots[i];
      pv.rotation.x = flutter * (0.4 + 0.12 * Math.sin(p.t * 16 + i * 1.7)) + (p.mode === 'air' ? 0.35 : 0);
      pv.rotation.z = Math.sin(p.t * 11 + i * 2.1) * 0.06 * (0.3 + sp);
    }
    void this.dyn;
  }

  setVisible(v: boolean) { this.root.visible = v; }
  /** First-person support: move head/neck/collar to `layer` (2 = hidden from
   *  the FP camera, still visible to other cameras that enable layer 2, e.g.
   *  player 2 in split-screen). Torso/arms/gloves/poles/legs/skis stay on
   *  layer 0 so the player sees their own body naturally. Default layer 0,
   *  so lobby/garage/preview cameras are unaffected. */
  setHeadLayer(layer: number) {
    for (const o of this.fpHide) o.traverse((m) => m.layers.set(layer));
    // FP body culling: torso/hips/thigh/shin meshes would fill the frame or
    // clip the near plane (air tuck brought boots+legs into the camera).
    // Arms/gloves/poles (groups under torso) and boots/skis stay visible.
    const direct = (g: THREE.Object3D, skip?: THREE.Object3D) => {
      for (const c of g.children) if ((c as THREE.Mesh).isMesh && c !== skip) c.layers.set(layer);
    };
    direct(this.torso); direct(this.hips);
    for (const l of this.legs) { direct(l.thigh); direct(l.knee, l.boot); }
  }
  /** Eye position (head world transform, offset to the eyes) + gaze
   *  orientation from the lean group (yaw/roll/spin, excluding crash tumble
   *  and torso pitch so the view stays stable; caller adds look-down). */
  getEye(pos: THREE.Vector3, quat: THREE.Quaternion) {
    this.root.updateMatrixWorld(true);
    pos.set(0, 0.075, -0.18); // just in front of the goggles: ski tips enter the frame
    this.head.localToWorld(pos);
    this.lean.getWorldQuaternion(quat);
  }
  dispose() { this.clear(); }
}
