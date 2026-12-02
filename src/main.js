import './style.css';
import { CATALOG, CATEGORIES } from './furniture.js';
import { createEditor2D } from './editor2d.js';
import { createScene3D } from './scene3d.js';
import { createPanel } from './panel.js';
import { createHistory, emptyProject, findById, listFor, normalize, removeById, uid } from './model.js';
import { presetCombles } from './preset-combles.js';
import { deleteModel, importFiles, listModels, packModels, unpackModels } from './models.js';
import { generateRoom } from './roomgen.js';
import { floorFaces, wallLength, wallOffset } from './geometry.js';
import { createInteractive } from './interactive.js';
import { simulatedSource } from './ha-client.js';
import { createLive } from './live.js';
import { slug, store } from './store.js';

const STORAGE = 'pixel-planner.project', BG_STORAGE = 'pixel-planner.background', FILE_STORAGE = 'pixel-planner.file';

function load() {
  try { const s = localStorage.getItem(STORAGE); if (s) return normalize(JSON.parse(s)); } catch { /* ignore */ }
  return normalize(presetCombles());
}
function save(p) { try { localStorage.setItem(STORAGE, JSON.stringify(p)); } catch { /* ignore */ } }
function loadBackground() { try { return JSON.parse(localStorage.getItem(BG_STORAGE) || 'null'); } catch { return null; } }

const toastEl = document.getElementById('toast');
let toastTimer = null;
function toast(msg, ms = 4000) {
  toastEl.textContent = msg; toastEl.hidden = false;
  clearTimeout(toastTimer); toastTimer = setTimeout(() => { toastEl.hidden = true; }, ms);
}

