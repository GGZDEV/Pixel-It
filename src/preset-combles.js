import { defaultSettings, uid } from './model.js';
import { CATALOG } from './furniture.js';

// The attic room, from the ArchiFacile sketch (7.07 × 4.04 m) and the photos.
// X → toward the arched window, Y ↓ toward the green side.
export function presetCombles() {
  const s = { ...defaultSettings(), ceiling: 2.5 };
  const GREEN = '#a7b796', WHITE = '#efebe3', SLAT = '#a77a52', CREPI = '#f1eee8';
  const wall = (a, b, style, color, extra = {}) => ({ id: uid(), kind: 'wall', a, b, mode: 'auto', h0: 2.5, h1: 2.5, base0: 0, base1: 0, side: 'auto', style, color, thickness: 0.1, ...extra });
  // ceiling planes: ref = edge index at hRef, the far side at hFar (-1 = flat)
  const surf = (name, pts, ref, hRef, hFar = hRef) => ({ id: uid(), kind: 'surface', name, pts, ref, hRef, hFar, style: 'peinture', color: '#f4f1ea' });
  // a hanging gable cheek between two roof planes
  const cheek = (a, b, base0, h0, base1, h1) => wall(a, b, 'peinture', GREEN, { mode: 'fixed', base0, h0, base1, h1, side: 'centre', thickness: 0.06 });

  const walls = {
    north: wall([0, 0], [7.07, 0], 'peinture', WHITE),
    east: wall([7.07, 0], [7.07, 3.07], 'bardage', SLAT),
    blockFront: wall([7.07, 3.07], [6.05, 3.07], 'peinture', GREEN),
    blockSide: wall([6.05, 3.07], [6.05, 4.04], 'peinture', GREEN),
    south: wall([6.05, 4.04], [0.89, 4.04], 'peinture', GREEN),
    closetSide: wall([0.89, 4.04], [0.89, 3.07], 'peinture', GREEN),
    closetFront: wall([0.89, 3.07], [0, 3.07], 'peinture', GREEN),
    westGreen: wall([0, 3.07], [0, 2.55], 'peinture', GREEN),
    west: wall([0, 2.55], [0, 0], 'bardage', SLAT),
    // stair box: thickness goes into the box
    stairW: wall([1.68, 0], [1.68, 0.95], 'peinture', WHITE, { side: 'gauche' }),
    stairFront: wall([1.68, 0.95], [3.33, 0.95], 'crepi', CREPI, { side: 'gauche' }),
    stairE: wall([3.33, 0.95], [3.33, 0], 'crepi', CREPI, { side: 'gauche' }),
    cheekBacs: cheek([0.89, 3.07], [1.9, 3.07], 1.1, 1.1, 1.1, 2.5),
    cheekFauteuil: cheek([1.9, 2.3], [1.9, 3.07], 2.5, 2.5, 1.1, 2.5),
  };
  const surfaces = [
    surf('Rampant côté bureau', [[0, 0], [7.07, 0], [7.07, 1], [0, 1]], 0, 0.95, 2.5),
    surf('Plafond plat', [[0, 1], [7.07, 1], [7.07, 2.3], [0, 2.3]], -1, 2.5),
    surf('Rampant au-dessus du fauteuil', [[0, 2.3], [1.9, 2.3], [1.9, 3.07], [0, 3.07]], 2, 1.1, 2.5),
    surf('Croupe au-dessus des bacs', [[0.89, 3.07], [1.9, 3.07], [1.9, 4.04], [0.89, 4.04]], 3, 1.1, 2.5),
    surf("Plafond jusqu'au mur vert", [[1.9, 2.3], [5.9, 2.3], [4.6, 4.04], [1.9, 4.04]], -1, 2.5),
    surf('Noue derrière le secrétaire', [[5.9, 2.3], [5.9, 4.04], [4.6, 4.04]], 2, 2.5, 1.25),
    surf('Rampant côté canapé', [[5.9, 2.3], [7.07, 2.3], [7.07, 4.04], [5.9, 4.04]], 2, 1.25, 2.5),
  ];
  const op = (w, t, type, width, height, sill) => ({ id: uid(), kind: 'opening', wall: w.id, type, t, width, height, sill, color: '#f4f2ec', bars: type === 'window' || type === 'arch' ? 1 : 0 });
  const openings = [
    op(walls.west, 2.55 - 1.68, 'window', 1.0, 1.15, 1.0),
    op(walls.east, 1.7, 'arch', 1.0, 1.25, 1.1),
    op(walls.stairFront, 1.0, 'door', 0.8, 2.04, 0),
    op(walls.south, 6.05 - 4.155, 'niche', 0.87, 2.3, 0),
  ];
  const item = (type, label, x, y, o = {}) => ({ id: uid(), kind: 'item', type, label, x, y, rot: 0, elev: 0, w: 0.5, d: 0.5, h: 0.5, color: '#b09070', color2: '#333333', ...structuredClone(CATALOG[type]?.defaults ?? {}), ...o });
  const items = [
    // ---- long desk along the white knee wall (photos 0, 9)
    item('bureau', 'Bureau', 5.23, 0.34, { w: 3.65, d: 0.68, color: '#d9c29a', color2: '#f3f3f1' }),
    item('caisson_tiroirs', 'Caisson 5 tiroirs', 3.62, 0.36, { h: 0.71 }),
    item('caisson_roulettes', 'Caisson à roulettes', 4.08, 0.38),
    item('poubelle', 'Corbeille', 4.6, 0.32),
    item('meuble_porte', 'Meuble blanc', 6.75, 0.36, { h: 0.71 }),
    item('imprimante', 'Imprimante', 3.72, 0.3),
    item('classeurs', 'Classeurs', 4.3, 0.18, { w: 0.35 }),
    item('pile_livres', 'Livres', 4.85, 0.22),
    item('ecran', 'Écran', 5.65, 0.16, { w: 0.4, h: 0.35, color2: '#7fb5e8' }),
    item('trieur', 'Trieurs', 6.45, 0.22),
    item('lampe_cylindre', 'Lampe cylindre', 6.05, 0.15),
    item('chaise_gaming', 'Chaise gaming', 5.45, 0.95, { rot: 180 }),
    item('etagere_bambou', 'Étagère bambou', 3.5, 0.95, { rot: 90 }),
    item('panier_osier', 'Grand panier', 3.88, 1.0),
    item('marchepied', 'Marchepied', 3.8, 1.5, { rot: 90 }),
    // ---- sofa end under the arched window (photo 1)
    item('canape_modulable', 'Canapé modulable 6 pièces', 6.25, 1.9, { w: 2.0, d: 1.6, rot: 270 }),
    item('coussin', 'Coussin géométrique', 6.5, 1.25, { rot: 270, elev: 0.36, color: '#e3b65a' }),
    item('coussin', 'Coussin bleu canard', 6.25, 1.5, { rot: 250, elev: 0.36, color: '#3f5a5c' }),
    item('coussin', 'Coussin moutarde', 6.5, 1.75, { rot: 270, elev: 0.36, color: '#e5b13a' }),
    item('coussin', 'Coussin noir', 6.55, 2.15, { rot: 270, elev: 0.36, color: '#1c1f26' }),
    item('coussin', 'Coussin tricot', 6.2, 2.3, { rot: 300, elev: 0.36, color: '#f1ece2' }),
    item('coussin', 'Coussin « Imported Cacao »', 6.35, 2.6, { rot: 260, elev: 0.36, color: '#c9a36a' }),
    item('peluche_dino', 'Peluche dino', 6.7, 2.4, { rot: 270, elev: 0.36 }),
    item('peluche_lapin', 'Peluche lapin', 6.75, 2.75, { rot: 270, elev: 0.36 }),
    item('peluche_paresseux', 'Peluche paresseux', 6.72, 1.0, { rot: 270, elev: 0.36 }),
    item('table_appoint_panier', "Table d'appoint", 6.8, 0.74),
    item('vase_fleurs', 'Tournesols', 6.84, 0.7, { elev: 0.5 }),
    item('boite_rotin', 'Boîte rotin', 6.72, 0.84, { elev: 0.5, w: 0.16, d: 0.16 }),
    item('pouf_osier', 'Pouf osier', 5.15, 0.9),
    item('plaid_moumoute', 'Plaid moumoute', 5.75, 3.25),
    // ---- gaming corner (photos 12, 13)
    item('bureau_angle', 'Bureau gaming', 0.83, 0.6, { w: 1.65, d: 1.2 }),
    item('ecran', 'Écran', 0.4, 0.17, { color2: '#26324a' }),
    item('ecran', 'Écran', 1.0, 0.2),
    item('lampe', 'Lampe champignon', 1.45, 0.3),
    item('clavier_souris', 'Clavier + souris', 0.85, 0.5),
    item('pc_tour', 'PC', 1.2, 0.32),
    item('chaise_ergo', 'Fauteuil ergonomique', 0.8, 1.15, { rot: 180 }),
    item('panneau_mural', 'Panneau mural', 1.64, 0.5, { rot: 270 }),
    item('casque', 'Casque', 1.62, 0.78, { rot: 270, elev: 0.82 }),
    item('meuble_bas_ouvert', 'Meuble bas', 2.0, 1.14, { w: 0.62, d: 0.36 }),
    // ---- shelves, recliner, Trofast (photos 4, 8)
    item('etagere_echelle', 'Étagère haute', 1.39, 1.62, { w: 0.78, d: 0.3, h: 1.4, rot: 270 }),
    item('etagere_cases', 'Étagère à cases', 1.75, 1.62, { w: 0.78, d: 0.33, h: 0.98, rot: 90 }),
    item('plante_tombante', 'Plante tombante', 1.75, 1.35, { elev: 0.98 }),
    item('plante_tombante', 'Plante tombante', 1.75, 1.9, { elev: 0.98 }),
    item('fauteuil_relax', 'Fauteuil relax', 0.55, 2.7, { rot: 90 }),
    item('valise', 'Valise vintage', 1.2, 2.75, { rot: 90 }),
    item('tapis', 'Tapis jute', 1.3, 2.35, { w: 1.0, d: 1.0 }),
    item('radiateur_huile', 'Radiateur bain d\'huile', 0.3, 2.05, { rot: 90 }),
    item('bacs', 'Meuble à bacs', 1.12, 3.56, { rot: 90 }),
    item('rideau', 'Rideaux occultants', 0.12, 1.68, { w: 1.15, d: 0.06, h: 1.3, elev: 0.98, color: '#2a1c1a', rot: 90 }),
    // ---- green side (photo 2)
    item('rideau', 'Rideau beige', 4.155, 3.96, { w: 1.17, d: 0.08, h: 2.32 }),
    item('secretaire', 'Secrétaire', 5.15, 3.8, { rot: 180 }),
    item('ficus', 'Ficus', 5.25, 3.86, { elev: 1.2, h: 0.62 }),
    item('enceinte', 'Enceinte', 4.95, 3.86, { elev: 1.2 }),
    // ---- lights
    item('suspension', 'Suspension osier', 2.1, 1.65),
    item('suspension', 'Suspension osier', 5.0, 1.65),
  ];
  return { version: 2, name: 'Mes combles', settings: s, walls: Object.values(walls), surfaces, openings, items };
}
