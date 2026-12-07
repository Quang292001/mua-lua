import * as THREE from 'three';

export const skyUniforms = {
  uTop: { value: new THREE.Color() },
  uHorizon: { value: new THREE.Color() },
  uSunDir: { value: new THREE.Vector3(0, 1, 0) },
  uSunColor: { value: new THREE.Color() },
  uMoonDir: { value: new THREE.Vector3(0, -1, 0) },
  uNight: { value: 0 },
  uTime: { value: 0 },
};

export function buildSky() {
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: skyUniforms,
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        vec4 p = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * p;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uTop;
      uniform vec3 uHorizon;
      uniform vec3 uSunDir;
      uniform vec3 uSunColor;
      uniform vec3 uMoonDir;
      uniform float uNight;
      uniform float uTime;
      varying vec3 vDir;

      float hash(vec3 p) {
        p = fract(p * 0.3183099 + 0.1);
        p *= 17.0;
        return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
      }

      void main() {
        vec3 d = normalize(vDir);
        float h = d.y;
        vec3 col = mix(uHorizon, uTop, smoothstep(-0.02, 0.55, h));
        // Below the horizon fade to the horizon colour (hidden by terrain anyway).
        col = mix(col, uHorizon * 0.9, smoothstep(0.0, -0.2, h));

        float s = dot(d, normalize(uSunDir));
        float sunVis = 1.0 - uNight;
        col += uSunColor * pow(max(s, 0.0), 8.0) * 0.35 * sunVis;
        col += uSunColor * pow(max(s, 0.0), 120.0) * 0.6 * sunVis;
        col = mix(col, vec3(1.0, 0.97, 0.88), smoothstep(0.9993, 0.9996, s) * sunVis);

        // Moon and stars at night.
        float m = dot(d, normalize(uMoonDir));
        col = mix(col, vec3(0.95, 0.93, 0.85), smoothstep(0.9990, 0.9993, m) * uNight);
        col += vec3(0.5, 0.6, 0.9) * pow(max(m, 0.0), 60.0) * 0.25 * uNight;
        vec3 cell = floor(d * 220.0);
        float star = step(0.9965, hash(cell));
        float tw = 0.6 + 0.4 * sin(uTime * 3.0 + hash(cell + 3.0) * 40.0);
        col += vec3(star * tw) * uNight * smoothstep(0.02, 0.25, h);

        gl_FragColor = vec4(col, 1.0);
        #include <colorspace_fragment>
      }
    `,
  });
  mat.toneMapped = false;
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(900, 48, 24), mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = -1;
  return mesh;
}

/** Soft, flat-bottomed painted clouds drawn into a canvas once, used as sprites. */
function cloudTexture(seed: number) {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 256;
  const g = c.getContext('2d')!;
  let r = seed;
  const rand = () => ((r = (r * 16807) % 2147483647) / 2147483647);
  const puffs: [number, number, number][] = [];
  const n = 6 + Math.floor(rand() * 4);
  for (let i = 0; i < n; i++) {
    const x = 90 + (i / (n - 1)) * 330 + (rand() - 0.5) * 30;
    const rad = 40 + rand() * 55 * Math.sin((i / (n - 1)) * Math.PI + 0.2);
    puffs.push([x, 190 - rad * 0.75, rad]);
  }
  // Shadow layer, then light layer offset upward: gives the painted two-tone look.
  for (const [layer, dy, color] of [
    [0, 0, 'rgba(205,205,220,1)'],
    [1, -12, 'rgba(255,255,255,1)'],
  ] as const) {
    g.fillStyle = color;
    for (const [x, y, rad] of puffs) {
      g.beginPath();
      g.arc(x, y + dy, rad * (layer ? 0.92 : 1), 0, Math.PI * 2);
      g.fill();
    }
  }
  // Cut a flat base.
  g.globalCompositeOperation = 'destination-out';
  g.fillRect(0, 200, 512, 56);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export interface Clouds {
  group: THREE.Group;
  move(dt: number): void;
  setTint(tint: THREE.Color, opacity: number): void;
}

export function buildClouds(): Clouds {
  const group = new THREE.Group();
  const textures = [11, 29, 47, 83].map(cloudTexture);
  const sprites: THREE.Sprite[] = [];
  for (let i = 0; i < 26; i++) {
    const mat = new THREE.SpriteMaterial({ map: textures[i % textures.length], transparent: true, fog: false, depthWrite: false });
    const s = new THREE.Sprite(mat);
    const ang = Math.random() * Math.PI * 2;
    const dist = 250 + Math.random() * 380;
    s.position.set(Math.cos(ang) * dist, 70 + Math.random() * 110, Math.sin(ang) * dist - 80);
    const w = 90 + Math.random() * 110;
    s.scale.set(w, w / 2, 1);
    s.userData.speed = 1.5 + Math.random() * 2;
    group.add(s);
    sprites.push(s);
  }
  return {
    group,
    move(dt) {
      for (const s of sprites) {
        s.position.x += s.userData.speed * dt;
        if (s.position.x > 650) s.position.x = -650;
      }
    },
    setTint(tint, opacity) {
      for (const s of sprites) {
        const m = s.material as THREE.SpriteMaterial;
        m.color.copy(tint);
        m.opacity = opacity;
      }
    },
  };
}
