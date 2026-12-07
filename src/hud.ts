import { CANAL, FIELD, PATH, type Plot } from './layout';
import { RICE_STAGES, phaseName } from './palette';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

const SUN_SVG = `<svg viewBox="0 0 40 40" fill="none" stroke="#3B2F2A" stroke-width="2" stroke-linecap="round">
  <circle cx="20" cy="20" r="7.5" fill="#F2C14E"/>
  ${[0, 45, 90, 135, 180, 225, 270, 315]
    .map((a) => {
      const r = (a * Math.PI) / 180;
      return `<line x1="${20 + Math.cos(r) * 11}" y1="${20 + Math.sin(r) * 11}" x2="${20 + Math.cos(r) * 15}" y2="${20 + Math.sin(r) * 15}"/>`;
    })
    .join('')}
</svg>`;
const MOON_SVG = `<svg viewBox="0 0 40 40" fill="none" stroke="#3B2F2A" stroke-width="2" stroke-linejoin="round">
  <path d="M25 8 A12 12 0 1 0 32 26 A9.5 9.5 0 0 1 25 8 Z" fill="#FFC46B"/>
  <circle cx="11" cy="10" r="1.2" fill="#3B2F2A"/><circle cx="31" cy="12" r="1" fill="#3B2F2A"/>
</svg>`;

const DROP_SVG = `<svg viewBox="0 0 40 40" fill="none" stroke="#3B2F2A" stroke-width="2" stroke-linejoin="round">
  <path d="M20 6 Q30 19 30 25 A10 10 0 0 1 10 25 Q10 19 20 6 Z" fill="#4FB3C9"/>
  <path d="M15 25 A5 5 0 0 0 19 30" stroke="#fff" stroke-linecap="round"/></svg>`;
const SEED_SVG = `<svg viewBox="0 0 40 40" fill="none" stroke="#3B2F2A" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
  <path d="M20 35 V14"/><path d="M20 14 Q14 10 13 4 Q20 6 20 14 Z" fill="#E3B93C"/>
  <path d="M20 20 Q26 15 28 9 Q21 11 20 20 Z" fill="#E3B93C"/><path d="M20 27 Q13 23 12 17 Q19 19 20 27 Z" fill="#E3B93C"/></svg>`;
const BAG_SVG = `<svg viewBox="0 0 40 40" fill="none" stroke="#3B2F2A" stroke-width="2" stroke-linejoin="round">
  <path d="M13 9 Q20 6 27 9 L25 13 Q31 19 30 28 Q29 35 20 35 Q11 35 10 28 Q9 19 15 13 Z" fill="#E8CF86"/>
  <path d="M15 13 Q20 15 25 13"/></svg>`;

const TOOLS = [
  { name: 'Liềm', html: '<img src="icons/liem.svg" alt="">' },
  { name: 'Nước', html: DROP_SVG },
  { name: 'Hạt giống', html: SEED_SVG },
  { name: 'Cuộn rơm', html: '<img src="icons/cuon-rom.svg" alt="">' },
  { name: 'Bao lúa', html: BAG_SVG },
];

export class Hud {
  private daySub = $('day-sub');
  private dayIcon = $('day-icon');
  private hotbar = $('hotbar');
  private prompt = $('prompt');
  private promptBar = $('prompt-bar');
  private toastEl = $('toast');
  private walkM = $('walk-m');
  private walkTask = $<HTMLInputElement>('task-walk');
  private map = $<HTMLCanvasElement>('minimap');
  private mapBase: HTMLCanvasElement;
  private lastNight: boolean | null = null;
  private toastTimer = 0;
  selected = 0;

  constructor(private plots: Plot[], onHour: (h: number) => void, onSpeed: () => boolean) {
    this.hotbar.innerHTML = TOOLS.map(
      (t, i) => `<div class="slot" data-i="${i}"><div class="tip">${t.name}</div>${t.html}<span>${i + 1}</span></div>`,
    ).join('');
    this.hotbar.querySelectorAll<HTMLElement>('.slot').forEach((el) =>
      el.addEventListener('click', () => this.select(Number(el.dataset.i))),
    );
    this.select(0);

    document.querySelectorAll<HTMLButtonElement>('.time-buttons button[data-hour]').forEach((b) =>
      b.addEventListener('click', () => onHour(Number(b.dataset.hour))),
    );
    const speed = $('speed');
    speed.addEventListener('click', () => speed.classList.toggle('on', onSpeed()));
    this.mapBase = this.drawMapBase();
  }

