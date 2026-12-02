import * as THREE from 'three';
import { material, toonGradient, worldUV } from './textures.js';

// Furniture catalog. Every builder returns a group centered on its footprint, standing on y = 0,
// with its front facing +z (plan +Y when rot = 0). Sizes come from the item (w, d, h).
// `params` lists extra options shown in the properties panel.

function B(w, h, d, x, y0, z, mat) {
  const g = new THREE.BoxGeometry(Math.max(w, 0.005), Math.max(h, 0.005), Math.max(d, 0.005));
  g.translate(x, y0 + h / 2, z);
  worldUV(g);
  const m = new THREE.Mesh(g, mat);
  m.castShadow = m.receiveShadow = true;
  return m;
}
function C(r, h, x, y0, z, mat, seg = 8, r2 = r) {
  const g = new THREE.CylinderGeometry(r, r2, h, seg);
  g.translate(x, y0 + h / 2, z);
  worldUV(g);
  const m = new THREE.Mesh(g, mat);
  m.castShadow = m.receiveShadow = true;
  return m;
}
/** a box rotated about Y around its own center */
function BR(w, h, d, x, y0, z, mat, ry = 0, rx = 0, rz = 0) {
  const g = new THREE.BoxGeometry(Math.max(w, 0.005), Math.max(h, 0.005), Math.max(d, 0.005));
  worldUV(g);
  const m = new THREE.Mesh(g, mat);
  m.position.set(x, y0 + h / 2, z); m.rotation.set(rx, ry, rz);
  m.castShadow = m.receiveShadow = true;
  return m;
}
function rng(str) {
  let a = 0;
  for (const ch of String(str)) a = (a * 31 + ch.charCodeAt(0)) >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
export function shade(hex, f) {
  const n = parseInt(String(hex).replace('#', ''), 16);
  const c = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map(v => Math.min(255, Math.max(0, Math.round(v * f))));
  return '#' + c.map(v => v.toString(16).padStart(2, '0')).join('');
}
const U = c => material('uni', c);
const glow = (c, k = 0.6) => material('uni', c, { extra: { emissive: new THREE.Color(c), emissiveIntensity: k } });
const BOOKS = ['#c0392b', '#2e86c1', '#f4d03f', '#ecf0f1', '#27ae60', '#8e44ad', '#e67e22', '#34495e'];

function books(g, x0, x1, y0, z, depth, maxH, rand) {
  let x = x0;
  while (x < x1 - 0.03) {
    const w = 0.025 + rand() * 0.035, h = maxH * (0.6 + rand() * 0.4);
    if (rand() < 0.18) { x += 0.05; continue; }
    g.add(B(w, h, depth, x + w / 2, y0, z, U(BOOKS[(rand() * BOOKS.length) | 0])));
    x += w + 0.004;
  }
}
function legs4(g, w, d, h, t, mat, inset = 0.03) {
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) g.add(B(t, h, t, sx * (w / 2 - inset - t / 2), 0, sz * (d / 2 - inset - t / 2), mat));
}
function starBase(g, mat) {
  for (let i = 0; i < 5; i++) { const a = (i / 5) * Math.PI * 2; const leg = B(0.3, 0.04, 0.05, 0.15, 0.05, 0, mat); leg.rotation.y = a; g.add(leg); g.add(B(0.05, 0.05, 0.05, Math.cos(a) * 0.29, 0, -Math.sin(a) * 0.29, mat)); }
  g.add(C(0.03, 0.33, 0, 0.09, 0, mat));
}
function drawers(g, w, h, d, n, y0, mat, handle, z = d / 2) {
  const dh = h / n;
  for (let i = 0; i < n; i++) {
    g.add(B(w - 0.03, dh - 0.015, 0.012, 0, y0 + i * dh + 0.008, z + 0.003, mat));
    g.add(B(Math.min(0.12, w * 0.3), 0.018, 0.02, 0, y0 + i * dh + dh * 0.62, z + 0.012, handle));
  }
}

// ---------------------------------------------------------------- plushies (voxels)
function plush(it, kind) {
  const g = new THREE.Group(), u = it.h / 10;
  const body = material('velours', it.color), light = material('velours', it.color2 ?? '#efe8da'), dark = U('#151515');
  if (kind === 'dino') {
    g.add(B(4 * u, 4 * u, 3.4 * u, 0, 0, 0, body));
    g.add(B(2.8 * u, 3 * u, 0.4 * u, 0, 0.5 * u, 1.7 * u, light));
    g.add(B(3.6 * u, 3.2 * u, 3.4 * u, 0, 4 * u, 0.2 * u, body));
    g.add(B(2.6 * u, 1.5 * u, 1.2 * u, 0, 4.3 * u, 2.1 * u, body));
    for (const s of [-1, 1]) { g.add(B(0.5 * u, 0.7 * u, 0.2 * u, s * 0.9 * u, 6 * u, 1.95 * u, dark)); g.add(B(1 * u, 1.2 * u, 1.4 * u, s * 2.3 * u, 2 * u, 0.6 * u, body)); g.add(B(1.3 * u, 1 * u, 1.8 * u, s * 1.2 * u, 0, 1.4 * u, body)); }
    for (let i = 0; i < 4; i++) g.add(B(0.7 * u, 0.9 * u, 0.6 * u, 0, (6.6 - i * 1.5) * u, -1.6 * u - i * 0.1 * u, light));
    g.add(B(1.2 * u, 1.2 * u, 2.4 * u, 0, 0.2 * u, -2.6 * u, body));
  } else if (kind === 'lapin') {
    g.add(B(3.6 * u, 4 * u, 3 * u, 0, 0, 0, body));
    g.add(B(2.4 * u, 2.8 * u, 0.4 * u, 0, 0.5 * u, 1.5 * u, light));
    g.add(B(3.2 * u, 3 * u, 3 * u, 0, 4 * u, 0.1 * u, body));
    for (const s of [-1, 1]) { g.add(BR(0.9 * u, 3.6 * u, 0.5 * u, s * 0.9 * u, 6.8 * u, -0.2 * u, body, 0, 0, -s * 0.15)); g.add(B(0.4 * u, 0.5 * u, 0.2 * u, s * 0.7 * u, 5.6 * u, 1.6 * u, dark)); g.add(B(1 * u, 1.6 * u, 1.2 * u, s * 2.1 * u, 1.6 * u, 0.6 * u, body)); g.add(B(1.3 * u, 1 * u, 1.8 * u, s * 1.1 * u, 0, 1.3 * u, body)); }
    g.add(B(0.6 * u, 0.4 * u, 0.3 * u, 0, 4.9 * u, 1.65 * u, U('#e9a6b5')));
    g.add(B(2 * u, 0.6 * u, 0.4 * u, 0, 3.8 * u, 1.55 * u, light));
  } else if (kind === 'paresseux') {
    g.add(B(3.4 * u, 4 * u, 2.6 * u, 0, 0, 0, body));
    g.add(B(3 * u, 2.8 * u, 2.6 * u, 0, 4 * u, 0.1 * u, body));
    g.add(B(2.4 * u, 1.8 * u, 0.3 * u, 0, 4.4 * u, 1.4 * u, light));
    for (const s of [-1, 1]) { g.add(B(0.8 * u, 0.5 * u, 0.2 * u, s * 0.6 * u, 5.4 * u, 1.55 * u, U('#3a2a1e'))); g.add(BR(0.9 * u, 4 * u, 0.9 * u, s * 2.2 * u, 0.6 * u, 0.6 * u, body, 0, 0.4, s * 0.3)); g.add(B(1 * u, 0.9 * u, 2.6 * u, s * 1.1 * u, 0, 1.4 * u, body)); }
  } else {
    g.add(B(3.6 * u, 4 * u, 3 * u, 0, 0, 0, body));
    g.add(B(2.4 * u, 2.6 * u, 0.4 * u, 0, 0.6 * u, 1.5 * u, light));
    g.add(B(3.4 * u, 3.2 * u, 3 * u, 0, 4 * u, 0, body));
    g.add(B(1.6 * u, 1 * u, 0.8 * u, 0, 4.6 * u, 1.6 * u, light));
    g.add(B(0.6 * u, 0.4 * u, 0.3 * u, 0, 5.3 * u, 2 * u, dark));
    for (const s of [-1, 1]) { g.add(B(1 * u, 1 * u, 0.6 * u, s * 1.5 * u, 7 * u, 0, body)); g.add(B(0.4 * u, 0.4 * u, 0.2 * u, s * 0.8 * u, 6 * u, 1.55 * u, dark)); g.add(B(1 * u, 1.6 * u, 1.2 * u, s * 2.2 * u, 1.6 * u, 0.5 * u, body)); g.add(B(1.3 * u, 1 * u, 1.8 * u, s * 1.1 * u, 0, 1.3 * u, body)); }
  }
  return g;
}

export const CATEGORIES = ['Assises', 'Couchage', 'Rangement', 'Bureau & tech', 'Tables', 'Lumières', 'Plantes & fleurs', 'Déco & textile', 'Peluches', 'Structure & divers'];