const app = {
  project: load(),
  background: loadBackground(),
  selectedId: null,
  mode: 'edit',      // edit | live (Interactif tab)
  file: localStorage.getItem(FILE_STORAGE) || null,   // plans/<file>.json
  tool: 'select',
  itemType: 'boite',
  pickFilter: 'structure',
  editMode: localStorage.getItem('pixel-planner.editMode') || 'structure',   // structure | meubles
  models: [],
  itemModel: null,
  select(id) {
    app.selectedId = id;
    if (app.mode === 'live') { live.render(); live.renderAside(); } else panel.render();
    editor.draw(); view3d.highlight(id);
  },
  setTool(t) {
    if (t === 'item' && app.editMode !== 'meubles') app.setEditMode?.('meubles');
    else if (!['select', 'item', 'calibrate'].includes(t) && app.editMode !== 'structure') app.setEditMode?.('structure');
    app.tool = t;
    editor.cancel();
    document.querySelectorAll('[data-tool]').forEach(b => b.classList.toggle('active', b.dataset.tool === t));
    document.getElementById('plan').dataset.tool = t;
    const hints = {
      wall: 'Mur : clique point par point. Reviens au premier point pour fermer la pièce. Maj = droit.',
      slope: 'Rampant : glisse un rectangle. Ensuite, choisis l\'arête basse et les hauteurs à droite.',
      flat: 'Plafond plat : glisse un rectangle.',
      poly: 'Plafond libre : clique chaque coin, Entrée ou double-clic pour finir.',
      calibrate: 'Mise à l\'échelle : clique deux points du plan de fond dont tu connais la distance.',
      item: 'Clique sur le plan pour poser le meuble (Maj = en poser plusieurs).',
    };
    if (hints[t]) toast(hints[t]);
  },
  /** after any edit. live = while dragging/typing (no history entry) */
  changed({ commit = false, rebuildPanel = false } = {}) {
    schedule3D();
    editor.draw();
    if (app.mode !== 'live') { if (rebuildPanel) panel.render(); else panel.refresh(); }
    if (commit && history.commit(app.project)) save(app.project);
    updateSaveState();
  },
  duplicate(id) {
    const el = findById(app.project, id);
    if (!el) return;
    const copy = structuredClone(el); copy.id = uid();
    if (copy.kind === 'item') { copy.x += 0.3; copy.y += 0.3; }
    else if (copy.kind === 'wall') { copy.a = [copy.a[0] + 0.3, copy.a[1] + 0.3]; copy.b = [copy.b[0] + 0.3, copy.b[1] + 0.3]; }
    else if (copy.kind === 'surface') copy.pts = copy.pts.map(q => [q[0] + 0.3, q[1] + 0.3]);
    else if (copy.kind === 'opening') copy.t += copy.width + 0.2;
    listFor(app.project, el).push(copy);
    app.changed({ commit: true }); app.select(copy.id);
  },
  remove(id) {
    removeById(app.project, id);
    app.selectedId = null;
    app.changed({ commit: true }); app.select(null);
  },
  splitWall(id) {
    const w = app.project.walls.find(x => x.id === id);
    if (!w) return;
    const L = wallLength(w), m = [(w.a[0] + w.b[0]) / 2, (w.a[1] + w.b[1]) / 2];
    const hm = (w.h0 + w.h1) / 2, bm = ((w.base0 ?? 0) + (w.base1 ?? 0)) / 2;
    const w2 = { ...structuredClone(w), id: uid(), a: [...m], b: [...w.b], h0: hm, base0: bm };
    w.b = [...m]; w.h1 = hm; w.base1 = bm;
    for (const o of app.project.openings) if (o.wall === id && o.t > L / 2) { o.wall = w2.id; o.t -= L / 2; }
    app.project.walls.push(w2);
    app.changed({ commit: true }); app.select(w.id);
  },
  /** a sloped ceiling starting on a wall and rising toward the room */
  slopeFromWall(id, { low, high, depth }) {
    const w = app.project.walls.find(x => x.id === id);
    if (!w || !(depth > 0.05)) return;
    const L = wallLength(w) || 1;
    let n = [-(w.b[1] - w.a[1]) / L, (w.b[0] - w.a[0]) / L];
    const off = wallOffset(app.project, w);
    if (off > 1e-4) n = [-n[0], -n[1]];                  // thickness side is outside → go the other way
    else if (Math.abs(off) <= 1e-4) {                    // centred: go toward the room's middle
      const f = floorFaces(app.project)[0];
      if (f) { const c = f.pts.reduce((a, p) => [a[0] + p[0] / f.pts.length, a[1] + p[1] / f.pts.length], [0, 0]); const m = [(w.a[0] + w.b[0]) / 2, (w.a[1] + w.b[1]) / 2]; if ((c[0] - m[0]) * n[0] + (c[1] - m[1]) * n[1] < 0) n = [-n[0], -n[1]]; }
    }
    const pts = [[...w.a], [...w.b], [w.b[0] + n[0] * depth, w.b[1] + n[1] * depth], [w.a[0] + n[0] * depth, w.a[1] + n[1] * depth]].map(p => p.map(v => +v.toFixed(4)));
    const s = { id: uid(), kind: 'surface', name: 'Rampant', pts, ref: 0, hRef: low, hFar: high, style: 'peinture', color: '#f2eee6' };
    app.project.surfaces.push(s);
    app.changed({ commit: true }); app.select(s.id);
    toast('Rampant créé. Déplace ses coins sur le plan pour l\'ajuster ; les hauteurs se règlent à droite.');
  },
  prepareItem(it) {
    const m = it.type === 'modele' && app.models.find(x => x.id === app.itemModel);
    if (m) Object.assign(it, { model: m.id, label: m.name, w: m.size[0], d: m.size[1], h: m.size[2] });
  },
  resetModelSize(it) {
    const m = app.models.find(x => x.id === it.model);
    if (m) { Object.assign(it, { w: m.size[0], d: m.size[1], h: m.size[2] }); app.changed({ commit: true }); }
  },
  // ---- background plan image
  saveBackground() {
    try { if (app.background) localStorage.setItem(BG_STORAGE, JSON.stringify(app.background)); else localStorage.removeItem(BG_STORAGE); }
    catch { toast('Image de fond trop lourde pour être gardée après fermeture (elle reste là pour cette session).'); }
    editor.draw();
  },
  importBackground() { document.getElementById('bg-file').click(); },
  removeBackground() { app.background = null; app.saveBackground(); panel.render(); },
  calibrated(k, anchor) {
    const bg = app.background; if (!bg) return;
    bg.mpp *= k; bg.x = anchor[0] + (bg.x - anchor[0]) * k; bg.y = anchor[1] + (bg.y - anchor[1]) * k;
    app.saveBackground(); panel.render(); toast('Plan de fond mis à l\'échelle. Tu peux maintenant tracer les murs par-dessus.');
  },
  toast: (...a) => toast(...a),
  openRoomWizard() { document.getElementById('room-dialog').showModal(); },
};