  select(i: number) {
    this.selected = i;
    this.hotbar.querySelectorAll('.slot').forEach((el, j) => el.classList.toggle('on', j === i));
  }

  setSpeedButton(on: boolean) {
    $('speed').classList.toggle('on', on);
  }

  setTime(hour: number) {
    const h = ((hour % 24) + 24) % 24;
    const hh = Math.floor(h);
    const mm = Math.floor((h - hh) * 60 / 10) * 10;
    const phase = phaseName(h);
    const weather = phase === 'Đêm' ? 'trời quang, có đom đóm' : phase === 'Trưa' ? 'nắng đẹp' : 'nắng nhẹ, gió mát';
    this.daySub.textContent = `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')} · ${phase}, ${weather}`;
    const night = phase === 'Đêm';
    if (night !== this.lastNight) {
      this.dayIcon.innerHTML = night ? MOON_SVG : SUN_SVG;
      this.lastNight = night;
    }
  }

  setPrompt(text: string | null, progress = 0) {
    this.prompt.classList.toggle('show', !!text);
    if (text) $('prompt-text').textContent = text;
    this.promptBar.style.width = `${Math.round(progress * 100)}%`;
  }

  toast(text: string) {
    this.toastEl.textContent = text;
    this.toastEl.classList.add('show');
    clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => this.toastEl.classList.remove('show'), 2600);
  }

  setWalk(m: number) {
    const goal = 150;
    this.walkM.textContent = `(${Math.min(Math.floor(m), goal)}/${goal} m)`;
    if (m >= goal && !this.walkTask.checked) {
      this.walkTask.checked = true;
      this.walkTask.parentElement!.classList.add('done');
      this.toast('Xong việc: đi dạo một vòng cánh đồng!');
    }
  }

  // Minimap: plots coloured by growth stage, canal, path, and the player.
  private toMap(x: number, z: number): [number, number] {
    const W = this.map.width;
    const pad = 10;
    const sx = (W - pad * 2) / (FIELD.x1 - FIELD.x0);
    const sz = (W - pad * 2) / (FIELD.z1 - FIELD.z0);
    return [pad + (x - FIELD.x0) * sx, pad + (z - FIELD.z0) * sz];
  }

  private drawMapBase() {
    const c = document.createElement('canvas');
    c.width = c.height = this.map.width;
    const g = c.getContext('2d')!;
    g.fillStyle = '#7EA453';
    g.fillRect(0, 0, c.width, c.height);
    for (const p of this.plots) {
      const [a, b] = this.toMap(p.x0, p.z0);
      const [cx, d] = this.toMap(p.x1, p.z1);
      g.fillStyle = RICE_STAGES[p.stage].color;
      g.fillRect(a, b, cx - a, d - b);
    }
    const [px0] = this.toMap(PATH.x0, 0);
    const [px1] = this.toMap(PATH.x1, 0);
    g.fillStyle = '#C79A63';
    g.fillRect(px0, 0, px1 - px0, c.height);
    const [cx0] = this.toMap(CANAL.x0, 0);
    const [cx1] = this.toMap(CANAL.x1, 0);
    g.fillStyle = '#4FB3C9';
    g.fillRect(cx0, 0, cx1 - cx0 + 1, c.height);
    return c;
  }

  drawMap(x: number, z: number, heading: number) {
    const g = this.map.getContext('2d')!;
    g.drawImage(this.mapBase, 0, 0);
    const [mx, my] = this.toMap(x, z);
    g.save();
    g.translate(mx, my);
    g.rotate(Math.PI - heading);
    g.fillStyle = '#D9553A';
    g.strokeStyle = '#3B2F2A';
    g.lineWidth = 2;
    g.beginPath();
    g.moveTo(0, -9);
    g.lineTo(6, 6);
    g.lineTo(0, 3);
    g.lineTo(-6, 6);
    g.closePath();
    g.fill();
    g.stroke();
    g.restore();
  }
}
