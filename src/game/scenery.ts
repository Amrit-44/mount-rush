import * as THREE from 'three';
import { EnvDef } from './data';
import { mulberry32, smoothstep } from './util';

export class Sky {
  group = new THREE.Group();
  private disposables: { dispose(): void }[] = [];
  private clouds: { s: THREE.Sprite; a: number; r: number; y: number; sp: number }[] = [];
  constructor(env: EnvDef) {
    // Per-environment lighting mood (visual bible): forest = fresh morning,
    // peak = icy high sun, valley = golden hour. Blended with EnvDef colours
    // so data.ts stays the source of theme; race.ts sun/fog untouched.
    const mood = env.id === 'peak'
      ? { top: 0x2a6fd0, hor: 0xdcecf8, low: 0xc9dcee, sunCol: 0xfff0d8, sunH: 0.58, haze: 0xaecbe8, rock: 0x22344c, rockHi: 0x364e6c, warm: 0.28, cloud: 0xeef6ff }
      : env.id === 'valley'
      ? { top: 0x4a74c8, hor: 0xffdcb0, low: 0xe2d4e2, sunCol: 0xffa85e, sunH: 0.24, haze: 0xc0b2d2, rock: 0x2c3049, rockHi: 0x464a68, warm: 0.85, cloud: 0xffe0bc }
      : { top: 0x2f6fc0, hor: 0xf2e8ce, low: 0xd9e4f2, sunCol: 0xffc98a, sunH: 0.40, haze: 0x9db8d8, rock: 0x21334d, rockHi: 0x354e6e, warm: 0.55, cloud: 0xfff0d8 };
    const sunDir = new THREE.Vector3(env.sunDir[0], mood.sunH, env.sunDir[2]).normalize();
    const geo = new THREE.SphereGeometry(2800, 32, 20);
    const mat = new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: {
        top: { value: new THREE.Color(mood.top).lerp(new THREE.Color(env.skyTop), 0.3) },
        hor: { value: new THREE.Color(mood.hor).lerp(new THREE.Color(env.skyHorizon), 0.25) },
        low: { value: new THREE.Color(mood.low) }, sun: { value: sunDir }, sunCol: { value: new THREE.Color(mood.sunCol) },
      },
      vertexShader: 'varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
      fragmentShader: `varying vec3 vP; uniform vec3 top; uniform vec3 hor; uniform vec3 low; uniform vec3 sun; uniform vec3 sunCol;
        void main(){ float h = vP.y; vec3 dir = normalize(vP);
          vec3 c = mix(hor, top, pow(clamp(h,0.0,1.0), 0.42));
          c = mix(c, low, smoothstep(0.02,-0.12,h));
          float sd = max(dot(dir, sun), 0.0);
          float az = pow(max(dot(normalize(vec3(dir.x,0.0,dir.z)), normalize(vec3(sun.x,0.0,sun.z))),0.0), 3.0);
          c += vec3(1.0,0.55,0.25) * az * exp(-abs(h-0.03)*7.0) * 0.28;
          c += sunCol * (pow(sd, 1400.0)*3.2 + pow(sd, 160.0)*0.9 + pow(sd, 24.0)*0.45 + pow(sd, 5.0)*0.20);
          gl_FragColor = vec4(c,1.0); }`,
    });
    const dome = new THREE.Mesh(geo, mat); dome.renderOrder = -10; dome.frustumCulled = false;
    this.group.add(dome); this.disposables.push(geo, mat);

    // RIDGE mountains (production target): continuous elongated ridge bands
    // with a jagged crest line, front/back slopes and spur facets — layered
    // blue-grey silhouettes with snow caps and haze, not cones. Each ring is
    // one merged BufferGeometry (draw-call friendly, gamedev performance ref).
    const rnd = mulberry32(99);
    const fogC = new THREE.Color(mood.haze), rock = new THREE.Color(mood.rock), rockHi = new THREE.Color(mood.rockHi);
    const snowSun = new THREE.Color(0xffe9c9), snowShade = new THREE.Color(0xa9c4e4), warm = new THREE.Color(0xffa866);
    const forestTint = new THREE.Color(0x1e4034);
    const sunAz = Math.atan2(sunDir.z, sunDir.x);
    const mm = new THREE.MeshBasicMaterial({ vertexColors: true, fog: false, side: THREE.DoubleSide }); this.disposables.push(mm);
    const ridge = (radius: number, depth: number, hMin: number, hMax: number, haze: number, seed: number, steps: number, forested: number) => {
      // crest height profile: periodic layered sines, sharpened into peaks
      const crest = (th: number) => {
        const n = 0.52 * Math.sin(3 * th + seed) + 0.30 * Math.sin(7 * th - seed * 1.7) + 0.18 * Math.sin(13 * th + seed * 0.6) + 0.10 * Math.sin(23 * th - seed);
        return hMin + (hMax - hMin) * Math.pow(0.5 + 0.5 * n, 1.55);
      };
      // cross-section rows: [radial offset / depth, height fraction base->crest]
      const rows: [number, number][] = [[-0.62, 0], [-0.38, 0.34], [-0.20, 0.62], [-0.07, 0.86], [0, 1], [0.10, 0.82], [0.26, 0.52], [0.48, 0.22], [0.72, 0]];
      const baseY = -170;
      const verts: number[] = [], cols: number[] = [];
      const P = (i: number, r: number): [number, number, number, number] => {
        const th = (i / steps) * Math.PI * 2;
        const h = crest(th);
        // spur jitter: radial + height noise per step/row, crest stays sharp
        const jit = Math.sin(i * 12.9898 + r * 78.233 + seed) * 43758.5453;
        const j = (jit - Math.floor(jit) - 0.5);
        const rad = radius + rows[r][0] * depth + (r === 4 ? j * depth * 0.05 : j * depth * 0.10);
        const y = baseY + rows[r][1] * (h - baseY) + (r > 0 && r < rows.length - 1 && r !== 4 ? j * (hMax - hMin) * 0.05 : 0);
        return [Math.cos(th) * rad, y, Math.sin(th) * rad, h];
      };
      const va = new THREE.Vector3(), vb = new THREE.Vector3(), vc = new THREE.Vector3(), e1 = new THREE.Vector3(), e2 = new THREE.Vector3(), nrm = new THREE.Vector3();
      let face = 0;
      for (let i = 0; i < steps; i++) {
        for (let r = 0; r < rows.length - 1; r++) {
          const quad = [P(i, r), P(i + 1, r), P(i, r + 1), P(i + 1, r + 1)];
          for (const tri of [[0, 1, 2], [2, 1, 3]]) {
            const pts = tri.map((k) => quad[k]);
            va.set(pts[0][0], pts[0][1], pts[0][2]); vb.set(pts[1][0], pts[1][1], pts[1][2]); vc.set(pts[2][0], pts[2][1], pts[2][2]);
            e1.subVectors(vb, va); e2.subVectors(vc, va); nrm.crossVectors(e1, e2).normalize();
            const cy = (va.y + vb.y + vc.y) / 3;
            const hRef = (pts[0][3] + pts[1][3] + pts[2][3]) / 3;
            const f = Math.max(0, Math.min(1, (cy - baseY) / Math.max(1, hRef - baseY)));
            const cx = (va.x + vb.x + vc.x) / 3, cz = (va.z + vb.z + vc.z) / 3;
            const ang = Math.atan2(cz, cx);
            const sunFace = Math.max(0, Math.abs(nrm.x * Math.cos(sunAz) + nrm.z * Math.sin(sunAz)) * Math.sign(nrm.x * Math.cos(sunAz) + nrm.z * Math.sin(sunAz) || 1));
            const facet = 0.90 + ((Math.sin(face * 91.7 + seed) * 43758.5) % 1 + 1) % 1 * 0.20; face++;
            const shade = (0.42 + 0.5 * sunFace + 0.13 * Math.max(0, nrm.y)) * facet;
            const snowLine = 0.75 + 0.08 * Math.sin(ang * 4 + seed) + 0.04 * Math.sin(ang * 11 - seed);
            const snowK = smoothstep(snowLine, snowLine + 0.15, f);
            const c = rock.clone().lerp(rockHi, f * 0.75).multiplyScalar(shade);
            if (forested > 0) c.lerp(forestTint, forested * smoothstep(0.55, 0.12, f) * (0.5 + 0.5 * sunFace));
            c.lerp(snowShade.clone().lerp(snowSun, sunFace), snowK)
              .lerp(warm, sunFace * sunFace * mood.warm * (0.15 + 0.5 * snowK) * smoothstep(0.15, 0.8, f))
              .lerp(fogC, haze * (1 - f * 0.5));
            for (const p of pts) { verts.push(p[0], p[1], p[2]); cols.push(c.r, c.g, c.b); }
          }
        }
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
      g.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
      const m = new THREE.Mesh(g, mm); m.frustumCulled = false;
      this.group.add(m); this.disposables.push(g);
    };
    // far -> near layered ridgelines; near ring is lower/forested foothills
    ridge(2250, 620, 520, 1180, 0.34, 3.1, 120, 0);
    ridge(1720, 520, 340, 820, 0.22, 7.7, 110, 0);
    ridge(1280, 430, 200, 540, 0.16, 12.3, 100, 0.12);
    ridge(920, 360, 90, 320, 0.05, 19.9, 96, 0.5);
    ridge(680, 300, 10, 170, 0.02, 27.4, 88, 0.68);

    // clouds (drifting, see follow)
    const cc = document.createElement('canvas'); cc.width = cc.height = 128;
    const g = cc.getContext('2d')!;
    const puffs: [number, number, number][] = [[38, 78, 30], [62, 64, 38], [88, 74, 32], [52, 84, 34], [78, 86, 30]];
    for (const [x, y, r] of puffs) {
      const gr = g.createRadialGradient(x, y - r * 0.35, 2, x, y, r);
      gr.addColorStop(0, 'rgba(255,255,255,0.95)'); gr.addColorStop(0.55, 'rgba(245,250,255,0.45)'); gr.addColorStop(1, 'rgba(240,248,255,0)');
      g.fillStyle = gr; g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
    }
    const ct = new THREE.CanvasTexture(cc); this.disposables.push(ct);
    const cm = new THREE.SpriteMaterial({ map: ct, fog: false, depthWrite: false, transparent: true, opacity: 0.8, color: new THREE.Color(mood.cloud) });
    this.disposables.push(cm);
    for (let i = 0; i < 30; i++) {
      const a = rnd() * Math.PI * 2, r = 1200 + rnd() * 1300, y = 260 + rnd() * 420;
      const s = new THREE.Sprite(cm); s.position.set(Math.cos(a) * r, y, Math.sin(a) * r);
      s.scale.set(500 + rnd() * 700, 110 + rnd() * 140, 1); this.group.add(s);
      this.clouds.push({ s, a, r, y, sp: 0.0016 + rnd() * 0.0022 });
    }
    // valley cloud sea: low wide soft banks between ridge layers (target haze)
    const cm2 = new THREE.SpriteMaterial({ map: ct, fog: false, depthWrite: false, transparent: true, opacity: 0.5, color: new THREE.Color(mood.cloud) });
    this.disposables.push(cm2);
    for (let i = 0; i < 22; i++) {
      const a = rnd() * Math.PI * 2, r = 800 + rnd() * 900, y = -40 + rnd() * 130;
      const s = new THREE.Sprite(cm2); s.position.set(Math.cos(a) * r, y, Math.sin(a) * r);
      s.scale.set(700 + rnd() * 800, 90 + rnd() * 90, 1); this.group.add(s);
      this.clouds.push({ s, a, r, y, sp: 0.001 + rnd() * 0.0014 });
    }
  }
  follow(cam: THREE.Camera) {
    this.group.position.copy(cam.position);
    // subtle cloud drift (visual only, wall-clock so no API change)
    const t = performance.now() * 0.001;
    for (const c of this.clouds) {
      const a = c.a + t * c.sp;
      c.s.position.set(Math.cos(a) * c.r, c.y + Math.sin(t * 0.05 + c.a * 7) * 6, Math.sin(a) * c.r);
    }
  }
  dispose() { this.disposables.forEach((d) => d.dispose()); }
}