let pending = false;
function schedule3D() {
  if (pending) return;
  pending = true;
  requestAnimationFrame(() => { pending = false; view3d.sync(app.project); });
}

const history = createHistory(app.project);
const editor = createEditor2D(document.getElementById('plan'), app);
const view3d = createScene3D(document.getElementById('view3d'), {
  canDrag: () => app.mode !== 'live',
  onPick: id => {
    if (app.mode === 'live') { if (!live.onPick(id)) app.select(id); return; }
    const el = id && findById(app.project, id);
    if (el && app.pickFilter === 'structure' && el.kind === 'item') return;
    if (el && app.pickFilter === 'meubles' && el.kind !== 'item') return;
    app.select(id);
  },
  onItemDrag: () => { schedule3D(); editor.draw(); panel.refresh(); },
  onItemDragEnd: () => { if (history.commit(app.project)) save(app.project); },
});
const panel = createPanel(document.getElementById('panel'), app);
const inter = createInteractive({ view3d, container: document.getElementById('view3d'), getProject: () => app.project, source: simulatedSource(), onStateChange: () => live?.refreshStates() });
inter.setEnabled(false);

// ---------------------------------------------------------------- saving to disk (plans/ folder)
let savedSig = null;
const DISK_SIG = 'pixel-planner.diskSig';
function rememberDisk() { try { localStorage.setItem(DISK_SIG, savedSig ?? ''); } catch { /* ignore */ } }
const saveStateEl = document.getElementById('save-state');
function updateSaveState() {
  const dirty = JSON.stringify(app.project) !== savedSig;
  saveStateEl.textContent = app.file ? `${dirty ? '● ' : '✓ '}plans/${app.file}.json` : '● pas encore enregistré';
  saveStateEl.classList.toggle('dirty', dirty || !app.file);
}
async function packForExport({ background = false } = {}) {
  const out = structuredClone(app.project);
  const ids = out.items.filter(i => i.type === 'modele' && i.model).map(i => i.model);
  if (ids.length) out.modelsData = await packModels(ids);
  if (background && app.background) out.background = app.background;
  return out;
}
function download(obj, name) {
  const blob = new Blob([JSON.stringify(obj)], { type: 'application/json' });
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `${name}.json`; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
/** save to plans/<file>.json; returns the file name (or null if cancelled) */
async function saveToDisk({ saveAs = false } = {}) {
  let file = app.file;
  if (!file || saveAs) {
    const name = prompt('Nom du plan :', app.project.name || 'Mon plan');
    if (!name) return null;
    app.project.name = name; file = slug(name);
  }
  const plan = await packForExport({ background: true });
  if (!(await store.available())) { download(plan, file); toast('Serveur local absent : le plan a été téléchargé à la place.'); return null; }
  await store.save(file, plan);
  app.file = file; localStorage.setItem(FILE_STORAGE, file);
  savedSig = JSON.stringify(app.project); rememberDisk(); updateSaveState();
  toast(`Enregistré dans plans/${file}.json`);
  return file;
}
const live = createLive({ app, view3d, inter, aside: document.getElementById('live-aside'), panel: document.getElementById('panel'), toast, saveToDisk, packForExport });

function setMode(m) {
  app.mode = m;
  document.body.dataset.mode = m;
  document.getElementById('mode-edit').classList.toggle('active', m === 'edit');
  document.getElementById('mode-live').classList.toggle('active', m === 'live');
  if (m === 'live') { app.setTool('select'); live.enter(); }
  else { live.exit(); panel.render(); }
  setTimeout(() => { editor.draw(); view3d.resize(); }, 0);
}
document.getElementById('mode-edit').addEventListener('click', () => setMode('edit'));
document.getElementById('mode-live').addEventListener('click', () => setMode('live'));

function replaceProject(p, { resetHistory = false, file = null } = {}) {
  app.project = normalize(p);
  app.selectedId = null;
  app.file = file; if (file) localStorage.setItem(FILE_STORAGE, file); else localStorage.removeItem(FILE_STORAGE);
  savedSig = file ? JSON.stringify(app.project) : null;
  if (file) rememberDisk();
  if (resetHistory) history.reset(app.project);
  save(app.project);
  view3d.rebuild(app.project); editor.fit(); view3d.frame();
  if (app.mode === 'live') { live.render(); live.renderAside(); } else panel.render();
  updateSaveState();
}

// ---------------------------------------------------------------- catalog
document.querySelectorAll('[data-tool]').forEach(b => b.addEventListener('click', () => app.setTool(b.dataset.tool)));
const catalog = document.getElementById('catalog');
const search = document.getElementById('catalog-search');
function renderCatalog() {
  catalog.innerHTML = '';
  const q = search.value.trim().toLowerCase();
  const mine = document.createElement('details');
  mine.open = true;
  const models = app.models.filter(m => !q || m.name.toLowerCase().includes(q));
  mine.innerHTML = `<summary>Mes modèles 3D <span class="count">${app.models.length}</span></summary>`;
  const imp = document.createElement('button');
  imp.className = 'cat-item import'; imp.innerHTML = '<span class="ico">＋</span><span>Importer .glb / .obj</span>';
  imp.title = 'Formats : .glb (recommandé), .gltf avec textures intégrées, .obj. Tu peux aussi glisser-déposer les fichiers sur la page.';
  imp.addEventListener('click', () => document.getElementById('model-file').click());
  mine.appendChild(imp);
  for (const m of models) {
    const row = document.createElement('div'); row.className = 'model-row';
    const b = document.createElement('button');
    b.className = 'cat-item' + (app.tool === 'item' && app.itemType === 'modele' && app.itemModel === m.id ? ' active' : '');
    b.title = `${m.name} — ${m.size.map(v => v.toFixed(2)).join(' × ')} m`;
    b.innerHTML = `<span class="ico">📦</span><span>${m.name}</span>`;
    b.addEventListener('click', () => {
      app.itemType = 'modele'; app.itemModel = m.id; app.setTool('item');
      catalog.querySelectorAll('.cat-item').forEach(x => x.classList.toggle('active', x === b));
    });
    const del = document.createElement('button'); del.className = 'model-del'; del.textContent = '✕'; del.title = 'Retirer de la bibliothèque';
    del.addEventListener('click', async () => {
      const used = app.project.items.some(i => i.model === m.id);
      if (!confirm(used ? `« ${m.name} » est utilisé dans le plan. Le retirer quand même ? Les copies posées deviendront des blocs vides.` : `Retirer « ${m.name} » de la bibliothèque ?`)) return;
      await deleteModel(m.id); await refreshModels();
    });
    row.append(b, del); mine.appendChild(row);
  }
  catalog.appendChild(mine);
  for (const cat of CATEGORIES) {
    const entries = Object.entries(CATALOG).filter(([k, d]) => d.cat === cat && k !== 'canape_sol' && (!q || d.label.toLowerCase().includes(q) || k.includes(q)));
    if (!entries.length) continue;
    const det = document.createElement('details');
    det.open = !!q || cat === 'Assises';
    det.innerHTML = `<summary>${cat} <span class="count">${entries.length}</span></summary>`;
    for (const [k, d] of entries) {
      const b = document.createElement('button');
      b.className = 'cat-item' + (app.tool === 'item' && app.itemType === k ? ' active' : ''); b.title = `${d.label} — clique puis pose-le sur le plan`;
      b.innerHTML = `<span class="ico">${d.icon}</span><span>${d.label}</span>`;
      b.addEventListener('click', () => {
        app.itemType = k; app.setTool('item');
        catalog.querySelectorAll('.cat-item').forEach(x => x.classList.toggle('active', x === b));
      });
      det.appendChild(b);
    }
    catalog.appendChild(det);
  }
}
search.addEventListener('input', renderCatalog);
renderCatalog();

// ---------------------------------------------------------------- top bar
const on = (id, fn) => document.getElementById(id).addEventListener('click', fn);
on('btn-new', () => app.openRoomWizard());
on('btn-example', () => { if (confirm('Recharger « Mes combles » ? Le plan actuel sera remplacé.')) replaceProject(presetCombles(), { resetHistory: true }); });
on('btn-undo', () => undo());
on('btn-redo', () => redo());
on('btn-save', () => saveToDisk().catch(e => toast(`Erreur : ${e.message}`)));
on('btn-open', () => openDialog());
document.getElementById('file').addEventListener('change', async e => {
  const f = e.target.files?.[0]; if (!f) return;
  try { await openProjectText(await f.text()); document.getElementById('open-dialog').close(); } catch { alert('Fichier illisible.'); }
  e.target.value = '';
});
async function openDialog() {
  const dlgO = document.getElementById('open-dialog'), list = document.getElementById('open-list');
  list.innerHTML = '<p class="help">Chargement…</p>';
  if (!dlgO.open) dlgO.showModal();
  try {
    const plans = await store.list();
    list.innerHTML = plans.length ? '' : "<p class='help'>Aucun plan dans le dossier plans/ pour l'instant.</p>";
    for (const pl of plans) {
      const row = document.createElement('div'); row.className = 'list-row';
      const b = document.createElement('button'); b.className = 'list-item' + (pl.file === app.file ? ' active' : '');
      b.textContent = `${pl.name}  ·  ${new Date(pl.mtime).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' })}`;
      b.addEventListener('click', async () => {
        try { const p = await store.load(pl.file); await openProjectObject(p, pl.file); dlgO.close(); toast(`Ouvert : plans/${pl.file}.json`); } catch (err) { alert(err.message); }
      });
      const del = document.createElement('button'); del.className = 'model-del'; del.textContent = '✕'; del.title = 'Supprimer ce fichier';
      del.addEventListener('click', async () => { if (confirm(`Supprimer plans/${pl.file}.json ?`)) { await store.remove(pl.file); openDialog(); } });
      row.append(b, del); list.appendChild(row);
    }
  } catch { list.innerHTML = "<p class='help'>Serveur local absent : ouvre un fichier .json à la place.</p>"; }
}
document.getElementById('open-file').addEventListener('click', () => document.getElementById('file').click());
document.getElementById('open-close').addEventListener('click', () => document.getElementById('open-dialog').close());
document.getElementById('open-download').addEventListener('click', async () => download(await packForExport({ background: true }), app.file || slug(app.project.name)));
document.getElementById('open-saveas').addEventListener('click', async () => { document.getElementById('open-dialog').close(); await saveToDisk({ saveAs: true }); });
on('btn-shot', () => { const a = document.createElement('a'); a.href = view3d.screenshot(); a.download = 'plan-pixel.png'; a.click(); });
on('btn-iso', e => { view3d.setIso(!view3d.isIso()); e.currentTarget.classList.toggle('active', view3d.isIso()); });
on('btn-walk', e => { view3d.setWalk(!view3d.isWalking()); e.currentTarget.classList.toggle('active', view3d.isWalking()); document.getElementById('walk-hint').hidden = !view3d.isWalking(); });
on('btn-frame', () => view3d.frame());
on('btn-fit', () => editor.fit());
function setEditMode(m) {
  app.editMode = m; app.pickFilter = m;
  try { localStorage.setItem('pixel-planner.editMode', m); } catch { /* ignore */ }
  document.body.dataset.edit = m;
  document.querySelectorAll('[data-edit]').forEach(b => b.classList.toggle('active', b.dataset.edit === m));
  const sel = app.selectedId && findById(app.project, app.selectedId);
  if (sel && (sel.kind === 'item') !== (m === 'meubles')) app.selectedId = null;
  if (app.tool !== 'select' && (m === 'meubles') !== (app.tool === 'item')) app.setTool('select');
  view3d.highlight(app.selectedId); if (app.mode !== 'live') panel.render(); editor.draw();
}
app.setEditMode = setEditMode;
document.querySelectorAll('[data-edit]').forEach(b => b.addEventListener('click', () => setEditMode(b.dataset.edit)));
setEditMode(app.editMode);
// quick visibility switch in the 3D pane
const wallMode = document.getElementById('wall-mode');
wallMode.value = app.project.settings.walls;
wallMode.addEventListener('change', () => { app.project.settings.walls = wallMode.value; app.changed({ commit: true }); panel.render(); });
for (const b of document.querySelectorAll('[data-layout]')) b.addEventListener('click', () => {
  document.getElementById('main').dataset.layout = b.dataset.layout;
  document.querySelectorAll('[data-layout]').forEach(x => x.classList.toggle('active', x === b));
  setTimeout(() => { editor.draw(); view3d.resize(); }, 0);
});

function undo() { app.project = normalize(history.undo()); afterHistory(); }
function redo() { app.project = normalize(history.redo()); afterHistory(); }
function afterHistory() {
  if (app.selectedId && !findById(app.project, app.selectedId)) app.selectedId = null;
  save(app.project); view3d.sync(app.project); panel.render(); editor.draw(); view3d.highlight(app.selectedId);
}

// ---------------------------------------------------------------- keyboard
function nudge(el, dx, dy) {
  if (el.kind === 'item') { el.x += dx; el.y += dy; }
  else if (el.kind === 'wall') { el.a = [el.a[0] + dx, el.a[1] + dy]; el.b = [el.b[0] + dx, el.b[1] + dy]; }
  else if (el.kind === 'surface') for (const p of el.pts) { p[0] += dx; p[1] += dy; }
  else if (el.kind === 'opening') {
    const w = app.project.walls.find(x => x.id === el.wall);
    if (w) { const L = wallLength(w) || 1; el.t += (dx * (w.b[0] - w.a[0]) + dy * (w.b[1] - w.a[1])) / L; }
  }
}
window.addEventListener('keydown', e => {
  if (e.target.closest?.('input,select,textarea,dialog')) return;
  const mod = e.ctrlKey || e.metaKey;
  if (mod && e.key.toLowerCase() === 'z') { e.preventDefault(); e.shiftKey ? redo() : undo(); return; }
  if (mod && e.key.toLowerCase() === 'y') { e.preventDefault(); redo(); return; }
  if (mod && e.key.toLowerCase() === 's') { e.preventDefault(); saveToDisk({ saveAs: e.shiftKey }).catch(err => toast(`Erreur : ${err.message}`)); return; }
  if (mod && e.key.toLowerCase() === 'd') { e.preventDefault(); if (app.selectedId) app.duplicate(app.selectedId); return; }
  if (view3d.isWalking()) return;
  const sel = app.selectedId && findById(app.project, app.selectedId);
  if ((e.key === 'Delete' || e.key === 'Backspace') && sel) { e.preventDefault(); app.remove(sel.id); return; }
  if (e.key === 'Escape') { if (!editor.isBusy()) { app.setTool('select'); app.select(null); } return; }
  if (sel && e.key.startsWith('Arrow')) {
    e.preventDefault();
    const step = (app.project.settings.snap || 0.01) * (e.shiftKey ? 10 : 1);
    const d = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[e.key];
    nudge(sel, ...d); app.changed({ commit: true }); return;
  }
  if (e.key.toLowerCase() === 'r' && sel?.kind === 'item') { sel.rot = (sel.rot + 90) % 360; app.changed({ commit: true }); return; }
  if (!mod && app.mode !== 'live' && e.key === '1') { setEditMode('structure'); return; }
  if (!mod && app.mode !== 'live' && e.key === '2') { setEditMode('meubles'); return; }
  const keys = { v: 'select', m: 'wall', p: 'slope', f: 'flat' };
  if (!mod && keys[e.key.toLowerCase()]) app.setTool(keys[e.key.toLowerCase()]);
});

// ---------------------------------------------------------------- new room wizard
const dlg = document.getElementById('room-dialog'), form = document.getElementById('room-form');
const syncWizard = () => { const t = form.elements.type.value; dlg.querySelectorAll('[data-for]').forEach(r => { r.hidden = !r.dataset.for.split(' ').includes(t); }); };
form.elements.type.addEventListener('change', syncWizard); syncWizard();
document.getElementById('room-cancel').addEventListener('click', () => dlg.close());
form.addEventListener('submit', e => {
  e.preventDefault();
  const f = form.elements, num = k => parseFloat(String(f.namedItem(k).value).replace(',', '.'));
  const o = { type: f.type.value, length: num('roomLength'), width: num('width'), ceiling: num('ceiling'), kneeA: num('kneeA'), kneeB: num('kneeB'), flat: num('flat'), ridge: f.ridge.value };
  if (!(o.length > 0.3 && o.width > 0.3 && o.ceiling > 0.5)) { alert('Vérifie les dimensions.'); return; }
  const replace = f.replace.checked;
  const base = replace ? emptyProject() : app.project;
  if (!replace) { const b = app.project.walls.flatMap(w => [w.a[0], w.b[0]]); o.x0 = b.length ? Math.max(...b) + 1 : 0; }
  if (replace) base.settings.ceiling = o.ceiling;
  const { walls, surfaces } = generateRoom(o, base.settings);
  base.walls.push(...walls); base.surfaces.push(...surfaces);
  if (replace) { base.name = 'Nouvelle pièce'; replaceProject(base, { resetHistory: true }); }
  else { app.changed({ commit: true }); editor.fit(); view3d.frame(); }
  dlg.close();
  toast('Pièce créée. Déplace les murs, ajoute fenêtres et meubles. Les rampants se règlent à droite quand tu les sélectionnes.', 6000);
});

// ---------------------------------------------------------------- background image
document.getElementById('bg-file').addEventListener('change', async e => {
  const f = e.target.files?.[0]; e.target.value = '';
  if (!f) return;
  const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = URL.createObjectURL(f); }).catch(() => null);
  if (!img) { alert('Image illisible.'); return; }
  const k = Math.min(1, 2400 / Math.max(img.naturalWidth, img.naturalHeight));
  const c = document.createElement('canvas'); c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k);
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
  app.background = { src: c.toDataURL('image/jpeg', 0.85), x: 0, y: 0, mpp: 0.01, opacity: 0.5, visible: true };
  app.saveBackground(); panel.render(); editor.fit();
  app.setTool('calibrate');
});

