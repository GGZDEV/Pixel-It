import * as THREE from 'three';

// Tiny procedural pixel textures (nearest-filtered), tinted from one base color.
// UVs everywhere are in meters, so `tile` is the real-world size of one texture repeat.
export const STYLES = {
  peinture: { label: 'Peinture', tile: 0.5, px: 16 },
  crepi: { label: 'Crépi', tile: 0.4, px: 16 },
  bardage: { label: 'Bardage bois', tile: 0.2, px: 16 },
  lambris: { label: 'Lambris', tile: 0.6, px: 16 },
  brique: { label: 'Brique', tile: 0.5, px: 16 },
  parquet: { label: 'Parquet', tile: 1.2, px: 32 },
  carrelage: { label: 'Carrelage', tile: 0.6, px: 16 },
  moquette: { label: 'Moquette', tile: 0.4, px: 16 },
  bois: { label: 'Bois', tile: 0.5, px: 16 },
  tissu: { label: 'Tissu', tile: 0.3, px: 16 },
  cuir: { label: 'Cuir', tile: 0.4, px: 16 },
  metal: { label: 'Métal', tile: 0.5, px: 16 },
  osier: { label: 'Osier / rotin', tile: 0.15, px: 16 },
  velours: { label: 'Velours', tile: 0.3, px: 16 },
  marbre: { label: 'Marbre', tile: 0.6, px: 16 },
  uni: { label: 'Uni', tile: 1, px: 4 },
};

function rgb(hex) {
  const n = parseInt(hex.replace('#', ''), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
function rng(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

function draw(style, base, n) {
  const c = document.createElement('canvas');
  c.width = c.height = n;
  const g = c.getContext('2d');
  const [r, gg, b] = rgb(base);
  const col = f => `rgb(${Math.min(255, Math.max(0, r * f)) | 0},${Math.min(255, Math.max(0, gg * f)) | 0},${Math.min(255, Math.max(0, b * f)) | 0})`;
  const px = (x, y, f) => { g.fillStyle = col(f); g.fillRect(x, y, 1, 1); };
  const rand = rng(n * 7 + style.length * 131);
  g.fillStyle = col(1); g.fillRect(0, 0, n, n);
  switch (style) {
    case 'peinture':
      for (let i = 0; i < 6; i++) px((rand() * n) | 0, (rand() * n) | 0, 0.96);
      break;
    case 'crepi': case 'moquette':
      for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const v = rand(); if (v < 0.25) px(x, y, 0.9); else if (v > 0.85) px(x, y, 1.06); }
      break;
    case 'bardage':
      // 2 slats per tile: 6 px wood + 2 px dark gap
      for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
        const k = x % 8;
        if (k >= 6) px(x, y, 0.35);
        else if (k === 0) px(x, y, 1.08);
        else if (rand() < 0.12) px(x, y, 0.88);
      }
      break;
    case 'lambris':
      for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { if (x % 4 === 3) px(x, y, 0.8); else if (rand() < 0.08) px(x, y, 0.9); }
      break;
    case 'brique':
      for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
        const row = (y / 4) | 0, off = row % 2 ? 4 : 0;
        if (y % 4 === 3 || (x + off) % 8 === 7) px(x, y, 1.45);
        else if (rand() < 0.15) px(x, y, 0.85);
      }
      break;
    case 'parquet': {
      // planks: 4 px tall rows, random lengths, staggered tones
      for (let row = 0; row < n / 4; row++) {
        let x = -((rand() * 16) | 0);
        while (x < n) {
          const len = 10 + ((rand() * 12) | 0), f = 0.85 + rand() * 0.3;
          for (let xx = x; xx < x + len; xx++) for (let yy = row * 4; yy < row * 4 + 4; yy++) {
            const X = ((xx % n) + n) % n;
            let ff = f;
            if (yy === row * 4 + 3 || xx === x) ff = f * 0.6;
            else if (rand() < 0.1) ff = f * 0.9;
            px(X, yy, ff);
          }
          x += len;
        }
      }
      break;
    }
    case 'carrelage':
      for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { if (x % 8 === 7 || y % 8 === 7) px(x, y, 0.78); else if (rand() < 0.05) px(x, y, 1.05); }
      break;
    case 'bois':
      for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const w = Math.sin(y * 0.9 + Math.sin(x * 0.4) * 2); if (w > 0.85) px(x, y, 0.82); else if (rand() < 0.06) px(x, y, 0.92); }
      break;
    case 'tissu':
      for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { if ((x + y) % 2 === 0 && rand() < 0.5) px(x, y, 0.93); }
      break;
    case 'cuir':
      for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const v = rand(); if (v < 0.15) px(x, y, 0.85); else if (v > 0.93) px(x, y, 1.2); }
      break;
    case 'osier':
      for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
        const k = ((x >> 2) + (y >> 2)) % 2, along = k ? x % 4 : y % 4;
        if (along === 0) px(x, y, 0.62); else if (along === 2) px(x, y, 1.12);
      }
      break;
    case 'velours':
      for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const v = rand(); if (v < 0.2) px(x, y, 0.9); else if (v > 0.9) px(x, y, 1.1); if (y % 8 === 0 && rand() < 0.6) px(x, y, 0.94); }
      break;
    case 'marbre':
      for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const v = Math.sin((x + y * 0.6) * 0.7 + Math.sin(y * 0.5) * 2); if (v > 0.92) px(x, y, 0.72); else if (rand() < 0.05) px(x, y, 0.95); }
      break;
    case 'metal':
      for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { if (y % 5 === 0) px(x, y, 1.12); }
      break;
    default: break;
  }
  return c;
}

