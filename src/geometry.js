// Pure geometry: ceiling heights from the roof planes, wall profiles, rooms from walls.
//
// A ceiling surface ("plafond / rampant") is a plan polygon plus ONE plane, so it can never twist:
//   ref = -1          → flat at hRef
//   ref = i (edge i)  → the edge pts[i]→pts[i+1] is at hRef, the farthest corner is at hFar,
//                       and everything in between is on the plane.

// ---------------------------------------------------------------- polygons
export function signedArea(pts) { let a = 0; for (let i = 0; i < pts.length; i++) { const p = pts[i], q = pts[(i + 1) % pts.length]; a += p[0] * q[1] - q[0] * p[1]; } return a / 2; }
export function pointInPolygon(P, pts) {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, yi] = pts[i], [xj, yj] = pts[j];
    if ((yi > P[1]) !== (yj > P[1]) && P[0] < ((xj - xi) * (P[1] - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
export function distToSeg(P, a, b) {
  const dx = b[0] - a[0], dy = b[1] - a[1];
  const L2 = dx * dx + dy * dy || 1e-9;
  const t = Math.max(0, Math.min(1, ((P[0] - a[0]) * dx + (P[1] - a[1]) * dy) / L2));
  return { d: Math.hypot(P[0] - a[0] - t * dx, P[1] - a[1] - t * dy), t };
}
function nearPolygon(P, pts, tol) {
  if (pointInPolygon(P, pts)) return true;
  for (let i = 0; i < pts.length; i++) if (distToSeg(P, pts[i], pts[(i + 1) % pts.length]).d < tol) return true;
  return false;
}

// ---------------------------------------------------------------- ceiling surfaces
/** plane of a surface as h(X, Y) (ignores the outline) */
export function surfacePlane(s) {
  const n = s.pts.length;
  if (s.ref == null || s.ref < 0 || n < 3) return () => s.hRef;
  const a = s.pts[s.ref % n], b = s.pts[(s.ref + 1) % n];
  const L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  const nx = -(b[1] - a[1]) / L, ny = (b[0] - a[0]) / L;
  let far = 0;
  for (const p of s.pts) { const d = (p[0] - a[0]) * nx + (p[1] - a[1]) * ny; if (Math.abs(d) > Math.abs(far)) far = d; }
  if (Math.abs(far) < 1e-6) return () => s.hRef;
  return (X, Y) => s.hRef + ((s.hFar - s.hRef) * ((X - a[0]) * nx + (Y - a[1]) * ny)) / far;
}
export function surfaceHeightAt(s, X, Y, tol = 3e-3) {
  if (s.pts.length < 3 || !nearPolygon([X, Y], s.pts, tol)) return null;
  return surfacePlane(s)(X, Y);
}
export function surfaceCornerHeights(s) {
  const h = surfacePlane(s);
  return s.pts.map(p => h(p[0], p[1]));
}
/** slope in degrees (0 for flat) */
export function surfaceSlope(s) {
  const n = s.pts.length;
  if (s.ref == null || s.ref < 0 || n < 3) return 0;
  const a = s.pts[s.ref % n], b = s.pts[(s.ref + 1) % n], L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  const nx = -(b[1] - a[1]) / L, ny = (b[0] - a[0]) / L;
  let far = 0;
  for (const p of s.pts) { const d = (p[0] - a[0]) * nx + (p[1] - a[1]) * ny; if (Math.abs(d) > Math.abs(far)) far = d; }
  return (Math.atan2(Math.abs(s.hFar - s.hRef), Math.abs(far) || 1) * 180) / Math.PI;
}

/** lowest ceiling above (X, Y) — the default ceiling where nothing covers it */
export function ceilingAt(project, X, Y, tol = 3e-3) {
  let h = null;
  for (const s of project.surfaces) {
    const v = surfaceHeightAt(s, X, Y, tol);
    if (v !== null && v > 0.05 && (h === null || v < h)) h = v;
  }
  return h ?? project.settings.ceiling;
}

// ---------------------------------------------------------------- walls
export function wallLength(w) { return Math.hypot(w.b[0] - w.a[0], w.b[1] - w.a[1]); }
export function wallPoint(w, t) {
  const L = wallLength(w) || 1;
  return [w.a[0] + ((w.b[0] - w.a[0]) * t) / L, w.a[1] + ((w.b[1] - w.a[1]) * t) / L];
}
export function wallNormal(w) {
  const L = wallLength(w) || 1;
  return [-(w.b[1] - w.a[1]) / L, (w.b[0] - w.a[0]) / L];
}
/** a wall hanging between two roof planes (gable cheek) rather than standing on the floor */
export const isHanging = w => w.mode === 'fixed' && ((w.base0 ?? 0) > 0.01 || (w.base1 ?? 0) > 0.01);

function segIntersectT(w, p, q) {
  const ax = w.a[0], ay = w.a[1], dx = w.b[0] - ax, dy = w.b[1] - ay;
  const ex = q[0] - p[0], ey = q[1] - p[1];
  const den = dx * ey - dy * ex;
  if (Math.abs(den) < 1e-9) return null;
  const s = ((p[0] - ax) * ey - (p[1] - ay) * ex) / den;
  const u = ((p[0] - ax) * dy - (p[1] - ay) * dx) / den;
  if (s < -1e-4 || s > 1 + 1e-4 || u < -1e-4 || u > 1 + 1e-4) return null;
  return s * Math.hypot(dx, dy);
}

/** Top profile of a wall as [[t, h], ...] from t = 0 to L. */
export function wallProfile(project, w) {
  const L = wallLength(w);
  if (w.mode === 'fixed') return [[0, w.h0], [L, w.h1]];
  const ts = new Set();
  const n = Math.max(2, Math.ceil(L / 0.25));
  for (let i = 0; i <= n; i++) ts.add((L * i) / n);
  for (const s of project.surfaces) for (let i = 0; i < s.pts.length; i++) {
    const v = segIntersectT(w, s.pts[i], s.pts[(i + 1) % s.pts.length]);
    if (v !== null) ts.add(Math.min(L, Math.max(0, v)));
  }
  const pts = [];
  for (const t of [...ts].sort((x, y) => x - y)) {
    for (const dt of [-0.002, 0.002]) {
      const tt = Math.min(L, Math.max(0, t + dt));
      const [X, Y] = wallPoint(w, tt);
      pts.push([tt, ceilingAt(project, X, Y, 0.06)]);
    }
  }
  return simplify(pts);
}
export function wallBase(w) { return w.mode === 'fixed' ? [w.base0 ?? 0, w.base1 ?? 0] : [0, 0]; }

function simplify(pts) {
  const out = [pts[0]];
  for (let i = 1; i < pts.length - 1; i++) {
    const a = out[out.length - 1], b = pts[i], c = pts[i + 1];
    const cross = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1]);
    if (Math.abs(cross) > 1e-5 && Math.abs(b[0] - a[0]) > 1e-4) out.push(b);
  }
  out.push(pts[pts.length - 1]);
  return out;
}
export function profileHeightAt(profile, t) {
  for (let i = 0; i < profile.length - 1; i++) {
    const [t0, h0] = profile[i], [t1, h1] = profile[i + 1];
    if (t >= t0 && t <= t1) return t1 - t0 < 1e-6 ? Math.min(h0, h1) : h0 + ((h1 - h0) * (t - t0)) / (t1 - t0);
  }
  return profile[profile.length - 1][1];
}

// ---------------------------------------------------------------- rooms from walls
const keyOf = p => `${Math.round(p[0] * 1000)},${Math.round(p[1] * 1000)}`;
let facesMemo = { sig: null, faces: [] };

/**
 * Closed areas formed by the standing walls (planar-graph faces), largest first.
 * Walls are split where another wall ends on them (T junctions); dead ends are ignored.
 */
export function floorFaces(project) {
  const walls = project.walls.filter(w => !isHanging(w));
  const sig = walls.map(w => `${w.a}|${w.b}`).join(';');
  if (sig === facesMemo.sig) return facesMemo.faces;
  const nodes = new Map(), adj = new Map(), seen = new Set();
  for (const w of walls) for (const p of [w.a, w.b]) nodes.set(keyOf(p), [p[0], p[1]]);
  const addEdge = (a, b) => {
    const ka = keyOf(a), kb = keyOf(b);
    if (ka === kb) return;
    const e = ka < kb ? `${ka}|${kb}` : `${kb}|${ka}`;
    if (seen.has(e)) return;
    seen.add(e);
    if (!nodes.has(ka)) nodes.set(ka, a); if (!nodes.has(kb)) nodes.set(kb, b);
    if (!adj.has(ka)) adj.set(ka, []); if (!adj.has(kb)) adj.set(kb, []);
    adj.get(ka).push(kb); adj.get(kb).push(ka);
  };
  for (const w of walls) {
    const L = wallLength(w);
    if (L < 0.01) continue;
    const ts = [0, L];
    for (const p of nodes.values()) { const { d, t } = distToSeg(p, w.a, w.b); if (d < 0.004 && t * L > 0.004 && t * L < L - 0.004) ts.push(t * L); }
    ts.sort((x, y) => x - y);
    for (let i = 0; i < ts.length - 1; i++) addEdge(ts[i] === 0 ? w.a : wallPoint(w, ts[i]), ts[i + 1] === L ? w.b : wallPoint(w, ts[i + 1]));
  }
  for (const [k, list] of adj) {
    const p = nodes.get(k);
    list.sort((a, b) => { const A = nodes.get(a), B = nodes.get(b); return Math.atan2(A[1] - p[1], A[0] - p[0]) - Math.atan2(B[1] - p[1], B[0] - p[0]); });
  }
  const used = new Set(), faces = [];
  for (const [u, list] of adj) for (const v of list) {
    if (used.has(`${u}>${v}`)) continue;
    const loop = [];
    let a = u, b = v, guard = 0;
    while (!used.has(`${a}>${b}`) && guard++ < 5000) {
      used.add(`${a}>${b}`); loop.push(a);
      const nb = adj.get(b), i = nb.indexOf(a);
      const c = nb[(i - 1 + nb.length) % nb.length];
      a = b; b = c;
    }
    const pts = cleanLoop(loop.map(k => nodes.get(k)));
    if (pts.length >= 3) faces.push({ pts, area: signedArea(pts) });
  }
  let result = [];
  if (faces.length) {
    const outer = faces.reduce((m, f) => (Math.abs(f.area) > Math.abs(m.area) ? f : m));
    const sign = Math.sign(outer.area);
    result = faces.filter(f => Math.sign(f.area) === -sign && Math.abs(f.area) > 0.02).map(f => ({ pts: f.pts, area: Math.abs(f.area) }));
    result.sort((x, y) => y.area - x.area);
  }
  facesMemo = { sig, faces: result };
  return result;
}
function cleanLoop(pts) {
  const out = pts.slice();
  let changed = true;
  while (changed && out.length >= 3) {
    changed = false;
    for (let i = 0; i < out.length; i++) {
      const prev = out[(i - 1 + out.length) % out.length], next = out[(i + 1) % out.length];
      if (keyOf(prev) === keyOf(out[i])) { out.splice(i, 1); changed = true; break; }
      if (keyOf(prev) === keyOf(next)) { out.splice(i, 1); out.splice(i % out.length, 1); changed = true; break; }
    }
  }
  return out;
}

/**
 * Where a wall's thickness goes, as a signed shift (m) of its centre along n = (-dY, dX)/L.
 * auto: away from the main room, so the drawn line is the inside face.
 */
export function wallOffset(project, w) {
  const th = w.thickness ?? project.settings.wallThickness;
  const side = w.side ?? 'auto';
  if (side === 'centre') return 0;
  if (side === 'droite') return th / 2;
  if (side === 'gauche') return -th / 2;
  if (isHanging(w)) return 0;
  const [nx, ny] = wallNormal(w);
  const faces = floorFaces(project);
  if (!faces.length) return 0;
  const m = [(w.a[0] + w.b[0]) / 2, (w.a[1] + w.b[1]) / 2], main = faces[0].pts;
  const plus = pointInPolygon([m[0] + nx * 0.15, m[1] + ny * 0.15], main);
  const minus = pointInPolygon([m[0] - nx * 0.15, m[1] - ny * 0.15], main);
  if (plus && !minus) return -th / 2;
  if (minus && !plus) return th / 2;
  return 0;
}

/**
 * How far a wall must run past each end ([beyond a, beyond b], meters) so it meets the walls it
 * touches: each face is extended to the far face of the neighbour, which closes L corners and
 * T junctions cleanly whatever side the thickness is on. Free ends get 0 (no overhang).
 */
export function wallEnds(project, w) {
  const L = wallLength(w);
  if (L < 0.01 || isHanging(w)) return [0, 0];
  const u = [(w.b[0] - w.a[0]) / L, (w.b[1] - w.a[1]) / L], [nx, ny] = wallNormal(w);
  const th = w.thickness ?? project.settings.wallThickness, off = wallOffset(project, w);
  const faces = [off - th / 2, off + th / 2];
  const out = [0, 0];
  [[0, w.a, -1], [1, w.b, 1]].forEach(([k, P, dir]) => {
    let ext = 0;
    for (const o of project.walls) {
      if (o === w || isHanging(o)) continue;
      const Lo = wallLength(o); if (Lo < 0.01) continue;
      const touches = distToSeg(P, o.a, o.b).d < 0.004;
      if (!touches) continue;
      const uo = [(o.b[0] - o.a[0]) / Lo, (o.b[1] - o.a[1]) / Lo];
      if (Math.abs(u[0] * uo[0] + u[1] * uo[1]) > 0.999) continue;   // collinear neighbour: nothing to close
      const [mx, my] = wallNormal(o), um = u[0] * mx + u[1] * my;
      if (Math.abs(um) < 1e-6) continue;
      const tho = o.thickness ?? project.settings.wallThickness, offo = wallOffset(project, o);
      for (const fo of [offo - tho / 2, offo + tho / 2]) for (const f of faces) {
        const t = ((o.a[0] + mx * fo - P[0] - nx * f) * mx + (o.a[1] + my * fo - P[1] - ny * f) * my) / um;
        ext = Math.max(ext, dir * t);
      }
    }
    out[k] = Math.min(ext, 0.6);
  });
  return out;
}

// ---------------------------------------------------------------- furniture footprints
export function itemCorners(it) {
  const th = (it.rot * Math.PI) / 180;
  const r = [Math.cos(th), -Math.sin(th)], f = [Math.sin(th), Math.cos(th)];
  return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([sx, sy]) => [
    it.x + (r[0] * sx * it.w) / 2 + (f[0] * sy * it.d) / 2,
    it.y + (r[1] * sx * it.w) / 2 + (f[1] * sy * it.d) / 2,
  ]);
}
export function itemLocal(it, X, Y) {
  const th = (it.rot * Math.PI) / 180;
  const dx = X - it.x, dy = Y - it.y;
  return [dx * Math.cos(th) - dy * Math.sin(th), dx * Math.sin(th) + dy * Math.cos(th)];
}
export function itemAxes(it) {
  const th = (it.rot * Math.PI) / 180;
  return { r: [Math.cos(th), -Math.sin(th)], f: [Math.sin(th), Math.cos(th)] };
}