const PT_VERT = `attribute float aSize; attribute float aAlpha; attribute vec3 aColor; uniform float uPx; varying float vA; varying vec3 vC;
void main(){ vec4 mv = modelViewMatrix*vec4(position,1.0); gl_Position = projectionMatrix*mv;
 gl_PointSize = clamp(aSize*uPx/max(-mv.z,0.1), 0.0, 280.0); vA = aAlpha; vC = aColor; }`;
const PT_FRAG = `varying float vA; varying vec3 vC; void main(){ float d = length(gl_PointCoord-0.5)*2.0; if(d>1.0) discard; float a = pow(1.0-d, 1.35) * (0.85 + 0.45*smoothstep(0.6,0.0,d)); gl_FragColor = vec4(vC, vA*a); }`;

export class Snowfall {
  points: THREE.Points; mat: THREE.ShaderMaterial; geo: THREE.BufferGeometry;
  constructor(count: number, wind: number) {
    this.geo = new THREE.BufferGeometry();
    const p = new Float32Array(count * 3), s = new Float32Array(count);
    for (let i = 0; i < count; i++) { p[i * 3] = Math.random(); p[i * 3 + 1] = Math.random(); p[i * 3 + 2] = Math.random(); s[i] = Math.random(); }
    this.geo.setAttribute('position', new THREE.BufferAttribute(p, 3)); this.geo.setAttribute('aSeed', new THREE.BufferAttribute(s, 1));
    this.mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, fog: false,
      uniforms: { uCam: { value: new THREE.Vector3() }, uTime: { value: 0 }, uBox: { value: new THREE.Vector3(70, 40, 70) }, uPx: { value: 500 }, uWind: { value: new THREE.Vector2(wind, wind * 0.4) } },
      vertexShader: `attribute float aSeed; uniform vec3 uCam; uniform float uTime; uniform vec3 uBox; uniform float uPx; uniform vec2 uWind; varying float vA;
        void main(){ vec3 p = position*uBox; p.y -= uTime*(2.5+aSeed*3.0); p.x += uTime*uWind.x + sin(uTime*0.9+aSeed*30.0)*0.7; p.z += uTime*uWind.y;
          vec3 rel = mod(p - uCam + uBox*0.5, uBox) - uBox*0.5; vec4 mv = viewMatrix*vec4(uCam+rel,1.0); gl_Position = projectionMatrix*mv;
          gl_PointSize = clamp((0.05+aSeed*0.08)*uPx/max(-mv.z,0.1), 1.0, 14.0);
          vA = 0.85*smoothstep(35.0, 20.0, length(rel.xz)) * smoothstep(20.0, 14.0, abs(rel.y)); }`,
      fragmentShader: 'varying float vA; void main(){ float d = length(gl_PointCoord-0.5); if(d>0.5) discard; gl_FragColor = vec4(1.0,1.0,1.0,vA*(1.0-d*1.8)); }',
    });
    this.points = new THREE.Points(this.geo, this.mat); this.points.frustumCulled = false; this.points.renderOrder = 5;
  }
  setWind(wind: number) {
    this.mat.uniforms.uWind.value.set(wind, wind * 0.4);
  }
  setCamera(cam: THREE.PerspectiveCamera, time: number, viewH: number) {
    this.mat.uniforms.uCam.value.copy(cam.position); this.mat.uniforms.uTime.value = time;
    this.mat.uniforms.uPx.value = viewH / (2 * Math.tan((cam.fov * Math.PI) / 360));
  }
  dispose() { this.geo.dispose(); this.mat.dispose(); }
}

