// Animated 3D lobby + garage showroom: a real Three.js resort courtyard
// (chalets with warm windows, gondola line, pines, flags, ski rack, snowfall,
// faceted mountains) with the selected skier on a showcase podium and a slow
// orbit camera. Self-contained procedural scene — imports only the skier
// model API as-is. Perf: batched static geometry (vertex colours), instanced
// pines, capped pixel ratio, pauses when racing/hidden, full dispose.
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { SCULTA_GEARSTAND, SCULTA_PODIUM, SCULTA_TROPHY } from './lobbySculta';
import { SCULTA_BENCHRACK, SCULTA_FLAGPOLE, SCULTA_LAMP, SCULTA_SIGNPOST, SCULTA_SNOWCANNON } from './scultaModels';
import type { CharacterBuild, CharacterVisuals, Look } from './data';
import { SkierModel } from './skierModel';
import { clamp, damp } from './util';

export type LobbyMode = 'menu' | 'garage';
export type LobbyFocus = 'all' | 'head' | 'body' | 'hands' | 'skis';
const FOCUS: Record<LobbyFocus, { y: number; dist: number }> = {
  all: { y: 0.95, dist: 4.6 }, head: { y: 1.72, dist: 2.3 }, body: { y: 1.22, dist: 3.1 },
  hands: { y: 1.05, dist: 2.6 }, skis: { y: 0.18, dist: 2.7 },
};

// Deterministic rng so the courtyard is identical every visit.
function rng(seed: number) { let a = seed >>> 0; return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

const CABIN_A = new THREE.Vector3(13.5, 8.6, -19), CABIN_B = new THREE.Vector3(34, 13.5, -34);
const M4 = (x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx) =>
  new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(sx, sy, sz));

/** Merges transformed, flat-coloured geometry into one draw call. */
class Batch {
  private pos: number[] = []; private nor: number[] = []; private col: number[] = [];
  add(geo: THREE.BufferGeometry, color: number, m: THREE.Matrix4, colorTop?: number) {
    const g = geo.index ? geo.toNonIndexed() : geo;
    const p = g.attributes.position, n = g.attributes.normal;
    const cA = new THREE.Color(color), cB = new THREE.Color(colorTop ?? color), c = new THREE.Color();
    let ymin = Infinity, ymax = -Infinity;
    for (let i = 0; i < p.count; i++) { ymin = Math.min(ymin, p.getY(i)); ymax = Math.max(ymax, p.getY(i)); }
    const v = new THREE.Vector3(), nv = new THREE.Vector3(), nm = new THREE.Matrix3().getNormalMatrix(m);
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i).applyMatrix4(m); this.pos.push(v.x, v.y, v.z);
      nv.fromBufferAttribute(n, i).applyMatrix3(nm).normalize(); this.nor.push(nv.x, nv.y, nv.z);
      const t = ymax > ymin ? (p.getY(i) - ymin) / (ymax - ymin) : 0;
      c.copy(cA).lerp(cB, t); this.col.push(c.r, c.g, c.b);
    }
    if (g !== geo) g.dispose();
    return this;
  }
  box(w: number, h: number, d: number, color: number, m: THREE.Matrix4, colorTop?: number) {
    const g = new THREE.BoxGeometry(w, h, d); this.add(g, color, m, colorTop); g.dispose(); return this;
  }
  cyl(rt: number, rb: number, h: number, seg: number, color: number, m: THREE.Matrix4, colorTop?: number) {
    const g = new THREE.CylinderGeometry(rt, rb, h, seg); this.add(g, color, m, colorTop); g.dispose(); return this;
  }
  cone(r: number, h: number, seg: number, color: number, m: THREE.Matrix4, colorTop?: number) {
    const g = new THREE.ConeGeometry(r, h, seg); this.add(g, color, m, colorTop); g.dispose(); return this;
  }
  sphere(r: number, color: number, m: THREE.Matrix4, colorTop?: number) {
    const g = new THREE.SphereGeometry(r, 14, 10); this.add(g, color, m, colorTop); g.dispose(); return this;
  }
  build(mat: THREE.Material): THREE.Mesh {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    const mesh = new THREE.Mesh(g, mat);
    mesh.castShadow = true; mesh.receiveShadow = true;
    return mesh;
  }
}