export const CATALOG = {
  // ================================================================ Assises
  canape_modulable: {
    label: 'Canapé modulable', icon: '▤', cat: 'Assises',
    defaults: { w: 2.1, d: 1.65, h: 0.62, color: '#8f8a87', n: 3, rows: 2, arms: true },
    params: [{ k: 'n', label: 'Modules en largeur', type: 'number', step: 1 }, { k: 'rows', label: 'Rangées', type: 'select', options: [[1, '1 (assises)'], [2, '2 (assises + poufs)']] }, { k: 'arms', label: 'Accoudoirs', type: 'checkbox' }],
    build(it) {
      const g = new THREE.Group(), m = material('velours', it.color), dk = material('velours', shade(it.color, 0.85));
      const n = Math.max(1, Math.round(it.n ?? 3)), rows = +(it.rows ?? 2), mw = it.w / n;
      const seatD = rows === 2 ? it.d * 0.58 : it.d, front = rows === 2 ? it.d - seatD : 0;
      const zSeat = -it.d / 2 + seatD / 2;
      for (let i = 0; i < n; i++) {
        const x = -it.w / 2 + mw * (i + 0.5);
        g.add(B(mw - 0.02, 0.36, seatD - 0.02, x, 0, zSeat, m));                       // seat module
        g.add(B(mw - 0.02, it.h - 0.36, 0.16, x, 0.36, -it.d / 2 + 0.08, dk));          // back
        if (rows === 2) g.add(B(mw - 0.02, 0.3, front - 0.02, x, 0, it.d / 2 - front / 2, m)); // ottoman
      }
      if (it.arms) for (const s of [-1, 1]) g.add(B(0.14, it.h - 0.12, seatD - 0.02, s * (it.w / 2 - 0.07), 0.12, zSeat, dk));
      return g;
    },
  },
  canape: {
    label: 'Canapé', icon: '🛋', cat: 'Assises', defaults: { w: 2.0, d: 0.9, h: 0.8, color: '#7d8a99' },
    build(it) {
      const g = new THREE.Group(), m = material('tissu', it.color), arm = 0.18;
      g.add(B(it.w, 0.42, it.d, 0, 0.05, 0, m));
      g.add(B(it.w, it.h - 0.05, 0.2, 0, 0.05, -it.d / 2 + 0.1, m));
      for (const s of [-1, 1]) g.add(B(arm, 0.62, it.d, s * (it.w / 2 - arm / 2), 0.05, 0, m));
      const nc = Math.max(1, Math.round((it.w - 2 * arm) / 0.7)), cw = (it.w - 2 * arm) / nc;
      for (let i = 0; i < nc; i++) g.add(B(cw - 0.03, 0.12, it.d - 0.25, -it.w / 2 + arm + cw * (i + 0.5), 0.47, 0.08, material('tissu', shade(it.color, 1.08))));
      for (const s of [-1, 1]) g.add(B(0.05, 0.05, 0.05, s * (it.w / 2 - 0.1), 0, it.d / 2 - 0.1, U('#222222')));
      return g;
    },
  },
  canape_angle: {
    label: "Canapé d'angle", icon: '⌐', cat: 'Assises', defaults: { w: 2.6, d: 1.6, h: 0.8, color: '#6f7f74', side: 'droite' },
    params: [{ k: 'side', label: 'Méridienne', type: 'select', options: [['droite', 'À droite'], ['gauche', 'À gauche']] }],
    build(it) {
      const g = new THREE.Group(), m = material('tissu', it.color), s = it.side === 'gauche' ? -1 : 1;
      g.add(B(it.w, 0.42, 0.9, 0, 0, -it.d / 2 + 0.45, m));
      g.add(B(it.w, it.h, 0.2, 0, 0, -it.d / 2 + 0.1, m));
      g.add(B(0.9, 0.42, it.d - 0.9, s * (it.w / 2 - 0.45), 0, 0.45, m));
      g.add(B(0.18, 0.62, 0.9, -s * (it.w / 2 - 0.09), 0, -it.d / 2 + 0.45, m));
      return g;
    },
  },
  fauteuil: {
    label: 'Fauteuil club', icon: '💺', cat: 'Assises', defaults: { w: 0.9, d: 0.95, h: 1.0, color: '#5a3324' },
    build(it) {
      const g = new THREE.Group(), m = material('cuir', it.color);
      g.add(B(it.w - 0.3, 0.45, it.d - 0.2, 0, 0, 0.05, m));
      g.add(B(it.w, it.h, 0.22, 0, 0, -it.d / 2 + 0.11, m));
      for (const s of [-1, 1]) g.add(B(0.15, 0.65, it.d - 0.1, s * (it.w / 2 - 0.075), 0, 0.05, m));
      return g;
    },
  },
  fauteuil_relax: {
    label: 'Fauteuil relax', icon: '💺', cat: 'Assises', defaults: { w: 0.9, d: 0.95, h: 1.05, color: '#4a2a20', open: false },
    params: [{ k: 'open', label: 'Repose-pied sorti', type: 'checkbox' }],
    build(it) {
      const g = new THREE.Group(), m = material('cuir', it.color), dk = material('cuir', shade(it.color, 0.85));
      g.add(B(it.w - 0.34, 0.47, it.d - 0.25, 0, 0, 0.05, m));
      g.add(BR(it.w - 0.3, it.h - 0.35, 0.24, 0, 0.35, -it.d / 2 + 0.16, m, 0, -0.12));
      g.add(B(it.w - 0.38, 0.2, 0.2, 0, it.h - 0.2, -it.d / 2 + 0.16, dk));
      for (const s of [-1, 1]) g.add(B(0.17, 0.68, it.d - 0.05, s * (it.w / 2 - 0.085), 0, 0.02, m));
      if (it.open) g.add(B(it.w - 0.38, 0.12, 0.45, 0, 0.3, it.d / 2 + 0.2, dk));
      return g;
    },
  },
  chaise_gaming: {
    label: 'Chaise gaming', icon: '🎮', cat: 'Assises', defaults: { w: 0.62, d: 0.62, h: 1.3, color: '#1e2126', color2: '#2f3b52' },
    build(it) {
      const g = new THREE.Group(), m = material('cuir', it.color), acc = material('cuir', it.color2), k = U('#202020');
      starBase(g, k);
      g.add(B(0.5, 0.11, 0.5, 0, 0.42, 0.02, m));
      for (const s of [-1, 1]) g.add(B(0.07, 0.1, 0.46, s * 0.26, 0.47, 0.02, acc));
      const back = new THREE.Group(); back.position.set(0, 0.5, -0.22); back.rotation.x = -0.12; g.add(back);
      back.add(B(0.42, it.h - 0.55, 0.1, 0, 0, 0, m));
      for (const s of [-1, 1]) back.add(B(0.08, it.h - 0.75, 0.13, s * 0.24, 0.05, 0.02, acc));
      for (const s of [-1, 1]) back.add(B(0.08, 0.12, 0.03, s * 0.09, it.h - 0.72, 0.05, U('#0d0d0d')));
      for (const s of [-1, 1]) { g.add(B(0.05, 0.22, 0.05, s * 0.3, 0.48, 0.02, k)); g.add(B(0.08, 0.03, 0.26, s * 0.3, 0.7, 0.03, k)); }
      return g;
    },
  },
  chaise: {
    label: 'Chaise de bureau', icon: '🪑', cat: 'Assises', defaults: { w: 0.6, d: 0.6, h: 1.2, color: '#222428' },
    build(it) {
      const g = new THREE.Group(), m = material('cuir', it.color), k = U('#333333');
      starBase(g, k);
      g.add(B(it.w * 0.85, 0.1, it.d * 0.8, 0, 0.43, 0.02, m));
      g.add(B(it.w * 0.8, it.h - 0.55, 0.1, 0, 0.53, -it.d * 0.38, m));
      return g;
    },
  },
  chaise_ergo: {
    label: 'Fauteuil ergonomique', icon: '🪑', cat: 'Assises', defaults: { w: 0.66, d: 0.64, h: 1.3, color: '#16181c', color2: '#2a2d33' },
    build(it) {
      const g = new THREE.Group(), m = material('tissu', it.color), mesh = material('lambris', it.color2), k = U('#1a1a1a');
      starBase(g, k);
      g.add(B(0.52, 0.09, 0.5, 0, 0.44, 0.03, m));
      g.add(BR(0.46, 0.62, 0.05, 0, 0.6, -0.24, mesh, 0, -0.1));
      g.add(B(0.5, 0.04, 0.06, 0, 0.6, -0.25, k)); g.add(B(0.5, 0.04, 0.06, 0, 1.2, -0.28, k));
      g.add(BR(0.32, 0.14, 0.08, 0, it.h - 0.15, -0.3, m, 0, -0.2));
      for (const s of [-1, 1]) { g.add(B(0.04, 0.24, 0.04, s * 0.29, 0.5, 0.0, k)); g.add(B(0.07, 0.03, 0.24, s * 0.29, 0.74, 0.02, k)); }
      return g;
    },
  },
  chaise_bois: {
    label: 'Chaise', icon: '🪑', cat: 'Assises', defaults: { w: 0.45, d: 0.48, h: 0.9, color: '#b07a4a' },
    build(it) {
      const g = new THREE.Group(), m = material('bois', it.color);
      legs4(g, it.w, it.d, 0.44, 0.04, m, 0.01);
      g.add(B(it.w, 0.035, it.d, 0, 0.44, 0, m));
      for (const s of [-1, 1]) g.add(B(0.04, it.h - 0.44, 0.04, s * (it.w / 2 - 0.03), 0.47, -it.d / 2 + 0.03, m));
      for (const y of [0.65, 0.8]) g.add(B(it.w, 0.06, 0.025, 0, y, -it.d / 2 + 0.03, m));
      return g;
    },
  },
  tabouret: {
    label: 'Tabouret', icon: '⊤', cat: 'Assises', defaults: { w: 0.35, d: 0.35, h: 0.65, color: '#c49a68', color2: '#1d1d1f' },
    build(it) {
      const g = new THREE.Group();
      legs4(g, it.w * 0.9, it.d * 0.9, it.h - 0.03, 0.025, U(it.color2), 0.01);
      g.add(C(it.w / 2, 0.03, 0, it.h - 0.03, 0, material('bois', it.color), 12));
      g.add(B(it.w * 0.8, 0.02, 0.02, 0, it.h * 0.35, 0, U(it.color2)));
      return g;
    },
  },
  marchepied: {
    label: 'Marchepied', icon: '⊿', cat: 'Assises', defaults: { w: 0.42, d: 0.45, h: 0.5, color: '#e9dcc5', color2: '#1d1d1f' },
    build(it) {
      const g = new THREE.Group(), f = U(it.color2), wd = material('bois', it.color);
      for (const s of [-1, 1]) { g.add(BR(0.025, it.h + 0.05, 0.025, s * (it.w / 2 - 0.02), 0, -0.05, f, 0, 0.25)); g.add(BR(0.025, it.h + 0.03, 0.025, s * (it.w / 2 - 0.02), 0, 0.05, f, 0, -0.25)); }
      g.add(B(it.w - 0.05, 0.025, 0.24, 0, it.h - 0.025, -0.05, wd));
      g.add(B(it.w - 0.05, 0.025, 0.2, 0, it.h * 0.5, it.d / 2 - 0.12, wd));
      return g;
    },
  },
  pouf: {
    label: 'Pouf', icon: '●', cat: 'Assises', defaults: { w: 0.5, d: 0.5, h: 0.3, color: '#b88a55' },
    build(it) { const g = new THREE.Group(); const c = C(0.5, it.h, 0, 0, 0, material('tissu', it.color), 10); c.scale.set(it.w, 1, it.d); g.add(c); return g; },
  },
  pouf_osier: {
    label: 'Pouf en osier', icon: '◉', cat: 'Assises', defaults: { w: 0.5, d: 0.5, h: 0.22, color: '#b88a55' },
    build(it) {
      const g = new THREE.Group(), m = material('osier', it.color);
      const c = C(0.5, it.h, 0, 0, 0, m, 12, 0.46); c.scale.set(it.w, 1, it.d); g.add(c);
      const t = C(0.4, 0.02, 0, it.h, 0, material('osier', shade(it.color, 0.9)), 12); t.scale.set(it.w, 1, it.d); g.add(t);
      return g;
    },
  },
  pouf_poire: {
    label: 'Pouf poire', icon: '🫘', cat: 'Assises', defaults: { w: 0.8, d: 0.8, h: 0.7, color: '#c25b3a' },
    build(it) {
      const g = new THREE.Group(), m = material('velours', it.color);
      const steps = [[1, 0.25], [0.95, 0.2], [0.8, 0.2], [0.55, 0.2]];
      let y = 0;
      for (const [k, hk] of steps) { const h = it.h * hk; g.add(B(it.w * k, h, it.d * k, 0, y, -0.05 * (1 - k) * it.d, m)); y += h; }
      g.add(B(it.w * 0.7, it.h * 0.08, it.d * 0.35, 0, it.h * 0.42, it.d * 0.15, material('velours', shade(it.color, 0.85))));
      return g;
    },
  },
  banc: {
    label: 'Banc', icon: '═', cat: 'Assises', defaults: { w: 1.2, d: 0.38, h: 0.45, color: '#9a6a44' },
    build(it) { const g = new THREE.Group(), m = material('bois', it.color); g.add(B(it.w, 0.05, it.d, 0, it.h - 0.05, 0, m)); for (const s of [-1, 1]) g.add(B(0.05, it.h - 0.05, it.d - 0.04, s * (it.w / 2 - 0.08), 0, 0, m)); return g; },
  },

  // ================================================================ Couchage
  lit: {
    label: 'Lit', icon: '🛏', cat: 'Couchage', defaults: { w: 1.6, d: 2.0, h: 0.5, color: '#dfe6ee', color2: '#8a6a4a' },
    build(it) {
      const g = new THREE.Group(), wood = material('bois', it.color2), sheet = material('tissu', it.color);
      g.add(B(it.w, 0.25, it.d, 0, 0.05, 0, wood));
      g.add(B(it.w + 0.04, 0.9, 0.06, 0, 0, -it.d / 2 + 0.03, wood));
      g.add(B(it.w - 0.06, it.h - 0.3, it.d - 0.1, 0, 0.3, 0.02, sheet));
      g.add(B(it.w - 0.04, 0.06, it.d * 0.55, 0, it.h - 0.02, it.d * 0.2, material('tissu', shade(it.color, 0.85))));
      for (const s of it.w > 1.2 ? [-1, 1] : [0]) g.add(B(Math.min(0.6, it.w / 2 - 0.1), 0.12, 0.35, s * it.w / 4, it.h, -it.d / 2 + 0.3, material('tissu', '#ffffff')));
      return g;
    },
  },
  matelas_sol: {
    label: 'Matelas au sol', icon: '▭', cat: 'Couchage', defaults: { w: 1.4, d: 1.9, h: 0.2, color: '#e8e2d6' },
    build(it) { const g = new THREE.Group(); g.add(B(it.w, it.h, it.d, 0, 0, 0, material('tissu', it.color))); g.add(B(0.5, 0.1, 0.3, -it.w / 4, it.h, -it.d / 2 + 0.25, U('#ffffff'))); return g; },
  },
  table_chevet: {
    label: 'Table de chevet', icon: '▫', cat: 'Couchage', defaults: { w: 0.45, d: 0.38, h: 0.5, color: '#c49a68' },
    build(it) { const g = new THREE.Group(), m = material('bois', it.color); g.add(B(it.w, it.h - 0.08, it.d, 0, 0.08, 0, m)); legs4(g, it.w, it.d, 0.08, 0.03, m, 0.01); drawers(g, it.w, 0.16, it.d, 1, it.h - 0.2, material('bois', shade(it.color, 0.9)), U('#222')); return g; },
  },

  // ================================================================ Rangement
  secretaire: {
    label: 'Secrétaire', icon: '🗄', cat: 'Rangement', defaults: { w: 0.72, d: 0.45, h: 1.2, color: '#a8642c' },
    build(it) {
      const g = new THREE.Group(), m = material('bois', it.color), dk = material('bois', shade(it.color, 0.82)), knob = U('#efe8da');
      const low = it.h * 0.6;
      g.add(B(it.w, low - 0.06, it.d, 0, 0.06, 0, m));
      g.add(B(it.w, it.h - low, it.d * 0.7, 0, low, -it.d * 0.15, m));
      const fl = Math.hypot(it.h - low, it.d * 0.3), th = Math.atan2(it.d * 0.3, it.h - low);
      g.add(BR(it.w - 0.02, fl, 0.03, 0, low + (it.h - low) / 2 - fl / 2, it.d * 0.35, dk, 0, -th));
      for (const s of [-1, 1]) { g.add(B(it.w / 2 - 0.05, low - 0.16, 0.02, s * it.w / 4, 0.1, it.d / 2 + 0.005, dk)); g.add(B(0.035, 0.035, 0.03, s * 0.05, low * 0.55, it.d / 2 + 0.02, knob)); }
      g.add(B(0.035, 0.035, 0.03, 0, low + (it.h - low) * 0.6, it.d * 0.22, knob));
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) g.add(C(0.035, 0.06, sx * (it.w / 2 - 0.06), 0, sz * (it.d / 2 - 0.06), m, 6));
      return g;
    },
  },
  commode: {
    label: 'Commode', icon: '▦', cat: 'Rangement', defaults: { w: 0.8, d: 0.45, h: 0.8, color: '#a8642c' },
    build(it) {
      const g = new THREE.Group(), m = material('bois', it.color);
      g.add(B(it.w, it.h, it.d, 0, 0, 0, m));
      drawers(g, it.w, it.h - 0.06, it.d, Math.max(1, Math.round(it.h / 0.25)), 0.04, material('bois', shade(it.color, 0.85)), U('#efe8da'));
      return g;
    },
  },
  caisson_tiroirs: {
    label: 'Caisson à tiroirs', icon: '▥', cat: 'Rangement', defaults: { w: 0.36, d: 0.58, h: 0.7, color: '#f3f3f1', n: 5 },
    params: [{ k: 'n', label: 'Tiroirs', type: 'number', step: 1 }],
    build(it) {
      const g = new THREE.Group(), m = material('bois', it.color);
      g.add(B(it.w, it.h, it.d, 0, 0, 0, m));
      const n = Math.max(1, Math.round(it.n ?? 5)), dh = (it.h - 0.04) / n;
      for (let i = 0; i < n; i++) { g.add(B(it.w - 0.03, dh - 0.012, 0.012, 0, 0.02 + i * dh, it.d / 2 + 0.004, m)); g.add(B(it.w * 0.4, 0.015, 0.012, 0, 0.02 + i * dh + dh - 0.03, it.d / 2 + 0.008, U('#9a9a9a'))); }
      return g;
    },
  },
  caisson_roulettes: {
    label: 'Caisson à roulettes', icon: '▤', cat: 'Rangement', defaults: { w: 0.42, d: 0.5, h: 0.6, color: '#f3f3f1' },
    build(it) {
      const g = new THREE.Group(), m = material('bois', it.color), h = it.h - 0.06;
      g.add(B(it.w, h, it.d, 0, 0.06, 0, m));
      for (const [y0, hh] of [[0.06, h * 0.5], [0.06 + h * 0.5, h * 0.25], [0.06 + h * 0.75, h * 0.25]]) {
        g.add(B(it.w - 0.03, hh - 0.012, 0.012, 0, y0 + 0.006, it.d / 2 + 0.004, m));
        g.add(B(0.08, 0.025, 0.025, 0, y0 + hh * 0.7, it.d / 2 + 0.015, U('#e2d2b0')));
      }
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) g.add(B(0.04, 0.05, 0.04, sx * (it.w / 2 - 0.04), 0, sz * (it.d / 2 - 0.04), U('#333333')));
      return g;
    },
  },
  meuble_porte: {
    label: 'Meuble à porte', icon: '▯', cat: 'Rangement', defaults: { w: 0.6, d: 0.58, h: 0.72, color: '#f3f3f1' },
    build(it) {
      const g = new THREE.Group(), m = material('bois', it.color);
      g.add(B(it.w, it.h, it.d, 0, 0, 0, m));
      g.add(B(it.w - 0.03, it.h - 0.03, 0.012, 0, 0.015, it.d / 2 + 0.004, material('bois', shade(it.color, 0.96))));
      g.add(B(0.02, 0.12, 0.02, -it.w / 2 + 0.06, it.h * 0.6, it.d / 2 + 0.015, U('#9a9a9a')));
      return g;
    },
  },
  armoire: {
    label: 'Armoire', icon: '▯', cat: 'Rangement', defaults: { w: 1.0, d: 0.6, h: 2.0, color: '#efeae0' },
    build(it) {
      const g = new THREE.Group(), m = material('bois', it.color), dark = material('bois', shade(it.color, 0.88));
      g.add(B(it.w, it.h, it.d, 0, 0, 0, m));
      for (const s of [-1, 1]) { g.add(B(it.w / 2 - 0.04, it.h - 0.1, 0.02, s * it.w / 4, 0.05, it.d / 2 + 0.005, dark)); g.add(B(0.02, 0.15, 0.03, s * 0.05, it.h / 2, it.d / 2 + 0.02, U('#888888'))); }
      return g;
    },
  },
  etagere: {
    label: 'Étagère métal', icon: '▥', cat: 'Rangement', defaults: { w: 0.8, d: 0.33, h: 1.4, color: '#c49a68', color2: '#1d1d1f' },
    build(it) {
      const g = new THREE.Group(), wood = material('bois', it.color), frame = material('metal', it.color2);
      const rand = rng(it.id ?? 'x');
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) g.add(B(0.025, it.h, 0.025, sx * (it.w / 2 - 0.012), 0, sz * (it.d / 2 - 0.012), frame));
      const n = Math.max(1, Math.round(it.h / 0.33)), step = (it.h - 0.05) / n;
      for (let i = 0; i <= n; i++) g.add(B(it.w, 0.02, it.d, 0, 0.03 + i * step, 0, wood));
      for (let i = 0; i < n; i++) books(g, -it.w / 2 + 0.03, it.w / 2 - 0.03, 0.05 + i * step, 0, it.d * 0.7, step * 0.8, rand);
      return g;
    },
  },
  etagere_cases: {
    label: 'Étagère à cases', icon: '▦', cat: 'Rangement', defaults: { w: 0.78, d: 0.33, h: 0.98, color: '#c49a68', color2: '#1d1d1f', cols: 3, rowsN: 3, boxes: true },
    params: [{ k: 'cols', label: 'Colonnes', type: 'number', step: 1 }, { k: 'rowsN', label: 'Lignes', type: 'number', step: 1 }, { k: 'boxes', label: 'Boîtes de rangement', type: 'checkbox' }],
    build(it) {
      const g = new THREE.Group(), wood = material('bois', it.color), frame = material('metal', it.color2), kraft = material('bois', '#e8dcc4');
      const cols = Math.max(1, Math.round(it.cols ?? 3)), rows = Math.max(1, Math.round(it.rowsN ?? 3));
      const cw = it.w / cols, ch = it.h / rows, rand = rng(it.id ?? 'c');
      for (let i = 0; i <= rows; i++) g.add(B(it.w, 0.02, it.d, 0, Math.min(it.h - 0.02, i * ch), 0, wood));
      for (let j = 0; j <= cols; j++) g.add(B(0.02, it.h, it.d, -it.w / 2 + Math.min(it.w - 0.01, Math.max(0.01, j * cw)), 0, 0, wood));
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) g.add(B(0.02, it.h + 0.02, 0.02, sx * (it.w / 2 + 0.01), 0, sz * (it.d / 2 - 0.01), frame));
      for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
        const x = -it.w / 2 + cw * (c + 0.5), y = r * ch + 0.02, v = rand();
        if (it.boxes && r === 0) g.add(B(cw - 0.04, ch - 0.05, it.d - 0.04, x, y, 0.01, kraft));
        else if (v < 0.55) books(g, x - cw / 2 + 0.03, x + cw / 2 - 0.03, y, 0, it.d * 0.7, ch * 0.75, rand);
        else if (v < 0.75) g.add(B(cw * 0.5, 0.05, it.d * 0.5, x, y, 0, U(BOOKS[(rand() * 8) | 0])));
      }
      return g;
    },
  },
  etagere_echelle: {
    label: 'Étagère haute fine', icon: '⫼', cat: 'Rangement', defaults: { w: 0.6, d: 0.3, h: 1.6, color: '#8a6a4a', color2: '#1d1d1f' },
    build(it) {
      const g = new THREE.Group(), f = material('metal', it.color2), wd = material('bois', it.color), rand = rng(it.id ?? 'e');
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) g.add(B(0.02, it.h, 0.02, sx * (it.w / 2 - 0.01), 0, sz * (it.d / 2 - 0.01), f));
      const n = 4;
      for (let i = 0; i < n; i++) { const y = 0.1 + (i * (it.h - 0.12)) / (n - 1); g.add(B(it.w, 0.025, it.d, 0, y, 0, wd)); if (i < n - 1 && rand() < 0.6) books(g, -it.w / 2 + 0.03, it.w / 4, y + 0.025, 0, it.d * 0.7, 0.25, rand); }
      return g;
    },
  },
  etagere_bambou: {
    label: 'Étagère bambou', icon: '☰', cat: 'Rangement', defaults: { w: 0.42, d: 0.3, h: 0.95, color: '#d6b47c' },
    build(it) {
      const g = new THREE.Group(), m = material('bois', it.color);
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) g.add(B(0.025, it.h, 0.025, sx * (it.w / 2 - 0.012), 0, sz * (it.d / 2 - 0.012), m));
      for (let i = 0; i < 3; i++) for (let k = 0; k < 5; k++) g.add(B(it.w, 0.015, it.d / 5 - 0.01, 0, 0.08 + i * (it.h - 0.12) / 2, -it.d / 2 + (it.d / 5) * (k + 0.5), m));
      return g;
    },
  },
  meuble_bas_ouvert: {
    label: 'Meuble bas ouvert', icon: '▭', cat: 'Rangement', defaults: { w: 1.0, d: 0.38, h: 0.85, color: '#c8894a', color2: '#9aa0a6' },
    build(it) {
      const g = new THREE.Group(), m = material('bois', it.color), bin = material('tissu', it.color2), rand = rng(it.id ?? 'm');
      g.add(B(it.w + 0.02, 0.04, it.d + 0.02, 0, it.h - 0.04, 0, m));
      for (const s of [-1, 0, 1]) g.add(B(0.025, it.h - 0.04, it.d, s * (it.w / 2 - 0.0125), 0, 0, m));
      g.add(B(it.w, 0.025, it.d, 0, 0.02, 0, m)); g.add(B(it.w, 0.025, it.d, 0, it.h / 2, 0, m));
      g.add(B(it.w / 2 - 0.05, it.h / 2 - 0.06, it.d - 0.05, -it.w / 4, 0.045, 0, bin));
      books(g, 0.03, it.w / 2 - 0.03, it.h / 2 + 0.025, 0, it.d * 0.7, it.h / 2 - 0.1, rand);
      return g;
    },
  },
  bacs: {
    label: 'Meuble à bacs', icon: '▩', cat: 'Rangement', defaults: { w: 0.92, d: 0.44, h: 0.9, color: '#f1f1ef', stepped: true },
    params: [{ k: 'stepped', label: 'En escalier', type: 'checkbox' }],
    build(it) {
      const g = new THREE.Group(), m = material('bois', it.color);
      const cols = ['#3fa34d', '#f2d03b', '#e8eef0'];
      const nc = Math.max(1, Math.round(it.w / 0.45)), cw = it.w / nc;
      for (let c = 0; c < nc; c++) {
        const hc = it.stepped ? it.h * (1 - (c / nc) * 0.66) : it.h;
        const rows = Math.max(1, Math.round(hc / 0.28)), rh = hc / rows, x = -it.w / 2 + cw * (c + 0.5);
        g.add(B(cw, hc, it.d, x, 0, 0, m));
        for (let r = 0; r < rows; r++) g.add(B(cw - 0.06, rh - 0.07, 0.03, x, 0.04 + rh * r, it.d / 2, U(cols[(r + c) % 3])));
      }
      return g;
    },
  },
  panier_osier: {
    label: 'Panier en osier', icon: '🧺', cat: 'Rangement', defaults: { w: 0.36, d: 0.36, h: 0.45, color: '#b88a55' },
    build(it) { const g = new THREE.Group(); const c = C(0.5, it.h, 0, 0, 0, material('osier', it.color), 12, 0.46); c.scale.set(it.w, 1, it.d); g.add(c); const t = C(0.44, 0.01, 0, it.h - 0.005, 0, U(shade(it.color, 0.45)), 12); t.scale.set(it.w, 1, it.d); g.add(t); return g; },
  },
  boite_rotin: {
    label: 'Boîte en rotin', icon: '◍', cat: 'Rangement', defaults: { w: 0.22, d: 0.22, h: 0.1, elev: 0.55, color: '#b07a3f' },
    build(it) { const g = new THREE.Group(); const c = C(0.5, it.h, 0, 0, 0, material('osier', it.color), 12); c.scale.set(it.w, 1, it.d); g.add(c); return g; },
  },
  valise: {
    label: 'Valise vintage', icon: '💼', cat: 'Rangement', defaults: { w: 0.6, d: 0.22, h: 0.42, color: '#6a3a26' },
    build(it) {
      const g = new THREE.Group(), m = material('cuir', it.color), dk = U(shade(it.color, 0.6));
      g.add(B(it.w, it.h, it.d, 0, 0, 0, m));
      for (const s of [-1, 1]) g.add(B(0.04, it.h + 0.005, it.d + 0.01, s * it.w * 0.3, 0, 0, dk));
      g.add(B(0.14, 0.04, 0.03, 0, it.h, 0, dk));
      return g;
    },
  },
  coffre: {
    label: 'Coffre / malle', icon: '🧳', cat: 'Rangement', defaults: { w: 0.9, d: 0.45, h: 0.48, color: '#8a5a34' },
    build(it) { const g = new THREE.Group(), m = material('bois', it.color), k = U('#2a2a2a'); g.add(B(it.w, it.h - 0.08, it.d, 0, 0, 0, m)); g.add(B(it.w + 0.02, 0.08, it.d + 0.02, 0, it.h - 0.08, 0, material('bois', shade(it.color, 0.85)))); for (const s of [-1, 1]) g.add(B(0.04, it.h + 0.005, it.d + 0.03, s * it.w * 0.35, 0, 0, k)); return g; },
  },
  meuble_tv: {
    label: 'Meuble TV', icon: '▭', cat: 'Rangement', defaults: { w: 1.6, d: 0.4, h: 0.45, color: '#3b3b40' },
    build(it) { const g = new THREE.Group(), m = material('bois', it.color); g.add(B(it.w, it.h - 0.08, it.d, 0, 0.08, 0, m)); legs4(g, it.w, it.d, 0.08, 0.03, U('#151515')); for (const s of [-1, 1]) g.add(B(it.w / 2 - 0.04, it.h - 0.14, 0.01, s * it.w / 4, 0.11, it.d / 2 + 0.003, material('bois', shade(it.color, 1.15)))); return g; },
  },

  // ================================================================ Bureau & tech
  bureau: {
    label: 'Bureau', icon: '▭', cat: 'Bureau & tech', defaults: { w: 1.4, d: 0.7, h: 0.74, color: '#c49a68', color2: '#f1f1ef' },
    build(it) {
      const g = new THREE.Group(), top = material('bois', it.color), leg = U(it.color2);
      g.add(B(it.w, 0.03, it.d, 0, it.h - 0.03, 0, top));
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) g.add(C(0.025, it.h - 0.03, sx * (it.w / 2 - 0.05), 0, sz * (it.d / 2 - 0.05), leg, 6));
      return g;
    },
  },
  bureau_angle: {
    label: "Bureau d'angle", icon: '⌐', cat: 'Bureau & tech', defaults: { w: 1.6, d: 1.2, h: 0.74, color: '#c8894a', color2: '#1d1d1f', side: 'droite' },
    params: [{ k: 'side', label: 'Retour', type: 'select', options: [['droite', 'À droite'], ['gauche', 'À gauche']] }],
    build(it) {
      const g = new THREE.Group(), top = material('bois', it.color), leg = U(it.color2), s = it.side === 'gauche' ? -1 : 1;
      g.add(B(it.w, 0.03, 0.7, 0, it.h - 0.03, -it.d / 2 + 0.35, top));
      g.add(B(0.6, 0.03, it.d - 0.7, s * (it.w / 2 - 0.3), it.h - 0.03, 0.35, top));
      for (const [x, z] of [[-it.w / 2 + 0.05, -it.d / 2 + 0.05], [it.w / 2 - 0.05, -it.d / 2 + 0.05], [s * (it.w / 2 - 0.05), it.d / 2 - 0.05], [s * (it.w / 2 - 0.55), it.d / 2 - 0.05], [-s * (it.w / 2 - 0.05), -it.d / 2 + 0.65]]) g.add(B(0.05, it.h - 0.03, 0.05, x, 0, z, leg));
      return g;
    },
  },
  ecran: {
    label: 'Écran', icon: '🖥', cat: 'Bureau & tech', defaults: { w: 0.6, d: 0.15, h: 0.45, elev: 0.74, color: '#1d1d1f', color2: '#e59a6a' },
    build(it) {
      const g = new THREE.Group(), m = U(it.color);
      g.add(B(0.2, 0.02, 0.15, 0, 0, 0, m));
      g.add(B(0.04, it.h * 0.35, 0.03, 0, 0, -0.02, m));
      g.add(B(it.w, it.h * 0.65, 0.03, 0, it.h * 0.35, 0, m));
      g.add(B(it.w - 0.04, it.h * 0.65 - 0.04, 0.005, 0, it.h * 0.35 + 0.02, 0.017, new THREE.MeshBasicMaterial({ color: it.color2 })));
      return g;
    },
  },
  ordinateur_portable: {
    label: 'Ordinateur portable', icon: '💻', cat: 'Bureau & tech', defaults: { w: 0.34, d: 0.24, h: 0.22, elev: 0.74, color: '#b8bcc2', color2: '#5a7fb8' },
    build(it) { const g = new THREE.Group(), m = material('metal', it.color); g.add(B(it.w, 0.018, it.d, 0, 0, 0.02, m)); g.add(BR(it.w, it.d, 0.012, 0, 0.0, -it.d / 2 + 0.03, m, 0, -0.25)); g.add(BR(it.w - 0.03, it.d - 0.04, 0.004, 0, 0.02, -it.d / 2 + 0.04, new THREE.MeshBasicMaterial({ color: it.color2 }), 0, -0.25)); return g; },
  },
  clavier_souris: {
    label: 'Clavier + souris', icon: '⌨', cat: 'Bureau & tech', defaults: { w: 0.75, d: 0.25, h: 0.03, elev: 0.74, color: '#1a1a1a', color2: '#2fd38a' },
    build(it) {
      const g = new THREE.Group(), m = U(it.color);
      g.add(B(0.44, 0.025, 0.14, -it.w / 2 + 0.22, 0, 0, m));
      for (let r = 0; r < 4; r++) for (let c = 0; c < 14; c++) g.add(B(0.022, 0.008, 0.022, -it.w / 2 + 0.03 + c * 0.029, 0.025, -0.045 + r * 0.03, U('#2c2c2c')));
      g.add(B(0.3, 0.004, it.d, it.w / 2 - 0.15, 0, 0, U('#111111')));
      g.add(B(0.06, 0.035, 0.1, it.w / 2 - 0.15, 0.004, 0, glow(it.color2, 0.8)));
      return g;
    },
  },
  pc_tour: {
    label: 'PC tour', icon: '🖳', cat: 'Bureau & tech', defaults: { w: 0.22, d: 0.45, h: 0.48, color: '#141416', color2: '#7a5cff' },
    build(it) { const g = new THREE.Group(); g.add(B(it.w, it.h, it.d, 0, 0, 0, U(it.color))); g.add(B(0.005, it.h - 0.08, it.d - 0.08, it.w / 2 + 0.002, 0.04, 0, glow(it.color2, 0.9))); g.add(B(it.w - 0.04, 0.02, 0.005, 0, it.h - 0.08, it.d / 2 + 0.002, glow(it.color2, 1))); return g; },
  },
  imprimante: {
    label: 'Imprimante', icon: '🖨', cat: 'Bureau & tech', defaults: { w: 0.42, d: 0.34, h: 0.18, elev: 0.74, color: '#1d1d1f' },
    build(it) { const g = new THREE.Group(), m = U(it.color); g.add(B(it.w, it.h, it.d, 0, 0, 0, m)); g.add(B(it.w * 0.6, 0.01, 0.12, 0, it.h * 0.35, it.d / 2 + 0.05, U('#2a2a2a'))); g.add(B(it.w * 0.55, 0.02, 0.2, 0, it.h, -it.d / 2 + 0.1, U('#ffffff'))); g.add(B(0.06, 0.02, 0.005, it.w / 2 - 0.06, it.h * 0.7, it.d / 2 + 0.002, glow('#4ab3ff', 0.5))); return g; },
  },
  trieur: {
    label: 'Trieur à courrier', icon: '☰', cat: 'Bureau & tech', defaults: { w: 0.3, d: 0.36, h: 0.2, elev: 0.74, color: '#202020' },
    build(it) { const g = new THREE.Group(), m = material('metal', it.color); for (let i = 0; i < 3; i++) { g.add(B(it.w, 0.012, it.d, 0, i * (it.h / 3), 0, m)); g.add(B(it.w, it.h / 3 - 0.02, 0.01, 0, i * (it.h / 3), it.d / 2 - 0.005, m)); g.add(B(it.w * 0.9, 0.02, it.d * 0.85, 0, i * (it.h / 3) + 0.012, 0, U('#f6f3ea'))); } return g; },
  },
  classeurs: {
    label: 'Classeurs', icon: '📚', cat: 'Bureau & tech', defaults: { w: 0.4, d: 0.28, h: 0.32, elev: 0.74, color: '#2e86c1' },
    build(it) { const g = new THREE.Group(), rand = rng(it.id ?? 'k'); const cols = [it.color, '#27ae60', '#e74c3c', '#f4d03f', '#ecf0f1']; let x = -it.w / 2; while (x < it.w / 2 - 0.04) { const w = 0.05 + rand() * 0.03; g.add(B(w - 0.004, it.h, it.d, x + w / 2, 0, 0, U(cols[(rand() * cols.length) | 0]))); x += w; } return g; },
  },
  pile_livres: {
    label: 'Pile de livres', icon: '📕', cat: 'Bureau & tech', defaults: { w: 0.24, d: 0.17, h: 0.2, elev: 0.74, color: '#c0392b' },
    build(it) { const g = new THREE.Group(), rand = rng(it.id ?? 'l'); let y = 0; while (y < it.h - 0.02) { const t = 0.025 + rand() * 0.03; g.add(BR(it.w * (0.85 + rand() * 0.15), t, it.d * (0.85 + rand() * 0.15), 0, y, 0, U(BOOKS[(rand() * 8) | 0]), (rand() - 0.5) * 0.3)); y += t; } return g; },
  },
  enceinte: {
    label: 'Enceinte', icon: '🔊', cat: 'Bureau & tech', defaults: { w: 0.08, d: 0.08, h: 0.2, elev: 0.74, color: '#2b2f2c' },
    build(it) { const g = new THREE.Group(); g.add(C(it.w / 2, it.h, 0, 0, 0, material('tissu', it.color), 10)); g.add(B(0.02, 0.01, 0.005, 0, it.h * 0.8, it.w / 2, glow('#ffffff', 0.4))); return g; },
  },
  casque: {
    label: 'Casque audio', icon: '🎧', cat: 'Bureau & tech', defaults: { w: 0.2, d: 0.08, h: 0.2, elev: 0.9, color: '#1a1a1a' },
    build(it) { const g = new THREE.Group(), m = U(it.color); for (let i = 0; i <= 8; i++) { const a = (i / 8) * Math.PI; g.add(B(0.03, 0.03, 0.04, Math.cos(a) * it.w * 0.42, it.h * 0.35 + Math.sin(a) * it.h * 0.55, 0, m)); } for (const s of [-1, 1]) g.add(B(0.05, 0.09, 0.08, s * it.w * 0.42, 0.02, 0, m)); return g; },
  },
  poubelle: {
    label: 'Corbeille', icon: '🗑', cat: 'Bureau & tech', defaults: { w: 0.26, d: 0.26, h: 0.3, color: '#c9c9c9' },
    build(it) { const g = new THREE.Group(); const c = new THREE.Mesh(new THREE.CylinderGeometry(it.w / 2, it.w * 0.42, it.h, 10, 1, true), material('lambris', it.color, { double: true })); c.position.y = it.h / 2; worldUV(c.geometry); c.castShadow = true; g.add(c); g.add(C(it.w * 0.42, 0.01, 0, 0, 0, U(it.color), 10)); return g; },
  },

  // ================================================================ Tables
  table: {
    label: 'Table', icon: '┳', cat: 'Tables', defaults: { w: 1.2, d: 0.8, h: 0.75, color: '#b07a4a' },
    build(it) { const g = new THREE.Group(), m = material('bois', it.color); g.add(B(it.w, 0.04, it.d, 0, it.h - 0.04, 0, m)); legs4(g, it.w, it.d, it.h - 0.04, 0.06, m); return g; },
  },
  table_ronde: {
    label: 'Table ronde', icon: '◯', cat: 'Tables', defaults: { w: 0.9, d: 0.9, h: 0.75, color: '#f0ebe2' },
    build(it) { const g = new THREE.Group(), m = material('bois', it.color); const t = C(0.5, 0.04, 0, it.h - 0.04, 0, m, 14); t.scale.set(it.w, 1, it.d); g.add(t); g.add(C(0.05, it.h - 0.04, 0, 0, 0, m, 8)); g.add(C(0.25, 0.03, 0, 0, 0, m, 10)); return g; },
  },
  table_basse: {
    label: 'Table basse', icon: '▭', cat: 'Tables', defaults: { w: 1.0, d: 0.55, h: 0.4, color: '#9a6a44' },
    build(it) { const g = new THREE.Group(), m = material('bois', it.color); g.add(B(it.w, 0.05, it.d, 0, it.h - 0.05, 0, m)); g.add(B(it.w - 0.1, 0.02, it.d - 0.1, 0, 0.1, 0, m)); legs4(g, it.w, it.d, it.h - 0.05, 0.05, m); return g; },
  },
  table_appoint_panier: {
    label: "Table d'appoint panier", icon: '⊚', cat: 'Tables', defaults: { w: 0.4, d: 0.4, h: 0.5, color: '#1d1d1f', color2: '#a8794a' },
    build(it) {
      const g = new THREE.Group(), f = U(it.color);
      for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2; g.add(BR(0.012, it.h - 0.04, 0.012, Math.cos(a) * it.w * 0.45, 0, Math.sin(a) * it.d * 0.45, f, 0, Math.sin(a) * 0.15, -Math.cos(a) * 0.15)); }
      for (const y of [0.02, it.h * 0.5]) { const r = new THREE.Mesh(new THREE.TorusGeometry(it.w * 0.45, 0.008, 4, 16), f); r.rotation.x = Math.PI / 2; r.position.y = y; g.add(r); }
      const t = C(0.5, 0.04, 0, it.h - 0.04, 0, material('bois', it.color2), 14); t.scale.set(it.w, 1, it.d); g.add(t);
      return g;
    },
  },

  // ================================================================ Lumières
  suspension: {
    label: 'Suspension', icon: '💡', cat: 'Lumières', defaults: { w: 0.36, d: 0.36, h: 0.32, elev: 1.85, color: '#c9914c', shape: 'cone', style: 'osier' },
    params: [{ k: 'shape', label: 'Forme', type: 'select', options: [['cone', 'Cône (osier)'], ['cylindre', 'Cylindre'], ['globe', 'Globe'], ['cloche', 'Cloche']] }],
    build(it, ctx) {
      const g = new THREE.Group();
      const top = ctx.ceilingAt(it.x, it.y) - it.elev;
      g.add(B(0.01, Math.max(0.01, top - it.h), 0.01, 0, it.h, 0, U('#222222')));
      g.add(C(0.05, 0.03, 0, Math.max(it.h, top - 0.03), 0, U('#222222')));
      const sm = material(it.shape === 'globe' ? 'uni' : 'osier', it.color, { double: true, extra: { emissive: new THREE.Color(it.color), emissiveIntensity: 0.35 } });
      let geo;
      if (it.shape === 'cylindre') geo = new THREE.CylinderGeometry(it.w / 2, it.w / 2, it.h, 10, 1, true);
      else if (it.shape === 'globe') geo = new THREE.SphereGeometry(it.w / 2, 8, 6);
      else if (it.shape === 'cloche') geo = new THREE.CylinderGeometry(it.w * 0.12, it.w / 2, it.h, 10, 1, true);
      else geo = new THREE.CylinderGeometry(it.w * 0.28, it.w / 2, it.h, 10, 1, true);
      const s = new THREE.Mesh(geo, sm); s.position.y = it.h / 2; worldUV(s.geometry); g.add(s);
      const light = new THREE.PointLight('#ffd9a0', 1.6, 6, 1.5); light.position.y = it.h * 0.4; g.add(light);
      return g;
    },
  },
  lampe_cylindre: {
    label: 'Lampe cylindre', icon: '▮', cat: 'Lumières', defaults: { w: 0.12, d: 0.12, h: 0.32, elev: 0.74, color: '#f3e6cf', color2: '#2a2a2a' },
    build(it) { const g = new THREE.Group(); g.add(C(it.w * 0.55, 0.03, 0, 0, 0, U(it.color2), 10)); g.add(C(it.w / 2, it.h - 0.03, 0, 0.03, 0, glow(it.color, 0.7), 10)); const l = new THREE.PointLight('#ffe2b0', 0.6, 2.5, 1.5); l.position.y = it.h * 0.6; g.add(l); return g; },
  },
  lampe: {
    label: 'Lampe champignon', icon: '🍄', cat: 'Lumières', defaults: { w: 0.26, d: 0.26, h: 0.3, elev: 0.74, color: '#e0521f' },
    build(it) { const g = new THREE.Group(), m = glow(it.color, 0.3); g.add(C(it.w * 0.3, 0.02, 0, 0, 0, m)); g.add(C(0.02, it.h * 0.6, 0, 0, 0, m)); g.add(C(it.w * 0.1, it.h * 0.4, 0, it.h * 0.6, 0, m, 8, it.w / 2)); return g; },
  },
  lampe_archi: {
    label: 'Lampe architecte', icon: '⟋', cat: 'Lumières', defaults: { w: 0.2, d: 0.35, h: 0.5, elev: 0.74, color: '#1d1d1f' },
    build(it) { const g = new THREE.Group(), m = U(it.color); g.add(B(0.14, 0.03, 0.14, 0, 0, -it.d / 2 + 0.07, m)); g.add(BR(0.02, it.h * 0.6, 0.02, 0, 0.02, -it.d / 2 + 0.12, m, 0, 0.35)); g.add(BR(0.02, it.h * 0.55, 0.02, 0, it.h * 0.5, -0.0, m, 0, -0.9)); g.add(BR(0.1, 0.12, 0.1, 0, it.h * 0.55, it.d / 2 - 0.05, glow('#fff2c8', 0.2), 0, 0.5)); return g; },
  },
  lampadaire: {
    label: 'Lampadaire', icon: '🕯', cat: 'Lumières', defaults: { w: 0.4, d: 0.4, h: 1.6, color: '#efe5d0', color2: '#1d1d1f' },
    build(it) { const g = new THREE.Group(), k = U(it.color2); g.add(C(0.15, 0.03, 0, 0, 0, k, 10)); g.add(C(0.012, it.h - 0.3, 0, 0.03, 0, k, 6)); const s = new THREE.Mesh(new THREE.CylinderGeometry(it.w * 0.35, it.w / 2, 0.3, 10, 1, true), material('tissu', it.color, { double: true, extra: { emissive: new THREE.Color(it.color), emissiveIntensity: 0.4 } })); s.position.y = it.h - 0.15; worldUV(s.geometry); g.add(s); const l = new THREE.PointLight('#ffdcaa', 1.2, 5, 1.5); l.position.y = it.h - 0.2; g.add(l); return g; },
  },
  lampe_chevet: {
    label: 'Lampe de chevet', icon: '🛋', cat: 'Lumières', defaults: { w: 0.22, d: 0.22, h: 0.38, elev: 0.5, color: '#e7d7b5', color2: '#8a6a4a' },
    build(it) { const g = new THREE.Group(); g.add(C(it.w * 0.3, it.h * 0.5, 0, 0, 0, material('bois', it.color2), 8, it.w * 0.35)); g.add(C(it.w * 0.35, it.h * 0.45, 0, it.h * 0.55, 0, glow(it.color, 0.45), 10, it.w / 2)); return g; },
  },
  guirlande: {
    label: 'Guirlande lumineuse', icon: '✨', cat: 'Lumières', defaults: { w: 2.0, d: 0.05, h: 0.2, elev: 1.9, color: '#ffd76a' },
    build(it) { const g = new THREE.Group(), m = glow(it.color, 1), n = Math.max(3, Math.round(it.w / 0.12)); for (let i = 0; i <= n; i++) { const t = i / n, x = -it.w / 2 + t * it.w, y = it.h * (1 - 4 * t * (1 - t)); g.add(B(0.03, 0.03, 0.03, x, y, 0, m)); } return g; },
  },

  // ================================================================ Plantes & fleurs
  plante: {
    label: 'Plante', icon: '🌿', cat: 'Plantes & fleurs', defaults: { w: 0.4, d: 0.4, h: 0.9, color: '#3f7a3a', color2: '#c7a27a' },
    build(it) {
      const g = new THREE.Group(), pot = material('bois', it.color2), leaf = U(it.color), leaf2 = U(shade(it.color, 1.25));
      const ph = Math.min(0.3, it.h * 0.3);
      g.add(B(it.w * 0.55, ph, it.d * 0.55, 0, 0, 0, pot));
      const rand = rng(it.id ?? 'p'), n = Math.round(10 + it.h * 14);
      for (let i = 0; i < n; i++) {
        const y = ph + rand() * (it.h - ph - 0.08), k = (y - ph) / Math.max(0.01, it.h - ph);
        const rad = (it.w / 2) * (0.3 + 0.7 * Math.sin(Math.PI * Math.min(1, k * 1.1))), a = rand() * Math.PI * 2, s = 0.06 + rand() * 0.06;
        g.add(B(s, s, s, Math.cos(a) * rad * rand(), y, Math.sin(a) * rad * rand(), rand() < 0.5 ? leaf : leaf2));
      }
      g.add(B(0.02, it.h - ph, 0.02, 0, ph, 0, U('#5a4030')));
      return g;
    },
  },
  ficus: {
    label: 'Ficus lyrata', icon: '🌳', cat: 'Plantes & fleurs', defaults: { w: 0.45, d: 0.45, h: 0.9, color: '#2f5d2a', color2: '#c9a072' },
    build(it) {
      const g = new THREE.Group(), pot = material('osier', it.color2), rand = rng(it.id ?? 'f');
      const ph = Math.min(0.25, it.h * 0.28);
      g.add(C(it.w * 0.28, ph, 0, 0, 0, pot, 10, it.w * 0.22));
      g.add(B(0.025, it.h - ph, 0.025, 0, ph, 0, U('#6b4a30')));
      const n = Math.round(8 + it.h * 12);
      for (let i = 0; i < n; i++) {
        const y = ph + 0.15 + rand() * (it.h - ph - 0.2), a = rand() * Math.PI * 2, r = 0.05 + rand() * it.w * 0.4, k = 0.6 + rand() * 0.6;
        g.add(BR(0.14 * k, 0.02, 0.11 * k, Math.cos(a) * r, y, Math.sin(a) * r, U(rand() < 0.5 ? it.color : shade(it.color, 1.3)), -a, (rand() - 0.5) * 0.9, 0.5));
      }
      return g;
    },
  },
  plante_tombante: {
    label: 'Plante tombante', icon: '🍃', cat: 'Plantes & fleurs', defaults: { w: 0.3, d: 0.3, h: 0.5, elev: 1.35, color: '#4c8a3c', color2: '#e8e0d0' },
    build(it) {
      const g = new THREE.Group(), rand = rng(it.id ?? 't'), l1 = U(it.color), l2 = U(shade(it.color, 1.3));
      g.add(C(it.w * 0.32, 0.14, 0, 0, 0, U(it.color2), 10));
      for (let i = 0; i < 10; i++) g.add(B(0.07, 0.07, 0.07, (rand() - 0.5) * it.w * 0.6, 0.12 + rand() * 0.08, (rand() - 0.5) * it.d * 0.6, rand() < 0.5 ? l1 : l2));
      for (let v = 0; v < 6; v++) {
        const a = (v / 6) * Math.PI * 2, x = Math.cos(a) * it.w * 0.35, z = Math.sin(a) * it.d * 0.35, len = it.h * (0.4 + rand() * 0.6);
        for (let y = 0.1; y > -len; y -= 0.06) g.add(B(0.045, 0.045, 0.045, x + (rand() - 0.5) * 0.03, y, z + (rand() - 0.5) * 0.03, rand() < 0.5 ? l1 : l2));
      }
      return g;
    },
  },
  cactus: {
    label: 'Cactus', icon: '🌵', cat: 'Plantes & fleurs', defaults: { w: 0.25, d: 0.25, h: 0.6, color: '#4f8f4a', color2: '#c4683a' },
    build(it) { const g = new THREE.Group(), m = U(it.color); g.add(B(it.w * 0.7, 0.15, it.d * 0.7, 0, 0, 0, U(it.color2))); g.add(B(it.w * 0.35, it.h - 0.15, it.w * 0.35, 0, 0.15, 0, m)); g.add(B(it.w * 0.4, 0.07, 0.07, it.w * 0.3, it.h * 0.45, 0, m)); g.add(B(0.07, it.h * 0.25, 0.07, it.w * 0.45, it.h * 0.45, 0, m)); g.add(B(it.w * 0.3, 0.07, 0.07, -it.w * 0.25, it.h * 0.6, 0, m)); g.add(B(0.07, it.h * 0.18, 0.07, -it.w * 0.38, it.h * 0.6, 0, m)); return g; },
  },
  vase_fleurs: {
    label: 'Vase de fleurs', icon: '🌻', cat: 'Plantes & fleurs', defaults: { w: 0.2, d: 0.2, h: 0.45, elev: 0.55, color: '#f2c12e', color2: '#9a2f2a' },
    build(it) {
      const g = new THREE.Group(), rand = rng(it.id ?? 'v');
      g.add(C(it.w * 0.18, it.h * 0.45, 0, 0, 0, U(it.color2), 8, it.w * 0.25));
      for (let i = 0; i < 5; i++) {
        const x = (rand() - 0.5) * it.w * 0.7, z = (rand() - 0.5) * it.d * 0.7, y = it.h * (0.75 + rand() * 0.2);
        g.add(B(0.012, y - it.h * 0.4, 0.012, x * 0.5, it.h * 0.4, z * 0.5, U('#3f6b35')));
        g.add(B(0.07, 0.025, 0.07, x, y, z, U(it.color)));
        g.add(B(0.03, 0.03, 0.03, x, y + 0.005, z, U('#5a3a1e')));
      }
      return g;
    },
  },

  // ================================================================ Déco & textile
  tapis: {
    label: 'Tapis', icon: '◯', cat: 'Déco & textile', defaults: { w: 1.2, d: 1.2, h: 0.01, color: '#a88a5c', color2: '#6f5a3c', round: true, border: 0.15 },
    params: [{ k: 'round', label: 'Rond', type: 'checkbox' }, { k: 'border', label: 'Largeur bordure (m)', type: 'number', step: 0.01 }],
    build(it) {
      // outer band = color 2, centre = color
      const g = new THREE.Group(), edge = material('moquette', it.color2 ?? shade(it.color, 0.75)), mid = material('moquette', it.color);
      const h = Math.max(it.h, 0.01), bw = Math.max(0, Math.min(it.border ?? 0.15, Math.min(it.w, it.d) / 2 - 0.02));
      if (it.round) {
        const c = C(0.5, h, 0, 0, 0, edge, 20); c.scale.set(it.w, 1, it.d); g.add(c);
        const r = C(0.5, h + 0.002, 0, 0, 0, mid, 20); r.scale.set(it.w - 2 * bw, 1, it.d - 2 * bw); g.add(r);
      } else {
        g.add(B(it.w, h, it.d, 0, 0, 0, edge));
        g.add(B(it.w - 2 * bw, h + 0.002, it.d - 2 * bw, 0, 0, 0, mid));
      }
      return g;
    },
  },
  rideau: {
    label: 'Rideau', icon: '║', cat: 'Déco & textile', defaults: { w: 1.2, d: 0.08, h: 2.3, color: '#ece3cc' },
    build(it) {
      const g = new THREE.Group(), m = material('tissu', it.color);
      const n = Math.max(2, Math.round(it.w / 0.09)), fw = it.w / n;
      for (let i = 0; i < n; i++) g.add(B(fw + 0.01, it.h - 0.04, 0.03, -it.w / 2 + fw * (i + 0.5), 0, i % 2 ? 0.02 : -0.02, m));
      g.add(B(it.w + 0.1, 0.025, 0.025, 0, it.h - 0.03, 0, material('metal', '#999999')));
      for (let i = 0; i < n; i += 2) g.add(B(0.04, 0.04, 0.045, -it.w / 2 + fw * (i + 0.5), it.h - 0.05, 0, material('metal', '#bbbbbb')));
      return g;
    },
  },
  coussin: {
    label: 'Coussin', icon: '◆', cat: 'Déco & textile', defaults: { w: 0.45, d: 0.15, h: 0.42, elev: 0.3, color: '#e5b13a' },
    build(it) { const g = new THREE.Group(), m = material('velours', it.color); g.add(B(it.w * 0.9, it.h * 0.9, it.d, 0, it.h * 0.05, 0, m)); g.add(B(it.w, it.h * 0.7, it.d * 0.7, 0, it.h * 0.15, 0, m)); g.add(B(it.w * 0.7, it.h, it.d * 0.7, 0, 0, 0, m)); return g; },
  },
  plaid_moumoute: {
    label: 'Plaid moumoute', icon: '☁', cat: 'Déco & textile', defaults: { w: 0.6, d: 0.5, h: 0.25, color: '#f1e8da' },
    build(it) { const g = new THREE.Group(), m = material('moquette', it.color), rand = rng(it.id ?? 'q'); for (let i = 0; i < 14; i++) { const s = 0.12 + rand() * 0.1; g.add(B(s * 1.4, s, s, (rand() - 0.5) * (it.w - s), rand() * (it.h - s), (rand() - 0.5) * (it.d - s), m)); } return g; },
  },
  tableau: {
    label: 'Tableau / cadre', icon: '🖼', cat: 'Déco & textile', defaults: { w: 0.5, d: 0.03, h: 0.4, elev: 1.3, color: '#2a2a2a', color2: '#e59a6a' },
    build(it) {
      const g = new THREE.Group(), rand = rng(it.id ?? 'a');
      g.add(B(it.w, it.h, it.d, 0, 0, 0, U(it.color)));
      const n = 8, cw = (it.w - 0.06) / n, ch = (it.h - 0.06) / n;
      const pal = [it.color2, shade(it.color2, 0.7), '#f4d03f', '#5dade2', '#f0e9d2', '#7d3c98'];
      for (let x = 0; x < n; x++) for (let y = 0; y < n; y++) g.add(B(cw, ch, 0.005, -it.w / 2 + 0.03 + cw * (x + 0.5), 0.03 + ch * y, it.d / 2, U(pal[(rand() * pal.length) | 0])));
      return g;
    },
  },
  miroir: {
    label: 'Miroir', icon: '🪞', cat: 'Déco & textile', defaults: { w: 0.5, d: 0.03, h: 1.4, elev: 0.3, color: '#c9a35a' },
    build(it) { const g = new THREE.Group(); g.add(B(it.w, it.h, it.d, 0, 0, 0, material('metal', it.color))); g.add(B(it.w - 0.06, it.h - 0.06, 0.005, 0, 0.03, it.d / 2, new THREE.MeshBasicMaterial({ color: '#c8dbe6' }))); g.add(B(0.06, it.h * 0.5, 0.006, -it.w * 0.15, it.h * 0.3, it.d / 2 + 0.001, new THREE.MeshBasicMaterial({ color: '#eef6fb' }))); return g; },
  },
  horloge: {
    label: 'Horloge', icon: '🕒', cat: 'Déco & textile', defaults: { w: 0.3, d: 0.04, h: 0.3, elev: 1.6, color: '#f6f1e6', color2: '#1d1d1f' },
    build(it) { const g = new THREE.Group(); const c = C(it.w / 2, it.d, 0, 0, 0, U(it.color2), 16); c.rotation.x = Math.PI / 2; c.position.set(0, it.h / 2, 0); g.add(c); const f = C(it.w / 2 - 0.02, 0.005, 0, 0, 0, U(it.color), 16); f.rotation.x = Math.PI / 2; f.position.set(0, it.h / 2, it.d / 2); g.add(f); g.add(B(0.015, it.h * 0.32, 0.005, 0, it.h / 2, it.d / 2 + 0.006, U(it.color2))); g.add(BR(it.w * 0.25, 0.015, 0.005, it.w * 0.1, it.h / 2, it.d / 2 + 0.006, U(it.color2), 0, 0, 0.5)); return g; },
  },
  panneau_mural: {
    label: 'Panneau mural', icon: '▦', cat: 'Déco & textile', defaults: { w: 0.4, d: 0.03, h: 0.45, elev: 1.0, color: '#d8c3a0', color2: '#4a4a52' },
    build(it) {
      const g = new THREE.Group();
      g.add(B(it.w, it.h, it.d, 0, 0, 0, material('bois', it.color)));
      for (let x = 0; x < 4; x++) for (let y = 0; y < 4; y++) if ((x + y) % 2) g.add(B(it.w / 4 - 0.01, it.h / 4 - 0.01, 0.004, -it.w / 2 + it.w / 8 + (x * it.w) / 4, (y * it.h) / 4 + 0.005, it.d / 2, U(it.color2)));
      for (const x of [-0.1, 0.1]) g.add(B(0.02, 0.02, 0.06, x * it.w * 2, it.h * 0.65, it.d / 2 + 0.03, U('#c49a68')));
      return g;
    },
  },
  porte_manteau: {
    label: 'Porte-manteau', icon: '🧥', cat: 'Déco & textile', defaults: { w: 0.45, d: 0.45, h: 1.75, color: '#7a5232', color2: '#d8c7a8' },
    build(it) { const g = new THREE.Group(), m = material('bois', it.color); g.add(C(0.2, 0.03, 0, 0, 0, m, 10)); g.add(C(0.02, it.h, 0, 0, 0, m, 6)); for (let i = 0; i < 4; i++) { const a = (i / 4) * Math.PI * 2; g.add(B(0.02, 0.02, 0.12, Math.cos(a) * 0.06, it.h - 0.12, Math.sin(a) * 0.06, m)); } g.add(B(0.3, 0.6, 0.12, 0, it.h - 0.75, 0.1, material('tissu', it.color2))); g.add(BR(0.2, 0.12, 0.2, 0.05, it.h - 0.05, -0.05, material('tissu', '#b33a3a'), 0.6)); return g; },
  },

  // ================================================================ Peluches
  peluche_dino: { label: 'Peluche dino', icon: '🦖', cat: 'Peluches', defaults: { w: 0.45, d: 0.4, h: 0.55, elev: 0, color: '#88b46c', color2: '#eef0dd' }, build: it => plush(it, 'dino') },
  peluche_lapin: { label: 'Peluche lapin', icon: '🐰', cat: 'Peluches', defaults: { w: 0.45, d: 0.35, h: 0.7, elev: 0, color: '#9aa7b1', color2: '#e6e9ec' }, build: it => plush(it, 'lapin') },
  peluche_paresseux: { label: 'Peluche paresseux', icon: '🦥', cat: 'Peluches', defaults: { w: 0.4, d: 0.3, h: 0.45, elev: 0, color: '#4f7a34', color2: '#c9c09a' }, build: it => plush(it, 'paresseux') },
  peluche_ours: { label: 'Peluche ours', icon: '🧸', cat: 'Peluches', defaults: { w: 0.4, d: 0.35, h: 0.45, elev: 0, color: '#9a6a44', color2: '#e3c79e' }, build: it => plush(it, 'ours') },

  // ================================================================ Structure & divers
  boite: {
    label: 'Bloc', icon: '▣', cat: 'Structure & divers', defaults: { w: 0.5, d: 0.5, h: 0.5, color: '#b0a090', style: 'bois' },
    build(it) { const g = new THREE.Group(); g.add(B(it.w, it.h, it.d, 0, 0, 0, material(it.style ?? 'bois', it.color))); return g; },
  },
  radiateur: {
    label: 'Radiateur mural', icon: '≡', cat: 'Structure & divers', defaults: { w: 0.6, d: 0.12, h: 0.6, color: '#f2f2f2' },
    build(it) { const g = new THREE.Group(), m = material('metal', it.color), n = Math.max(2, Math.round(it.w / 0.07)); for (let i = 0; i < n; i++) g.add(B(0.035, it.h - 0.1, it.d, -it.w / 2 + (it.w / n) * (i + 0.5), 0.1, 0, m)); return g; },
  },
  radiateur_huile: {
    label: "Radiateur bain d'huile", icon: '≣', cat: 'Structure & divers', defaults: { w: 0.45, d: 0.25, h: 0.62, color: '#26282a' },
    build(it) {
      const g = new THREE.Group(), m = material('metal', it.color), n = Math.max(3, Math.round(it.w / 0.05));
      for (let i = 0; i < n; i++) { const x = -it.w / 2 + (it.w / n) * (i + 0.5); g.add(B(0.035, it.h - 0.14, it.d, x, 0.1, 0, m)); g.add(B(0.035, 0.04, it.d * 0.8, x, it.h - 0.04, 0, m)); }
      for (const s of [-1, 1]) { g.add(B(0.05, 0.03, it.d + 0.1, s * it.w * 0.35, 0.05, 0, m)); g.add(B(0.04, 0.05, 0.04, s * it.w * 0.35, 0, it.d / 2 + 0.03, U('#111111'))); g.add(B(0.04, 0.05, 0.04, s * it.w * 0.35, 0, -it.d / 2 - 0.03, U('#111111'))); }
      return g;
    },
  },
  poutre: {
    label: 'Poutre', icon: '━', cat: 'Structure & divers', defaults: { w: 3.0, d: 0.15, h: 0.18, elev: 2.2, color: '#7a5232' },
    build(it) { const g = new THREE.Group(); g.add(B(it.w, it.h, it.d, 0, 0, 0, material('bois', it.color))); return g; },
  },
  escalier: {
    label: 'Escalier', icon: '⊿', cat: 'Structure & divers', defaults: { w: 0.9, d: 2.5, h: 2.5, color: '#9a6a44', color2: '#2a2a2a', dir: 'monte', rail: true },
    color2Label: 'Rampe',
    params: [{ k: 'dir', label: 'Sens', type: 'select', options: [['monte', "Monte (vers l'étage)"], ['descend', 'Descend (trémie dans le sol)']] }, { k: 'rail', label: 'Garde-corps', type: 'checkbox' }],
    // the first step is at the front (+z); "descend" digs into the floor (the floor gets a hole)
    build(it) {
      const g = new THREE.Group(), m = material('bois', it.color), k = U(it.color2 ?? '#2a2a2a');
      const n = Math.max(2, Math.round(it.h / 0.18)), sd = it.d / n, sh = it.h / n;
      if (it.dir === 'descend') {
        for (let i = 0; i < n; i++) g.add(B(it.w, it.h - sh * (i + 1) + 0.04, sd, 0, -it.h, it.d / 2 - sd * (i + 0.5), m));
        const shaft = material('peinture', '#d9d4c7');
        for (const s of [-1, 1]) g.add(B(0.02, it.h, it.d, s * (it.w / 2 + 0.01), -it.h, 0, shaft));
        g.add(B(it.w, it.h, 0.02, 0, -it.h, -it.d / 2 - 0.01, shaft));
        g.add(B(it.w + 0.04, 0.02, 0.02, 0, -it.h, it.d / 2 + 0.01, shaft));
        if (it.rail) {
          for (const s of [-1, 1]) { for (let z = -it.d / 2; z <= it.d / 2 + 1e-6; z += it.d / Math.max(2, Math.round(it.d / 0.6))) g.add(B(0.03, 0.9, 0.03, s * (it.w / 2 + 0.03), 0, z, k)); g.add(B(0.04, 0.04, it.d + 0.04, s * (it.w / 2 + 0.03), 0.9, 0, k)); }
          g.add(B(it.w + 0.1, 0.04, 0.04, 0, 0.9, -it.d / 2 - 0.02, k));
        }
      } else {
        for (let i = 0; i < n; i++) g.add(B(it.w, sh * (i + 1), sd, 0, 0, it.d / 2 - sd * (i + 0.5), m));
        if (it.rail) for (let i = 0; i <= n; i += 2) { const z = it.d / 2 - sd * Math.min(n - 0.5, i + 0.5), y = sh * Math.min(n, i + 1); g.add(B(0.03, 0.9, 0.03, it.w / 2 + 0.02, y, z, k)); }
        if (it.rail) { const L = Math.hypot(it.d, it.h); g.add(BR(0.04, 0.04, L, it.w / 2 + 0.02, it.h / 2 + 0.88, 0, k, 0, Math.atan2(it.h, it.d))); }
      }
      return g;
    },
  },
  aspirateur: {
    label: 'Aspirateur balai', icon: '🧹', cat: 'Structure & divers', defaults: { w: 0.25, d: 0.2, h: 1.15, color: '#f2f2f2', color2: '#2a2a2a' },
    build(it) { const g = new THREE.Group(), m = U(it.color); g.add(B(it.w, 0.05, it.d * 0.6, 0, 0, 0, U(it.color2))); g.add(B(0.03, it.h - 0.05, 0.03, 0, 0.05, 0, m)); g.add(B(0.09, 0.3, 0.1, 0, it.h * 0.55, 0.04, m)); g.add(B(0.04, 0.12, 0.04, 0, it.h - 0.12, 0.02, U(it.color2))); return g; },
  },
  guitare: {
    label: 'Guitare', icon: '🎸', cat: 'Structure & divers', defaults: { w: 0.38, d: 0.12, h: 1.0, color: '#c47a3a', color2: '#2a1a10' },
    build(it) { const g = new THREE.Group(), m = material('bois', it.color), k = U(it.color2); g.add(B(it.w, it.h * 0.25, it.d, 0, 0, 0, m)); g.add(B(it.w * 0.8, it.h * 0.17, it.d, 0, it.h * 0.25, 0, m)); g.add(B(0.08, 0.08, 0.005, 0, it.h * 0.13, it.d / 2 + 0.001, k)); g.add(B(0.05, it.h * 0.48, 0.03, 0, it.h * 0.42, 0, k)); g.add(B(0.08, it.h * 0.1, 0.03, 0, it.h * 0.9, 0, k)); return g; },
  },
};

