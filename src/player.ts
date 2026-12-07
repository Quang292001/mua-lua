import * as THREE from 'three';
import { CANAL, DIKE_H, FIELD, PATH, onBridge, plotAt, type Plot } from './layout';
import { toonRamp } from './world';
import { Farmer } from './farmer';

/**
 * Placeholder farmer "Anh Hai Lúa" built from primitives in the character's
 * colours (nón lá, khăn rằn, áo bà ba chàm, quần xắn ống, liềm).
 * It will be swapped for a rigged glTF model later; the controller stays.
 */
export class Player {
  root = new THREE.Group();
  private body = new THREE.Group();
  private legL = new THREE.Group();
  private legR = new THREE.Group();
  private armL = new THREE.Group();
  private armR = new THREE.Group();
  private walk = 0;
  velocity = new THREE.Vector3();
  heading = Math.PI;
  distance = 0;
  digging = false;
  private farmer = new Farmer();

  constructor() {
    const ramp = toonRamp();
    const mat = (c: string) => new THREE.MeshToonMaterial({ color: c, gradientMap: ramp });
    const skin = mat('#D9A273');
    const shirt = mat('#44597E');
    const pants = mat('#3E3229');

    const limb = (len: number, r: number, m: THREE.Material) => {
      const g = new THREE.CapsuleGeometry(r, len, 4, 10);
      g.translate(0, -len / 2, 0);
      return new THREE.Mesh(g, m);
    };

    // Legs: trousers rolled up to the knee, bare calves.
    for (const [leg, x] of [[this.legL, -0.11], [this.legR, 0.11]] as const) {
      leg.position.set(x, 0.86, 0);
      const thigh = limb(0.42, 0.085, pants);
      const calf = limb(0.32, 0.06, skin);
      calf.position.y = -0.48;
      const foot = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.06, 0.22), skin);
      foot.position.set(0, -0.86, 0.04);
      leg.add(thigh, calf, foot);
      this.body.add(leg);
    }

    const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.23, 0.62, 14), shirt);
    torso.position.y = 1.18;
    // Áo bà ba hem and buttons line.
    const hem = new THREE.Mesh(new THREE.CylinderGeometry(0.235, 0.24, 0.08, 14), mat('#3A4C6C'));
    hem.position.y = 0.88;
    const scarf = new THREE.Mesh(new THREE.TorusGeometry(0.12, 0.045, 8, 16), mat('#B8433A'));
    scarf.rotation.x = Math.PI / 2;
    scarf.position.y = 1.5;
    const scarfTail = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.22, 0.03), mat('#B8433A'));
    scarfTail.position.set(0.06, 1.38, 0.17);
    scarfTail.rotation.z = 0.25;
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.15, 18, 14), skin);
    head.position.y = 1.66;
    const hat = new THREE.Mesh(new THREE.ConeGeometry(0.44, 0.3, 28), mat('#E8CF86'));
    hat.position.y = 1.85;
    const hatRim = new THREE.Mesh(new THREE.TorusGeometry(0.43, 0.012, 6, 28), mat('#C9A866'));
    hatRim.rotation.x = Math.PI / 2;
    hatRim.position.y = 1.71;
    this.body.add(torso, hem, scarf, scarfTail, head, hat, hatRim);

    for (const [arm, x] of [[this.armL, -0.27], [this.armR, 0.27]] as const) {
      arm.position.set(x, 1.44, 0);
      const sleeve = limb(0.36, 0.065, shirt);
      const hand = new THREE.Mesh(new THREE.SphereGeometry(0.06, 10, 8), skin);
      hand.position.y = -0.5;
      arm.add(sleeve, hand);
      arm.rotation.z = x > 0 ? 0.12 : -0.12;
      this.body.add(arm);
    }
    // Sickle (liềm) in the right hand.
    const blade = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.018, 6, 16, Math.PI * 1.1), mat('#C9D1D6'));
    blade.position.set(0, -0.62, 0.12);
    blade.rotation.y = Math.PI / 2;
    const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.18), mat('#9A6B3F'));
    handle.position.set(0, -0.52, 0);
    this.armR.add(blade, handle);

    this.root.add(this.body);
    this.root.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) o.castShadow = true;
    });
    this.root.position.set(0, DIKE_H, 24);

    // Swap the primitive placeholder for the rigged model once it has loaded.
    this.root.add(this.farmer.root);
    this.farmer.root.visible = false;
    this.farmer
      .load(import.meta.env.BASE_URL + 'models/')
      .then(() => {
        this.body.visible = false;
        this.farmer.root.visible = true;
      })
      .catch((e) => console.warn('Không tải được mô hình nông dân, dùng khối tạm', e));
    this.root.rotation.y = this.heading;
  }

  /** Ground height and walkability at a point. */
  static ground(plots: Plot[], x: number, z: number): number | null {
    if (x < FIELD.x0 - 30 || x > FIELD.x1 + 30 || z < FIELD.z0 - 30 || z > FIELD.z1 + 40) return null;
    if (x > CANAL.x0 - 0.1 && x < CANAL.x1 + 0.1) return onBridge(z) ? DIKE_H + 0.08 : null;
    if (x >= PATH.x0 && x <= PATH.x1) return DIKE_H + 0.02;
    // Wading through a plot sinks a little into the mud.
    return plotAt(plots, x, z) ? -0.04 : DIKE_H;
  }

  update(dt: number, input: THREE.Vector2, run: boolean, camYaw: number, plots: Plot[]) {
    const pos = this.root.position;
    const inPlot = !!plotAt(plots, pos.x, pos.z);
    const speed = (run ? 6.5 : 3.2) * (inPlot ? 0.6 : 1);
    const target = new THREE.Vector3();
    if (input.lengthSq() > 0 && !this.digging) {
      const dir = input.clone().normalize();
      // Camera-relative movement: forward is where the camera looks.
      const fx = -Math.sin(camYaw);
      const fz = -Math.cos(camYaw);
      const rx = Math.cos(camYaw);
      const rz = -Math.sin(camYaw);
      target.set(rx * dir.x + fx * dir.y, 0, rz * dir.x + fz * dir.y).multiplyScalar(speed);
    }
    this.velocity.lerp(target, 1 - Math.exp(-dt * 10));

    const step = this.velocity.clone().multiplyScalar(dt);
    // Slide along blocked edges (canal) by testing each axis on its own.
    const nx = pos.x + step.x;
    if (Player.ground(plots, nx, pos.z) !== null) pos.x = nx;
    const nz = pos.z + step.z;
    if (Player.ground(plots, pos.x, nz) !== null) pos.z = nz;
    const gy = Player.ground(plots, pos.x, pos.z) ?? pos.y;
    pos.y += (gy - pos.y) * (1 - Math.exp(-dt * 12));

    const v = Math.hypot(this.velocity.x, this.velocity.z);
    this.distance += v * dt;
    if (v > 0.2) {
      const want = Math.atan2(this.velocity.x, this.velocity.z);
      let d = want - this.heading;
      d = Math.atan2(Math.sin(d), Math.cos(d));
      this.heading += d * (1 - Math.exp(-dt * 12));
      this.root.rotation.y = this.heading;
    }

    if (this.farmer.ready) {
      this.farmer.update(dt, v, this.digging);
      return;
    }

    // Walk cycle driven by distance travelled, idle breathing when still.
    this.walk += v * dt * 2.6;
    const amp = Math.min(v / 3.2, 1.4) * 0.55;
    const sw = Math.sin(this.walk);
    this.legL.rotation.x = sw * amp;
    this.legR.rotation.x = -sw * amp;
    this.armL.rotation.x = -sw * amp * 0.8;
    this.armR.rotation.x = sw * amp * 0.8;
    const t = performance.now() / 1000;
    this.body.position.y = Math.abs(Math.cos(this.walk)) * amp * 0.09 + Math.sin(t * 2) * 0.008;
    this.body.rotation.x = v > 4 ? 0.12 : 0.02;
  }
}
