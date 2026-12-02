// Data model. All plan coordinates are in meters: X to the right, Y downward (like a paper plan),
// h = height above the floor. In 3D, x = X, z = Y, y = h.

export const uid = () => Math.random().toString(36).slice(2, 10);

export function defaultSettings() {
  return {
    ceiling: 2.5,          // height used where no ceiling surface covers a point
    wallThickness: 0.1,
    floorStyle: 'parquet',
    floorColor: '#6b3a2a',
    floorMode: 'auto',     // auto (closed walls) | rect
    snap: 0.05,
    magnet: true,          // furniture sticks to walls when dragged close
    pixelSize: 3,
    outlines: true,
    walls: 'coupe',        // tous | coupe | bas
    roof: 'coupe',         // visible | coupe | cache
    sun: 0.9,
    background: null,      // { src, x, y, mpp (m per image px), opacity, visible }
  };
}

export function emptyProject() {
  return { version: 2, name: 'Nouveau plan', settings: defaultSettings(), walls: [], surfaces: [], openings: [], items: [] };
}

export function newWall(a, b, s) {
  return { id: uid(), kind: 'wall', a, b, mode: 'auto', h0: s.ceiling, h1: s.ceiling, base0: 0, base1: 0, side: 'auto', style: 'peinture', color: '#e8e4da', thickness: s.wallThickness };
}

/** plan polygon + plane: ref = -1 flat at hRef, else edge `ref` at hRef and the far corner at hFar */
export function newSurface(pts, name = 'Plafond', { ref = -1, hRef = 2.5, hFar = 2.5 } = {}) {
  return { id: uid(), kind: 'surface', name, pts, ref, hRef, hFar, style: 'peinture', color: '#f2eee6' };
}

export function newOpening(wallId, t, type) {
  const door = type === 'door' || type === 'niche';
  return {
    id: uid(), kind: 'opening', wall: wallId, type, t,
    width: door ? 0.83 : 1.0, height: door ? 2.04 : 1.15, sill: door ? 0 : 1.0, color: '#f4f2ec', bars: door ? 0 : 1,
  };
}

export function newItem(type, X, Y, catalog) {
  const d = catalog[type]?.defaults ?? {};
  return { id: uid(), kind: 'item', type, x: X, y: Y, rot: 0, elev: 0, w: 0.5, d: 0.5, h: 0.5, color: '#b09070', color2: '#3a3a3a', label: catalog[type]?.label ?? type, ...structuredClone(d) };
}

export function allElements(p) {
  return [...p.walls, ...p.surfaces, ...p.openings, ...p.items];
}
export function findById(p, id) {
  return allElements(p).find(e => e.id === id) ?? null;
}
export function removeById(p, id) {
  for (const k of ['walls', 'surfaces', 'openings', 'items']) p[k] = p[k].filter(e => e.id !== id);
  p.openings = p.openings.filter(o => p.walls.some(w => w.id === o.wall));
}
export function listFor(p, el) {
  return { wall: p.walls, surface: p.surfaces, opening: p.openings, item: p.items }[el.kind];
}