export class Sprays {
  points: THREE.Points; geo: THREE.BufferGeometry; mat: THREE.ShaderMaterial;
  n: number; pos: Float32Array; col: Float32Array; size: Float32Array; alpha: Float32Array;
  vel: Float32Array; life: Float32Array; maxLife: Float32Array; base: Float32Array; head = 0;
  constructor(n: number) {
    this.n = n;
    this.pos = new Float32Array(n * 3); this.col = new Float32Array(n * 3); this.size = new Float32Array(n); this.alpha = new Float32Array(n);
    this.vel = new Float32Array(n * 3); this.life = new Float32Array(n); this.maxLife = new Float32Array(n).fill(1); this.base = new Float32Array(n);
    this.geo = new THREE.BufferGeometry();
    this.geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    this.geo.setAttribute('aColor', new THREE.BufferAttribute(this.col, 3).setUsage(THREE.DynamicDrawUsage));
    this.geo.setAttribute('aSize', new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage));
    this.geo.setAttribute('aAlpha', new THREE.BufferAttribute(this.alpha, 1).setUsage(THREE.DynamicDrawUsage));
    this.mat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { uPx: { value: 500 } }, vertexShader: PT_VERT, fragmentShader: PT_FRAG });
    this.points = new THREE.Points(this.geo, this.mat); this.points.frustumCulled = false; this.points.renderOrder = 4;
  }
  emit(x: number, y: number, z: number, vx: number, vy: number, vz: number, size: number, life: number, r = 1, g = 1, b = 1) {
    const i = this.head; this.head = (this.head + 1) % this.n;
    this.pos[i * 3] = x; this.pos[i * 3 + 1] = y; this.pos[i * 3 + 2] = z;
    this.vel[i * 3] = vx; this.vel[i * 3 + 1] = vy; this.vel[i * 3 + 2] = vz;
    this.base[i] = size; this.size[i] = size; this.life[i] = life; this.maxLife[i] = life;
    this.col[i * 3] = r; this.col[i * 3 + 1] = g; this.col[i * 3 + 2] = b;
  }
  update(dt: number, px: number) {
    const drag = Math.exp(-1.8 * dt);
    for (let i = 0; i < this.n; i++) {
      if (this.life[i] <= 0) { this.alpha[i] = 0; continue; }
      this.life[i] -= dt;
      this.vel[i * 3] *= drag; this.vel[i * 3 + 2] *= drag; this.vel[i * 3 + 1] = this.vel[i * 3 + 1] * drag - (this.base[i] > 1.1 ? 4.2 : 7.5) * dt; // big clumps arc, fine mist settles
      this.pos[i * 3] += this.vel[i * 3] * dt; this.pos[i * 3 + 1] += this.vel[i * 3 + 1] * dt; this.pos[i * 3 + 2] += this.vel[i * 3 + 2] * dt;
      const f = Math.max(0, this.life[i] / this.maxLife[i]);
      this.alpha[i] = Math.min(1, f * 1.6) * (this.base[i] > 1.1 ? 0.55 : this.base[i] < 0.55 ? 0.9 : 0.42); this.size[i] = this.base[i] * (this.base[i] < 0.55 ? 1.3 - f * 0.3 : 1.9 - f * 0.9); // plume expands, grains stay tight
    }
    for (const k of ['position', 'aColor', 'aSize', 'aAlpha']) (this.geo.attributes[k] as THREE.BufferAttribute).needsUpdate = true;
    this.mat.uniforms.uPx.value = px;
  }
  dispose() { this.geo.dispose(); this.mat.dispose(); }
}

