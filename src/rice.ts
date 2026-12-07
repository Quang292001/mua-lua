import * as THREE from 'three';
import { RICE_STAGES } from './palette';
import type { Plot } from './layout';

/**
 * Rice field: one instanced draw per plot. Each instance is a clump of blades
 * planted in rows. Wind, gust waves and the player pushing through the rice
 * are done in the vertex shader, so there is no per-frame CPU work.
 */

export const riceUniforms = {
  uTime: { value: 0 },
  uWindDir: { value: new THREE.Vector2(0.8, -0.6).normalize() },
  uWindStrength: { value: 1 },
  uPlayer: { value: new THREE.Vector3() },
  uSunDir: { value: new THREE.Vector3(0, 1, 0) },
  uSunColor: { value: new THREE.Color(1, 1, 1) },
  uAmbient: { value: new THREE.Color(0.4, 0.4, 0.4) },
  uLeafTint: { value: new THREE.Color(1, 1, 1) },
  uFogColor: { value: new THREE.Color() },
  uFogNear: { value: 60 },
  uFogFar: { value: 420 },
};

const vertexShader = /* glsl */ `
  attribute vec4 aBlade;      // h (0..1), side (-1..1), blade random, width
  attribute vec2 aLean;       // lean direction * amount
  attribute vec4 aInst;       // world x, world z, rotation, random
  uniform float uTime;
  uniform vec2 uWindDir;
  uniform float uWindStrength;
  uniform vec3 uPlayer;
  uniform float uHeight;
  uniform float uDroop;
  varying float vH;
  varying float vRand;
  varying float vGust;
  varying vec3 vWorld;

  void main() {
    float h = aBlade.x;
    float rnd = aInst.w;
    float height = uHeight * (0.8 + 0.4 * rnd);
    float c = cos(aInst.z), s = sin(aInst.z);
    mat2 rot = mat2(c, -s, s, c);

    vec2 lean = rot * aLean;
    vec3 p;
    p.xz = rot * vec2(aBlade.y * aBlade.w * (1.0 - h), 0.0) + lean * h * h;
    p.y = h * height;
    // Ripe heads hang over at the tip.
    p.xz += normalize(lean + 0.0001) * uDroop * pow(h, 3.0) * height;
    p.y -= uDroop * pow(h, 3.0) * height * 0.35;

    vec2 world = aInst.xy;
    // Rolling gust waves across the field plus small per-clump flutter.
    float wave = sin(dot(world, uWindDir) * 0.11 - uTime * 1.35) * 0.5 + 0.5;
    float wave2 = sin(dot(world, vec2(-uWindDir.y, uWindDir.x)) * 0.05 + uTime * 0.4);
    float gust = pow(wave, 3.0) * (0.75 + 0.25 * wave2);
    float flutter = sin(uTime * 2.6 + rnd * 40.0 + world.x * 0.3) * 0.06;
    float bend = (0.12 + gust * 0.42 + flutter) * uWindStrength;
    p.xz += uWindDir * bend * h * h * height;
    p.y -= bend * bend * h * h * height * 0.3;

    // Push rice aside around the player.
    vec2 away = world - uPlayer.xz;
    float d = length(away);
    float push = smoothstep(1.4, 0.0, d);
    p.xz += normalize(away + 0.0001) * push * h * height * 0.8;
    p.y -= push * h * height * 0.3;

    vec3 wp = vec3(world.x + p.x, p.y, world.y + p.z);
    vH = h;
    vRand = rnd;
    vGust = gust;
    vWorld = wp;
    gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
  }
`;

