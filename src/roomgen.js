import { newSurface, newWall } from './model.js';

/**
 * Starter rooms for the "Nouvelle pièce" wizard.
 *  type: 'rect' (flat ceiling) | 'combles2' (two slopes + flat strip) | 'combles1' (single slope)
 *  length runs along the ridge; ridge: 'x' (horizontal on the plan) or 'y'.
 */
export function generateRoom(o, settings) {
  const { type, length: L, width: W, ceiling, kneeA, kneeB, flat, x0 = 0, y0 = 0, ridge = 'x' } = o;
  const P = (u, v) => (ridge === 'x' ? [x0 + u, y0 + v] : [x0 + v, y0 + u]);
  const s = { ...settings, ceiling };
  const corners = [P(0, 0), P(L, 0), P(L, W), P(0, W)];
  const walls = corners.map((c, i) => newWall([...c], [...corners[(i + 1) % 4]], s));
  const surfaces = [];
  const rect = (v0, v1) => [P(0, v0), P(L, v0), P(L, v1), P(0, v1)];
  // edge indices of rect(): 0 = (0,v0)→(L,v0) ; 2 = (L,v1)→(0,v1)
  if (type === 'rect') {
    surfaces.push(newSurface(rect(0, W), 'Plafond', { ref: -1, hRef: ceiling, hFar: ceiling }));
  } else if (type === 'combles1') {
    surfaces.push(newSurface(rect(0, W), 'Rampant', { ref: 0, hRef: kneeA, hFar: ceiling }));
  } else {
    const f = Math.max(0, Math.min(W - 0.2, flat));
    const run = (W - f) / 2;
    surfaces.push(newSurface(rect(0, run), 'Rampant A', { ref: 0, hRef: kneeA, hFar: ceiling }));
    if (f > 0.01) surfaces.push(newSurface(rect(run, run + f), 'Plafond plat', { ref: -1, hRef: ceiling, hFar: ceiling }));
    surfaces.push(newSurface(rect(run + f, W), 'Rampant B', { ref: 2, hRef: kneeB, hFar: ceiling }));
  }
  return { walls, surfaces };
}