/** Ribbon trail left in the snow by one skier. */
export class Trail {
  mesh: THREE.Mesh; geo: THREE.BufferGeometry; mat: THREE.MeshBasicMaterial;
  pts: { x: number; y: number; z: number; rx: number; rz: number; gap: boolean }[] = [];
  max = 90; pendingGap = true; lastX = 1e9; lastZ = 1e9;
  pa: Float32Array; ca: Float32Array; ia: Uint16Array;
  private boostOn = false; widthK = 1;
  constructor(public tint: number) {
    const nv = this.max * 6;
    this.pa = new Float32Array(nv * 3); this.ca = new Float32Array(nv * 3); this.ia = new Uint16Array(this.max * 24);
    this.geo = new THREE.BufferGeometry();
    this.geo.setAttribute('position', new THREE.BufferAttribute(this.pa, 3).setUsage(THREE.DynamicDrawUsage));
    this.geo.setAttribute('color', new THREE.BufferAttribute(this.ca, 3).setUsage(THREE.DynamicDrawUsage));
    this.geo.setIndex(new THREE.BufferAttribute(this.ia, 1).setUsage(THREE.DynamicDrawUsage));
    this.geo.setDrawRange(0, 0);
    this.mat = new THREE.MeshBasicMaterial({ vertexColors: true, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4, side: THREE.DoubleSide });
    this.mesh = new THREE.Mesh(this.geo, this.mat); this.mesh.frustumCulled = false; this.mesh.renderOrder = 1;
  }
  reset() { this.pts.length = 0; this.pendingGap = true; this.geo.setDrawRange(0, 0); }
  /** Warm orange + wider ribbon while boosting; no-op when unchanged. */
  setBoost(on: boolean) {
    if (on === this.boostOn) return;
    this.boostOn = on;
    this.tint = on ? 0xff8c2e : 0x9db6d4;
    this.widthK = on ? 1.5 : 1;
    this.rebuild();
  }
  add(x: number, y: number, z: number, rx: number, rz: number, grounded: boolean) {
    if (!grounded) { this.pendingGap = true; return; }
    if (Math.hypot(x - this.lastX, z - this.lastZ) < 1.05) return;
    this.lastX = x; this.lastZ = z;
    this.pts.push({ x, y, z, rx, rz, gap: this.pendingGap }); this.pendingGap = false;
    if (this.pts.length > this.max) this.pts.shift();
    this.rebuild();
  }
  private rebuild() {
    const n = this.pts.length, tint = new (THREE as any).Color(this.tint);
    let ii = 0;
    for (let i = 0; i < n; i++) {
      const p = this.pts[i], age = 1 - i / n; // 0 = newest
      const f = Math.min(1, age * 1.15);
      const r = 0.93 + (tint.r - 0.93) * (1 - f) * 0.9, g = 0.96 + (tint.g - 0.96) * (1 - f) * 0.9, b = 1 + (tint.b - 1) * (1 - f) * 0.9;
      // two carved grooves: bright displaced-snow edges, darker groove centre
      const offs = [-0.38, -0.27, -0.16, 0.16, 0.27, 0.38];
      const shadeK = [1.06, 0.72, 1.02, 1.02, 0.72, 1.06];
      for (let k = 0; k < 6; k++) {
        const v = i * 6 + k, off = offs[k];
        this.pa[v * 3] = p.x + p.rx * off * this.widthK; this.pa[v * 3 + 1] = p.y + 0.045; this.pa[v * 3 + 2] = p.z + p.rz * off * this.widthK;
        const sk = shadeK[k];
        this.ca[v * 3] = Math.min(1, r * sk); this.ca[v * 3 + 1] = Math.min(1, g * sk); this.ca[v * 3 + 2] = Math.min(1, b * (sk < 1 ? 1.04 : sk));
      }
      if (i > 0 && !p.gap) {
        const a = (i - 1) * 6, c = i * 6;
        for (const o of [0, 1, 3, 4]) { this.ia[ii++] = a + o; this.ia[ii++] = c + o; this.ia[ii++] = a + o + 1; this.ia[ii++] = a + o + 1; this.ia[ii++] = c + o; this.ia[ii++] = c + o + 1; }
      }
    }
    this.geo.setDrawRange(0, ii);
    (this.geo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    (this.geo.attributes.color as THREE.BufferAttribute).needsUpdate = true;
    this.geo.index!.needsUpdate = true;
  }
  dispose() { this.geo.dispose(); this.mat.dispose(); }
}

/** Speed-driven wind streaks: pooled line segments streaming past the camera.
 *  Intensity is driven by actual racer speed/boost from race.ts; zero when slow. */
export class WindStreaks {
  lines: THREE.LineSegments; geo: THREE.BufferGeometry; mat: THREE.LineBasicMaterial;
  n: number; pos: Float32Array; vel: Float32Array; life: Float32Array; head = 0; acc = 0;
  constructor(n = 140) {
    this.n = n;
    this.pos = new Float32Array(n * 6); this.vel = new Float32Array(n * 3); this.life = new Float32Array(n);
    this.geo = new THREE.BufferGeometry();
    this.geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    this.mat = new THREE.LineBasicMaterial({ color: 0xeaf6ff, transparent: true, opacity: 0, depthWrite: false });
    this.lines = new THREE.LineSegments(this.geo, this.mat);
    this.lines.frustumCulled = false; this.lines.renderOrder = 6;
  }
  /** camPos/forward: camera world pos + unit forward; speed01 ~0..1.3, boost adds density. */
  update(dt: number, camPos: THREE.Vector3, fwd: THREE.Vector3, speed01: number, boost: boolean) {
    const intensity = Math.max(0, Math.min(1, (speed01 - 0.45) / 0.55)) * (boost ? 1 : 0.75);
    this.mat.opacity += ((intensity * 0.5) - this.mat.opacity) * Math.min(1, dt * 4);
    this.acc += intensity * (boost ? 90 : 55) * dt;
    const rx = fwd.z, rz = -fwd.x; // right vector (xz)
    while (this.acc >= 1) {
      this.acc -= 1;
      const i = this.head; this.head = (this.head + 1) % this.n;
      const side = (Math.random() * 2 - 1) * 7, up = Math.random() * 4 - 1.2, ahead = 10 + Math.random() * 16;
      const x = camPos.x + fwd.x * ahead + rx * side;
      const y = camPos.y + up;
      const z = camPos.z + fwd.z * ahead + rz * side;
      const len = 0.7 + speed01 * 1.6;
      this.pos[i * 6] = x; this.pos[i * 6 + 1] = y; this.pos[i * 6 + 2] = z;
      this.pos[i * 6 + 3] = x - fwd.x * len; this.pos[i * 6 + 4] = y; this.pos[i * 6 + 5] = z - fwd.z * len;
      const sp = 18 + speed01 * 34;
      this.vel[i * 3] = -fwd.x * sp; this.vel[i * 3 + 1] = 0; this.vel[i * 3 + 2] = -fwd.z * sp;
      this.life[i] = 0.55;
    }
    for (let i = 0; i < this.n; i++) {
      if (this.life[i] <= 0) continue;
      this.life[i] -= dt;
      const dx = this.vel[i * 3] * dt, dz = this.vel[i * 3 + 2] * dt;
      this.pos[i * 6] += dx; this.pos[i * 6 + 2] += dz;
      this.pos[i * 6 + 3] += dx; this.pos[i * 6 + 5] += dz;
      if (this.life[i] <= 0) { this.pos[i * 6 + 1] = -9999; this.pos[i * 6 + 4] = -9999; }
    }
    (this.geo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
  }
  dispose() { this.geo.dispose(); this.mat.dispose(); }
}