/**
 * Furniture magnet: if a piece is within `range` of a wall face, turn it to face away from the wall
 * (when it is roughly aligned already) and push it flush; then do the same with a second,
 * perpendicular wall so it tucks into corners.
 */
export function snapItemToWalls(project, it, range = 0.25) {
  if ((it.elev ?? 0) > 1.2) return;
  const faces = [];
  for (const w of project.walls) {
    if (isHanging(w)) continue;
    const L = wallLength(w); if (L < 0.05) continue;
    const th = w.thickness ?? project.settings.wallThickness, off = wallOffset(project, w), [nx, ny] = wallNormal(w);
    faces.push({ w, L, th, off, nx, ny, ux: (w.b[0] - w.a[0]) / L, uy: (w.b[1] - w.a[1]) / L });
  }
  const measure = f => {
    const along = (it.x - f.w.a[0]) * f.ux + (it.y - f.w.a[1]) * f.uy, reach = Math.max(it.w, it.d) / 2;
    if (along < -reach || along > f.L + reach) return null;
    const side = Math.sign((it.x - f.w.a[0]) * f.nx + (it.y - f.w.a[1]) * f.ny - f.off) || 1;
    const face = f.off + (side * f.th) / 2;
    const dmin = Math.min(...itemCorners(it).map(c => side * ((c[0] - f.w.a[0]) * f.nx + (c[1] - f.w.a[1]) * f.ny - face)));
    return { f, side, d: dmin };
  };
  const nearest = (exclude) => {
    let best = null;
    for (const f of faces) {
      if (exclude && Math.abs(f.ux * exclude.ux + f.uy * exclude.uy) > 0.3) continue; // only perpendicular ones
      if (f === exclude) continue;
      const m = measure(f);
      if (m && m.d > -range && m.d < range && (!best || Math.abs(m.d) < Math.abs(best.d))) best = m;
    }
    return best;
  };
  const push = m => { it.x = +(it.x - m.f.nx * m.side * m.d).toFixed(4); it.y = +(it.y - m.f.ny * m.side * m.d).toFixed(4); };
  const first = nearest(null);
  if (!first) return;
  // back against the wall: front = wall normal pointing into the room
  const want = (Math.atan2(first.f.nx * first.side, first.f.ny * first.side) * 180) / Math.PI;
  const diff = ((((it.rot - want) % 360) + 540) % 360) - 180;
  if (Math.abs(diff) < 25) it.rot = ((Math.round(want) % 360) + 360) % 360;
  const again = measure(first.f);
  if (again) push(again);
  const second = nearest(first.f);
  if (second && Math.abs(second.d) > 1e-4) push(second);
}