// ---------------------------------------------------------------- imported models
const toonCache = new Map();
function pixelMaterial(m, tint) {
  const key = `${m.uuid}|${tint ?? ''}`;
  if (toonCache.has(key)) return toonCache.get(key);
  if (m.map) { m.map.magFilter = THREE.NearestFilter; m.map.needsUpdate = true; }
  const t = new THREE.MeshToonMaterial({ color: tint ? new THREE.Color(tint) : (m.color?.clone() ?? new THREE.Color('#cccccc')), map: m.map ?? null, gradientMap: toonGradient(), transparent: m.transparent, opacity: m.opacity ?? 1, side: m.side });
  if (m.vertexColors) t.vertexColors = true;
  toonCache.set(key, t);
  return t;
}
CATALOG.modele = {
  label: 'Modèle importé', icon: '📦', cat: 'Mes modèles',
  defaults: { w: 1, d: 1, h: 1, color: '#d9d2c3', keepRatio: true, pixel: true, tint: false },
  params: [{ k: 'keepRatio', label: 'Garder les proportions', type: 'checkbox' }, { k: 'pixel', label: 'Rendu pixel (aplats)', type: 'checkbox' }, { k: 'tint', label: 'Teinter avec la couleur', type: 'checkbox' }],
  build(it, ctx) {
    const g = new THREE.Group();
    const ph = B(it.w, it.h, it.d, 0, 0, 0, new THREE.MeshBasicMaterial({ color: '#ffcc4d', wireframe: true }));
    ph.userData.noOutline = true;
    g.add(ph);
    if (!it.model || !ctx.loadModel) return g;
    ctx.loadModel(it.model).then(({ root, size }) => {
      g.remove(ph); ph.geometry.dispose();
      const c = root.clone(true);
      let sx = it.w / size[0], sy = it.h / size[2], sz = it.d / size[1];
      if (it.keepRatio !== false) sx = sy = sz = Math.min(sx, sy, sz);
      c.scale.set(sx, sy, sz);
      if (it.pixel !== false || it.tint) c.traverse(o => {
        if (!o.isMesh) return;
        o.material = Array.isArray(o.material) ? o.material.map(m => pixelMaterial(m, it.tint ? it.color : null)) : pixelMaterial(o.material, it.tint ? it.color : null);
      });
      g.add(c);
      ctx.decorate?.(c);
    }).catch(() => { ph.material = new THREE.MeshBasicMaterial({ color: '#e2524a', wireframe: true }); });
    return g;
  },
};

// legacy keys from older saves
CATALOG.canape_sol = { ...CATALOG.canape_modulable, label: 'Canapé de sol' };