// ---------------------------------------------------------------- imported models
async function openProjectText(text) { await openProjectObject(JSON.parse(text), null); }
async function openProjectObject(p, file) {
  if (p.modelsData) { await unpackModels(p.modelsData); delete p.modelsData; await refreshModels(); }
  if (p.background) { app.background = p.background; delete p.background; app.saveBackground(); }
  replaceProject(p, { resetHistory: true, file });
}
async function refreshModels() {
  try { app.models = await listModels(); } catch { app.models = []; }
  renderCatalog(); panel.render(); view3d.rebuild(app.project);
}
async function handleModelFiles(files) {
  if (!files.length) return;
  const images = files.filter(f => f.type.startsWith('image/'));
  if (images.length === 1 && files.length === 1) { const dt = new DataTransfer(); dt.items.add(images[0]); const inp = document.getElementById('bg-file'); inp.files = dt.files; inp.dispatchEvent(new Event('change')); return; }
  const { added, errors } = await importFiles(files);
  await refreshModels();
  if (errors.length) alert('Import impossible :\n' + errors.join('\n'));
  if (added.length === 1) { app.itemType = 'modele'; app.itemModel = added[0].id; app.setTool('item'); renderCatalog(); }
}
document.getElementById('model-file').addEventListener('change', async e => { await handleModelFiles([...e.target.files]); e.target.value = ''; });
window.addEventListener('dragover', e => { e.preventDefault(); document.body.classList.add('dropping'); });
window.addEventListener('dragleave', e => { if (!e.relatedTarget) document.body.classList.remove('dropping'); });
window.addEventListener('drop', async e => {
  e.preventDefault(); document.body.classList.remove('dropping');
  const files = [...(e.dataTransfer?.files ?? [])];
  if (files.length === 1 && files[0].name.toLowerCase().endsWith('.json')) { try { await openProjectText(await files[0].text()); } catch { alert('Fichier illisible.'); } return; }
  await handleModelFiles(files);
});
refreshModels();

