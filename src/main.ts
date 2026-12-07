import * as THREE from 'three';
import './style.css';
import { buildPlots, plotAt, CANAL, PATH, onBridge } from './layout';
import { colorsAt, daylight, newWorldColors } from './palette';
import { buildRice, riceUniforms } from './rice';
import { buildClouds, buildSky, skyUniforms } from './sky';
import { buildWorld, waterUniforms } from './world';
import { Player } from './player';
import { Hud } from './hud';

const canvas = document.getElementById('game') as HTMLCanvasElement;
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.75));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;

const scene = new THREE.Scene();
scene.fog = new THREE.Fog(0xffffff, 60, 420);
const camera = new THREE.PerspectiveCamera(50, window.innerWidth / window.innerHeight, 0.1, 1500);

// --- World ---------------------------------------------------------------
const plots = buildPlots();
const world = buildWorld(plots);
scene.add(world.group);
const rice = buildRice(plots);
scene.add(rice.group);
const sky = buildSky();
scene.add(sky);
const clouds = buildClouds();
scene.add(clouds.group);
const player = new Player();
scene.add(player.root);

// --- Lights --------------------------------------------------------------
const sun = new THREE.DirectionalLight(0xffffff, 2);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.camera.left = sun.shadow.camera.bottom = -28;
sun.shadow.camera.right = sun.shadow.camera.top = 28;
sun.shadow.camera.near = 1;
sun.shadow.camera.far = 200;
sun.shadow.bias = -0.0006;
sun.shadow.normalBias = 0.03;
scene.add(sun, sun.target);
const hemi = new THREE.HemisphereLight(0xffffff, 0x445522, 1);
scene.add(hemi);

// --- Time of day ---------------------------------------------------------
let hour = 16.6;
let fast = false;
const DAY_SECONDS = 480; // one in-game day = 8 real minutes
const colors = newWorldColors();
const tmp = new THREE.Color();
const sunDir = new THREE.Vector3();
const moonDir = new THREE.Vector3();

// Only push the zenith toward deep blue around midday, keep dawn/dusk warm.
function daylightBlue(h: number) {
  return Math.max(0, 1 - Math.abs(h - 12.5) / 4);
}

function applyTime() {
  colorsAt(hour, colors);
  const day = daylight(hour);
  const night = 1 - day;
  // Sun travels east to west, rising at 6h and setting at 18h.
  const a = ((hour - 6) / 12) * Math.PI;
  sunDir.set(Math.cos(a) * 0.9, Math.sin(a), -0.45).normalize();
  moonDir.set(-Math.cos(a) * 0.8, -Math.sin(a) * 0.9 + 0.15, -0.6).normalize();
  if (moonDir.y < 0.25) moonDir.y = 0.25;
  moonDir.normalize();

  const lightDir = day > 0.15 ? sunDir : moonDir;
  const elev = Math.max(lightDir.y, 0.08);
  sun.color.copy(colors.light);
  sun.intensity = day > 0.15 ? 0.6 + 2.2 * Math.min(elev * 1.6, 1) * day : 0.55;

  const top = tmp.copy(colors.sky).multiplyScalar(0.72).lerp(new THREE.Color('#2F6FB8'), 0.3 * day * daylightBlue(hour));
  skyUniforms.uTop.value.copy(top);
  skyUniforms.uHorizon.value.copy(colors.sky).lerp(colors.light, 0.3).lerp(colors.accent, 0.08);
  skyUniforms.uSunDir.value.copy(sunDir);
  skyUniforms.uMoonDir.value.copy(moonDir);
  skyUniforms.uSunColor.value.copy(colors.light).lerp(colors.accent, 0.3);
  skyUniforms.uNight.value = night;

  const fogCol = skyUniforms.uHorizon.value;
  (scene.fog as THREE.Fog).color.copy(fogCol);
  renderer.setClearColor(fogCol);

  hemi.color.copy(colors.sky).lerp(colors.light, 0.4);
  hemi.groundColor.copy(colors.leaf).multiplyScalar(0.5);
  hemi.intensity = 0.95 + 0.25 * day;

  riceUniforms.uSunDir.value.copy(lightDir);
  riceUniforms.uSunColor.value.copy(colors.light).multiplyScalar(0.25 + 0.75 * day);
  riceUniforms.uAmbient.value.copy(colors.sky).lerp(colors.light, 0.3).multiplyScalar(0.18 + 0.32 * day);
  riceUniforms.uLeafTint.value.copy(colors.leaf).multiplyScalar(1.6);
  riceUniforms.uFogColor.value.copy(fogCol);

  waterUniforms.uWater.value.copy(colors.water);
  waterUniforms.uSky.value.copy(colors.sky).lerp(colors.light, 0.3);
  waterUniforms.uSunDir.value.copy(lightDir);
  waterUniforms.uSunColor.value.copy(colors.light).multiplyScalar(day > 0.15 ? 1 : 0.4);
  waterUniforms.uFogColor.value.copy(fogCol);

  world.canalColor.set('#6FB7B1').lerp(colors.water, 0.45).multiplyScalar(0.35 + 0.65 * day);
  world.grassMat.color.copy(colors.leaf).lerp(new THREE.Color('#6F9E4C'), 0.5);
  world.farMat.color.set('#C9A53C').lerp(colors.leaf, 0.25);

  const cloudTint = tmp.set('#ffffff').lerp(colors.light, 0.35).lerp(colors.accent, 0.12 * (1 - Math.abs(day - 0.5) * 2));
  if (night > 0.5) cloudTint.lerp(colors.sky, 0.6);
  clouds.setTint(cloudTint, 0.95 - night * 0.45);
  return { day, night };
}