/** "Recoller": move wall ends and ceiling corners that are a few cm off onto the nearest wall end / wall line */
export function weldStructure(project, tol = 0.06) {
  let moved = 0;
  const walls = project.walls.filter(w => !isHanging(w));
  const ends = () => walls.flatMap(w => [w.a, w.b]);
  const setTo = (p, q) => { if (Math.hypot(p[0] - q[0], p[1] - q[1]) > 1e-6) { p[0] = +q[0].toFixed(4); p[1] = +q[1].toFixed(4); moved++; } };
  // wall ends onto other wall ends, then onto other wall lines
  for (const w of walls) for (const e of ['a', 'b']) {
    const p = w[e];
    let best = null, bd = tol;
    for (const q of ends()) { if (q === w.a || q === w.b) continue; const d = Math.hypot(q[0] - p[0], q[1] - p[1]); if (d > 1e-6 && d < bd) { bd = d; best = q; } }
    if (best) { setTo(p, best); continue; }
    for (const o of walls) { if (o === w) continue; const { d, t } = distToSeg(p, o.a, o.b); if (d > 1e-6 && d < tol * 0.6) { setTo(p, [o.a[0] + (o.b[0] - o.a[0]) * t, o.a[1] + (o.b[1] - o.a[1]) * t]); break; } }
  }
  // ceiling corners onto wall ends, other corners, then wall lines
  const corners = project.surfaces.flatMap(s => s.pts);
  for (const s of project.surfaces) for (const p of s.pts) {
    let best = null, bd = tol;
    for (const q of [...ends(), ...corners]) { if (q === p) continue; const d = Math.hypot(q[0] - p[0], q[1] - p[1]); if (d > 1e-6 && d < bd) { bd = d; best = q; } }
    if (best) { setTo(p, best); continue; }
    for (const o of walls) { const { d, t } = distToSeg(p, o.a, o.b); if (d > 1e-6 && d < tol * 0.6) { setTo(p, [o.a[0] + (o.b[0] - o.a[0]) * t, o.a[1] + (o.b[1] - o.a[1]) * t]); break; } }
  }
  // drop duplicate consecutive corners created by welding
  for (const s of project.surfaces) {
    s.pts = s.pts.filter((p, i) => { const q = s.pts[(i + 1) % s.pts.length]; return s.pts.length <= 3 || Math.hypot(p[0] - q[0], p[1] - q[1]) > 1e-4; });
    if (s.ref >= s.pts.length) s.ref = s.pts.length - 1;
  }
  return moved;
}

/** plan bounds of the walls (fallback 4 × 3 m) */
export function planBounds(project) {
  const pts = [...project.walls.flatMap(w => [w.a, w.b]), ...project.surfaces.flatMap(s => s.pts)];
  if (!pts.length) return { x0: 0, y0: 0, x1: 4, y1: 3 };
  return {
    x0: Math.min(...pts.map(p => p[0])), y0: Math.min(...pts.map(p => p[1])),
    x1: Math.max(...pts.map(p => p[0])), y1: Math.max(...pts.map(p => p[1])),
  };
}
