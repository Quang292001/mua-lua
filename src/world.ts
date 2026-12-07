import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { BRIDGES_Z, BRIDGE_HALF, CANAL, DIKE_H, FIELD, PATH, type Plot } from './layout';
import { MATERIALS } from './palette';

export const waterUniforms = {
  uTime: { value: 0 },
  uWater: { value: new THREE.Color() },
  uSky: { value: new THREE.Color() },
  uSunDir: { value: new THREE.Vector3(0, 1, 0) },
  uSunColor: { value: new THREE.Color() },
  uFogColor: { value: new THREE.Color() },
  uFogNear: { value: 60 },
  uFogFar: { value: 420 },
};

function waterMaterial(flow: number) {
  return new THREE.ShaderMaterial({
    transparent: true,
    uniforms: { ...waterUniforms, uFlow: { value: flow } },
    vertexShader: /* glsl */ `
      varying vec3 vWorld;
      void main() {
        vec4 w = modelMatrix * vec4(position, 1.0);
        vWorld = w.xyz;
        gl_Position = projectionMatrix * viewMatrix * w;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uFlow;
      uniform vec3 uWater;
      uniform vec3 uSky;
      uniform vec3 uSunDir;
      uniform vec3 uSunColor;
      uniform vec3 uFogColor;
      uniform float uFogNear;
      uniform float uFogFar;
      varying vec3 vWorld;

      void main() {
        vec2 p = vWorld.xz;
        p.y += uTime * uFlow;
        // Cheap ripple normal from a few sine waves.
        float a = sin(p.x * 1.7 + uTime * 1.3) + sin(p.y * 2.1 - uTime * 1.1) * 0.8
                + sin((p.x + p.y) * 3.3 + uTime * 2.0) * 0.4;
        float b = cos(p.y * 1.5 + uTime * 0.9) + cos((p.x - p.y) * 2.7 - uTime * 1.6) * 0.5;
        vec3 n = normalize(vec3(a * 0.05, 1.0, b * 0.05));

        vec3 v = normalize(cameraPosition - vWorld);
        float fres = pow(1.0 - max(dot(n, v), 0.0), 3.0);
        vec3 col = mix(uWater * 0.9, uSky * uWater * 1.6, 0.1 + fres * 0.4);
        vec3 r = reflect(-v, n);
        float spec = pow(max(dot(r, normalize(uSunDir)), 0.0), 120.0);
        col += uSunColor * spec * 1.2 * step(0.0, uSunDir.y);
        // Flow streaks in the canal.
        if (uFlow > 0.0) {
          float streak = smoothstep(0.96, 1.0, sin(p.y * 2.5 + sin(p.x * 3.0 + p.y * 0.5) * 0.8));
          col += uSunColor * streak * 0.06;
        }
        float dist = length(vWorld - cameraPosition);
        col = mix(col, uFogColor, smoothstep(uFogNear, uFogFar, dist));
        gl_FragColor = vec4(col, 0.92);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
}

function box(x0: number, x1: number, y0: number, y1: number, z0: number, z1: number) {
  const g = new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0);
  g.translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
  return g;
}

function planeXZ(x0: number, x1: number, z0: number, z1: number, y: number) {
  const g = new THREE.PlaneGeometry(x1 - x0, z1 - z0);
  g.rotateX(-Math.PI / 2);
  g.translate((x0 + x1) / 2, y, (z0 + z1) / 2);
  return g;
}

/** A painted 3-step ramp used by toon materials. */
export function toonRamp() {
  const data = new Uint8Array([120, 120, 120, 255, 200, 200, 200, 255, 255, 255, 255, 255]);
  const t = new THREE.DataTexture(data, 3, 1);
  t.minFilter = t.magFilter = THREE.NearestFilter;
  t.needsUpdate = true;
  return t;
}

export interface World {
  group: THREE.Group;
  grassMat: THREE.MeshLambertMaterial;
  farMat: THREE.MeshLambertMaterial;
  canalColor: THREE.Color;
  update(dt: number, t: number, night: number): void;
}

export function buildWorld(plots: Plot[]): World {
  const group = new THREE.Group();

  // Ground (grass on dikes and beyond the field).
  const grassMat = new THREE.MeshLambertMaterial({ color: '#6F9E4C' });
  // Two halves either side of the canal so the grass never covers the water.
  const ground = new THREE.Mesh(
    mergeGeometries([planeXZ(-1200, CANAL.x0, -1200, 1200, -0.02), planeXZ(CANAL.x1, 1200, -1200, 1200, -0.02)]),
    grassMat,
  );
  ground.receiveShadow = true;
  group.add(ground);

  // Far fields beyond the playable area read as a golden/green carpet.
  const farMat = new THREE.MeshLambertMaterial({ color: '#C9A53C' });
  const farGeos: THREE.BufferGeometry[] = [];
  for (let i = -6; i <= 6; i++) {
    for (let j = -5; j <= 3; j++) {
      const x0 = i * 60 - 28;
      const z0 = j * 60 - 60;
      if (i === 0) continue; // keep the canal corridor clear
      // Skip tiles that overlap the playable field or the tree line hugging it.
      if (x0 + 56 > FIELD.x0 - 30 && x0 < FIELD.x1 + 30 && z0 + 56 > FIELD.z0 - 30 && z0 < FIELD.z1 + 45) continue;
      farGeos.push(planeXZ(x0, x0 + 56, z0, z0 + 56, 0.01));
    }
  }
  const far = new THREE.Mesh(mergeGeometries(farGeos), farMat);
  far.receiveShadow = true;
  group.add(far);

  // Plot floors: flooded plots get water, ripe plots are drained stubble soil.
  const water = waterMaterial(0);
  const floodGeos: THREE.BufferGeometry[] = [];
  const dryGeos: THREE.BufferGeometry[] = [];
  const mudGeos: THREE.BufferGeometry[] = [];
  const dikeGeos: THREE.BufferGeometry[] = [];
  for (const p of plots) {
    mudGeos.push(planeXZ(p.x0, p.x1, p.z0, p.z1, -0.005));
    if (p.flooded) floodGeos.push(planeXZ(p.x0, p.x1, p.z0, p.z1, 0.05));
    else dryGeos.push(planeXZ(p.x0, p.x1, p.z0, p.z1, 0.0));
    // Low earth dikes (bờ ruộng) around each plot.
    const w = 0.55;
    dikeGeos.push(box(p.x0 - w, p.x1 + w, -0.1, DIKE_H, p.z1, p.z1 + w));
    dikeGeos.push(box(p.x0 - w, p.x1 + w, -0.1, DIKE_H, p.z0 - w, p.z0));
    dikeGeos.push(box(p.x0 - w, p.x0, -0.1, DIKE_H, p.z0, p.z1));
    dikeGeos.push(box(p.x1, p.x1 + w, -0.1, DIKE_H, p.z0, p.z1));
  }
  const mud = new THREE.Mesh(mergeGeometries(mudGeos), new THREE.MeshLambertMaterial({ color: MATERIALS.wetSoil }));
  mud.receiveShadow = true;
  group.add(mud);
  const flood = new THREE.Mesh(mergeGeometries(floodGeos), water);
  group.add(flood);
  const dry = new THREE.Mesh(mergeGeometries(dryGeos), new THREE.MeshLambertMaterial({ color: '#A98545' }));
  dry.receiveShadow = true;
  group.add(dry);
  const dikes = new THREE.Mesh(mergeGeometries(dikeGeos), new THREE.MeshLambertMaterial({ color: '#7EA453' }));
  dikes.receiveShadow = true;
  group.add(dikes);

  // Dirt path (lối đi) and the main canal with its banks.
  const path = new THREE.Mesh(
    box(PATH.x0, PATH.x1, -0.1, DIKE_H + 0.02, -1200, 1200),
    new THREE.MeshLambertMaterial({ color: '#C79A63' }),
  );
  path.receiveShadow = true;
  group.add(path);
  const canalBed = new THREE.Mesh(
    box(CANAL.x0, CANAL.x1, -0.5, -0.45, -1200, 1200),
    new THREE.MeshLambertMaterial({ color: MATERIALS.wetSoil }),
  );
  group.add(canalBed);
  const canalWaterMat = waterMaterial(1.2);
  const canalColor = new THREE.Color(MATERIALS.canalWater);
  canalWaterMat.uniforms.uWater = { value: canalColor };
  const canal = new THREE.Mesh(planeXZ(CANAL.x0, CANAL.x1, -1200, 1200, -0.12), canalWaterMat);
  group.add(canal);
  // Hide the ground plane inside the canal by cutting it with dark banks.
  const bankMat = new THREE.MeshLambertMaterial({ color: '#5E7F3E' });
  const banks = new THREE.Mesh(
    mergeGeometries([
      box(CANAL.x0 - 0.15, CANAL.x0, -0.5, DIKE_H, -1200, 1200),
      box(CANAL.x1, CANAL.x1 + 0.15, -0.5, DIKE_H, -1200, 1200),
    ]),
    bankMat,
  );
  group.add(banks);

  // Wooden plank bridges (cầu ván).
  const wood = new THREE.MeshToonMaterial({ color: MATERIALS.wood, gradientMap: toonRamp() });
  for (const z of BRIDGES_Z) {
    const planks: THREE.BufferGeometry[] = [];
    for (let i = 0; i < 9; i++) {
      const zz = z - BRIDGE_HALF + 0.15 + i * 0.29;
      planks.push(box(PATH.x1 - 0.3, CANAL.x1 + 1.0, DIKE_H, DIKE_H + 0.08, zz - 0.12, zz + 0.12));
    }
    planks.push(box(CANAL.x0 + 0.2, CANAL.x0 + 0.4, -0.5, DIKE_H, z - 1, z - 0.8));
    planks.push(box(CANAL.x1 - 0.4, CANAL.x1 - 0.2, -0.5, DIKE_H, z + 0.8, z + 1));
    const bridge = new THREE.Mesh(mergeGeometries(planks), wood);
    bridge.castShadow = bridge.receiveShadow = true;
    group.add(bridge);
  }

  group.add(buildPalms());
  group.add(buildHut(-24, -224, 0.3));
  group.add(buildHut(-18, 46, -0.6));
  group.add(buildHut(70, -232, 2.6));

  const birds = buildBirds();
  group.add(birds.group);
  const flies = buildFireflies(plots);
  group.add(flies.points);

  return {
    group,
    grassMat,
    farMat,
    canalColor,
    update(dt, t, night) {
      birds.update(dt, t, night);
      flies.update(t, night);
    },
  };
}

/** Areca / coconut palms (hàng cau dừa) along the field edges, all in two instanced meshes. */
function buildPalms() {
  const group = new THREE.Group();
  const trunkGeo = (() => {
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(0.25, 3, 0),
      new THREE.Vector3(0.7, 6.5, 0),
      new THREE.Vector3(1.4, 9.5, 0),
    ]);
    const g = new THREE.TubeGeometry(curve, 10, 0.16, 6);
    return { g, top: new THREE.Vector3(1.4, 9.5, 0) };
  })();
  const frondGeos: THREE.BufferGeometry[] = [];
  const FRONDS = 9;
  for (let f = 0; f < FRONDS; f++) {
    const ang = (f / FRONDS) * Math.PI * 2 + (f % 2) * 0.2;
    const len = 3.2 + (f % 3) * 0.4;
    const pos: number[] = [];
    const idx: number[] = [];
    const SEG = 8;
    for (let i = 0; i <= SEG; i++) {
      const t = i / SEG;
      const r = t * len;
      const y = Math.sin(t * Math.PI * 0.75) * 0.9 - t * t * 1.8;
      const w = Math.sin(t * Math.PI) * 0.55 + 0.05;
      // Leaflets: a zigzag edge suggests individual leaves.
      const zig = i % 2 === 0 ? 1 : 0.55;
      pos.push(r, y, -w * zig, r, y + 0.08, 0, r, y, w * zig);
    }
    for (let i = 0; i < SEG; i++) {
      const a = i * 3;
      idx.push(a, a + 3, a + 1, a + 1, a + 3, a + 4, a + 1, a + 4, a + 2, a + 2, a + 4, a + 5);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    g.rotateZ(0.15);
    g.rotateY(ang);
    g.translate(trunkGeo.top.x, trunkGeo.top.y, trunkGeo.top.z);
    frondGeos.push(g);
  }
  const frondGeo = mergeGeometries(frondGeos);
  frondGeo.computeVertexNormals();

  const spots: [number, number, number][] = [];
  const rand = (a: number, b: number) => a + Math.random() * (b - a);
  // Tree line behind the field (horizon), both sides, and a few clusters near the start.
  for (let x = -330; x < 330; x += rand(5, 13)) spots.push([x, rand(-240, -262), rand(0.8, 1.3)]);
  for (let x = -330; x < 330; x += rand(8, 18)) spots.push([x, rand(-290, -330), rand(1, 1.5)]);
  for (let z = -230; z < 80; z += rand(6, 14)) {
    spots.push([rand(-138, -150), z, rand(0.8, 1.3)]);
    spots.push([rand(138, 150), z, rand(0.8, 1.3)]);
  }
  for (let x = -120; x < 120; x += rand(6, 12)) spots.push([x, rand(52, 70), rand(0.8, 1.2)]);
  for (let i = spots.length - 1; i >= 0; i--) if (spots[i][0] > -3 && spots[i][0] < 9) spots.splice(i, 1);
  spots.push([10.5, 22, 1.1], [-8, 40, 1], [12, 34, 0.9], [-6, 28, 1.15]);

  const trunkMat = new THREE.MeshLambertMaterial({ color: '#8B6A4C' });
  const frondMat = new THREE.MeshLambertMaterial({ color: '#4E8A3C', side: THREE.DoubleSide });
  const trunks = new THREE.InstancedMesh(trunkGeo.g, trunkMat, spots.length);
  const fronds = new THREE.InstancedMesh(frondGeo, frondMat, spots.length);
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  spots.forEach(([x, z, s], i) => {
    q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.random() * Math.PI * 2);
    m.compose(new THREE.Vector3(x, 0, z), q, new THREE.Vector3(s, s * rand(0.85, 1.25), s));
    trunks.setMatrixAt(i, m);
    fronds.setMatrixAt(i, m);
  });
  trunks.castShadow = fronds.castShadow = true;
  group.add(trunks, fronds);
  group.userData.frondMat = frondMat;
  return group;
}

function buildHut(x: number, z: number, rotY: number) {
  const g = new THREE.Group();
  const ramp = toonRamp();
  const wall = new THREE.Mesh(new THREE.BoxGeometry(6, 2.6, 4.5), new THREE.MeshToonMaterial({ color: '#B98B5B', gradientMap: ramp }));
  wall.position.y = 1.3;
  const roofShape = new THREE.Shape([new THREE.Vector2(-3.8, 0), new THREE.Vector2(3.8, 0), new THREE.Vector2(0, 2.6)]);
  const roofGeo = new THREE.ExtrudeGeometry(roofShape, { depth: 5.8, bevelEnabled: false });
  roofGeo.translate(0, 2.5, -2.9);
  roofGeo.rotateY(Math.PI / 2);
  const roof = new THREE.Mesh(roofGeo, new THREE.MeshToonMaterial({ color: '#C9A866', gradientMap: ramp }));
  const door = new THREE.Mesh(new THREE.BoxGeometry(1.1, 1.8, 0.1), new THREE.MeshToonMaterial({ color: '#5A3E28', gradientMap: ramp }));
  door.position.set(0, 0.9, 2.26);
  g.add(wall, roof, door);
  g.traverse((o) => {
    if ((o as THREE.Mesh).isMesh) o.castShadow = o.receiveShadow = true;
  });
  g.position.set(x, 0, z);
  g.rotation.y = rotY;
  return g;
}

/** A small flock of white storks (cò) circling over the field during the day. */
function buildBirds() {
  const group = new THREE.Group();
  const mat = new THREE.MeshLambertMaterial({ color: '#FFFFFF', side: THREE.DoubleSide });
  const wingGeo = new THREE.BufferGeometry();
  wingGeo.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, -0.25, 0, 0, 0.25, 1.4, 0, 0.05], 3));
  wingGeo.computeVertexNormals();
  const bodyGeo = new THREE.ConeGeometry(0.16, 1.1, 5).rotateX(Math.PI / 2);
  const birds: { root: THREE.Group; l: THREE.Mesh; r: THREE.Mesh; phase: number; off: THREE.Vector3 }[] = [];
  for (let i = 0; i < 7; i++) {
    const root = new THREE.Group();
    const body = new THREE.Mesh(bodyGeo, mat);
    const l = new THREE.Mesh(wingGeo, mat);
    const r = new THREE.Mesh(wingGeo, mat);
    r.scale.x = -1;
    root.add(body, l, r);
    const k = Math.ceil(i / 2) * (i % 2 ? 1 : -1);
    birds.push({ root, l, r, phase: Math.random() * 6, off: new THREE.Vector3(k * 2.2, Math.random() * 0.6, Math.abs(k) * 2.2) });
    group.add(root);
  }
  const center = new THREE.Vector3();
  return {
    group,
    update(_dt: number, t: number, night: number) {
      group.visible = night < 0.7;
      const a = t * 0.05;
      center.set(Math.cos(a) * 70, 22 + Math.sin(t * 0.3) * 2, -60 + Math.sin(a) * 60);
      const heading = a + Math.PI;
      for (const b of birds) {
        const o = b.off.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), -heading);
        b.root.position.copy(center).add(o);
        b.root.rotation.y = -heading;
        const flap = Math.sin(t * 5 + b.phase) * 0.55;
        b.l.rotation.z = flap;
        b.r.rotation.z = -flap;
      }
    },
  };
}

/** Fireflies (đom đóm) over the field at night. */
function buildFireflies(plots: Plot[]) {
  const N = 600;
  const pos = new Float32Array(N * 3);
  const seed = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    const p = plots[Math.floor(Math.random() * plots.length)];
    pos[i * 3] = p.x0 + Math.random() * (p.x1 - p.x0);
    pos[i * 3 + 1] = 0.6 + Math.random() * 1.6;
    pos[i * 3 + 2] = p.z0 + Math.random() * (p.z1 - p.z0);
    seed[i] = Math.random() * 100;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: { uTime: { value: 0 }, uNight: { value: 0 } },
    vertexShader: /* glsl */ `
      attribute float aSeed;
      uniform float uTime;
      varying float vA;
      void main() {
        vec3 p = position;
        p.x += sin(uTime * 0.5 + aSeed) * 0.8;
        p.y += sin(uTime * 0.8 + aSeed * 2.0) * 0.3;
        p.z += cos(uTime * 0.4 + aSeed) * 0.8;
        vA = pow(0.5 + 0.5 * sin(uTime * 2.0 + aSeed * 7.0), 3.0);
        vec4 mv = viewMatrix * vec4(p, 1.0);
        gl_PointSize = 90.0 / -mv.z;
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uNight;
      varying float vA;
      void main() {
        float d = length(gl_PointCoord - 0.5);
        float a = smoothstep(0.5, 0.0, d) * vA * uNight;
        gl_FragColor = vec4(vec3(1.0, 0.85, 0.4) * a, a);
      }
    `,
  });
  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;
  return {
    points,
    update(t: number, night: number) {
      mat.uniforms.uTime.value = t;
      mat.uniforms.uNight.value = night;
    },
  };
}