// --- Input & camera ------------------------------------------------------
const keys = new Set<string>();
let camYaw = 0;
let camPitch = 0.32;
let camDist = 9;
let dragging = false;
let hudVisible = true;

const hud = new Hud(
  plots,
  (h) => {
    hour = h;
  },
  () => (fast = !fast),
);

window.addEventListener('keydown', (e) => {
  keys.add(e.code);
  if (e.code.startsWith('Digit')) {
    const n = Number(e.code.slice(5));
    if (n >= 1 && n <= 5) hud.select(n - 1);
  }
  if (e.code === 'KeyT') {
    fast = !fast;
    hud.setSpeedButton(fast);
  }
  if (e.code === 'KeyH') {
    hudVisible = !hudVisible;
    document.getElementById('hud')!.classList.toggle('hidden', !hudVisible);
  }
});
window.addEventListener('keyup', (e) => keys.delete(e.code));
window.addEventListener('blur', () => keys.clear());
canvas.addEventListener('pointerdown', (e) => {
  dragging = true;
  canvas.setPointerCapture(e.pointerId);
});
canvas.addEventListener('pointerup', () => (dragging = false));
canvas.addEventListener('pointermove', (e) => {
  if (!dragging) return;
  camYaw -= e.movementX * 0.005;
  camPitch = THREE.MathUtils.clamp(camPitch + e.movementY * 0.004, 0.05, 1.2);
});
canvas.addEventListener('wheel', (e) => {
  camDist = THREE.MathUtils.clamp(camDist * (1 + Math.sign(e.deltaY) * 0.1), 3.5, 28);
});
window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

const camTarget = new THREE.Vector3();
function updateCamera(dt: number) {
  const p = player.root.position;
  camTarget.lerp(new THREE.Vector3(p.x, p.y + 1.5, p.z), 1 - Math.exp(-dt * 8));
  const offset = new THREE.Vector3(
    Math.sin(camYaw) * Math.cos(camPitch),
    Math.sin(camPitch),
    Math.cos(camYaw) * Math.cos(camPitch),
  ).multiplyScalar(camDist);
  camera.position.copy(camTarget).add(offset);
  if (camera.position.y < 0.6) camera.position.y = 0.6;
  camera.lookAt(camTarget.x, camTarget.y + 0.3, camTarget.z);
}

// --- Interaction: "hold E to dig a canal" demo on dikes beside the canal --
let digHold = 0;
let dug = 0;
function updateInteraction(dt: number) {
  const { x, z } = player.root.position;
  const besideCanal = x > CANAL.x1 && x < CANAL.x1 + 2.2 && !plotAt(plots, x, z);
  const onDike = !plotAt(plots, x, z) && !(x >= PATH.x0 && x <= PATH.x1) && !onBridge(z) && x > CANAL.x1;
  if (besideCanal || onDike) {
    player.digging = keys.has('KeyE');
    if (keys.has('KeyE')) digHold += dt / 2.2;
    else digHold = Math.max(0, digHold - dt * 2);
    if (digHold >= 1) {
      digHold = 0;
      dug++;
      hud.toast(`Đã đào ${dug} ô kênh (bản thử, kênh thật sẽ có ở bản sau)`);
    }
    hud.setPrompt('Nhấn giữ để đào kênh', digHold);
  } else {
    digHold = 0;
    player.digging = false;
    hud.setPrompt(null);
  }
}

// --- Loop ----------------------------------------------------------------
let last = performance.now();
let elapsed = 0;
const input = new THREE.Vector2();

function frame() {
  const now = performance.now();
  const dt = Math.min((now - last) / 1000, 0.05);
  last = now;
  elapsed += dt;
  hour = (hour + (dt * 24 * (fast ? 30 : 1)) / DAY_SECONDS) % 24;
  const { night } = applyTime();

  input.set(0, 0);
  if (keys.has('KeyW') || keys.has('ArrowUp')) input.y += 1;
  if (keys.has('KeyS') || keys.has('ArrowDown')) input.y -= 1;
  if (keys.has('KeyD') || keys.has('ArrowRight')) input.x += 1;
  if (keys.has('KeyA') || keys.has('ArrowLeft')) input.x -= 1;
  player.update(dt, input, keys.has('ShiftLeft') || keys.has('ShiftRight'), camYaw, plots);
  updateCamera(dt);
  updateInteraction(dt);

  riceUniforms.uTime.value = elapsed;
  riceUniforms.uPlayer.value.copy(player.root.position);
  riceUniforms.uWindStrength.value = 0.85 + Math.sin(elapsed * 0.13) * 0.25;
  waterUniforms.uTime.value = elapsed;
  skyUniforms.uTime.value = elapsed;
  rice.update(camera);
  world.update(dt, elapsed, night);
  clouds.move(dt);

  // Keep the sky centred on the camera and shadows following the player.
  sky.position.copy(camera.position);
  const p = player.root.position;
  const ld = riceUniforms.uSunDir.value;
  sun.position.set(p.x + ld.x * 80, p.y + ld.y * 80, p.z + ld.z * 80);
  sun.target.position.copy(p);

  hud.setTime(hour);
  hud.setWalk(player.distance);
  hud.drawMap(p.x, p.z, player.heading);

  renderer.render(scene, camera);
  requestAnimationFrame(frame);
}

hud.setSpeedButton(false);
requestAnimationFrame(() => {
  frame();
  document.getElementById('loading')!.classList.add('done');
});

// Handy for debugging in the console: __mualua.setHour(21)
(window as unknown as Record<string, unknown>).__mualua = {
  setHour: (h: number) => (hour = h),
  setCam: (yaw: number, pitch: number, dist: number) => {
    camYaw = yaw;
    camPitch = pitch;
    camDist = dist;
  },
  renderer,
};