const fragmentShader = /* glsl */ `
  uniform vec3 uColor;
  uniform vec3 uSunDir;
  uniform vec3 uSunColor;
  uniform vec3 uAmbient;
  uniform vec3 uLeafTint;
  uniform vec3 uFogColor;
  uniform float uFogNear;
  uniform float uFogFar;
  varying float vH;
  varying float vRand;
  varying float vGust;
  varying vec3 vWorld;

  void main() {
    vec3 base = uColor * mix(vec3(0.32, 0.42, 0.24), vec3(1.0), smoothstep(0.0, 0.85, vH));
    base *= 0.9 + 0.2 * vRand;
    base = mix(base, base * uLeafTint, 0.25);

    vec3 viewDir = normalize(vWorld - cameraPosition);
    float sunUp = clamp(uSunDir.y, 0.0, 1.0);
    float diffuse = 0.55 + 0.45 * sunUp;
    // Backlit glow when looking toward a low sun (golden hour shimmer).
    float back = pow(max(dot(viewDir, uSunDir), 0.0), 6.0) * vH * 0.9;
    vec3 col = base * (uAmbient + uSunColor * diffuse) + uSunColor * base * back;
    // Bright crest of the gust wave.
    col += base * uSunColor * vGust * vH * 0.22;

    float dist = length(vWorld - cameraPosition);
    float fog = smoothstep(uFogNear, uFogFar, dist);
    gl_FragColor = vec4(mix(col, uFogColor, fog), 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

function clumpGeometry(blades: number, seed: number) {
  const SEG = 4;
  const pos: number[] = [];
  const blade: number[] = [];
  const lean: number[] = [];
  const idx: number[] = [];
  let rnd = seed;
  const rand = () => {
    rnd = (rnd * 16807) % 2147483647;
    return rnd / 2147483647;
  };
  for (let b = 0; b < blades; b++) {
    const ang = rand() * Math.PI * 2;
    const amt = 0.08 + rand() * 0.28;
    const lx = Math.cos(ang) * amt;
    const lz = Math.sin(ang) * amt;
    const w = 0.022 + rand() * 0.014;
    const r = rand();
    // Blade faces sideways relative to its lean so it reads from most angles.
    const start = pos.length / 3;
    for (let i = 0; i <= SEG; i++) {
      const h = i / SEG;
      for (const side of [-1, 1]) {
        pos.push(0, h, 0);
        blade.push(h, side, r, i === SEG ? 0 : w);
        lean.push(lx, lz);
      }
    }
    for (let i = 0; i < SEG; i++) {
      const a = start + i * 2;
      idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
  }
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('aBlade', new THREE.Float32BufferAttribute(blade, 4));
  g.setAttribute('aLean', new THREE.Float32BufferAttribute(lean, 2));
  g.setIndex(idx);
  return g;
}

export interface RiceField {
  group: THREE.Group;
  update(camera: THREE.Camera): void;
}

export function buildRice(plots: Plot[]): RiceField {
  const group = new THREE.Group();
  const materials = RICE_STAGES.map(
    (st, i) =>
      new THREE.ShaderMaterial({
        vertexShader,
        fragmentShader,
        side: THREE.DoubleSide,
        uniforms: {
          ...riceUniforms,
          uColor: { value: new THREE.Color(st.color) },
          uHeight: { value: st.height },
          uDroop: { value: i === 4 ? 0.28 : i === 3 ? 0.12 : 0 },
        },
      }),
  );

  const ROW = 0.5; // row spacing: rice is planted in straight rows
  const STEP = 0.42;
  const plotMeshes: { mesh: THREE.Mesh; geo: THREE.InstancedBufferGeometry; full: number; center: THREE.Vector3 }[] = [];

  plots.forEach((plot, pi) => {
    const base = clumpGeometry(plot.stage <= 1 ? 4 : 7, 1234 + pi * 7);
    const inst: number[] = [];
    for (let x = plot.x0 + 0.5; x < plot.x1 - 0.4; x += ROW) {
      for (let z = plot.z0 + 0.5; z < plot.z1 - 0.4; z += STEP) {
        const r = Math.random();
        inst.push(x + (Math.random() - 0.5) * 0.08, z + (Math.random() - 0.5) * 0.12, Math.random() * Math.PI * 2, r);
      }
    }
    // Shuffle so lowering instanceCount thins the plot evenly (cheap LOD).
    const n = inst.length / 4;
    for (let i = n - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      for (let k = 0; k < 4; k++) {
        const t = inst[i * 4 + k];
        inst[i * 4 + k] = inst[j * 4 + k];
        inst[j * 4 + k] = t;
      }
    }
    base.setAttribute('aInst', new THREE.InstancedBufferAttribute(new Float32Array(inst), 4));
    base.instanceCount = n;
    const center = new THREE.Vector3((plot.x0 + plot.x1) / 2, 0.5, (plot.z0 + plot.z1) / 2);
    base.boundingSphere = new THREE.Sphere(center, Math.hypot(plot.x1 - plot.x0, plot.z1 - plot.z0) / 2 + 1.5);
    base.boundingBox = new THREE.Box3(new THREE.Vector3(plot.x0, 0, plot.z0), new THREE.Vector3(plot.x1, 1.5, plot.z1));
    const mesh = new THREE.Mesh(base, materials[plot.stage]);
    group.add(mesh);
    plotMeshes.push({ mesh, geo: base, full: n, center });
  });

  return {
    group,
    update(camera) {
      for (const p of plotMeshes) {
        const d = camera.position.distanceTo(p.center);
        const f = d < 55 ? 1 : Math.max(0.18, 1 - (d - 55) / 150);
        p.geo.instanceCount = Math.floor(p.full * f);
      }
    },
  };
}
