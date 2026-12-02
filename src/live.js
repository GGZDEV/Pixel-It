import { CATALOG } from './furniture.js';
import { allElements, findById } from './model.js';
import { connectHA, simulatedSource } from './ha-client.js';
import { DOMAIN_LABEL, formatState } from './interactive.js';
import { store } from './store.js';

const HA_STORAGE = 'pixel-planner.ha';
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

/**
 * "Interactif" tab: bind plan elements to Home Assistant entities, preview them live
 * (real Home Assistant or simulation) and publish the Lovelace card.
 */
export function createLive({ app, view3d, inter, aside, panel, toast, saveToDisk, packForExport }) {
  let preview = false;          // click = dashboard action (instead of selecting)
  let ha = null;                // websocket source when connected
  let publishResult = null;
  const sim = simulatedSource();
  const saved = (() => { try { return JSON.parse(localStorage.getItem(HA_STORAGE) || '{}'); } catch { return {}; } })();

  const datalist = document.createElement('datalist'); datalist.id = 'ha-entities'; document.body.appendChild(datalist);
  function fillEntities() {
    const list = (ha ?? sim).entities();
    datalist.innerHTML = list.map(e => `<option value="${esc(e.id)}">${esc(e.name)} — ${esc(e.state)}</option>`).join('');
  }

  // ---------------------------------------------------------------- left: connection + bound list
  function renderAside() {
    const bound = allElements(app.project).filter(e => e.ha?.entity);
    aside.innerHTML = `
      <h3>Home Assistant</h3>
      <div class="section">
        <p class="help">${ha ? '<b class="ok">● Connecté</b> : états en direct.' : '<b>○ Simulation</b> : les clics changent des états fictifs.'}</p>
        <label class="row col"><span>Adresse</span><input id="ha-url" type="url" placeholder="http://homeassistant.local:8123" value="${esc(saved.url ?? '')}"></label>
        <label class="row col"><span>Jeton d'accès longue durée</span><input id="ha-token" type="password" placeholder="Profil → Sécurité → Jetons" value="${esc(saved.token ?? '')}"></label>
        <div class="actions">${ha ? '<button class="btn" id="ha-off">Déconnecter</button>' : '<button class="btn active" id="ha-on">Connecter</button>'}</div>
        <p class="help">Facultatif : sert à lister tes entités et à tester ici. Le jeton reste dans ce navigateur, il n'est pas mis dans le plan ni dans la carte.</p>
      </div>
      <h3>Éléments reliés <span class="count">${bound.length}</span></h3>
      <div class="list">${bound.map(e => {
        const st = (ha ?? sim).getState(e.ha.entity);
        return `<div class="list-row"><button class="list-item${e.id === app.selectedId ? ' active' : ''}" data-id="${e.id}">${esc(labelOf(e))} <span class="muted">→ ${esc(e.ha.entity)}</span></button><span class="state-chip">${esc(formatState(st))}</span></div>`;
      }).join('') || '<p class="help">Aucun pour l\'instant. Clique un élément dans la 3D (lampe, fenêtre, meuble…) puis choisis son entité à droite.</p>'}</div>`;
    aside.querySelector('#ha-on')?.addEventListener('click', connect);
    aside.querySelector('#ha-off')?.addEventListener('click', disconnect);
    aside.querySelectorAll('[data-id]').forEach(b => b.addEventListener('click', () => app.select(b.dataset.id)));
  }
  const labelOf = e => e.kind === 'item' ? e.label : e.kind === 'opening' ? ({ window: 'Fenêtre', arch: 'Fenêtre cintrée', door: 'Porte', niche: 'Passage' })[e.type] : e.kind === 'wall' ? 'Mur' : e.name;

  async function connect() {
    const url = aside.querySelector('#ha-url').value.trim(), token = aside.querySelector('#ha-token').value.trim();
    if (!url || !token) { toast('Indique l\'adresse de Home Assistant et un jeton d\'accès.'); return; }
    try { localStorage.setItem(HA_STORAGE, JSON.stringify({ url, token })); Object.assign(saved, { url, token }); } catch { /* ignore */ }
    toast('Connexion à Home Assistant…');
    try {
      ha = await connectHA(url, token);
      inter.setSource(ha); fillEntities(); renderAside(); render();
      toast(`Connecté : ${ha.entities().length} entités.`);
    } catch (e) { toast(`Échec : ${e.message}. Vérifie l'adresse et le jeton.`, 6000); }
  }
  function disconnect() { ha?.close(); ha = null; inter.setSource(sim); fillEntities(); renderAside(); render(); }

  // ---------------------------------------------------------------- right: binding or publishing
  function render() {
    panel.innerHTML = '';
    const el = app.selectedId ? findById(app.project, app.selectedId) : null;
    const top = document.createElement('div'); top.className = 'section';
    top.innerHTML = `<h3>Aperçu</h3>
      <label class="row"><span>Clic = action (comme le dashboard)</span><input type="checkbox" id="preview" ${preview ? 'checked' : ''}></label>
      <p class="help">${preview ? 'Un clic sur un élément relié l\'allume, l\'éteint ou ouvre sa fiche.' : 'Un clic sélectionne l\'élément pour le relier à une entité.'}</p>`;
    panel.appendChild(top);
    top.querySelector('#preview').addEventListener('change', e => { preview = e.target.checked; render(); });
    if (el) renderBinding(el); else renderPublish();
  }

  function renderBinding(el) {
    const s = document.createElement('div'); s.className = 'section';
    const b = el.ha ?? {};
    const st = b.entity ? (ha ?? sim).getState(b.entity) : null;
    s.innerHTML = `<h3>Relier : ${esc(labelOf(el))}</h3>
      <label class="row col"><span>Entité</span><input id="b-entity" list="ha-entities" placeholder="light.salon, sensor.temperature…" value="${esc(b.entity ?? '')}"></label>
      <label class="row"><span>Au clic</span><select id="b-click">
        <option value="toggle">Allumer / éteindre</option><option value="info">Ouvrir la fiche</option><option value="none">Rien</option></select></label>
      <label class="row"><span>Étiquette</span><select id="b-label">
        <option value="state">État (21,5 °C, allumé…)</option><option value="name">Nom + état</option><option value="none">Aucune</option></select></label>
      <p class="help" id="b-info">${b.entity ? `${esc(DOMAIN_LABEL[b.entity.split('.')[0]] ?? b.entity.split('.')[0])} · état : <b>${esc(formatState(st))}</b>` : 'Tape ou choisis une entité. Effet selon le type : lumière/interrupteur → l\'objet s\'allume ; détecteur d\'ouverture, volet → surlignage orange ; capteur → étiquette.'}</p>
      <div class="actions"><button class="btn" id="b-test">Tester</button><button class="btn danger" id="b-del">Délier</button></div>`;
    panel.appendChild(s);
    s.querySelector('#b-click').value = b.click ?? 'toggle';
    s.querySelector('#b-label').value = b.label ?? (el.kind === 'item' && ['suspension', 'lampe', 'lampe_cylindre', 'lampadaire', 'lampe_chevet'].includes(el.type) ? 'none' : 'state');
    const save = () => {
      const entity = s.querySelector('#b-entity').value.trim();
      if (!entity) { delete el.ha; } else el.ha = { entity, click: s.querySelector('#b-click').value, label: s.querySelector('#b-label').value };
      app.changed({ commit: true }); inter.refresh(); renderAside();
      const nst = entity ? (ha ?? sim).getState(entity) : null;
      s.querySelector('#b-info').innerHTML = entity ? `${esc(DOMAIN_LABEL[entity.split('.')[0]] ?? entity.split('.')[0])} · état : <b>${esc(formatState(nst))}</b>${ha && !ha.getState(entity) ? ' — <b class="warn">entité inconnue</b>' : ''}` : '';
    };
    for (const id of ['#b-entity', '#b-click', '#b-label']) s.querySelector(id).addEventListener('change', save);
    s.querySelector('#b-test').addEventListener('click', () => { if (el.ha?.entity) inter.click(el.id); else toast('Choisis d\'abord une entité.'); });
    s.querySelector('#b-del').addEventListener('click', () => { delete el.ha; app.changed({ commit: true }); inter.refresh(); renderAside(); render(); });
    if (el.kind === 'item' && CATALOG[el.type]?.cat === 'Lumières') {
      const tip = document.createElement('p'); tip.className = 'help'; tip.textContent = 'Astuce : une suspension reliée à une lumière s\'éclaire avec la couleur et la luminosité réelles de l\'ampoule.';
      s.appendChild(tip);
    }
  }

  async function renderPublish() {
    const dash = dashboard();
    const d = document.createElement('div'); d.className = 'section';
    const P = [['iso-no', '↖ Iso NO'], ['iso-ne', '↗ Iso NE'], ['iso-so', '↙ Iso SO'], ['iso-se', '↘ Iso SE'], ['dessus', '⬇ Dessus'], ['3d', '🎥 3D']];
    d.innerHTML = `<h3>Vue du dashboard</h3>
      <p class="help">Choisis l'angle : il devient la vue de départ de la carte Home Assistant. La pièce est cadrée automatiquement.</p>
      <div class="preset-grid">${P.map(([k, l]) => `<button class="btn${dash.preset === k ? ' active' : ''}" data-preset="${k}">${l}</button>`).join('')}</div>
      <div class="actions"><button class="btn" id="rot-l">⟲ 90°</button><button class="btn" id="rot-r">⟳ 90°</button><button class="btn" id="home-view">Garder cet angle</button></div>
      <label class="row"><span>Murs</span><select id="dash-walls">
        <option value="coupe">Coupe auto (côté caméra ouvert)</option><option value="bas">Murs bas (35 cm)</option><option value="tous">Tous visibles</option></select></label>
      <label class="row"><span>Toit / rampants</span><select id="dash-roof">
        <option value="cache">Cachés</option><option value="coupe">Coupe auto</option><option value="visible">Visibles</option></select></label>
      <p class="help">Conseillé pour cliquer partout : <b>Iso</b> + murs <b>coupe auto</b> + toit <b>caché</b>. Les murs proches de la caméra s'effacent, les objets restent cliquables. Dans la carte, les boutons ⟲ ⟳ tournent autour de la pièce.</p>
      <p class="help">${app.project.settings.homeView ? '✓ Vue de départ enregistrée.' : 'Aucune vue enregistrée : la carte démarre en Iso SE.'}</p>`;
    panel.appendChild(d);
    const saveView = preset => {
      app.project.settings.homeView = view3d.getView();
      app.project.settings.dashboard = { ...dashboard(), preset };
      app.changed({ commit: true });
    };
    d.querySelectorAll('[data-preset]').forEach(btn => btn.addEventListener('click', () => { view3d.setPreset(btn.dataset.preset); setTimeout(() => { saveView(btn.dataset.preset); render(); }, 30); }));
    d.querySelector('#rot-l').addEventListener('click', () => { view3d.rotateAround(-90); saveView('custom'); });
    d.querySelector('#rot-r').addEventListener('click', () => { view3d.rotateAround(90); saveView('custom'); });
    d.querySelector('#home-view').addEventListener('click', () => { saveView('custom'); toast('Vue de départ enregistrée.'); render(); });
    const ws = d.querySelector('#dash-walls'), rs = d.querySelector('#dash-roof');
    ws.value = dash.walls; rs.value = dash.roof;
    const upd = () => { app.project.settings.dashboard = { ...dashboard(), walls: ws.value, roof: rs.value }; view3d.setDisplay({ walls: ws.value, roof: rs.value }); app.changed({ commit: true }); };
    ws.addEventListener('change', upd); rs.addEventListener('change', upd);

    const p = document.createElement('div'); p.className = 'section';
    p.innerHTML = `<h3>Publier vers Home Assistant</h3>
      <label class="row col"><span>Dossier « www » de Home Assistant</span><input id="ha-www" placeholder="\\\\homeassistant\\config\\www"></label>
      <p class="help">Chemin du dossier <b>config/www</b> de Home Assistant (partage Samba, ex. <code>\\\\homeassistant\\config\\www</code>). Sans accès direct, laisse le dossier proposé et copie son contenu dans <b>config/www/</b> toi-même.</p>
      <div class="actions"><button class="btn active" id="publish">Publier</button></div>
      <div id="publish-out"></div>`;
    panel.appendChild(p);
    const www = p.querySelector('#ha-www');
    try { www.value = (await store.config()).haWww ?? ''; } catch { www.value = ''; p.querySelector('.help').textContent = 'Lance l\'éditeur avec « Lancer Pixel Plan.bat » pour pouvoir publier.'; }
    www.addEventListener('change', async () => { try { await store.setConfig({ haWww: www.value.trim() }); toast('Dossier enregistré.'); } catch (e) { toast(e.message); } });
    p.querySelector('#publish').addEventListener('click', async () => {
      try {
        const file = await saveToDisk();
        if (!file) return;
        toast('Publication…');
        publishResult = await store.publish(await packForExport(), file);
        showPublish(p.querySelector('#publish-out'));
        toast('Publié ✓');
      } catch (e) { toast(`Publication impossible : ${e.message}`, 7000); }
    });
    if (publishResult) showPublish(p.querySelector('#publish-out'));
  }

  function showPublish(box) {
    const r = publishResult;
    const yaml = `type: custom:pixel-plan-card\nplan: ${r.plan}\nheight: 450\ntitle: ${app.project.name}`;
    box.innerHTML = `<p class="help">Fichiers copiés dans <code>${esc(r.folder)}</code>.</p>
      <p class="help"><b>1. Une seule fois</b> : Paramètres → Tableaux de bord → ⋮ → <b>Ressources</b> → Ajouter :<br><code class="copy">${esc(r.card)}?v=${r.version}</code> (type <b>Module JavaScript</b>). Après chaque nouvelle publication, change le numéro « v= » ou vide le cache du navigateur.</p>
      <p class="help"><b>2.</b> Dans ton dashboard : Modifier → Ajouter une carte → <b>Manuel</b>, colle :</p>
      <pre class="yaml">${esc(yaml)}</pre>
      <div class="actions"><button class="btn" id="copy-yaml">Copier la carte</button><button class="btn" id="copy-res">Copier la ressource</button></div>`;
    box.querySelector('#copy-yaml').addEventListener('click', () => navigator.clipboard.writeText(yaml).then(() => toast('Copié.')));
    box.querySelector('#copy-res').addEventListener('click', () => navigator.clipboard.writeText(`${r.card}?v=${r.version}`).then(() => toast('Copié.')));
  }

  const dashboard = () => ({ walls: 'coupe', roof: 'cache', preset: 'iso-se', ...(app.project.settings.dashboard ?? {}) });

  /** 3D click in the Interactif tab */
  function onPick(id) {
    if (preview && inter.click(id)) { setTimeout(renderAside, 150); return true; }
    return false;
  }

  fillEntities();
  return {
    enter() {
      const dash = dashboard();
      view3d.setDisplay({ walls: dash.walls, roof: dash.roof });
      if (app.project.settings.homeView) view3d.setView(app.project.settings.homeView); else view3d.setPreset(dash.preset === 'custom' ? 'iso-se' : dash.preset);
      inter.setSource(ha ?? sim); inter.setEnabled(true); fillEntities(); renderAside(); render(); if (saved.url && saved.token && !ha) connect();
    },
    exit() { inter.setEnabled(false); view3d.setDisplay(null); },
    render, renderAside, onPick,
    refreshStates() { renderAside(); },
  };
}
