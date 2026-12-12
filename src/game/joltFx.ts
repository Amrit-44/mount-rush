// Jolt Physics (official jrouwe WASM, jolt-physics@1.1.2) rigid-body layer.
//
// Scope, honestly: the race simulation (sim.ts, track coordinates, AI, modes,
// save) remains the proven deterministic core — replacing it wholesale with a
// rigid-body skier would break AI/modes/simtest. Jolt drives the dynamic
// physical layer on top: snow/ice chunks thrown up by carving, landing and
// crashing are real rigid bodies (gravity, friction, restitution, CCD-style
// continuous motion via small fixed steps) colliding with a ground body that
// follows the piste and with kinematic capsule bodies at each racer, so spray
// bounces off skiers and piles/tumbles instead of fading as sprites.
// Feature-flagged with fallback: if WASM init fails, chunks simply don't spawn
// and the game runs exactly as before.
import * as THREE from 'three';
import initJolt from 'jolt-physics';

const LAYER_STATIC = 0;
const LAYER_DYNAMIC = 1;
const MAX_CHUNKS = 140;

export class JoltFx {
  ready = false;
  failed = false;
  mesh: THREE.InstancedMesh;
  private J: any = null;
  private jolt: any = null;
  private bodyInterface: any = null;
  private ground: any = null;
  private racerBodies: any[] = [];
  private chunks: { body: any; life: number; scale: number }[] = [];
  private dummy = new THREE.Object3D();
  private acc = 0;
  private head = 0;

  constructor(scene: THREE.Scene) {
    const geo = new THREE.IcosahedronGeometry(0.09, 0);
    const mat = new THREE.MeshStandardMaterial({ color: 0xf4faff, roughness: 0.55, flatShading: true });
    this.mesh = new THREE.InstancedMesh(geo, mat, MAX_CHUNKS);
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = false;
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    for (let i = 0; i < MAX_CHUNKS; i++) {
      this.dummy.position.set(0, -9999, 0); this.dummy.scale.setScalar(0); this.dummy.updateMatrix();
      this.mesh.setMatrixAt(i, this.dummy.matrix);
    }
    scene.add(this.mesh);
    this.init().catch(() => { this.failed = true; });
  }

  private async init() {
    const J: any = await (initJolt as any)();
    this.J = J;
    const settings = new J.JoltSettings();
    settings.mMaxBodies = 512;
    settings.mMaxBodyPairs = 1024;
    settings.mMaxContactConstraints = 1024;
    const bp = new J.BroadPhaseLayerInterfaceTable(2, 2);
    bp.MapObjectToBroadPhaseLayer(LAYER_STATIC, 0);
    bp.MapObjectToBroadPhaseLayer(LAYER_DYNAMIC, 1);
    settings.mBroadPhaseLayerInterface = bp;
    const objVsBp = new J.ObjectVsBroadPhaseLayerFilterTable(bp, 2, 2);
    objVsBp.EnableCollision(LAYER_STATIC, 1);
    objVsBp.EnableCollision(LAYER_DYNAMIC, 0);
    objVsBp.EnableCollision(LAYER_DYNAMIC, 1);
    settings.mObjectVsBroadPhaseLayerFilter = objVsBp;
    const pair = new J.ObjectLayerPairFilterTable(2);
    pair.EnableCollision(LAYER_STATIC, LAYER_DYNAMIC);
    pair.EnableCollision(LAYER_DYNAMIC, LAYER_DYNAMIC);
    settings.mObjectLayerPairFilter = pair;
    this.jolt = new J.JoltInterface(settings);
    const system = this.jolt.GetPhysicsSystem();
    system.SetGravity(new J.Vec3(0, -18, 0)); // snappier than earth, matches game feel
    this.bodyInterface = system.GetBodyInterface();

    // ground: big static box, repositioned under the player each frame
    const groundShape = new J.BoxShape(new J.Vec3(60, 1, 60), 0.05);
    const groundSettings = new J.BodyCreationSettings(
      groundShape, new J.RVec3(0, -1000, 0), new J.Quat(0, 0, 0, 1),
      J.EMotionType_Static, LAYER_STATIC);
    groundSettings.mFriction = 0.65;
    groundSettings.mRestitution = 0.18;
    this.ground = this.bodyInterface.CreateBody(groundSettings);
    this.bodyInterface.AddBody(this.ground.GetID(), J.EActivation_DontActivate);

    // chunk pool: dynamic bodies parked far below until spawned
    const chunkShape = new J.SphereShape(0.09);
    for (let i = 0; i < MAX_CHUNKS; i++) {
      const cs = new J.BodyCreationSettings(
        chunkShape, new J.RVec3(0, -900 - i, 0), new J.Quat(0, 0, 0, 1),
        J.EMotionType_Dynamic, LAYER_DYNAMIC);
      cs.mFriction = 0.55;
      cs.mRestitution = 0.32;
      cs.mLinearDamping = 0.08;
      cs.mAngularDamping = 0.25;
      cs.mMotionQuality = J.EMotionQuality_LinearCast; // CCD for fast chunks
      const body = this.bodyInterface.CreateBody(cs);
      this.bodyInterface.AddBody(body.GetID(), J.EActivation_DontActivate);
      this.chunks.push({ body, life: 0, scale: 1 });
    }
    this.ready = true;
  }