function canvasTex(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void): THREE.CanvasTexture {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d')!);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}

export class LobbyScene {
  renderer: THREE.WebGLRenderer;
  scene = new THREE.Scene();
  cam = new THREE.PerspectiveCamera(42, 1, 0.1, 600);
  model: SkierModel;
  dragging = false;
  private mode: LobbyMode = 'menu';
  private focus: LobbyFocus = 'all';
  private running = true; private disposed = false; private frameN = 0; private lastRender = 0;
  private raf = 0; private last = 0; private time = 0;
  private shift = 0; private viewW = 1; private viewH = 1;
  private yawOff = 0; private yawVel = 0; private auto = 0; private zoomMul = 1;
  private camR = 11.5; private camH = 3.2; private lookY = 1.28; private camAng = 0;
  private celebrateAt = 6; private celebrateUntil = -1;
  private reduced = typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  private flags: { m: THREE.Mesh; ph: number }[] = [];
  private cabins: { g: THREE.Group; t: number; dir: number }[] = [];
  private smoke: { s: THREE.Sprite; t: number }[] = [];
  private smokeFrom = new THREE.Vector3(-9.6, 5.6, -11);
  private snow!: THREE.Points; private snowPos!: Float32Array;
  private ringMat!: THREE.MeshBasicMaterial;
  private podiumFallback = new THREE.Group();
  private sunLight!: THREE.DirectionalLight;
  private disposables: { dispose(): void }[] = [];

  constructor(public canvas: HTMLCanvasElement, look: Look, build?: CharacterBuild, char?: CharacterVisuals) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.15));
    this.renderer.shadowMap.enabled = true; this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.shadowMap.autoUpdate = false; this.renderer.shadowMap.needsUpdate = true; // static sun: refreshed every 3rd frame in frame()
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping; this.renderer.toneMappingExposure = 1.12;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.scene.fog = new THREE.FogExp2(0xc4d6f0, 0.0034);

    // ---- sky dome: blue zenith -> warm sunset horizon (sun low right-back)
    const skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: { sunDir: { value: new THREE.Vector3(0.72, 0.16, -0.68).normalize() } },
      vertexShader: 'varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      fragmentShader: `varying vec3 vDir; uniform vec3 sunDir;
        void main(){
          float h = clamp(vDir.y, -0.08, 1.0);
          vec3 col = mix(vec3(0.98,0.83,0.62), vec3(0.55,0.74,0.95), smoothstep(0.0,0.22,h));
          col = mix(col, vec3(0.20,0.42,0.82), smoothstep(0.18,0.75,h));
          float s = max(dot(normalize(vDir), sunDir), 0.0);
          col += vec3(1.0,0.62,0.28) * (pow(s, 90.0) * 0.85 + pow(s, 7.0) * 0.28);
          gl_FragColor = vec4(col, 1.0);
        }`,
    });
    const sky = new THREE.Mesh(new THREE.SphereGeometry(320, 24, 14), skyMat);
    this.scene.add(sky); this.disposables.push(sky.geometry, skyMat);

    // ---- lights: warm key sun + cool sky fill + warm porch point
    this.scene.add(new THREE.HemisphereLight(0xcfe4ff, 0x8fa8c8, 0.95));
    this.sunLight = new THREE.DirectionalLight(0xffb36b, 2.9);
    this.sunLight.position.set(26, 13, -24); this.sunLight.castShadow = true;
    const sc = this.sunLight.shadow.camera;
    sc.left = -22; sc.right = 22; sc.top = 22; sc.bottom = -22; sc.near = 2; sc.far = 90;
    this.sunLight.shadow.mapSize.set(1024, 1024);
    this.sunLight.shadow.bias = -0.0006; this.sunLight.shadow.normalBias = 0.04;
    this.scene.add(this.sunLight, this.sunLight.target);
    const rim = new THREE.DirectionalLight(0x9ec6ff, 0.75); rim.position.set(-14, 9, 16); this.scene.add(rim);
    const porch = new THREE.PointLight(0xffb45e, 26, 17, 1.9); porch.position.set(-8.4, 2.8, -8.6); this.scene.add(porch);

    const std = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.86, metalness: 0.02, flatShading: true });
    const glowMat = new THREE.MeshBasicMaterial({ vertexColors: true });
    this.disposables.push(std, glowMat);
    const solid = new Batch();   // wood / stone / snow / metal
    const glow = new Batch();    // warm windows + lanterns (unlit = lit look)
    const R = rng(20261212);

    this.buildGround(solid, R);
    // Staged construction: the courtyard fills in over the next idle slots
    // instead of one multi-second synchronous build freezing the menu.
    // Stage order keeps the rng sequence (and thus the scene) identical.
    const stages: (() => void)[] = [
      () => { this.buildMountains(solid, R); },
      () => {
        this.buildChalet(solid, glow, M4(-11.5, 0, -13.5, 0, 0.5, 0), 1.18, 0x8a5a34);
        this.buildChalet(solid, glow, M4(13, 0, -17, 0, -0.42, 0), 0.98, 0x7c4f2c);
        this.buildChalet(solid, glow, M4(-19, 0, -21, 0, 0.9, 0), 0.8, 0x96683c);
        this.buildChalet(solid, glow, M4(21, 0, -24, 0, -0.8, 0), 0.72, 0x845631);
      },
      () => { this.buildArch(solid, glow); this.buildFences(solid); this.buildRack(solid); },
      () => { this.buildProps(solid, glow, R); this.buildLift(solid); },
      () => {
        const solidMesh = solid.build(std); this.scene.add(solidMesh); this.disposables.push(solidMesh.geometry);
        const glowMesh = glow.build(glowMat); glowMesh.castShadow = false; this.scene.add(glowMesh); this.disposables.push(glowMesh.geometry);
        this.renderer.shadowMap.needsUpdate = true;
      },
      () => { this.buildPines(R); this.renderer.shadowMap.needsUpdate = true; },
      () => { this.buildFlags(); this.buildCabins(); this.buildSmoke(); this.buildSnowfall(R); this.loadScultaProps(); },
    ];
    const runStage = (i: number) => {
      if (this.disposed || i >= stages.length) return;
      stages[i]();
      if (i + 1 < stages.length) setTimeout(() => runStage(i + 1), 30);
    };
    setTimeout(() => runStage(0), 30);

    // ---- showcase podium + skier
    const podMat = new THREE.MeshStandardMaterial({ color: 0x14264d, roughness: 0.45, metalness: 0.15 });
    const podGeo = new THREE.CylinderGeometry(1.55, 1.72, 0.2, 44);
    const podium = new THREE.Mesh(podGeo, podMat); podium.position.y = 0.1; podium.receiveShadow = true; podium.castShadow = true;
    const snowTopGeo = new THREE.CylinderGeometry(1.42, 1.48, 0.07, 44);
    const snowTopMat = new THREE.MeshStandardMaterial({ color: 0xf4f9ff, roughness: 0.95 });
    const snowTop = new THREE.Mesh(snowTopGeo, snowTopMat); snowTop.position.y = 0.215; snowTop.receiveShadow = true;
    this.ringMat = new THREE.MeshBasicMaterial({ color: 0x22d3ee });
    const ringGeo = new THREE.TorusGeometry(1.6, 0.035, 8, 64); ringGeo.rotateX(Math.PI / 2);
    const ring = new THREE.Mesh(ringGeo, this.ringMat); ring.position.y = 0.2;
    this.podiumFallback.add(podium, snowTop, ring);
    this.scene.add(this.podiumFallback);
    this.disposables.push(podMat, podGeo, snowTopMat, snowTopGeo, this.ringMat, ringGeo);

    this.model = new SkierModel(look, build, char);
    this.model.root.position.y = 0.25;
    this.scene.add(this.model.root);

    window.addEventListener('resize', this.onResize);
    this.resize();
    this.last = performance.now();
    // Compile shaders asynchronously (parallel compile where available) so
    // the first frame doesn't freeze the menu for seconds on modest GPUs.
    this.renderer.compileAsync?.(this.scene, this.cam).catch(() => { /* first frame compiles */ });
    const loop = (t: number) => {
      if (this.disposed) return;
      this.raf = requestAnimationFrame(loop);
      if (!this.running || document.hidden) { this.last = t; return; }
      // Frame pacing: the lobby orbit is slow — 30 fps is imperceptible and
      // halves GPU/compositor work, keeping clicks and scrolling smooth.
      // Garage drag stays at display rate for direct manipulation feel.
      const minGap = this.dragging ? 0 : 1000 / 30 - 1;
      if (t - this.lastRender < minGap) return;
      this.lastRender = t;
      this.frame(t);
    };
    this.raf = requestAnimationFrame(loop);
  }

  // ---------------- scene builders ----------------
  private buildGround(solid: Batch, R: () => number) {
    // Snowfield disc with blue-shadow patchiness; packed courtyard centre.
    const g = new THREE.CircleGeometry(190, 56, 0, Math.PI * 2);
    g.rotateX(-Math.PI / 2);
    const p = g.attributes.position, col = new Float32Array(p.count * 3);
    const cWhite = new THREE.Color(0xf6faff), cBlue = new THREE.Color(0xc9dcf6), c = new THREE.Color();
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), z = p.getZ(i), d = Math.hypot(x, z);
      const rise = d > 26 ? Math.min(9, (d - 26) * 0.09) + Math.sin(x * 0.08 + z * 0.05) * 1.4 * Math.min(1, (d - 26) / 30) : 0;
      p.setY(i, rise - 0.02);
      const patch = 0.5 + 0.5 * Math.sin(x * 0.16 + 2.1) * Math.cos(z * 0.13 - 1.2);
      c.copy(cWhite).lerp(cBlue, 0.16 + patch * 0.3 + Math.min(0.25, d * 0.002));
      col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.computeVertexNormals();
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.96 });
    const ground = new THREE.Mesh(g, mat); ground.receiveShadow = true;
    this.scene.add(ground); this.disposables.push(g, mat);
    // Groomed corduroy path from the arch past the podium toward camera.
    const cord = canvasTex(128, 128, (ctx) => {
      ctx.fillStyle = '#eef6ff'; ctx.fillRect(0, 0, 128, 128);
      for (let x = 0; x < 128; x += 8) { ctx.fillStyle = 'rgba(150,185,230,0.55)'; ctx.fillRect(x, 0, 3, 128); ctx.fillStyle = 'rgba(255,255,255,0.9)'; ctx.fillRect(x + 3, 0, 2, 128); }
    });
    cord.wrapS = cord.wrapT = THREE.RepeatWrapping; cord.repeat.set(3, 14);
    const pathGeo = new THREE.PlaneGeometry(4.6, 30); pathGeo.rotateX(-Math.PI / 2);
    const pathMat = new THREE.MeshStandardMaterial({ map: cord, roughness: 0.9, polygonOffset: true, polygonOffsetFactor: -1 });
    const path = new THREE.Mesh(pathGeo, pathMat); path.position.set(0, 0.012, -4); path.receiveShadow = true;
    this.scene.add(path); this.disposables.push(cord, pathGeo, pathMat);
    // Snow mounds / banks around the courtyard edge.
    for (let i = 0; i < 26; i++) {
      const a = R() * Math.PI * 2, d = 9 + R() * 15;
      const x = Math.cos(a) * d, z = Math.sin(a) * d - 4;
      if (z > 4 && Math.abs(x) < 7) continue; // keep camera arc clear
      solid.sphere(0.8 + R() * 1.5, 0xe8f2fd, M4(x, -0.35, z, 0, R() * 3, 0, 1, 0.42, 1), 0xffffff);
    }
  }

  private buildMountains(solid: Batch, R: () => number) {
    // Two faceted ridge rings: near blue-grey, far hazy; snow above ~62%.
    const ring = (n: number, rMin: number, rMax: number, hMin: number, hMax: number, rock: number, snow: number) => {
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2 + R() * 0.22;
        if (Math.sin(a) > 0.86) continue; // gap behind camera
        const d = rMin + R() * (rMax - rMin), h = hMin + R() * (hMax - hMin), w = h * (0.95 + R() * 0.7);
        const x = Math.cos(a) * d, z = Math.sin(a) * d - 14;
        const seg = 6 + Math.floor(R() * 3);
        // rock body + snow cap as separate cones so the snowline reads crisp
        solid.cone(w, h * 0.72, seg, rock, M4(x, h * 0.34 - 1, z, 0, R() * 3, 0), new THREE.Color(rock).lerp(new THREE.Color(snow), 0.35).getHex());
        solid.cone(w * 0.42, h * 0.4, seg, snow, M4(x, h * 0.8 - 1, z, 0, R() * 3, 0), 0xffffff);
      }
    };
    ring(17, 78, 105, 26, 44, 0x5d7cae, 0xe9f2fd);
    ring(13, 118, 155, 38, 62, 0x87a5cf, 0xf2f7fe);
  }

  private buildChalet(solid: Batch, glow: Batch, base: THREE.Matrix4, s: number, wood: number) {
    const L = (x: number, y: number, z: number, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx) =>
      base.clone().multiply(M4(x * s, y * s, z * s, rx, ry, rz, sx * s, sy * s, sz * s));
    const dark = new THREE.Color(wood).multiplyScalar(0.72).getHex();
    // stone base + timber walls (plank shading via top colour)
    solid.box(5.4, 0.9, 4.4, 0x6d7484, L(0, 0.45, 0), 0x8b93a5);
    solid.box(5.0, 2.5, 4.0, wood, L(0, 2.1, 0), new THREE.Color(wood).multiplyScalar(1.14).getHex());
    solid.box(5.0, 1.7, 3.7, wood, L(0, 4.15, 0), new THREE.Color(wood).multiplyScalar(1.1).getHex());
    // corner posts + floor beams
    for (const [x, z] of [[-2.45, -1.95], [2.45, -1.95], [-2.45, 1.95], [2.45, 1.95]] as const)
      solid.box(0.24, 4.2, 0.24, dark, L(x, 2.9, z));
    solid.box(5.3, 0.22, 4.3, dark, L(0, 3.32, 0));
    // pitched roof: two snow slabs over dark timber + gable triangles
    const roofA = 0.62, roofLen = 3.35;
    for (const side of [-1, 1]) {
      solid.box(6.1, 0.16, roofLen, dark, L(0, 5.62, side * 1.18, side * roofA, 0, 0));
      solid.box(6.25, 0.17, roofLen + 0.12, 0xeaf3fd, L(0, 5.76, side * 1.18, side * roofA, 0, 0), 0xffffff);
    }
    solid.box(6.3, 0.2, 0.5, 0xf4f9ff, L(0, 6.62, 0)); // ridge snow
    const gable = new THREE.Shape([new THREE.Vector2(-1.85, 0), new THREE.Vector2(1.85, 0), new THREE.Vector2(0, 1.62)]);
    const gableGeo = new THREE.ShapeGeometry(gable);
    for (const side of [-1, 1]) solid.add(gableGeo, wood, L(side * 2.5, 5.0, 0, 0, side * Math.PI / 2, 0));
    gableGeo.dispose();
    // balcony + railing on the courtyard face (+z local)
    solid.box(4.6, 0.14, 0.95, dark, L(0, 3.42, 2.42));
    for (let i = 0; i <= 10; i++) solid.box(0.07, 0.62, 0.07, dark, L(-2.2 + i * 0.44, 3.8, 2.85));
    solid.box(4.6, 0.09, 0.1, dark, L(0, 4.12, 2.85));
    solid.box(4.6, 0.12, 0.9, 0xf0f7ff, L(0, 3.55, 2.42)); // snow on balcony floor edge
    // warm windows with frames + mullions (front + sides)
    const win = (x: number, y: number, z: number, ry: number, w = 0.72, h = 0.92) => {
      solid.box(w + 0.16, h + 0.16, 0.09, dark, L(x, y, z, 0, ry, 0));
      glow.box(w, h, 0.05, 0xffc46b, L(x, y, z, 0, ry, 0).multiply(M4(0, 0, 0.045)), 0xffe3a1);
      solid.box(0.06, h, 0.06, dark, L(x, y, z, 0, ry, 0).multiply(M4(0, 0, 0.07)));
      solid.box(w, 0.06, 0.06, dark, L(x, y, z, 0, ry, 0).multiply(M4(0, 0, 0.07)));
      solid.box(w + 0.3, 0.1, 0.24, 0xf4f9ff, L(x, y + h / 2 + 0.12, z, 0, ry, 0)); // snowy lintel
    };
    win(-1.55, 2.25, 2.02, 0); win(1.55, 2.25, 2.02, 0);
    win(-1.5, 4.3, 1.87, 0, 0.62, 0.8); win(0, 4.3, 1.87, 0, 0.62, 0.8); win(1.5, 4.3, 1.87, 0, 0.62, 0.8);
    win(2.52, 2.25, -0.8, Math.PI / 2); win(-2.52, 2.25, 0.6, -Math.PI / 2);
    // door + porch lantern + steps + chimney
    solid.box(1.06, 2.0, 0.14, dark, L(0, 1.85, 2.02));
    solid.box(0.88, 1.84, 0.1, 0x5d3d22, L(0, 1.82, 2.06));
    glow.box(0.34, 0.44, 0.06, 0xffd98c, L(0, 2.32, 2.12));
    solid.sphere(0.055, 0xffc933, L(0.32, 1.8, 2.14));
    solid.box(1.7, 0.16, 0.85, 0x7d8595, L(0, 0.78, 2.42));
    solid.box(1.9, 0.16, 1.1, 0xe9f2fd, L(0, 0.6, 2.55));
    glow.sphere(0.13, 0xffbe5e, L(0.85, 2.75, 2.25), 0xffe6b0);
    solid.cyl(0.2, 0.26, 0.22, 8, 0x2c3444, L(0.85, 2.95, 2.25));
    solid.box(0.62, 1.7, 0.62, 0x7d8595, L(-1.7, 6.1, -0.7), 0x98a1b2);
    solid.box(0.78, 0.18, 0.78, 0xf0f7ff, L(-1.7, 6.98, -0.7));
    // firewood stack against the wall
    for (let r = 0; r < 3; r++) for (let i = 0; i < 4 - (r === 2 ? 1 : 0); i++)
      solid.cyl(0.13, 0.13, 0.9, 7, r % 2 ? 0x6e4a2c : 0x7d5636, L(2.85, 0.35 + r * 0.26, -1.2 + i * 0.28, 0, 0, Math.PI / 2));
  }

  private buildArch(solid: Batch, glow: Batch) {
    // Blue start arch behind the podium (matches target art), banner + chevrons.
    const z = -8.4;
    for (const side of [-1, 1]) {
      solid.box(0.62, 4.3, 0.62, 0x1d4ed8, M4(side * 3.1, 2.15, z), 0x2f6bf0);
      solid.box(0.86, 0.5, 0.86, 0x14264d, M4(side * 3.1, 0.25, z));
      glow.box(0.3, 2.6, 0.1, 0x67e8f9, M4(side * 3.1, 2.3, z + 0.33), 0xa5f3fc);
      solid.box(0.8, 0.24, 0.8, 0xf4f9ff, M4(side * 3.1, 4.42, z));
    }
    solid.box(7.0, 0.95, 0.62, 0x1d4ed8, M4(0, 4.35, z), 0x2f6bf0);
    glow.box(5.6, 0.42, 0.08, 0x38bdf8, M4(0, 4.35, z + 0.33), 0xbae6fd);
    solid.box(7.2, 0.2, 0.8, 0xf4f9ff, M4(0, 4.92, z));
    const bannerTex = canvasTex(512, 72, (ctx) => {
      ctx.fillStyle = '#123a7d'; ctx.fillRect(0, 0, 512, 72);
      ctx.fillStyle = '#ffffff'; ctx.font = '900 italic 44px "Arial Narrow", Arial, sans-serif';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText('MOUNT RUSH', 256, 38);
      ctx.fillStyle = '#22d3ee';
      for (const x of [26, 462]) { ctx.beginPath(); ctx.moveTo(x, 18); ctx.lineTo(x + 22, 36); ctx.lineTo(x, 54); ctx.lineTo(x + 8, 36); ctx.closePath(); ctx.fill(); }
    });
    const bannerGeo = new THREE.PlaneGeometry(4.9, 0.69);
    const bannerMat = new THREE.MeshBasicMaterial({ map: bannerTex });
    const banner = new THREE.Mesh(bannerGeo, bannerMat);
    banner.position.set(0, 4.35, z + 0.43);
    this.scene.add(banner); this.disposables.push(bannerTex, bannerGeo, bannerMat);
  }

  private buildFences(solid: Batch) {
    // Wooden ranch fences flanking the courtyard (target art).
    const run = (x0: number, z0: number, x1: number, z1: number) => {
      const dx = x1 - x0, dz = z1 - z0, len = Math.hypot(dx, dz), n = Math.max(2, Math.round(len / 1.9));
      const ang = Math.atan2(dx, dz);
      for (let i = 0; i <= n; i++) {
        const x = x0 + (dx * i) / n, z = z0 + (dz * i) / n;
        solid.box(0.16, 1.05, 0.16, 0x6e4a2c, M4(x, 0.52, z, 0, ang, 0));
        solid.box(0.24, 0.12, 0.24, 0xf0f7ff, M4(x, 1.1, z, 0, ang, 0));
      }
      for (const y of [0.42, 0.82])
        solid.box(0.09, 0.16, len, 0x7d5636, M4((x0 + x1) / 2, y, (z0 + z1) / 2, 0, ang, 0));
    };
    run(-4.6, 3.4, -6.4, -7.5); run(4.6, 3.4, 6.6, -7.5);
    run(-6.4, -7.5, -13, -9.5); run(6.6, -7.5, 13.5, -10);
  }

  private buildRack(solid: Batch) {
    // Ski rack with colourful leaning skis + poles, right of the podium.
    const base = M4(3.4, 0, -2.6, 0, -0.5, 0);
    const L = (x: number, y: number, z: number, rx = 0, ry = 0, rz = 0) => base.clone().multiply(M4(x, y, z, rx, ry, rz));
    for (const x of [-0.95, 0.95]) solid.box(0.12, 1.15, 0.5, 0x5d3d22, L(x, 0.57, 0));
    solid.box(2.1, 0.1, 0.12, 0x6e4a2c, L(0, 1.08, -0.14));
    solid.box(2.1, 0.1, 0.12, 0x6e4a2c, L(0, 0.32, 0.22));
    const skiCols = [0xe83030, 0x2b86ee, 0xff8a2a, 0x22c55e, 0xa855f7, 0xffd23d];
    skiCols.forEach((c, i) => {
      const x = -0.8 + i * 0.32;
      solid.box(0.11, 1.72, 0.035, c, L(x, 0.86, 0.02, -0.24, 0, 0), 0xffffff);
      solid.box(0.11, 0.3, 0.035, c, L(x, 1.76, -0.16, -0.75, 0, 0));
      solid.box(0.13, 0.16, 0.09, 0x14264d, L(x, 0.82, 0.1, -0.24, 0, 0));
    });
    for (let i = 0; i < 3; i++) {
      solid.cyl(0.016, 0.016, 1.25, 5, 0x334155, L(1.25 + i * 0.12, 0.62, 0.1, -0.3, 0, 0.08));
      solid.sphere(0.045, 0xe83030, L(1.25 + i * 0.12, 1.24, -0.08));
    }
  }

  private buildProps(solid: Batch, glow: Batch, R: () => number) {
    // Lamps with warm globes flanking the podium.
    for (const [x, z] of [[-4.3, 1.6], [4.3, 1.6], [-5.6, -5.2], [5.6, -5.2]] as const) {
      solid.cyl(0.07, 0.1, 2.9, 8, 0x2c3444, M4(x, 1.45, z));
      solid.cone(0.34, 0.3, 8, 0x2c3444, M4(x, 3.12, z));
      solid.cone(0.36, 0.18, 8, 0xf4f9ff, M4(x, 3.3, z));
      glow.sphere(0.19, 0xffc46b, M4(x, 2.86, z), 0xfff0c4);
    }
    // Benches + crates + barrels near the chalets.
    const bench = (x: number, z: number, ry: number) => {
      const b = M4(x, 0, z, 0, ry, 0);
      const L = (lx: number, ly: number, lz: number) => b.clone().multiply(M4(lx, ly, lz));
      solid.box(1.9, 0.1, 0.5, 0x7d5636, L(0, 0.48, 0));
      solid.box(1.9, 0.08, 0.44, 0xf0f7ff, L(0, 0.56, 0));
      solid.box(1.9, 0.42, 0.09, 0x6e4a2c, L(0, 0.85, -0.26));
      for (const lx of [-0.8, 0.8]) solid.box(0.12, 0.48, 0.46, 0x4c3520, L(lx, 0.24, 0));
    };
    bench(-3.6, -3.4, 0.7); bench(4.9, -4.6, -0.8);
    for (let i = 0; i < 5; i++) {
      const x = -5.4 + R() * 1.6, z = -5.6 + R() * 1.4;
      solid.box(0.62, 0.62, 0.62, i % 2 ? 0x8a6238 : 0x77522f, M4(x, 0.31 + (i > 3 ? 0.62 : 0), z, 0, R() * 0.8, 0));
    }
    for (const [x, z] of [[6.1, -6.2], [6.75, -5.7], [-6.3, -4.4]] as const) {
      solid.cyl(0.34, 0.38, 0.85, 11, 0x6e4a2c, M4(x, 0.43, z), 0x845631);
      solid.cyl(0.4, 0.4, 0.09, 11, 0x2c3444, M4(x, 0.68, z));
      solid.cyl(0.37, 0.37, 0.08, 11, 0xf0f7ff, M4(x, 0.9, z));
    }
    // Snowman with scarf + carrot, left of the podium.
    const sx = -3.5, sz = -0.6;
    solid.sphere(0.52, 0xeef6ff, M4(sx, 0.42, sz, 0, 0, 0, 1, 0.88, 1), 0xffffff);
    solid.sphere(0.38, 0xf4f9ff, M4(sx, 1.08, sz), 0xffffff);
    solid.sphere(0.27, 0xffffff, M4(sx, 1.58, sz));
    solid.cone(0.07, 0.34, 7, 0xff7a1f, M4(sx, 1.56, sz + 0.36, Math.PI / 2 + 0.15, 0, 0));
    solid.sphere(0.035, 0x1a1c24, M4(sx - 0.1, 1.68, sz + 0.23));
    solid.sphere(0.035, 0x1a1c24, M4(sx + 0.1, 1.68, sz + 0.23));
    solid.cyl(0.3, 0.34, 0.16, 12, 0xe83030, M4(sx, 1.34, sz));
    solid.box(0.18, 0.52, 0.05, 0xe83030, M4(sx + 0.24, 1.08, sz + 0.2, 0.12, 0, -0.1));
    for (const side of [-1, 1])
      solid.cyl(0.025, 0.04, 0.85, 5, 0x5d3d22, M4(sx + side * 0.62, 1.3, sz, 0, 0, side * 1.05));
    solid.sphere(0.045, 0x1a1c24, M4(sx, 1.14, sz + 0.36));
    solid.sphere(0.045, 0x1a1c24, M4(sx, 0.94, sz + 0.38));
  }

  private buildLift(solid: Batch) {
    // Gondola line climbing the back-right slope: towers + cables.
    const a = new THREE.Vector3(13.5, 8.6, -19), b = new THREE.Vector3(34, 13.5, -34);
    for (const t of [0, 0.38, 0.72, 1]) {
      const p = a.clone().lerp(b, t);
      const groundY = t * 3.2;
      solid.cyl(0.22, 0.34, p.y - groundY, 8, 0x3d4a63, M4(p.x, (p.y + groundY) / 2, p.z));
      solid.box(3.4, 0.28, 0.4, 0x3d4a63, M4(p.x, p.y, p.z, 0, Math.atan2(b.x - a.x, b.z - a.z) + Math.PI / 2, 0));
      solid.box(3.5, 0.14, 0.5, 0xf0f7ff, M4(p.x, p.y + 0.2, p.z, 0, Math.atan2(b.x - a.x, b.z - a.z) + Math.PI / 2, 0));
    }
    const cableMat = new THREE.LineBasicMaterial({ color: 0x2c3444, transparent: true, opacity: 0.75 });
    for (const off of [-1.35, 1.35]) {
      const dir = b.clone().sub(a).normalize();
      const side = new THREE.Vector3(-dir.z, 0, dir.x).multiplyScalar(off);
      const geo = new THREE.BufferGeometry().setFromPoints([a.clone().add(side), b.clone().add(side)]);
      const line = new THREE.Line(geo, cableMat);
      this.scene.add(line); this.disposables.push(geo);
    }
    this.disposables.push(cableMat);
  }

  private buildPines(R: () => number) {
    // Instanced snow-shelved pines (merged trunk + tiered cones, vertex colour).
    const batch = new Batch();
    batch.cyl(0.16, 0.3, 1.6, 6, 0x5a3d28, M4(0, 0.8, 0));
    const tiers: [number, number, number][] = [[1.55, 2.2, 1.5], [1.22, 1.95, 2.75], [0.88, 1.7, 3.95], [0.52, 1.35, 5.0]];
    for (const [r, h, y] of tiers) {
      batch.cone(r, h, 8, 0x1e5c3a, M4(0, y + h / 2, 0), 0x2f7d4f);
      batch.cone(r * 0.82, h * 0.34, 8, 0xe8f2fd, M4(0, y + h * 0.72, 0), 0xffffff); // snow shelf
    }
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, flatShading: true });
    const proto = batch.build(mat);
    const N = 150;
    const inst = new THREE.InstancedMesh(proto.geometry, mat, N);
    inst.castShadow = true; inst.receiveShadow = true;
    const dummy = new THREE.Object3D(); const tint = new THREE.Color();
    let placed = 0, guard = 0;
    while (placed < N && guard++ < N * 30) {
      const a = R() * Math.PI * 2, d = 13 + Math.pow(R(), 0.7) * 46;
      const x = Math.cos(a) * d, z = Math.sin(a) * d - 6;
      if (z > 3 && Math.abs(x) < 11) continue;                    // camera arc
      if (Math.hypot(x + 8.6, z + 10.5) < 6 || Math.hypot(x - 10.5, z + 14.5) < 5.5) continue; // chalets
      dummy.position.set(x, d > 26 ? Math.min(9, (d - 26) * 0.09) - 0.25 : -0.15, z);
      dummy.rotation.y = R() * Math.PI * 2;
      dummy.scale.setScalar(0.75 + R() * 1.15);
      dummy.updateMatrix();
      inst.setMatrixAt(placed, dummy.matrix);
      inst.setColorAt(placed, tint.setHSL(0.38, 0.18, 0.86 + R() * 0.2));
      placed++;
    }
    inst.count = placed;
    this.scene.add(inst);
    this.disposables.push(proto.geometry, mat, inst);
  }

  private buildFlags() {
    // Red/blue pennant flags on poles flanking the path + bunting by the arch.
    const poleBatch = new Batch();
    const spots: [number, number, number][] = [
      [-2.9, 0.8, 0xe83030], [2.9, 0.8, 0x2b86ee], [-3.4, -3.2, 0x2b86ee], [3.4, -3.2, 0xe83030],
      [-4.2, -8.6, 0xe83030], [4.2, -8.6, 0x2b86ee],
    ];
    for (const [x, z] of spots) {
      poleBatch.cyl(0.035, 0.05, 2.7, 6, 0x6e4a2c, M4(x, 1.35, z));
      poleBatch.sphere(0.07, 0xffc933, M4(x, 2.76, z));
    }
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, flatShading: true });
    const poles = poleBatch.build(mat);
    this.scene.add(poles); this.disposables.push(poles.geometry, mat);
    spots.forEach(([x, z, color], i) => {
      const shape = new THREE.Shape([new THREE.Vector2(0, 0), new THREE.Vector2(1.05, -0.24), new THREE.Vector2(0, -0.48)]);
      const geo = new THREE.ShapeGeometry(shape);
      const fm = new THREE.MeshStandardMaterial({ color, roughness: 0.8, side: THREE.DoubleSide });
      const flag = new THREE.Mesh(geo, fm);
      flag.position.set(x, 2.68, z);
      flag.rotation.y = x < 0 ? 0.35 : Math.PI - 0.35;
      flag.castShadow = true;
      this.scene.add(flag);
      this.flags.push({ m: flag, ph: i * 1.37 });
      this.disposables.push(geo, fm);
    });
  }

  private buildCabins() {
    // Red gondola cabins gliding along the lift line (target art).
    const bodyMat = new THREE.MeshStandardMaterial({ color: 0xd92d3a, roughness: 0.4, metalness: 0.1 });
    const glassMat = new THREE.MeshStandardMaterial({ color: 0x1c2a44, roughness: 0.15, metalness: 0.4 });
    const steelMat = new THREE.MeshStandardMaterial({ color: 0x3d4a63, roughness: 0.5, metalness: 0.5 });
    const bodyGeo = new THREE.BoxGeometry(1.25, 1.15, 1.25);
    const glassGeo = new THREE.BoxGeometry(1.3, 0.5, 1.3);
    const roofGeo = new THREE.BoxGeometry(1.35, 0.14, 1.35);
    const armGeo = new THREE.CylinderGeometry(0.05, 0.05, 0.85, 6);
    this.disposables.push(bodyMat, glassMat, steelMat, bodyGeo, glassGeo, roofGeo, armGeo);
    for (let i = 0; i < 5; i++) {
      const g = new THREE.Group();
      const body = new THREE.Mesh(bodyGeo, bodyMat); body.castShadow = true;
      const glass = new THREE.Mesh(glassGeo, glassMat); glass.position.y = 0.22;
      const roof = new THREE.Mesh(roofGeo, steelMat); roof.position.y = 0.64;
      const arm = new THREE.Mesh(armGeo, steelMat); arm.position.y = 1.1;
      g.add(body, glass, roof, arm);
      g.rotation.y = Math.atan2(34 - 13.5, -34 + 19);
      this.scene.add(g);
      this.cabins.push({ g, t: i / 5, dir: i % 2 ? -1 : 1 });
    }
  }

  private buildSmoke() {
    const tex = canvasTex(64, 64, (ctx) => {
      const grad = ctx.createRadialGradient(32, 32, 2, 32, 32, 30);
      grad.addColorStop(0, 'rgba(255,255,255,0.85)');
      grad.addColorStop(0.6, 'rgba(235,242,252,0.35)');
      grad.addColorStop(1, 'rgba(235,242,252,0)');
      ctx.fillStyle = grad; ctx.fillRect(0, 0, 64, 64);
    });
    this.disposables.push(tex);
    for (let i = 0; i < 13; i++) {
      const m = new THREE.SpriteMaterial({ map: tex, transparent: true, opacity: 0, depthWrite: false });
      const s = new THREE.Sprite(m);
      this.scene.add(s);
      this.smoke.push({ s, t: i / 13 });
      this.disposables.push(m);
    }
  }

  private buildSnowfall(R: () => number) {
    const N = 850;
    this.snowPos = new Float32Array(N * 3);
    for (let i = 0; i < N; i++) {
      this.snowPos[i * 3] = (R() - 0.5) * 52;
      this.snowPos[i * 3 + 1] = R() * 15;
      this.snowPos[i * 3 + 2] = (R() - 0.5) * 52 - 4;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.snowPos, 3));
    const tex = canvasTex(32, 32, (ctx) => {
      const grad = ctx.createRadialGradient(16, 16, 1, 16, 16, 15);
      grad.addColorStop(0, 'rgba(255,255,255,1)');
      grad.addColorStop(0.55, 'rgba(255,255,255,0.75)');
      grad.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = grad; ctx.fillRect(0, 0, 32, 32);
    });
    const mat = new THREE.PointsMaterial({
      map: tex, size: 0.16, transparent: true, opacity: 0.9, depthWrite: false, sizeAttenuation: true,
    });
    this.snow = new THREE.Points(geo, mat);
    this.snow.frustumCulled = false;
    this.scene.add(this.snow);
    this.disposables.push(geo, tex, mat);
  }

  /** Sculta GLB props (trophy stand, gear stand, display podium + resort
   *  dressing). Async; the procedural courtyard/podium stays as fallback if
   *  a load fails. Podium swaps in and lifts the skier to its snow top. */
  private loadScultaProps() {
    const loader = new GLTFLoader();
    let queue = Promise.resolve();
    const place = (url: string, x: number, z: number, rotY: number, scale = 1, onLoad?: (g: THREE.Group) => void) => {
      // Stagger parses: 10 GLBs decoding in one task = a visible freeze.
      queue = queue.then(() => new Promise<void>((r) => setTimeout(r, 40)));
      queue.then(() => loader.loadAsync(url)).then((g) => {
        if (this.disposed) return;
        const obj = g.scene;
        obj.position.set(x, 0, z); obj.rotation.y = rotY; obj.scale.setScalar(scale);
        obj.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } });
        this.scene.add(obj);
        onLoad?.(obj);
      }).catch(() => { /* procedural fallback remains */ });
    };
    place(SCULTA_PODIUM, 0, 0, 0, 1, () => {
      this.podiumFallback.visible = false;
      this.model.root.position.y = 0.37;
    });
    place(SCULTA_TROPHY, -3.45, -3.9, 0.48, 1.12);
    place(SCULTA_GEARSTAND, 3.7, -4.6, -0.52, 1.1);
    place(SCULTA_BENCHRACK, -7.4, -0.6, 1.05, 0.95);
    place(SCULTA_SIGNPOST, 5.3, -7.0, -0.45, 0.95);
    place(SCULTA_SNOWCANNON, -7.9, -6.8, 0.85, 0.9);
    place(SCULTA_LAMP, -7.6, -3.4, Math.PI / 2 + 0.4, 0.82);
    place(SCULTA_LAMP, 7.6, -3.4, -Math.PI / 2 - 0.4, 0.82);
    place(SCULTA_FLAGPOLE, -4.7, -9.8, 0.3, 0.95);
    place(SCULTA_FLAGPOLE, 4.7, -9.8, -0.3, 0.95);
  }

  // ---------------- public API (mirrors the old preview contract) ----------------
  setLook(look: Look, build?: CharacterBuild, char?: CharacterVisuals) { this.model.setLook(look, build, char); }
  setMode(m: LobbyMode, shift = 0) { this.mode = m; this.shift = shift; this.applyOffset(); }
  setFocus(f: LobbyFocus) { this.focus = f; }
  setRunning(r: boolean) { this.running = r; if (r) this.last = performance.now(); }
  drag(dx: number) { if (!Number.isFinite(dx)) return; this.yawOff += dx * 0.011; this.yawVel = dx * 0.011 * 60; }
  zoom(dy: number) { if (!Number.isFinite(dy)) return; this.zoomMul = clamp(this.zoomMul * (dy > 0 ? 1.09 : 0.92), 0.62, 1.5); }
  resetView() { this.yawOff = 0; this.yawVel = 0; this.zoomMul = 1; }
  setQuality(q: 'low' | 'medium' | 'high', shadows: boolean, resScale = 1) {
    const cap = q === 'low' ? 1 : q === 'medium' ? 1.15 : 1.5;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, cap) * clamp(resScale, 0.5, 1));
    this.sunLight.castShadow = shadows && q !== 'low';
    if (this.snow) this.snow.visible = q !== 'low';
    this.resize();
  }
  private onResize = () => this.resize();
  resize() {
    const w = Math.max(2, this.canvas.clientWidth), h = Math.max(2, this.canvas.clientHeight);
    this.viewW = w; this.viewH = h;
    this.renderer.setSize(w, h, false);
    this.cam.aspect = w / h; this.applyOffset();
  }
  private applyOffset() {
    const portrait = this.viewH > this.viewW;
    const fx = portrait ? 0 : this.shift;
    const fy = portrait && this.mode === 'garage' ? 0.14 : 0;
    this.cam.setViewOffset(this.viewW, this.viewH, fx * this.viewW, fy * this.viewH, this.viewW, this.viewH);
    this.cam.updateProjectionMatrix();
  }

  private frame(now: number) {
    const dt = Math.min(0.05, Math.max(0.001, (now - this.last) / 1000));
    this.last = now; this.time += dt;
    const t = this.time, garage = this.mode === 'garage';
    const portrait = this.viewH > this.viewW;

    // skier showcase: idle breathing, periodic celebrate in the lobby
    if (!garage && !this.reduced && t > this.celebrateAt) { this.celebrateUntil = t + 1.9; this.celebrateAt = t + 8 + Math.random() * 5; }
    const celebrating = t < this.celebrateUntil;
    if (garage) {
      if (!this.dragging) {
        this.yawOff += this.yawVel * dt; this.yawVel *= Math.pow(0.12, dt); // inertia
        if (!this.reduced && Math.abs(this.yawVel) < 0.05) this.auto += dt * 0.32;
      }
      this.model.root.rotation.y = Math.PI + this.auto + this.yawOff;
    } else {
      this.model.root.rotation.y = Math.PI + (this.reduced ? 0.25 : Math.sin(t * 0.22) * 0.42);
    }
    this.model.update(
      { mode: celebrating ? 'celebrate' : 'idle', lean: 0, speed01: 0, crashP: 0, t, squash: 0, spin: 0 }, dt);

    // camera: slow orbit in lobby, inspect framing in garage (damped moves)
    const f = FOCUS[this.focus];
    const targetR = garage ? f.dist * (portrait ? 1.3 : 1) * this.zoomMul : portrait ? 12.5 : 10.7;
    const targetH = garage ? f.y + 0.55 : 3.15;
    const targetY = garage ? f.y : 1.28;
    const targetAng = garage ? 0.3 : this.reduced ? 0.32 : 0.34 + Math.sin(t * 0.14) * 0.3;
    const k = garage ? 5 : 2.2;
    this.camR = damp(this.camR, targetR, k, dt);
    this.camH = damp(this.camH, targetH, k, dt);
    this.lookY = damp(this.lookY, targetY, k, dt);
    this.camAng = damp(this.camAng, targetAng, garage ? 5 : 1.6, dt);
    this.cam.position.set(Math.sin(this.camAng) * this.camR, this.camH, Math.cos(this.camAng) * this.camR);
    this.cam.lookAt(0, this.lookY, 0);

    // ambient animation
    this.ringMat?.color.setHSL(0.52, 0.85, 0.55 + Math.sin(t * 2.2) * 0.1);
    for (const fl of this.flags) {
      fl.m.rotation.y = Math.sin(t * 2.6 + fl.ph) * 0.45;
      fl.m.rotation.z = Math.sin(t * 3.4 + fl.ph) * 0.1;
    }
    for (const c of this.cabins) {
      c.t += dt * 0.016 * c.dir;
      if (c.t > 1) c.t = 0; if (c.t < 0) c.t = 1;
      c.g.position.lerpVectors(CABIN_A, CABIN_B, c.t);
      c.g.position.y -= 1.15;
      c.g.rotation.z = Math.sin(t * 0.9 + c.t * 20) * 0.045;
    }
    for (const sm of this.smoke) {
      sm.t += dt * 0.14; if (sm.t > 1) sm.t -= 1;
      const p = sm.t;
      sm.s.position.set(
        this.smokeFrom.x + p * 2.4 + Math.sin(p * 9 + t * 0.4) * 0.3,
        this.smokeFrom.y + p * 3.4,
        this.smokeFrom.z + p * 0.8);
      const sc = 0.7 + p * 2.6; sm.s.scale.set(sc, sc, 1);
      (sm.s.material as THREE.SpriteMaterial).opacity = 0.34 * (1 - p) * Math.min(1, p * 6);
    }
    if (this.snow?.visible) {
      const pos = this.snowPos, fall = this.reduced ? 0.45 : 1;
      for (let i = 0; i < pos.length; i += 3) {
        pos[i + 1] -= dt * fall * (0.55 + (i % 7) * 0.09);
        pos[i] += Math.sin(t * 0.9 + i) * dt * 0.35 + dt * 0.22;
        if (pos[i + 1] < 0) pos[i + 1] = 15;
        if (pos[i] > 26) pos[i] = -26;
      }
      this.snow.geometry.attributes.position.needsUpdate = true;
    }
    if (++this.frameN % 3 === 0) this.renderer.shadowMap.needsUpdate = true;
    this.renderer.render(this.scene, this.cam);
  }

  dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.raf);
    window.removeEventListener('resize', this.onResize);
    this.model.dispose();
    this.scene.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (mesh.geometry) mesh.geometry.dispose();
      const m = mesh.material as THREE.Material | THREE.Material[] | undefined;
      if (Array.isArray(m)) m.forEach((x) => x.dispose()); else m?.dispose();
    });
    this.disposables.forEach((d) => d.dispose());
    this.renderer.dispose();
    this.renderer.forceContextLoss();
  }
}