// ---------------------------------------------------------------- loading older saves
/** v1 surfaces were 4 free corners [X, Y, h] (they could twist). Convert to one plane. */
function convertSurface(s) {
  const pts3 = [];
  for (const p of s.pts) {
    const last = pts3[pts3.length - 1];
    if (!last || Math.hypot(last[0] - p[0], last[1] - p[1]) > 1e-4 || Math.abs(last[2] - p[2]) > 1e-4) pts3.push(p);
  }
  // corners at the same plan point (vertical cheeks) → handled as walls by the caller
  const xy = [];
  for (const p of pts3) if (!xy.some(q => Math.hypot(q[0] - p[0], q[1] - p[1]) < 1e-4)) xy.push(p);
  const area = Math.abs(xy.reduce((a, p, i) => { const q = xy[(i + 1) % xy.length]; return a + p[0] * q[1] - q[0] * p[1]; }, 0)) / 2;
  if (xy.length < 3 || area < 1e-4) return { wall: cheekWall(s, pts3) };
  const hs = xy.map(p => p[2]), lo = Math.min(...hs), hi = Math.max(...hs);
  const base = { id: s.id, kind: 'surface', name: s.name ?? 'Plafond', pts: xy.map(p => [p[0], p[1]]), style: s.style ?? 'peinture', color: s.color ?? '#f2eee6' };
  if (hi - lo < 1e-3) return { surface: { ...base, ref: -1, hRef: lo, hFar: lo } };
  let best = null;
  for (let i = 0; i < xy.length; i++) {
    const a = xy[i], b = xy[(i + 1) % xy.length];
    if (Math.abs(a[2] - b[2]) > 1e-3) continue;
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, nx = -(b[1] - a[1]) / L, ny = (b[0] - a[0]) / L;
    let far = null;
    for (const p of xy) { const d = Math.abs((p[0] - a[0]) * nx + (p[1] - a[1]) * ny); if (!far || d > far.d) far = { d, h: p[2] }; }
    if (!best || far.d > best.d) best = { i, hRef: a[2], hFar: far.h, d: far.d };
  }
  if (!best) best = { i: 0, hRef: xy[0][2], hFar: xy.reduce((m, p) => (Math.abs(p[2] - xy[0][2]) > Math.abs(m - xy[0][2]) ? p[2] : m), xy[0][2]) };
  return { surface: { ...base, ref: best.i, hRef: best.hRef, hFar: best.hFar } };
}
function cheekWall(s, pts3) {
  const ends = [];
  for (const p of pts3) { let e = ends.find(q => Math.hypot(q.x - p[0], q.y - p[1]) < 1e-4); if (!e) ends.push(e = { x: p[0], y: p[1], hs: [] }); e.hs.push(p[2]); }
  if (ends.length < 2) return null;
  const [a, b] = ends;
  return { id: s.id, kind: 'wall', a: [a.x, a.y], b: [b.x, b.y], mode: 'fixed', base0: Math.min(...a.hs), h0: Math.max(...a.hs), base1: Math.min(...b.hs), h1: Math.max(...b.hs), side: 'centre', style: s.style ?? 'peinture', color: s.color ?? '#a7b796', thickness: 0.06 };
}

/** fill in anything missing (older saves, hand-edited JSON) */
export function normalize(p) {
  const out = { ...emptyProject(), ...p };
  const s = { ...defaultSettings(), ...(p.settings ?? {}) };
  if (s.roof === 'auto') s.roof = 'coupe';
  if (s.roof === 'hidden') s.roof = 'cache';
  if (p.settings && p.settings.walls === undefined) s.walls = p.settings.cutaway === false ? 'tous' : 'coupe';
  delete s.cutaway;
  out.settings = s;
  for (const k of ['walls', 'surfaces', 'openings', 'items']) out[k] = Array.isArray(p[k]) ? p[k].slice() : [];
  const surfaces = [];
  for (const sf of out.surfaces) {
    if (Array.isArray(sf.pts?.[0]) && sf.pts[0].length === 3) {
      const r = convertSurface(sf);
      if (r.surface) surfaces.push(r.surface);
      if (r.wall) out.walls.push(r.wall);
    } else surfaces.push({ ref: -1, hRef: s.ceiling, hFar: s.ceiling, ...sf });
  }
  out.surfaces = surfaces;
  out.walls = out.walls.map(w => ({ base0: 0, base1: 0, side: 'auto', ...w }));
  out.openings = out.openings.map(o => ({ bars: o.type === 'window' || o.type === 'arch' ? 1 : 0, ...o }));
  out.version = 2;
  return out;
}

/** Undo/redo as JSON snapshots */
export function createHistory(project) {
  let stack = [JSON.stringify(project)], idx = 0;
  return {
    commit(p) {
      const s = JSON.stringify(p);
      if (s === stack[idx]) return false;
      stack = stack.slice(0, idx + 1); stack.push(s); idx++;
      if (stack.length > 150) { stack.shift(); idx--; }
      return true;
    },
    undo() { if (idx > 0) idx--; return JSON.parse(stack[idx]); },
    redo() { if (idx < stack.length - 1) idx++; return JSON.parse(stack[idx]); },
    reset(p) { stack = [JSON.stringify(p)]; idx = 0; },
  };
}
