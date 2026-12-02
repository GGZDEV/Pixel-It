import { CATALOG } from './furniture.js';
import {
  distToSeg, floorFaces, isHanging, itemAxes, itemCorners, itemLocal, planBounds, pointInPolygon, snapItemToWalls,
  surfaceCornerHeights, surfaceHeightAt, surfaceSlope, wallEnds, wallLength, wallNormal, wallOffset, wallPoint,
} from './geometry.js';
import { newItem, newOpening, newSurface, newWall } from './model.js';

/**
 * 2D plan editor. `app` exposes: project, selectedId, tool, itemType, pickFilter, background,
 * select(id), changed({ commit, live }), setTool(t), prepareItem(it), calibrated(k, anchor).
 *
 * Editing rules:
 *  - dragging a wall moves it and stretches the walls joined to it (joints are kept);
 *    ceiling corners lying on the wall follow;
 *  - dragging a wall end moves every wall end and ceiling corner at that point;
 *  - ceiling corners move in plan only: heights come from the ceiling's plane, so it never twists;
 *    the "+" in the middle of an edge adds a corner.
 */
export function createEditor2D(canvas, app) {
  const g = canvas.getContext('2d');
  const view = { scale: 80, ox: 60, oy: 60 };
  let hover = null, action = null, chain = null, rectStart = null, calib = null, spaceDown = false, shiftDown = false;
  const bgImage = new Image();
  let bgSrc = null;

  const toScreen = (X, Y) => [view.ox + X * view.scale, view.oy + Y * view.scale];
  const toPlan = (sx, sy) => [(sx - view.ox) / view.scale, (sy - view.oy) / view.scale];
  const snapStep = () => app.project.settings.snap || 0.01;
  const snapV = v => Math.round(v / snapStep()) * snapStep();
  const near = (a, b, tol = 0.003) => Math.hypot(a[0] - b[0], a[1] - b[1]) < tol;

  /**
   * Sticky snapping, strongest first:
   *  1. points: wall ends, ceiling corners, corners of the wall faces
   *  2. crossings of two nearby lines (wall lines / wall faces / ceiling edges)
   *  3. one line (projected onto it)
   *  4. grid (or straight from the previous point with Shift)
   */
  let lastSnap = null;
  function snapPoint(P, { ortho = null, exclude = [], axisFrom = [] } = {}) {
    const tolPt = 14 / view.scale, tolLine = 9 / view.scale;
    const p = app.project, ex = new Set(exclude);
    const lines = [], points = [];
    for (const w of p.walls) {
      points.push(w.a, w.b);
      if (ex.has(w.a) || ex.has(w.b)) continue;
      lines.push([w.a, w.b]);
      if (isHanging(w)) continue;
      const th = w.thickness ?? p.settings.wallThickness, off = wallOffset(p, w), [nx, ny] = wallNormal(w);
      for (const o of [off - th / 2, off + th / 2]) {
        const fa = [w.a[0] + nx * o, w.a[1] + ny * o], fb = [w.b[0] + nx * o, w.b[1] + ny * o];
        lines.push([fa, fb]); points.push(fa, fb);
      }
    }
    for (const s of p.surfaces) for (let k = 0; k < s.pts.length; k++) {
      const a = s.pts[k], b = s.pts[(k + 1) % s.pts.length];
      points.push(a);
      if (!ex.has(a) && !ex.has(b)) lines.push([a, b]);
    }
    let best = null, bd = tolPt;
    for (const e of points) { if (ex.has(e)) continue; const d = Math.hypot(e[0] - P[0], e[1] - P[1]); if (d < bd) { bd = d; best = e; } }
    if (best) { lastSnap = { p: [best[0], best[1]], kind: 'point' }; return lastSnap.p; }
    // keep straight: lock X and/or Y onto an anchor (previous point, other end of the wall…)
    if (axisFrom.length && !ortho) {
      const tolLock = 12 / view.scale;
      let lx = null, ly = null, gx = null, gy = null;
      for (const o of axisFrom) {
        if (lx === null && Math.abs(P[0] - o[0]) < tolLock) { lx = o[0]; gx = o; }
        if (ly === null && Math.abs(P[1] - o[1]) < tolLock) { ly = o[1]; gy = o; }
      }
      if (lx !== null || ly !== null) {
        let q = [lx ?? snapV(P[0]), ly ?? snapV(P[1])];
        if ((lx === null) !== (ly === null)) {
          // along the locked axis, stop on a wall line / face if one is close (T junction)
          const A = lx !== null ? [lx, -1e4] : [-1e4, ly], B = lx !== null ? [lx, 1e4] : [1e4, ly];
          let bestX = null, bdX = tolPt;
          for (const [a, b] of lines) {
            const X = intersect(A, B, a, b);
            if (!X || distToSeg(X, a, b).d > 1e-3) continue;
            const d = Math.hypot(X[0] - P[0], X[1] - P[1]);
            if (d < bdX) { bdX = d; bestX = X; }
          }
          if (bestX) q = bestX;
        }
        lastSnap = { p: q, kind: 'axis', guides: [gx, gy].filter(Boolean) };
        return q;
      }
    }
    if (!ortho) {
      const close = [];
      for (const [a, b] of lines) { const r = distToSeg(P, a, b); if (r.d < tolLine && r.t > -0.01 && r.t < 1.01) close.push({ a, b, r }); }
      for (let m = 0; m < close.length; m++) for (let n = m + 1; n < close.length; n++) {
        const X = intersect(close[m].a, close[m].b, close[n].a, close[n].b);
        if (X && Math.hypot(X[0] - P[0], X[1] - P[1]) < tolPt) { lastSnap = { p: X, kind: 'cross' }; return X; }
      }
      if (close.length) {
        close.sort((u, v) => u.r.d - v.r.d);
        const { a, b, r } = close[0];
        lastSnap = { p: [+(a[0] + (b[0] - a[0]) * r.t).toFixed(4), +(a[1] + (b[1] - a[1]) * r.t).toFixed(4)], kind: 'line' };
        return lastSnap.p;
      }
    }
    let q = [snapV(P[0]), snapV(P[1])];
    if (ortho) {
      const dx = Math.abs(P[0] - ortho[0]), dy = Math.abs(P[1] - ortho[1]);
      q = dx > dy ? [q[0], ortho[1]] : [ortho[0], q[1]];
    }
    lastSnap = null;
    return q;
  }
  /** offset of a dragged wall (along its normal): stick to parallel walls / faces / ceiling edges, else grid */
  function snapWallOffset(a, c) {
    const p = app.project, w = a.w, tol = 10 / view.scale, n = a.n;
    const thW = w.thickness ?? p.settings.wallThickness, offW = wallOffset(p, w);
    const ours = [0, offW - thW / 2, offW + thW / 2];          // centre line and both faces
    const theirs = [];
    for (const o of p.walls) {
      if (o === w || isHanging(o)) continue;
      const Lo = wallLength(o); if (Lo < 0.01) continue;
      const uo = [(o.b[0] - o.a[0]) / Lo, (o.b[1] - o.a[1]) / Lo];
      if (Math.abs(uo[0] * n[0] + uo[1] * n[1]) > 0.002) continue;   // not parallel
      const base = o.a[0] * n[0] + o.a[1] * n[1], no = wallNormal(o), sgn = no[0] * n[0] + no[1] * n[1];
      const th = o.thickness ?? p.settings.wallThickness, off = wallOffset(p, o);
      theirs.push(base, base + sgn * (off - th / 2), base + sgn * (off + th / 2));
    }
    for (const sf of p.surfaces) for (let k = 0; k < sf.pts.length; k++) {
      const q1 = sf.pts[k], q2 = sf.pts[(k + 1) % sf.pts.length];
      if (a.targets.includes(q1) || a.targets.includes(q2)) continue;
      const dx = q2[0] - q1[0], dy = q2[1] - q1[1], len = Math.hypot(dx, dy);
      if (len > 0.01 && Math.abs((dx * n[0] + dy * n[1]) / len) < 0.002) theirs.push(q1[0] * n[0] + q1[1] * n[1]);
    }
    let best = null, bd = tol;
    for (const o of ours) for (const t of theirs) { const d = Math.abs(c + o - t); if (d < bd) { bd = d; best = t - o; } }
    if (best !== null) { lastSnap = null; return best; }
    lastSnap = null;
    const axis = Math.abs(n[0]) > 0.999 || Math.abs(n[1]) > 0.999;
    return axis ? snapV(c * Math.sign(n[0] + n[1])) * Math.sign(n[0] + n[1]) : c;
  }
  function intersect(a, b, c, d) {
    const r = [b[0] - a[0], b[1] - a[1]], s = [d[0] - c[0], d[1] - c[1]];
    const den = r[0] * s[1] - r[1] * s[0];
    if (Math.abs(den) < 1e-9) return null;
    const t = ((c[0] - a[0]) * s[1] - (c[1] - a[1]) * s[0]) / den;
    return [+(a[0] + r[0] * t).toFixed(4), +(a[1] + r[1] * t).toFixed(4)];
  }

  function fit() {
    const b = planBounds(app.project);
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (w < 50 || h < 50) return;
    const sw = b.x1 - b.x0 || 4, sh = b.y1 - b.y0 || 3;
    view.scale = Math.max(10, Math.min((w - 40) / sw, (h - 40) / sh));
    view.ox = (w - sw * view.scale) / 2 - b.x0 * view.scale;
    view.oy = (h - sh * view.scale) / 2 - b.y0 * view.scale;
    draw();
  }

  // ---------------------------------------------------------------- drawing
  function draw() {
    const dpr = window.devicePixelRatio || 1;
    const W = canvas.clientWidth, H = canvas.clientHeight;
    if (canvas.width !== W * dpr || canvas.height !== H * dpr) { canvas.width = W * dpr; canvas.height = H * dpr; }
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.fillStyle = '#211f35'; g.fillRect(0, 0, W, H);
    drawBackground();
    drawGrid(W, H);
    const p = app.project, sel = app.selectedId;
    for (const f of floorFaces(p)) {
      g.beginPath(); f.pts.forEach((q, i) => { const [x, y] = toScreen(q[0], q[1]); i ? g.lineTo(x, y) : g.moveTo(x, y); }); g.closePath();
      g.fillStyle = 'rgba(120,70,50,0.16)'; g.fill();
    }
    drawUncovered(p);
    for (const s of p.surfaces) if (s.id !== sel) drawSurface(s, false);
    for (const w of p.walls) drawWall(w, w.id === sel);
    for (const o of p.openings) drawOpening(o, o.id === sel);
    for (const it of p.items) drawItem(it, it.id === sel);
    const selSurf = p.surfaces.find(s => s.id === sel);
    if (selSurf) drawSurface(selSurf, true);
    drawPreviews();
    if (lastSnap && (action || chain || rectStart || ['wall', 'poly', 'slope', 'flat'].includes(app.tool))) {
      const [x, y] = toScreen(...lastSnap.p);
      if (lastSnap.guides) {
        g.strokeStyle = '#7fd1ff'; g.lineWidth = 1; g.setLineDash([4, 4]);
        for (const o of lastSnap.guides) { const [ox, oy] = toScreen(...o); g.beginPath(); g.moveTo(ox, oy); g.lineTo(x, y); g.stroke(); }
        g.setLineDash([]);
      }
      g.strokeStyle = lastSnap.kind === 'point' ? '#7bd389' : lastSnap.kind === 'cross' || lastSnap.kind === 'axis' ? '#7fd1ff' : '#ffcc4d';
      g.lineWidth = 2; g.beginPath(); g.arc(x, y, 8, 0, Math.PI * 2); g.stroke();
    }
    if (hover) {
      const h = snapPoint(hover);
      const [sx, sy] = toScreen(...h);
      g.fillStyle = '#ffcc4d'; g.fillRect(sx - 2, sy - 2, 4, 4);
      let c = null;
      for (const s of p.surfaces) { const v = surfaceHeightAt(s, h[0], h[1]); if (v !== null && v > 0.05 && (c === null || v < c)) c = v; }
      document.getElementById('coords').textContent = `X ${h[0].toFixed(2)}  Y ${h[1].toFixed(2)}  plafond ${(c ?? p.settings.ceiling).toFixed(2)} m`;
    }
  }
  /** red hatch where the room has no ceiling surface above it (would be a hole in 3D) */
  let uncovered = { sig: null, cells: [] };
  function drawUncovered(p) {
    if (!p.surfaces.length) return;
    const sig = JSON.stringify([p.walls.map(w => [w.a, w.b]), p.surfaces.map(s => s.pts)]);
    if (sig !== uncovered.sig) {
      const cells = [], step = 0.1;
      for (const f of floorFaces(p)) {
        const xs = f.pts.map(q => q[0]), ys = f.pts.map(q => q[1]);
        for (let X = Math.min(...xs) + step / 2; X < Math.max(...xs); X += step) for (let Y = Math.min(...ys) + step / 2; Y < Math.max(...ys); Y += step) {
          if (!pointInPolygon([X, Y], f.pts)) continue;
          if (!p.surfaces.some(s => s.pts.length >= 3 && pointInPolygon([X, Y], s.pts))) cells.push([X - step / 2, Y - step / 2]);
        }
      }
      uncovered = { sig, cells };
    }
    if (!uncovered.cells.length) return;
    g.fillStyle = 'rgba(226,82,74,0.35)';
    for (const [X, Y] of uncovered.cells) { const [x, y] = toScreen(X, Y); g.fillRect(x, y, 0.1 * view.scale + 0.5, 0.1 * view.scale + 0.5); }
  }
  function drawBackground() {
    const bg = app.background;
    if (!bg?.src || bg.visible === false) return;
    if (bgSrc !== bg.src) { bgSrc = bg.src; bgImage.onload = () => draw(); bgImage.src = bg.src; }
    if (!bgImage.complete || !bgImage.naturalWidth) return;
    const [x, y] = toScreen(bg.x, bg.y);
    g.globalAlpha = bg.opacity ?? 0.5;
    g.drawImage(bgImage, x, y, bgImage.naturalWidth * bg.mpp * view.scale, bgImage.naturalHeight * bg.mpp * view.scale);
    g.globalAlpha = 1;
  }
  function drawPreviews() {
    if (chain && hover) {
      const lastPt = chain.pts[chain.pts.length - 1];
      const pts = [...chain.pts, snapPoint(hover, { ortho: shiftDown ? lastPt : null, axisFrom: [lastPt, ...(chain.pts.length > 1 ? [chain.pts[0]] : [])] })];
      g.strokeStyle = '#ffcc4d'; g.lineWidth = chain.kind === 'wall' ? 4 : 2; g.setLineDash([6, 4]);
      g.beginPath(); pts.forEach((q, i) => { const [x, y] = toScreen(...q); i ? g.lineTo(x, y) : g.moveTo(x, y); });
      if (chain.kind === 'poly') g.closePath();
      g.stroke(); g.setLineDash([]);
      const a = pts[pts.length - 2], b = pts[pts.length - 1];
      label(`${Math.hypot(b[0] - a[0], b[1] - a[1]).toFixed(2)} m`, ...mid(a, b), '#ffcc4d');
    }
    if (rectStart && hover) {
      const e = snapPoint(hover);
      const [x0, y0] = toScreen(Math.min(rectStart[0], e[0]), Math.min(rectStart[1], e[1]));
      const [x1, y1] = toScreen(Math.max(rectStart[0], e[0]), Math.max(rectStart[1], e[1]));
      g.strokeStyle = '#ffcc4d'; g.lineWidth = 2; g.setLineDash([6, 4]); g.strokeRect(x0, y0, x1 - x0, y1 - y0); g.setLineDash([]);
      label(`${Math.abs(e[0] - rectStart[0]).toFixed(2)} × ${Math.abs(e[1] - rectStart[1]).toFixed(2)} m`, (x0 + x1) / 2, y0 - 10, '#ffcc4d');
    }
    if (calib?.a) {
      const b = hover ?? calib.a;
      g.strokeStyle = '#7fd1ff'; g.lineWidth = 2; g.setLineDash([4, 3]); line(calib.a, b); g.setLineDash([]);
    }
  }
  const mid = (a, b) => toScreen((a[0] + b[0]) / 2, (a[1] + b[1]) / 2);
  function line(a, b) { const [x0, y0] = toScreen(...a), [x1, y1] = toScreen(...b); g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke(); }
  function label(text, sx, sy, color = '#f0e9d2', bg = true) {
    g.font = '16px VT323, monospace'; g.textAlign = 'center'; g.textBaseline = 'middle';
    if (bg) { const w = g.measureText(text).width + 6; g.fillStyle = 'rgba(20,18,34,0.85)'; g.fillRect(sx - w / 2, sy - 8, w, 16); }
    g.fillStyle = color; g.fillText(text, sx, sy + 1);
  }
  function drawGrid(W, H) {
    const minor = view.scale >= 60 ? 0.1 : view.scale >= 25 ? 0.5 : 1;
    const [px0, py0] = toPlan(0, 0), [px1, py1] = toPlan(W, H);
    for (const [step, color] of [[minor, 'rgba(70,66,110,0.45)'], [1, 'rgba(90,85,150,0.7)']]) {
      g.strokeStyle = color; g.lineWidth = 1; g.beginPath();
      for (let X = Math.floor(px0 / step) * step; X <= px1; X += step) { const [sx] = toScreen(X, 0); g.moveTo(Math.round(sx) + 0.5, 0); g.lineTo(Math.round(sx) + 0.5, H); }
      for (let Y = Math.floor(py0 / step) * step; Y <= py1; Y += step) { const [, sy] = toScreen(0, Y); g.moveTo(0, Math.round(sy) + 0.5); g.lineTo(W, Math.round(sy) + 0.5); }
      g.stroke();
    }
  }
  function drawSurface(s, selected) {
    if (s.pts.length < 2) return;
    const pts = s.pts.map(q => toScreen(q[0], q[1]));
    g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.closePath();
    const flat = s.ref == null || s.ref < 0;
    g.globalAlpha = s.hidden ? 0.4 : app.editMode === 'meubles' ? 0.35 : 1;
    g.fillStyle = selected ? 'rgba(255,204,77,0.2)' : flat ? 'rgba(140,170,255,0.08)' : 'rgba(255,140,90,0.10)';
    g.fill();
    g.strokeStyle = selected ? '#ffcc4d' : flat ? '#6f86c9' : '#c9775a'; g.lineWidth = selected ? 2 : 1; g.setLineDash([5, 4]); g.stroke(); g.setLineDash([]);
    const hs = surfaceCornerHeights(s);
    const cx = s.pts.reduce((t, q) => t + q[0], 0) / s.pts.length, cy = s.pts.reduce((t, q) => t + q[1], 0) / s.pts.length;
    if (!flat) {
      const n = s.pts.length, a = s.pts[s.ref % n], b = s.pts[(s.ref + 1) % n];
      g.strokeStyle = selected ? '#ff9a6a' : 'rgba(255,154,106,0.6)'; g.lineWidth = selected ? 5 : 3; line(a, b);
      const m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], up = s.hFar > s.hRef;
      const A = toScreen(...m), Bp = toScreen(cx, cy);
      const [from, to] = up ? [Bp, A] : [A, Bp];   // arrow points downhill
      g.strokeStyle = '#ff9a6a'; g.fillStyle = '#ff9a6a'; g.lineWidth = 2;
      g.beginPath(); g.moveTo(...from); g.lineTo(...to); g.stroke();
      const ang = Math.atan2(to[1] - from[1], to[0] - from[0]);
      g.beginPath(); g.moveTo(...to); g.lineTo(to[0] - 9 * Math.cos(ang - 0.5), to[1] - 9 * Math.sin(ang - 0.5)); g.lineTo(to[0] - 9 * Math.cos(ang + 0.5), to[1] - 9 * Math.sin(ang + 0.5)); g.fill();
    }
    if (selected) {
      s.pts.forEach((q, i) => {
        const [x, y] = toScreen(q[0], q[1]);
        g.fillStyle = '#ffcc4d'; g.fillRect(x - 5, y - 5, 10, 10);
        label(`${String.fromCharCode(65 + i)} ${hs[i].toFixed(2)}`, x + 20, y - 12, '#ffcc4d');
        const nq = s.pts[(i + 1) % s.pts.length], [mx, my] = toScreen((q[0] + nq[0]) / 2, (q[1] + nq[1]) / 2);
        g.strokeStyle = '#ffcc4d'; g.lineWidth = 2; g.beginPath(); g.moveTo(mx - 4, my); g.lineTo(mx + 4, my); g.moveTo(mx, my - 4); g.lineTo(mx, my + 4); g.stroke();
      });
      label(flat ? `${s.name} · plat ${s.hRef.toFixed(2)} m` : `${s.name} · ${s.hRef.toFixed(2)} → ${s.hFar.toFixed(2)} m · ${surfaceSlope(s).toFixed(0)}°`, ...toScreen(cx, cy - 0.25), '#ffcc4d');
    } else if (view.scale > 40) {
      label(flat ? `${s.hRef.toFixed(2)}` : `${Math.min(...hs).toFixed(2)}→${Math.max(...hs).toFixed(2)}`, ...toScreen(cx, cy + 0.18), '#c9b7a6', false);
    }
    g.globalAlpha = 1;
  }
  function drawWall(w, selected) {
    const thm = w.thickness ?? app.project.settings.wallThickness, th = thm * view.scale;
    const off = wallOffset(app.project, w), [nx, ny] = wallNormal(w);
    const L = wallLength(w) || 1, ux = (w.b[0] - w.a[0]) / L, uy = (w.b[1] - w.a[1]) / L, hanging = isHanging(w);
    const [e0, e1] = wallEnds(app.project, w);
    const band = [[-e0, off - thm / 2], [L + e1, off - thm / 2], [L + e1, off + thm / 2], [-e0, off + thm / 2]]
      .map(([t, o]) => toScreen(w.a[0] + ux * t + nx * o, w.a[1] + uy * t + ny * o));
    g.globalAlpha = w.hidden ? 0.35 : 1;
    g.beginPath(); band.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.closePath();
    g.fillStyle = selected ? '#ffcc4d' : w.style === 'bardage' ? '#b78456' : w.style === 'crepi' ? '#d9d4c7' : w.color;
    if (hanging) { g.setLineDash([4, 3]); g.strokeStyle = g.fillStyle; g.lineWidth = 3; line(w.a, w.b); g.setLineDash([]); }
    else {
      g.fill();
      if (th < 4) { g.strokeStyle = g.fillStyle; g.lineWidth = 4; line(w.a, w.b); }
      g.strokeStyle = '#120f1f'; g.lineWidth = 1; g.stroke();
    }
    g.globalAlpha = 1;
    if (view.scale > 30 && !hanging) {
      const [mx, my] = mid(w.a, w.b), sgn = off > 0 ? -1 : 1;
      label(`${L.toFixed(2)}`, mx + nx * 16 * sgn, my + ny * 16 * sgn, selected ? '#ffcc4d' : '#bdb6d6', false);
    }
    if (selected) for (const p of [w.a, w.b]) { const [x, y] = toScreen(...p); g.fillStyle = '#ffcc4d'; g.fillRect(x - 6, y - 6, 12, 12); }
  }
  function drawOpening(o, selected) {
    const w = app.project.walls.find(x => x.id === o.wall);
    if (!w) return;
    const a = wallPoint(w, o.t - o.width / 2), b = wallPoint(w, o.t + o.width / 2);
    g.strokeStyle = selected ? '#ffcc4d' : o.type === 'door' ? '#f4a259' : o.type === 'niche' ? '#888' : '#7fd1ff';
    g.lineWidth = 8; line(a, b);
    if (o.type === 'door') {
      const [ax, ay] = toScreen(...a), r = Math.abs(o.width * view.scale), ang = Math.atan2(b[1] - a[1], b[0] - a[0]);
      g.lineWidth = 1; g.beginPath(); g.arc(ax, ay, r, ang, ang + Math.PI / 2); g.stroke();
    }
  }
  function drawItem(it, selected) {
    const c = itemCorners(it).map(q => toScreen(...q));
    g.beginPath(); c.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.closePath();
    const structureMode = app.editMode === 'structure';
    g.globalAlpha = it.hidden ? 0.25 : structureMode ? 0.22 : it.elev > 1.2 ? 0.35 : 0.85; g.fillStyle = it.color; g.fill(); g.globalAlpha = structureMode ? 0.3 : 1;
    g.strokeStyle = selected ? '#ffcc4d' : '#120f1f'; g.lineWidth = selected ? 3 : 1.5; g.stroke();
    if (it.type === 'escalier' && it.dir === 'descend') { g.setLineDash([3, 3]); g.strokeStyle = '#f0e9d2'; g.lineWidth = 1; g.stroke(); g.setLineDash([]); }
    g.strokeStyle = selected ? '#ffcc4d' : '#f0e9d2'; g.lineWidth = 2;
    g.beginPath(); g.moveTo(...c[2]); g.lineTo(...c[3]); g.stroke();
    g.globalAlpha = 1;
    if (structureMode && !selected) return;
    if (selected || view.scale > 160) label(`${CATALOG[it.type]?.icon ?? ''} ${it.label ?? ''}`.trim(), ...toScreen(it.x, it.y), '#f0e9d2', true);
    else if (view.scale > 70) label(CATALOG[it.type]?.icon ?? '', ...toScreen(it.x, it.y), '#f0e9d2', false);
    if (selected) {
      const { f } = itemAxes(it);
      const [hx, hy] = toScreen(it.x + f[0] * (it.d / 2 + 0.3), it.y + f[1] * (it.d / 2 + 0.3));
      g.strokeStyle = '#ffcc4d'; g.lineWidth = 1; g.beginPath(); g.moveTo(...toScreen(it.x, it.y)); g.lineTo(hx, hy); g.stroke();
      g.fillStyle = '#ffcc4d'; g.beginPath(); g.arc(hx, hy, 6, 0, Math.PI * 2); g.fill();
      g.fillRect(c[2][0] - 5, c[2][1] - 5, 10, 10);
    }
  }

  // ---------------------------------------------------------------- hit testing
  function hitTest(P) {
    const p = app.project, tol = 8 / view.scale, sel = app.selectedId, filter = app.pickFilter ?? 'tout';
    const selItem = p.items.find(i => i.id === sel);
    if (selItem) {
      const { f } = itemAxes(selItem);
      if (Math.hypot(P[0] - (selItem.x + f[0] * (selItem.d / 2 + 0.3)), P[1] - (selItem.y + f[1] * (selItem.d / 2 + 0.3))) < tol * 1.3) return { kind: 'rotate', el: selItem };
      const c = itemCorners(selItem)[2];
      if (Math.hypot(P[0] - c[0], P[1] - c[1]) < tol * 1.3) return { kind: 'resize', el: selItem };
    }
    const selWall = p.walls.find(w => w.id === sel);
    if (selWall) for (const end of ['a', 'b']) if (Math.hypot(P[0] - selWall[end][0], P[1] - selWall[end][1]) < tol * 1.3) return { kind: 'wallEnd', el: selWall, end };
    const selSurf = p.surfaces.find(s => s.id === sel);
    if (selSurf) {
      for (let i = 0; i < selSurf.pts.length; i++) if (Math.hypot(P[0] - selSurf.pts[i][0], P[1] - selSurf.pts[i][1]) < tol * 1.3) return { kind: 'corner', el: selSurf, i };
      for (let i = 0; i < selSurf.pts.length; i++) {
        const a = selSurf.pts[i], b = selSurf.pts[(i + 1) % selSurf.pts.length];
        if (Math.hypot(P[0] - (a[0] + b[0]) / 2, P[1] - (a[1] + b[1]) / 2) < tol * 1.3) return { kind: 'addCorner', el: selSurf, i };
      }
    }
    if (filter !== 'structure') for (let i = p.items.length - 1; i >= 0; i--) {
      const it = p.items[i], [lx, ly] = itemLocal(it, P[0], P[1]);
      if (Math.abs(lx) <= it.w / 2 && Math.abs(ly) <= it.d / 2) return { kind: 'item', el: it };
    }
    if (filter === 'meubles') return null;
    for (const o of p.openings) {
      const w = p.walls.find(x => x.id === o.wall); if (!w) continue;
      const { d, t } = distToSeg(P, w.a, w.b);
      if (d < tol + (w.thickness ?? 0.1) / 2 && Math.abs(t * wallLength(w) - o.t) < o.width / 2) return { kind: 'opening', el: o, wall: w };
    }
    for (const w of p.walls) if (distToSeg(P, w.a, w.b).d < tol + (w.thickness ?? 0.1) / 2) return { kind: 'wall', el: w };
    for (let i = p.surfaces.length - 1; i >= 0; i--) if (pointInPolygon(P, p.surfaces[i].pts)) return { kind: 'surface', el: p.surfaces[i] };
    return null;
  }

  /** every wall end and ceiling corner sitting exactly on point q */
  function pointsAt(q) {
    const out = [];
    for (const w of app.project.walls) for (const e of ['a', 'b']) if (near(w[e], q)) out.push(w[e]);
    for (const s of app.project.surfaces) for (const c of s.pts) if (near(c, q)) out.push(c);
    return out;
  }
  function cornersOnSegment(a, b, exclude) {
    const out = [];
    for (const s of app.project.surfaces) for (const c of s.pts) if (!exclude.includes(c) && distToSeg(c, a, b).d < 0.003) out.push(c);
    return out;
  }

  // ---------------------------------------------------------------- input
  function evPoint(ev) { const r = canvas.getBoundingClientRect(); return [ev.clientX - r.left, ev.clientY - r.top]; }
  function finishChain() {
    if (chain?.kind === 'poly' && chain.pts.length >= 3) {
      const c = app.project.settings.ceiling;
      const s = newSurface(chain.pts.map(p => [...p]), 'Plafond', { ref: -1, hRef: c, hFar: c });
      app.project.surfaces.push(s); app.select(s.id); app.changed({ commit: true });
    }
    chain = null; draw();
  }

  canvas.addEventListener('pointerdown', ev => {
    canvas.setPointerCapture(ev.pointerId);
    const [sx, sy] = evPoint(ev), P = toPlan(sx, sy);
    if (ev.button === 1 || ev.button === 2 || spaceDown) {
      if (ev.button === 2 && chain) { finishChain(); return; }
      action = { kind: 'pan', sx, sy, ox: view.ox, oy: view.oy }; return;
    }
    const tool = app.tool;
    if (tool === 'wall' || tool === 'poly') {
      const last = chain?.pts[chain.pts.length - 1];
      const q = snapPoint(P, { ortho: ev.shiftKey && last ? last : null, axisFrom: last ? [last, ...(chain.pts.length > 1 ? [chain.pts[0]] : [])] : [] });
      if (!chain) { chain = { kind: tool, pts: [q] }; draw(); return; }
      if (tool === 'poly' && chain.pts.length >= 3 && near(q, chain.pts[0], 0.02)) { finishChain(); return; }
      if (Math.hypot(q[0] - last[0], q[1] - last[1]) > 0.02) {
        if (tool === 'wall') {
          const w = newWall([...last], [...q], app.project.settings);
          app.project.walls.push(w); app.select(w.id); app.changed({ commit: true });
        }
        chain.pts.push(q);
        if (tool === 'wall' && chain.pts.length > 2 && near(q, chain.pts[0], 0.02)) chain = null; // room closed
      }
      draw(); return;
    }
    if (tool === 'calibrate') {
      if (!calib?.a) { calib = { a: P }; draw(); return; }
      const d = Math.hypot(P[0] - calib.a[0], P[1] - calib.a[1]);
      const real = parseFloat((prompt('Distance réelle entre ces deux points (en mètres) ?', d.toFixed(2)) ?? '').replace(',', '.'));
      if (real > 0 && d > 0.01) app.calibrated(real / d, calib.a);
      calib = null; app.setTool('select'); draw(); return;
    }
    if (tool === 'slope' || tool === 'flat') { rectStart = snapPoint(P); return; }
    if (['window', 'door', 'arch', 'niche'].includes(tool)) {
      let best = null, bd = 0.4;
      for (const w of app.project.walls) { if (isHanging(w)) continue; const { d, t } = distToSeg(P, w.a, w.b); if (d < bd) { bd = d; best = { w, t: t * wallLength(w) }; } }
      if (best) {
        const o = newOpening(best.w.id, snapV(best.t), tool);
        if (tool === 'arch') { o.width = 1.0; o.height = 1.25; o.sill = 1.0; }
        app.project.openings.push(o); app.select(o.id); app.changed({ commit: true });
      }
      return;
    }
    if (tool === 'item') {
      const it = newItem(app.itemType, snapV(P[0]), snapV(P[1]), CATALOG);
      app.prepareItem?.(it);
      if (app.project.settings.magnet) snapItemToWalls(app.project, it);
      app.project.items.push(it); app.select(it.id); app.changed({ commit: true });
      if (!ev.shiftKey) app.setTool('select');   // Shift: keep placing copies
      return;
    }
    // ---- select tool
    const hit = hitTest(P);
    if (!hit) { app.select(null); action = { kind: 'pan', sx, sy, ox: view.ox, oy: view.oy }; return; }
    if (!['rotate', 'resize', 'wallEnd', 'corner', 'addCorner'].includes(hit.kind)) app.select(hit.el.id);
    const start = [snapV(P[0]), snapV(P[1])];
    if (hit.kind === 'item') action = { kind: 'moveItem', el: hit.el, dx: hit.el.x - P[0], dy: hit.el.y - P[1] };
    else if (hit.kind === 'rotate') action = { kind: 'rotate', el: hit.el };
    else if (hit.kind === 'resize') action = { kind: 'resize', el: hit.el };
    else if (hit.kind === 'wallEnd') {
      const q = hit.el[hit.end];
      const axisFrom = app.project.walls.flatMap(w => (near(w.a, q) ? [w.b] : near(w.b, q) ? [w.a] : []));
      action = { kind: 'point', targets: pointsAt(q), axisFrom };
    } else if (hit.kind === 'corner') {
      const s = hit.el, n = s.pts.length;
      action = { kind: 'point', targets: pointsAt(s.pts[hit.i]).filter(t => app.project.surfaces.some(x => x.pts.includes(t))), axisFrom: [s.pts[(hit.i + n - 1) % n], s.pts[(hit.i + 1) % n]] };
    }
    else if (hit.kind === 'addCorner') {
      const s = hit.el, a = s.pts[hit.i], b = s.pts[(hit.i + 1) % s.pts.length];
      const c = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
      s.pts.splice(hit.i + 1, 0, c);
      if (s.ref > hit.i) s.ref++;
      action = { kind: 'point', targets: [c], added: true };
    } else if (hit.kind === 'opening') action = { kind: 'moveOpening', el: hit.el, wall: hit.wall };
    else if (hit.kind === 'wall') {
      const w = hit.el;
      const ends = [...pointsAt(w.a), ...pointsAt(w.b)];
      // walls ending ON this wall (T junctions) and ceiling corners on it follow as well
      const tees = app.project.walls.flatMap(o => (o === w ? [] : ['a', 'b'].map(e => o[e]).filter(e => !ends.includes(e) && distToSeg(e, w.a, w.b).d < 0.003)));
      const targets = [...new Set([...ends, ...tees, ...cornersOnSegment(w.a, w.b, ends)])];
      const L = wallLength(w) || 1, n = [-(w.b[1] - w.a[1]) / L, (w.b[0] - w.a[0]) / L];
      action = { kind: 'moveWall', w, n, c0: w.a[0] * n[0] + w.a[1] * n[1], targets, orig: targets.map(t => [...t]), grab: [...w.a], pointer: P };
    } else if (hit.kind === 'surface') {
      const nearest = hit.el.pts.reduce((m, q) => (Math.hypot(q[0] - P[0], q[1] - P[1]) < Math.hypot(m[0] - P[0], m[1] - P[1]) ? q : m));
      action = { kind: 'moveSet', start, targets: hit.el.pts, orig: hit.el.pts.map(t => [...t]), grab: [...nearest], pointer: P };
    }
    action.moved = false;
  });

  canvas.addEventListener('pointermove', ev => {
    const [sx, sy] = evPoint(ev), P = toPlan(sx, sy);
    hover = P; shiftDown = ev.shiftKey;
    if (!action) { draw(); return; }
    const a = action;
    if (a.kind === 'pan') { view.ox = a.ox + sx - a.sx; view.oy = a.oy + sy - a.sy; draw(); return; }
    a.moved = true;
    if (a.kind === 'moveItem') {
      a.el.x = snapV(P[0] + a.dx); a.el.y = snapV(P[1] + a.dy);
      if (app.project.settings.magnet && !ev.altKey) snapItemToWalls(app.project, a.el);
      lastSnap = null;
    } else if (a.kind === 'rotate') {
      let deg = (Math.atan2(P[0] - a.el.x, P[1] - a.el.y) * 180) / Math.PI;
      deg = ev.shiftKey ? deg : Math.round(deg / 15) * 15;
      a.el.rot = ((Math.round(deg * 10) / 10) % 360 + 360) % 360;
    } else if (a.kind === 'resize') {
      const [lx, ly] = itemLocal(a.el, P[0], P[1]);
      const { r, f } = itemAxes(a.el);
      const ox = -a.el.w / 2, oy = -a.el.d / 2;
      const nw = Math.max(0.05, snapV(lx - ox)), nd = Math.max(0.05, snapV(ly - oy));
      const cxl = ox + nw / 2, cyl = oy + nd / 2;
      a.el.x += r[0] * cxl + f[0] * cyl; a.el.y += r[1] * cxl + f[1] * cyl;
      a.el.w = nw; a.el.d = nd;
    } else if (a.kind === 'point') {
      const q = ev.altKey ? [snapV(P[0]), snapV(P[1])] : snapPoint(P, { exclude: a.targets, axisFrom: a.axisFrom ?? [] });
      for (const t of a.targets) { t[0] = q[0]; t[1] = q[1]; }
    } else if (a.kind === 'moveOpening') {
      const { t } = distToSeg(P, a.wall.a, a.wall.b);
      a.el.t = snapV(t * wallLength(a.wall));
    } else if (a.kind === 'moveWall' && !ev.altKey) {
      const d = (P[0] - a.pointer[0]) * a.n[0] + (P[1] - a.pointer[1]) * a.n[1];
      const c = snapWallOffset(a, a.c0 + d);
      const dd = c - a.c0;
      a.targets.forEach((t, i) => { t[0] = +(a.orig[i][0] + a.n[0] * dd).toFixed(4); t[1] = +(a.orig[i][1] + a.n[1] * dd).toFixed(4); });
    } else if (a.kind === 'moveSet' || a.kind === 'moveWall') {
      // the grabbed point sticks to other walls / faces / corners; everything moves with it
      const q = snapPoint([a.grab[0] + P[0] - a.pointer[0], a.grab[1] + P[1] - a.pointer[1]], { exclude: a.targets });
      const dx = q[0] - a.grab[0], dy = q[1] - a.grab[1];
      a.targets.forEach((t, i) => { t[0] = +(a.orig[i][0] + dx).toFixed(4); t[1] = +(a.orig[i][1] + dy).toFixed(4); });
    }
    app.changed({ live: true });
    draw();
  });

  canvas.addEventListener('pointerup', ev => {
    const [sx, sy] = evPoint(ev), P = toPlan(sx, sy);
    if (rectStart) {
      const e = snapPoint(P);
      const x0 = Math.min(rectStart[0], e[0]), x1 = Math.max(rectStart[0], e[0]), y0 = Math.min(rectStart[1], e[1]), y1 = Math.max(rectStart[1], e[1]);
      rectStart = null;
      if (x1 - x0 > 0.05 && y1 - y0 > 0.05) {
        const c = app.project.settings.ceiling;
        const pts = [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
        const surf = app.tool === 'flat'
          ? newSurface(pts, 'Plafond plat', { ref: -1, hRef: c, hFar: c })
          : newSurface(pts, 'Rampant', { ref: 2, hRef: 1.0, hFar: c });   // low edge = bottom of the rectangle
        app.project.surfaces.push(surf); app.select(surf.id); app.changed({ commit: true });
      }
      draw(); return;
    }
    if (action && action.kind !== 'pan' && (action.moved || action.added)) app.changed({ commit: true });
    lastSnap = null;
    action = null;
    draw();
  });
  canvas.addEventListener('dblclick', () => { if (chain) finishChain(); });
  canvas.addEventListener('contextmenu', e => e.preventDefault());
  canvas.addEventListener('pointerleave', () => { hover = null; draw(); });
  canvas.addEventListener('wheel', ev => {
    ev.preventDefault();
    const [sx, sy] = evPoint(ev), P = toPlan(sx, sy);
    view.scale = Math.max(8, Math.min(600, view.scale * (ev.deltaY < 0 ? 1.15 : 1 / 1.15)));
    view.ox = sx - P[0] * view.scale; view.oy = sy - P[1] * view.scale;
    draw();
  }, { passive: false });
  window.addEventListener('keydown', e => {
    shiftDown = e.shiftKey;
    if (e.target.closest?.('input,select,textarea')) return;
    if (e.code === 'Space') spaceDown = true;
    if (e.code === 'Escape') { if (chain?.kind === 'poly') finishChain(); chain = null; rectStart = null; calib = null; draw(); }
    if (e.code === 'Enter' && chain) finishChain();
  });
  window.addEventListener('keyup', e => { shiftDown = e.shiftKey; if (e.code === 'Space') spaceDown = false; });
  let fitted = false;
  new ResizeObserver(() => { if (!fitted && canvas.clientWidth > 200) { fitted = true; fit(); } else draw(); }).observe(canvas);

  return { draw, fit, toScreen, cancel() { chain = null; rectStart = null; calib = null; draw(); }, isBusy: () => !!chain };
}
