import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { toonRamp } from './world';

/**
 * Anh Hai Lúa built on KayKit's CC0 "Mannequin_Medium" rig and animation clips.
 * The mannequin has no clothes, so the outfit is painted per vertex from the
 * bone each vertex follows (shirt on torso and arms, trousers on thighs, bare
 * calves, feet and hands), and the nón lá, khăn rằn and liềm are attached to bones.
 */

export type FarmerAction = 'idle' | 'walk' | 'run' | 'dig';

const COLORS = {
  skin: new THREE.Color('#D9A273'),
  shirt: new THREE.Color('#44597E'),
  trousers: new THREE.Color('#3E3229'),
};

// Which colour each bone's vertices get (bone names after three.js strips dots).
const BONE_PAINT: Record<string, keyof typeof COLORS> = {
  hips: 'trousers',
  upperlegl: 'trousers',
  upperlegr: 'trousers',
  lowerlegl: 'skin', // quần xắn ống: bare calves
  lowerlegr: 'skin',
  footl: 'skin',
  footr: 'skin',
  toesl: 'skin',
  toesr: 'skin',
  spine: 'shirt',
  chest: 'shirt',
  upperarml: 'shirt',
  upperarmr: 'shirt',
  lowerarml: 'shirt',
  lowerarmr: 'shirt',
  wristl: 'skin',
  wristr: 'skin',
  handl: 'skin',
  handr: 'skin',
  head: 'skin',
};

const CLIPS: Record<FarmerAction, string> = {
  idle: 'Idle_A',
  walk: 'Walking_A',
  run: 'Running_A',
  dig: 'Digging',
};