  /** Ensure kinematic capsule bodies exist for racers (spray bounces off them). */
  private ensureRacers(n: number) {
    if (!this.ready || this.racerBodies.length >= n) return;
    const J = this.J;
    const shape = new J.CapsuleShape(0.55, 0.34);
    while (this.racerBodies.length < n) {
      const cs = new J.BodyCreationSettings(
        shape, new J.RVec3(0, -800, 0), new J.Quat(0, 0, 0, 1),
        J.EMotionType_Kinematic, LAYER_DYNAMIC);
      cs.mFriction = 0.3;
      const body = this.bodyInterface.CreateBody(cs);
      this.bodyInterface.AddBody(body.GetID(), J.EActivation_Activate);
      this.racerBodies.push(body);
    }
  }

  spawn(x: number, y: number, z: number, vx: number, vy: number, vz: number, n: number, spread = 2.2) {
    if (!this.ready) return;
    const J = this.J;
    for (let k = 0; k < n; k++) {
      const c = this.chunks[this.head];
      this.head = (this.head + 1) % MAX_CHUNKS;
      c.life = 1.1 + Math.random() * 0.9;
      c.scale = 0.7 + Math.random() * 1.5;
      const id = c.body.GetID();
      this.bodyInterface.SetPosition(id, new J.RVec3(
        x + (Math.random() - 0.5) * 0.7, y + Math.random() * 0.3, z + (Math.random() - 0.5) * 0.7),
        J.EActivation_Activate);
      this.bodyInterface.SetLinearVelocity(id, new J.Vec3(
        vx + (Math.random() - 0.5) * spread, vy + Math.random() * 2.4, vz + (Math.random() - 0.5) * spread));
      this.bodyInterface.SetAngularVelocity(id, new J.Vec3(
        (Math.random() - 0.5) * 14, (Math.random() - 0.5) * 14, (Math.random() - 0.5) * 14));
    }
  }

  /** Step Jolt at fixed 1/90 substeps; ground follows player; sync instances. */
  update(dt: number, groundPos: THREE.Vector3, racerPos: THREE.Vector3[]) {
    if (!this.ready || dt <= 0) return;
    const J = this.J;
    this.ensureRacers(racerPos.length);
    this.bodyInterface.SetPosition(this.ground.GetID(),
      new J.RVec3(groundPos.x, groundPos.y - 1.02, groundPos.z), J.EActivation_DontActivate);
    racerPos.forEach((p, i) => {
      const b = this.racerBodies[i];
      if (b) this.bodyInterface.SetPosition(b.GetID(), new J.RVec3(p.x, p.y + 0.95, p.z), J.EActivation_Activate);
    });
    this.acc += Math.min(dt, 0.05);
    const step = 1 / 90;
    let n = 0;
    while (this.acc >= step && n < 5) { this.jolt.Step(step, 1); this.acc -= step; n++; }
    if (n >= 5) this.acc = 0;
    for (let i = 0; i < MAX_CHUNKS; i++) {
      const c = this.chunks[i];
      if (c.life > 0) c.life -= dt;
      if (c.life <= 0) {
        this.dummy.position.set(0, -9999, 0); this.dummy.scale.setScalar(0);
      } else {
        const p = c.body.GetPosition();
        const q = c.body.GetRotation();
        this.dummy.position.set(p.GetX(), p.GetY(), p.GetZ());
        this.dummy.quaternion.set(q.GetX(), q.GetY(), q.GetZ(), q.GetW());
        const s = c.scale * Math.min(1, c.life * 2.5);
        this.dummy.scale.setScalar(s);
      }
      this.dummy.updateMatrix();
      this.mesh.setMatrixAt(i, this.dummy.matrix);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  dispose() {
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
    // WASM world is GC'd with the page/race teardown; bodies not individually freed.
    this.ready = false;
  }
}