const texCache = new Map();
export function pixelTexture(style, color) {
  const st = STYLES[style] ?? STYLES.uni;
  const key = `${style}|${color}`;
  if (texCache.has(key)) return texCache.get(key);
  const t = new THREE.CanvasTexture(draw(style in STYLES ? style : 'uni', color, st.px));
  t.colorSpace = THREE.SRGBColorSpace;
  t.magFilter = THREE.NearestFilter;
  t.minFilter = THREE.NearestFilter;
  t.generateMipmaps = false;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(1 / st.tile, 1 / st.tile);
  texCache.set(key, t);
  return t;
}

let gradient = null;
export function toonGradient() {
  if (gradient) return gradient;
  gradient = new THREE.DataTexture(new Uint8Array([90, 170, 235, 255]), 4, 1, THREE.RedFormat);
  gradient.magFilter = gradient.minFilter = THREE.NearestFilter;
  gradient.needsUpdate = true;
  return gradient;
}

/** cut plane for "walls down" view: structure materials keep only y <= constant */
export const STRUCT_CLIP = new THREE.Plane(new THREE.Vector3(0, -1, 0), 1e6);

const matCache = new Map();
/** shared toon material for a style + color. opts.structure → clipped in "walls down" view */
export function material(style, color, opts = {}) {
  const key = `${style}|${color}|${JSON.stringify(opts)}`;
  if (matCache.has(key)) return matCache.get(key);
  const m = new THREE.MeshToonMaterial({ color: '#ffffff', map: pixelTexture(style, color), gradientMap: toonGradient(), side: opts.double ? THREE.DoubleSide : THREE.FrontSide, clippingPlanes: opts.structure ? [STRUCT_CLIP] : null, ...opts.extra });
  matCache.set(key, m);
  return m;
}

/** box projection UVs in meters, after any transform baked into the geometry */
export function worldUV(geometry) {
  const pos = geometry.getAttribute('position'), nrm = geometry.getAttribute('normal');
  const uv = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) {
    const nx = Math.abs(nrm.getX(i)), ny = Math.abs(nrm.getY(i)), nz = Math.abs(nrm.getZ(i));
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    if (ny >= nx && ny >= nz) { uv[i * 2] = x; uv[i * 2 + 1] = z; }
    else if (nx >= nz) { uv[i * 2] = z; uv[i * 2 + 1] = y; }
    else { uv[i * 2] = x; uv[i * 2 + 1] = y; }
  }
  geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return geometry;
}