function paintByBone(mesh: THREE.SkinnedMesh) {
  const geo = mesh.geometry;
  const idx = geo.getAttribute('skinIndex');
  const wgt = geo.getAttribute('skinWeight');
  const pos = geo.getAttribute('position');
  const colors = new Float32Array(pos.count * 3);
  const bones = mesh.skeleton.bones;
  const c = new THREE.Color();
  for (let v = 0; v < pos.count; v++) {
    let best = 0;
    let bw = -1;
    for (let k = 0; k < 4; k++) {
      const w = wgt.getComponent(v, k);
      if (w > bw) {
        bw = w;
        best = idx.getComponent(v, k);
      }
    }
    const name = bones[best]?.name ?? '';
    c.copy(COLORS[BONE_PAINT[name] ?? 'shirt']);
    colors.set([c.r, c.g, c.b], v * 3);
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
}

export class Farmer {
  root = new THREE.Group();
  private mixer?: THREE.AnimationMixer;
  private actions = new Map<FarmerAction, THREE.AnimationAction>();
  private current?: FarmerAction;
  ready = false;
  private head?: THREE.Bone;
  static HEAD_SCALE = 0.74;

  async load(base: string) {
    const loader = new GLTFLoader();
    const [body, general, move, tools] = await Promise.all(
      ['nong-dan.glb', 'anim-chung.glb', 'anim-di-chuyen.glb', 'anim-cong-cu.glb'].map((f) => loader.loadAsync(base + f)),
    );
    const model = body.scene;
    const ramp = toonRamp();
    const mat = new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: ramp });
    model.traverse((o) => {
      const m = o as THREE.SkinnedMesh;
      if (m.isSkinnedMesh) {
        paintByBone(m);
        m.material = mat;
        m.castShadow = true;
        m.frustumCulled = false;
      }
    });

    // Scale to a 1.65 m farmer standing on y = 0.
    model.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(model);
    const s = 1.65 / (box.max.y - box.min.y);
    model.scale.setScalar(s);
    model.position.y = -box.min.y * s;
    this.root.add(model);
    this.root.updateMatrixWorld(true);

    this.dressUp(model, ramp);
    // KayKit heads are chibi-sized; shrink toward the semi-realistic target.
    this.head = model.getObjectByName('head') as THREE.Bone | undefined;

    this.mixer = new THREE.AnimationMixer(model);
    const all = [...general.animations, ...move.animations, ...tools.animations];
    (Object.keys(CLIPS) as FarmerAction[]).forEach((key) => {
      const clip = all.find((a) => a.name === CLIPS[key]);
      if (!clip) return;
      // The rig files also animate hand slots the mannequin lacks; drop those tracks.
      clip.tracks = clip.tracks.filter((t) => !t.name.startsWith('handslot') && !t.name.startsWith('head.scale'));
      this.actions.set(key, this.mixer!.clipAction(clip));
    });
    this.play('idle', 0);
    this.ready = true;
  }

  /** Attach hat, scarf and sickle to bones, placed in world space at bind pose. */
  private dressUp(model: THREE.Object3D, ramp: THREE.Texture) {
    const mat = (c: string) => new THREE.MeshToonMaterial({ color: c, gradientMap: ramp });
    const bone = (n: string) => model.getObjectByName(n) as THREE.Bone | undefined;
    const head = bone('head');
    const chest = bone('chest');
    const hand = bone('handr');
    const headMesh = model.getObjectByName('Mannequin_Medium_Head') as THREE.Mesh | undefined;

    if (head) {
      const hb = headMesh ? new THREE.Box3().setFromObject(headMesh) : new THREE.Box3().setFromObject(model);
      const hc = hb.getCenter(new THREE.Vector3());
      const width = hb.max.x - hb.min.x;
      const hat = new THREE.Group();
      const cone = new THREE.Mesh(new THREE.ConeGeometry(width * 1.25, width * 0.62, 32), mat('#E8CF86'));
      cone.position.y = width * 0.31;
      const rim = new THREE.Mesh(new THREE.TorusGeometry(width * 1.24, width * 0.025, 6, 32), mat('#C9A866'));
      rim.rotation.x = Math.PI / 2;
      // Rings of the woven leaves.
      const ring = new THREE.Mesh(new THREE.TorusGeometry(width * 0.75, width * 0.015, 6, 32), mat('#C9A866'));
      ring.rotation.x = Math.PI / 2;
      ring.position.y = width * 0.25;
      hat.add(cone, rim, ring);
      hat.position.copy(this.toLocal(new THREE.Vector3(hc.x, hb.max.y - (hb.max.y - hb.min.y) * 0.22, hc.z)));
      hat.traverse((o) => (o.castShadow = true));
      this.root.add(hat);
      head.attach(hat);
    }

    if (chest && head) {
      const hp = head.getWorldPosition(new THREE.Vector3());
      const cp = chest.getWorldPosition(new THREE.Vector3());
      const neck = hp.clone().lerp(cp, 0.25);
      const r = 0.08;
      const scarf = new THREE.Group();
      const knot = new THREE.Mesh(new THREE.TorusGeometry(r, r * 0.35, 8, 18), mat('#B8433A'));
      knot.rotation.x = Math.PI / 2;
      const tail = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.16, 0.02), mat('#2B2B2B'));
      tail.position.set(0.04, -0.09, r + 0.02);
      tail.rotation.z = 0.3;
      scarf.add(knot, tail);
      scarf.position.copy(this.toLocal(neck));
      this.root.add(scarf);
      chest.attach(scarf);
    }

    if (hand) {
      const hp = hand.getWorldPosition(new THREE.Vector3());
      const sickle = new THREE.Group();
      const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.16), mat('#9A6B3F'));
      const blade = new THREE.Mesh(new THREE.TorusGeometry(0.12, 0.014, 6, 16, Math.PI * 1.15), mat('#C9D1D6'));
      blade.position.set(0, 0.17, 0.0);
      blade.rotation.z = -0.3;
      sickle.add(handle, blade);
      sickle.position.copy(this.toLocal(hp));
      this.root.add(sickle);
      hand.attach(sickle);
    }
  }

  private toLocal(world: THREE.Vector3) {
    return this.root.worldToLocal(world.clone());
  }

  play(action: FarmerAction, fade = 0.25) {
    if (action === this.current) return;
    const next = this.actions.get(action);
    if (!next) return;
    const prev = this.current ? this.actions.get(this.current) : undefined;
    next.reset().setEffectiveWeight(1).fadeIn(fade).play();
    if (prev) prev.fadeOut(fade);
    this.current = action;
  }

  update(dt: number, speed: number, digging: boolean) {
    if (!this.mixer) return;
    const action: FarmerAction = digging ? 'dig' : speed > 4.2 ? 'run' : speed > 0.35 ? 'walk' : 'idle';
    this.play(action);
    const a = this.actions.get(action);
    if (a && action === 'walk') a.timeScale = THREE.MathUtils.clamp(speed / 2.6, 0.6, 1.5);
    if (a && action === 'run') a.timeScale = THREE.MathUtils.clamp(speed / 6, 0.8, 1.3);
    this.mixer.update(dt);
    this.head?.scale.setScalar(Farmer.HEAD_SCALE);
  }
}