// ---------------------------------------------------------------- start
save(app.project);
view3d.sync(app.project);
panel.render();
// compare with the file on disk to show "saved" / "modified"
if (app.file) store.load(app.file).then(async raw => {
  const disk = { ...raw }; delete disk.modelsData; delete disk.background;
  const diskSig = JSON.stringify(normalize(disk)), localSig = JSON.stringify(app.project);
  const basedOn = localStorage.getItem(DISK_SIG);
  if (diskSig !== localSig) {
    const untouched = basedOn !== null && basedOn === localSig;   // no local edits since the last save/load
    if (untouched || confirm(`plans/${app.file}.json a changé en dehors de cet onglet (réparation, autre navigateur…).\n\nOK : charger la version du fichier.\nAnnuler : garder la version de ce navigateur.`)) {
      await openProjectObject(raw, app.file);
      toast(`Plan rechargé depuis plans/${app.file}.json`);
      return;
    }
  }
  savedSig = diskSig; rememberDisk(); updateSaveState();
}).catch(() => updateSaveState());
else updateSaveState();
app.tool = 'select';
document.querySelectorAll('[data-tool]').forEach(b => b.classList.toggle('active', b.dataset.tool === 'select'));
requestAnimationFrame(() => { editor.fit(); view3d.frame(); });

// debugging handle (dev server only)
if (import.meta.env.DEV) window.__pp = { app, view3d, inter, editor };
