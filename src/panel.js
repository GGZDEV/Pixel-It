import { CATALOG } from './furniture.js';
import { STYLES } from './textures.js';
import { isHanging, surfaceCornerHeights, surfaceSlope, wallLength, wallProfile, weldStructure } from './geometry.js';
import { allElements, findById } from './model.js';

const styleOptions = Object.entries(STYLES).map(([k, v]) => [k, v.label]);
const KIND_LABEL = { wall: 'Mur', surface: 'Plafond / rampant', opening: 'Ouverture', item: 'Meuble' };
const letter = i => String.fromCharCode(65 + i);

/**
 * Right-hand properties panel. Re-rendered when the selection changes;
 * `refresh()` updates the values in place while dragging.
 */
export function createPanel(root, app) {
  let fields = [];

  function render() {
    const scroll = root.scrollTop;
    root.innerHTML = '';
    fields = [];
    const el = app.selectedId ? findById(app.project, app.selectedId) : null;
    if (!el) renderSettings(); else renderElement(el);
    renderList();
    root.scrollTop = scroll;
  }

  function section(title) {
    const s = document.createElement('div'); s.className = 'section';
    const h = document.createElement('h3'); h.textContent = title; s.appendChild(h);
    root.appendChild(s); return s;
  }
  function help(parent, html) { parent.insertAdjacentHTML('beforeend', `<p class="help">${html}</p>`); }
  /** field bound to get/set; live update while typing, history commit on change */
  function field(parent, label, type, get, set, opts = {}) {
    const row = document.createElement('label'); row.className = 'row';
    const span = document.createElement('span'); span.textContent = label; row.appendChild(span);
    let input;
    if (type === 'select') {
      input = document.createElement('select');
      for (const [v, l] of opts.options) { const o = document.createElement('option'); o.value = v; o.textContent = l; input.appendChild(o); }
    } else {
      input = document.createElement('input');
      input.type = type;
      if (type === 'number') { input.step = opts.step ?? 0.01; if (opts.min !== undefined) input.min = opts.min; }
    }
    const read = () => (type === 'checkbox' ? input.checked : type === 'number' ? parseFloat(String(input.value).replace(',', '.')) : input.value);
    const write = () => { const v = get(); if (type === 'checkbox') input.checked = !!v; else if (document.activeElement !== input) input.value = type === 'number' ? +(+v).toFixed(3) : v; };
    write();
    const apply = commit => { const v = read(); if (type === 'number' && !Number.isFinite(v)) return; set(v); app.changed({ commit, live: !commit, rebuildPanel: !!opts.rerender }); };
    input.addEventListener('input', () => { if (type !== 'select' && type !== 'checkbox') apply(false); });
    input.addEventListener('change', () => apply(true));
    row.appendChild(input); parent.appendChild(row);
    fields.push(write);
    return input;
  }
  function button(parent, text, onClick, cls = '') {
    const b = document.createElement('button'); b.textContent = text; b.className = `btn ${cls}`; b.addEventListener('click', onClick); parent.appendChild(b); return b;
  }
  function actions(parent) { const d = document.createElement('div'); d.className = 'actions'; parent.appendChild(d); return d; }

  // ---------------------------------------------------------------- project
  function renderSettings() {
    const p = app.project, s = p.settings;
    const room = section('Pièce');
    const a = actions(room);
    button(a, '＋ Nouvelle pièce…', () => app.openRoomWizard());
    button(a, 'Plan de fond…', () => app.importBackground());
    const w = actions(room);
    button(w, '🧲 Recoller les coins', () => {
      const n = weldStructure(app.project);
      app.changed({ commit: true, rebuildPanel: true });
      app.toast?.(n ? `${n} coin(s) recollé(s) sur les murs.` : 'Rien à recoller : tout est déjà aligné.');
    });
    help(room, '« Recoller » aligne les extrémités de murs et les coins de rampants décalés de quelques cm. À faire si un mur dépasse d\'un rampant ou si un trou apparaît.');
    field(room, 'Nom', 'text', () => p.name, v => { p.name = v; });
    field(room, 'Plafond par défaut (m)', 'number', () => s.ceiling, v => { s.ceiling = v; });
    field(room, 'Épaisseur des murs', 'number', () => s.wallThickness, v => { s.wallThickness = v; });
    field(room, 'Sol', 'select', () => s.floorStyle, v => { s.floorStyle = v; }, { options: styleOptions });
    field(room, 'Couleur du sol', 'color', () => s.floorColor, v => { s.floorColor = v; });
    field(room, 'Forme du sol', 'select', () => s.floorMode ?? 'auto', v => { s.floorMode = v; }, { options: [['auto', 'Suit les murs fermés'], ['rect', 'Rectangle englobant']] });

    const bg = app.background;
    if (bg?.src) {
      const b = section('Plan de fond');
      field(b, 'Visible', 'checkbox', () => bg.visible !== false, v => { bg.visible = v; app.saveBackground(); });
      field(b, 'Opacité', 'number', () => bg.opacity ?? 0.5, v => { bg.opacity = Math.max(0, Math.min(1, v)); app.saveBackground(); }, { step: 0.05 });
      field(b, 'Position X', 'number', () => bg.x, v => { bg.x = v; app.saveBackground(); });
      field(b, 'Position Y', 'number', () => bg.y, v => { bg.y = v; app.saveBackground(); });
      const ba = actions(b);
      button(ba, 'Mettre à l\'échelle', () => app.setTool('calibrate'));
      button(ba, 'Retirer', () => app.removeBackground(), 'danger');
      help(b, '<b>Mettre à l\'échelle</b> : clique deux points dont tu connais la distance (une cote du plan), puis tape-la.');
    }

    const v = section('Affichage 3D');
    field(v, 'Murs', 'select', () => s.walls, x => { s.walls = x; }, { options: [['coupe', 'Coupe auto (côté caméra ouvert)'], ['tous', 'Tous visibles'], ['bas', 'Murs bas (35 cm)']] });
    field(v, 'Toit / rampants', 'select', () => s.roof, x => { s.roof = x; }, { options: [['coupe', 'Coupe auto (côté caméra ouvert)'], ['visible', 'Toujours visible'], ['cache', 'Caché']] });
    help(v, '<b>Coupe auto</b> : un mur ou un pan de toit est caché quand la caméra est <b>de son côté extérieur</b>, c\'est-à-dire entre toi et la pièce. Tourne autour de la pièce : le côté le plus proche s\'ouvre. Les cloisons intérieures (cage d\'escalier…) restent toujours affichées. Pour cacher un élément précis, coche « Masquer en 3D » dans ses propriétés.');
    field(v, 'Taille des pixels', 'number', () => s.pixelSize, x => { s.pixelSize = Math.max(1, Math.min(8, Math.round(x))); }, { step: 1, min: 1 });
    field(v, 'Contours', 'checkbox', () => s.outlines, x => { s.outlines = x; });
    field(v, 'Soleil', 'number', () => s.sun, x => { s.sun = x; }, { step: 0.1, min: 0 });

    const g = section('Placement');
    field(g, 'Grille', 'select', () => String(s.snap), x => { s.snap = parseFloat(x); }, { options: [['0.01', '1 cm'], ['0.05', '5 cm'], ['0.1', '10 cm'], ['0.25', '25 cm']] });
    field(g, 'Coller les meubles aux murs', 'checkbox', () => s.magnet, x => { s.magnet = x; });
    help(g, 'Alt pendant le déplacement = sans aimant. Flèches = décaler l\'élément sélectionné (Maj = ×10).');

    const h = section('Aide');
    help(h, `<b>Mur</b> : clique point par point ; reviens au premier point pour fermer, ou double-clic / Échap. Maj = droit.<br>
      <b>Déplacer un mur</b> : les murs reliés suivent, et les coins de plafond posés dessus aussi.<br>
      <b>Rampant</b> : glisse un rectangle, puis choisis l'arête basse et les deux hauteurs. Le pan reste toujours plan.<br>
      <b>Plafond libre</b> : clique les coins un par un, Entrée pour finir. Le « + » au milieu d'une arête ajoute un coin.<br>
      <b>Ouvertures</b> : clique sur un mur. <b>Meubles</b> : clique dans le catalogue puis sur le plan (Maj = en poser plusieurs).<br>
      Clic droit / molette = déplacer et zoomer la vue. Suppr, Ctrl+D, R (90°), Ctrl+Z / Ctrl+Y.`);
  }

  // ---------------------------------------------------------------- one element
  function renderElement(el) {
    const head = section(KIND_LABEL[el.kind]);
    const a = actions(head);
    button(a, 'Dupliquer', () => app.duplicate(el.id));
    button(a, 'Supprimer', () => app.remove(el.id), 'danger');
    field(head, 'Masquer en 3D', 'checkbox', () => !!el.hidden, v => { el.hidden = v; });

    if (el.kind === 'wall') {
      field(head, 'Hauteur', 'select', () => (isHanging(el) ? 'hang' : el.mode), v => {
        if (v === 'hang') { el.mode = 'fixed'; el.base0 = el.base0 || 1.0; el.base1 = el.base1 || 1.0; }
        else {
          if (v === 'fixed' && el.mode !== 'fixed') { const pr = wallProfile(app.project, el); el.h0 = +pr[0][1].toFixed(3); el.h1 = +pr[pr.length - 1][1].toFixed(3); }
          el.mode = v; if (v === 'fixed') { el.base0 = 0; el.base1 = 0; }
        }
      }, { rerender: true, options: [['auto', 'Auto (jusqu\'au plafond)'], ['fixed', 'Fixe (depuis le sol)'], ['hang', 'Suspendu (pan de pignon)']] });
      if (el.mode !== 'fixed') {
        const prof = wallProfile(app.project, el);
        help(head, `Haut actuel : <b>${prof[0][1].toFixed(2)} m</b> au début → <b>${prof[prof.length - 1][1].toFixed(2)} m</b> à la fin (il suit le plafond / rampant au-dessus). S'il dépasse d'un rampant, utilise 🧲 Recoller (panneau sans sélection) ou passe en « Fixe ».`);
      }
      if (el.mode === 'fixed') {
        field(head, 'Haut au début', 'number', () => el.h0, v => { el.h0 = v; });
        field(head, 'Haut à la fin', 'number', () => el.h1, v => { el.h1 = v; });
        if (isHanging(el)) {
          field(head, 'Bas au début', 'number', () => el.base0, v => { el.base0 = v; });
          field(head, 'Bas à la fin', 'number', () => el.base1, v => { el.base1 = v; });
          help(head, 'Un mur suspendu ferme le triangle entre deux rampants (joue de lucarne, pignon). Il ne compte pas pour le sol.');
        }
      }
      field(head, 'Matière', 'select', () => el.style, v => { el.style = v; }, { options: styleOptions });
      field(head, 'Couleur', 'color', () => el.color, v => { el.color = v; });
      field(head, 'Épaisseur', 'number', () => el.thickness, v => { el.thickness = v; });
      field(head, "Côté de l'épaisseur", 'select', () => el.side ?? 'auto', v => { el.side = v; }, { options: [['auto', "Auto (vers l'extérieur)"], ['centre', 'Centrée sur le trait'], ['gauche', 'À gauche (début → fin)'], ['droite', 'À droite (début → fin)']] });
      if (!isHanging(el)) {
        const r = section('Rampant sur ce mur');
        const st = { low: Math.min(el.h0 ?? 1, 1.0), high: app.project.settings.ceiling, depth: 1.5 };
        field(r, 'Hauteur contre le mur', 'number', () => st.low, v => { st.low = v; });
        field(r, 'Hauteur en haut de la pente', 'number', () => st.high, v => { st.high = v; });
        field(r, 'Profondeur vers la pièce', 'number', () => st.depth, v => { st.depth = v; });
        button(r, '＋ Créer le rampant', () => app.slopeFromWall(el.id, st), 'active');
        help(r, 'Crée un pan qui part de ce mur et monte vers l\'intérieur de la pièce. Tu peux ensuite déplacer ses coins sur le plan.');
      }
      const t = actions(head);
      button(t, 'Couper en deux', () => app.splitWall(el.id));
      button(t, 'Inverser le sens', () => { [el.a, el.b] = [el.b, el.a]; [el.h0, el.h1] = [el.h1, el.h0]; [el.base0, el.base1] = [el.base1, el.base0]; for (const o of app.project.openings) if (o.wall === el.id) o.t = wallLength(el) - o.t; app.changed({ commit: true }); });
      const pos = section('Position');
      field(pos, 'Début X', 'number', () => el.a[0], v => { el.a[0] = v; });
      field(pos, 'Début Y', 'number', () => el.a[1], v => { el.a[1] = v; });
      field(pos, 'Fin X', 'number', () => el.b[0], v => { el.b[0] = v; });
      field(pos, 'Fin Y', 'number', () => el.b[1], v => { el.b[1] = v; });
      field(pos, 'Longueur', 'number', () => wallLength(el), v => {
        const L = wallLength(el) || 1; if (v <= 0.01) return;
        el.b = [el.a[0] + ((el.b[0] - el.a[0]) * v) / L, el.a[1] + ((el.b[1] - el.a[1]) * v) / L];
      });
    }

    if (el.kind === 'surface') {
      field(head, 'Nom', 'text', () => el.name, v => { el.name = v; });
      field(head, 'Matière', 'select', () => el.style, v => { el.style = v; }, { options: styleOptions });
      field(head, 'Couleur', 'color', () => el.color, v => { el.color = v; });
      const pl = section('Forme du pan');
      const n = el.pts.length;
      field(pl, 'Type', 'select', () => (el.ref >= 0 ? 'slope' : 'flat'), v => {
        if (v === 'flat') { el.ref = -1; el.hFar = el.hRef; } else if (el.ref < 0) { el.ref = 0; el.hFar = el.hRef + 1; }
      }, { rerender: true, options: [['flat', 'Plat (horizontal)'], ['slope', 'Incliné (rampant)']] });
      if (el.ref >= 0) {
        field(pl, 'Arête de référence', 'select', () => String(el.ref % n), v => { el.ref = +v; }, { options: el.pts.map((_, i) => [String(i), `${letter(i)} → ${letter((i + 1) % n)}`]) });
        field(pl, 'Hauteur de cette arête', 'number', () => el.hRef, v => { el.hRef = v; });
        field(pl, 'Hauteur du côté opposé', 'number', () => el.hFar, v => { el.hFar = v; });
        const info = document.createElement('p'); info.className = 'help'; pl.appendChild(info);
        const upd = () => { info.innerHTML = `Pente : <b>${surfaceSlope(el).toFixed(1)}°</b>. L'arête choisie est en orange sur le plan ; la flèche descend.`; };
        upd(); fields.push(upd);
      } else field(pl, 'Hauteur', 'number', () => el.hRef, v => { el.hRef = v; el.hFar = v; });

      const cs = section('Coins (en plan)');
      const hs = () => surfaceCornerHeights(el);
      el.pts.forEach((q, i) => {
        const row = document.createElement('div'); row.className = 'triple corner';
        const lab = document.createElement('span'); lab.textContent = letter(i); row.appendChild(lab);
        for (let k = 0; k < 2; k++) {
          const input = document.createElement('input'); input.type = 'number'; input.step = 0.01; input.title = k ? 'Y' : 'X';
          const write = () => { if (document.activeElement !== input) input.value = +q[k].toFixed(3); };
          write(); fields.push(write);
          input.addEventListener('input', () => { const v = parseFloat(input.value); if (Number.isFinite(v)) { q[k] = v; app.changed({ live: true }); } });
          input.addEventListener('change', () => app.changed({ commit: true }));
          row.appendChild(input);
        }
        const h = document.createElement('span'); h.className = 'corner-h';
        const wh = () => { h.textContent = `${hs()[i].toFixed(2)} m`; }; wh(); fields.push(wh);
        row.appendChild(h);
        const del = document.createElement('button'); del.className = 'model-del'; del.textContent = '✕'; del.title = 'Supprimer ce coin';
        del.disabled = n <= 3;
        del.addEventListener('click', () => { el.pts.splice(i, 1); if (el.ref >= el.pts.length || el.ref > i) el.ref = Math.max(0, el.ref - 1); app.changed({ commit: true, rebuildPanel: true }); });
        row.appendChild(del);
        cs.appendChild(row);
      });
      help(cs, 'Les hauteurs se calculent depuis la forme du pan : déplacer un coin ne tord jamais le rampant. Le « + » au milieu d\'une arête (sur le plan) ajoute un coin ; un triangle sert pour une noue ou une croupe.');
    }

    if (el.kind === 'opening') {
      field(head, 'Type', 'select', () => el.type, v => { el.type = v; if (v === 'door' || v === 'niche') el.sill = 0; }, { options: [['window', 'Fenêtre'], ['arch', 'Fenêtre cintrée'], ['door', 'Porte'], ['niche', 'Passage / niche']] });
      field(head, 'Position sur le mur', 'number', () => el.t, v => { el.t = v; });
      field(head, 'Largeur', 'number', () => el.width, v => { el.width = v; });
      field(head, 'Hauteur totale', 'number', () => el.height, v => { el.height = v; });
      field(head, 'Allège (bas)', 'number', () => el.sill, v => { el.sill = v; });
      if (el.type === 'window' || el.type === 'arch') field(head, 'Montants (meneaux)', 'number', () => el.bars ?? 1, v => { el.bars = Math.max(0, Math.round(v)); }, { step: 1, min: 0 });
      field(head, 'Couleur du cadre', 'color', () => el.color, v => { el.color = v; });
      if (el.type === 'arch') help(head, 'Fenêtre cintrée : la hauteur totale inclut l\'arrondi (demi-cercle de la largeur).');
    }

    if (el.kind === 'item') {
      field(head, 'Nom', 'text', () => el.label, v => { el.label = v; });
      const typeSel = field(head, 'Type', 'select', () => el.type, v => {
        const def = CATALOG[v];
        Object.assign(el, structuredClone(def?.defaults ?? {}), { type: v, label: def?.label ?? v });
      }, { options: Object.entries(CATALOG).filter(([k]) => k !== 'canape_sol' && (k !== 'modele' || el.type === 'modele')).map(([k, d]) => [k, `${d.icon} ${d.label}`]) });
      typeSel.addEventListener('change', () => render());
      field(head, 'Couleur', 'color', () => el.color, v => { el.color = v; });
      if ('color2' in (CATALOG[el.type]?.defaults ?? {})) field(head, CATALOG[el.type].color2Label ?? 'Couleur 2', 'color', () => el.color2 ?? CATALOG[el.type].defaults.color2, v => { el.color2 = v; });
      if (el.type === 'boite') field(head, 'Matière', 'select', () => el.style ?? 'bois', v => { el.style = v; }, { options: styleOptions });
      if (el.type === 'modele') {
        field(head, 'Modèle', 'select', () => el.model ?? '', v => { el.model = v; const m = app.models.find(x => x.id === v); if (m) el.label = m.name; }, { options: [['', '— choisir —'], ...app.models.map(m => [m.id, m.name])] });
        if (el.model && !app.models.some(m => m.id === el.model)) help(head, "Ce modèle n'est plus dans la bibliothèque : ré-importe-le ou ouvre le .json qui le contient.");
        button(head, "Taille d'origine", () => app.resetModelSize(el));
      }
      for (const prm of CATALOG[el.type]?.params ?? []) {
        const def = CATALOG[el.type].defaults[prm.k];
        field(head, prm.label, prm.type, () => el[prm.k] ?? def, v => { el[prm.k] = prm.type === 'select' && typeof def === 'number' ? Number(v) : v; }, { options: prm.options, step: prm.step });
      }
      const dim = section('Dimensions & position');
      field(dim, 'Largeur', 'number', () => el.w, v => { el.w = v; });
      field(dim, 'Profondeur', 'number', () => el.d, v => { el.d = v; });
      field(dim, 'Hauteur', 'number', () => el.h, v => { el.h = v; });
      field(dim, 'Hauteur du sol', 'number', () => el.elev, v => { el.elev = v; });
      field(dim, 'X', 'number', () => el.x, v => { el.x = v; });
      field(dim, 'Y', 'number', () => el.y, v => { el.y = v; });
      field(dim, 'Rotation (°)', 'number', () => el.rot, v => { el.rot = v; }, { step: 1 });
    }
  }

  function renderList() {
    const sec = section('Éléments');
    const list = document.createElement('div'); list.className = 'list';
    const icon = e => e.kind === 'item' ? (CATALOG[e.type]?.icon ?? '▣') : e.kind === 'wall' ? (isHanging(e) ? '◺' : '▬') : e.kind === 'surface' ? '◿' : '◫';
    const name = e => e.kind === 'item' ? e.label : e.kind === 'surface' ? e.name : e.kind === 'wall' ? `${isHanging(e) ? 'Pan suspendu' : 'Mur'} ${wallLength(e).toFixed(2)} m` : ({ window: 'Fenêtre', arch: 'Fenêtre cintrée', door: 'Porte', niche: 'Passage' })[e.type];
    for (const e of allElements(app.project)) {
      if ((app.editMode === 'meubles') !== (e.kind === 'item')) continue;
      const row = document.createElement('div'); row.className = 'list-row';
      const b = document.createElement('button');
      b.className = 'list-item' + (e.id === app.selectedId ? ' active' : '') + (e.hidden ? ' hidden-el' : '');
      b.textContent = `${icon(e)} ${name(e)}`;
      b.addEventListener('click', () => app.select(e.id));
      const eye = document.createElement('button'); eye.className = 'eye'; eye.textContent = e.hidden ? '◌' : '◉'; eye.title = e.hidden ? 'Afficher en 3D' : 'Masquer en 3D';
      eye.addEventListener('click', () => { e.hidden = !e.hidden; app.changed({ commit: true, rebuildPanel: true }); });
      row.append(b, eye); list.appendChild(row);
    }
    sec.appendChild(list);
  }

  return { render, refresh() { for (const w of fields) w(); } };
}
