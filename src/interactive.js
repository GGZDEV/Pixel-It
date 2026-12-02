import * as THREE from 'three';
import { allElements } from './model.js';

// Links plan elements to Home Assistant entities.
// An element's binding lives on the element: el.ha = { entity, click: 'toggle'|'info'|'none', label: 'none'|'state'|'name' }.
//
// What you see depends on the entity's domain:
//  - light / switch / fan / input_boolean: ON → the piece glows (light colour + brightness), its lamp lights up
//  - binary_sensor / cover / lock: open, detected or unlocked → orange highlight (window open, motion…)
//  - media_player playing → glow
//  - sensor / climate → best shown with a label (temperature, humidity…)

export const DOMAIN_LABEL = {
  light: 'Lumière', switch: 'Interrupteur', fan: 'Ventilateur', input_boolean: 'Bouton', binary_sensor: 'Détecteur', sensor: 'Capteur',
  cover: 'Volet', lock: 'Serrure', media_player: 'Lecteur', climate: 'Chauffage', scene: 'Scène', script: 'Script',
};

const ON_STATES = new Set(['on', 'open', 'opening', 'playing', 'unlocked', 'home', 'heat', 'cool', 'detected']);
const ALERT_DOMAINS = new Set(['binary_sensor', 'cover', 'lock']);
const domainOf = e => e?.split('.')[0] ?? '';

export function formatState(st) {
  if (!st) return '?';
  const a = st.attributes ?? {}, d = domainOf(st.entity_id);
  if (d === 'climate') return `${a.current_temperature ?? '?'}° → ${a.temperature ?? '?'}°`;
  if (d === 'media_player' && st.state === 'playing') return `▶ ${a.media_title ?? 'lecture'}`;
  const fr = { on: 'allumé', off: 'éteint', open: 'ouvert', closed: 'fermé', locked: 'verrouillé', unlocked: 'déverrouillé', playing: 'lecture', paused: 'pause', idle: 'inactif', unavailable: 'indisponible', unknown: '?' };
  if (d === 'binary_sensor') return st.state === 'on' ? (a.device_class === 'motion' || a.device_class === 'occupancy' ? 'présence' : 'ouvert') : st.state === 'off' ? (a.device_class === 'motion' || a.device_class === 'occupancy' ? 'calme' : 'fermé') : fr[st.state] ?? st.state;
  const n = parseFloat(st.state);
  if (!Number.isNaN(n) && /^-?[\d.]+$/.test(st.state)) return `${Math.round(n * 10) / 10}${a.unit_of_measurement ? ` ${a.unit_of_measurement}` : ''}`;
  return fr[st.state] ?? st.state;
}

/** what a click does by default for each domain */
function toggleCall(entity) {
  const d = domainOf(entity);
  if (['light', 'switch', 'fan', 'input_boolean', 'cover', 'lock'].includes(d)) return d === 'lock' ? null : [d, 'toggle'];
  if (d === 'media_player') return [d, 'media_play_pause'];
  if (d === 'scene' || d === 'script') return [d, 'turn_on'];
  return ['homeassistant', 'toggle'];
}

export function createInteractive({ view3d, container, getProject, source: initialSource, onStateChange }) {
  let source = initialSource, unsubscribe = null, enabled = true;
  const glowCache = new Map();
  const labelLayer = document.createElement('div');
  labelLayer.className = 'pp-labels';
  container.appendChild(labelLayer);
  const labels = new Map(); // element id -> { div, anchor }

  const bound = () => allElements(getProject()).filter(e => e.ha?.entity && !e.hidden);

  function setSource(s) {
    unsubscribe?.();
    source = s;
    unsubscribe = source.onChange(id => {
      if (id === null) { onStateChange?.({ disconnected: true }); return; }
      if (bound().some(e => e.ha.entity === id)) { refresh(); onStateChange?.(id); }
    });
    refresh();
  }

  function glowMaterial(orig, color, k) {
    const key = `${orig.uuid}|${color}|${k.toFixed(2)}`;
    if (glowCache.has(key)) return glowCache.get(key);
    const m = orig.clone();
    if ('emissive' in m) { m.emissive = new THREE.Color(color); m.emissiveIntensity = k; }
    glowCache.set(key, m);
    return m;
  }
  /** on / off look of one element */
  function applyLook(obj, mode, color, k) {
    obj.traverse(o => {
      if (o.isMesh) {
        o.userData.origMat ??= o.material;
        const base = o.userData.origMat;
        if (mode === 'off-light' && base.emissive && base.emissiveIntensity > 0) o.material = glowMaterial(base, '#000000', 0);
        else if (mode === 'glow' || mode === 'alert') o.material = Array.isArray(base) ? base.map(b => glowMaterial(b, color, k)) : glowMaterial(base, color, k);
        else o.material = base;
      }
      if (o.isPointLight && !o.userData.dyn) {
        o.userData.base ??= o.intensity;
        o.intensity = mode === 'off-light' ? 0 : mode === 'glow' ? o.userData.base * (0.4 + k) : o.userData.base;
        if (mode === 'glow') o.color.set(color);
      }
    });
    // pieces bound to a light but without a lamp of their own get one while ON
    let dyn = obj.children.find(c => c.userData?.dyn);
    if (mode === 'glow' && !obj.getObjectsByProperty('isPointLight', true).some(l => !l.userData.dyn)) {
      if (!dyn) { dyn = new THREE.PointLight(color, 1.2, 4, 1.5); dyn.userData.dyn = true; dyn.position.y = 0.6; obj.add(dyn); }
      dyn.color.set(color); dyn.intensity = 1.2 * (0.4 + k);
    } else if (dyn) dyn.intensity = 0;
  }

  function lookFor(el, st) {
    const d = domainOf(el.ha.entity), a = st?.attributes ?? {};
    const on = st && ON_STATES.has(st.state);
    if (ALERT_DOMAINS.has(d)) return on ? ['alert', '#ff8a3d', 0.55] : ['normal'];
    if (['light', 'switch', 'fan', 'input_boolean', 'media_player'].includes(d)) {
      if (!on) return [d === 'light' || d === 'switch' ? 'off-light' : 'normal'];
      const rgb = a.rgb_color ? `rgb(${a.rgb_color.join(',')})` : '#ffcf7a';
      const bri = a.brightness != null ? a.brightness / 255 : 1;
      return ['glow', new THREE.Color(rgb).getStyle(), 0.25 + 0.55 * bri];
    }
    return ['normal'];
  }

  function refresh() {
    if (!enabled || !source) return;
    const live = new Set();
    for (const el of bound()) {
      const obj = view3d.getObject(el.id);
      const st = source.getState(el.ha.entity);
      if (obj) { const [mode, color, k] = lookFor(el, st); applyLook(obj, mode, color, k); }
      if ((el.ha.label ?? 'state') !== 'none' && obj) {
        live.add(el.id);
        let l = labels.get(el.id);
        if (!l) { l = { div: document.createElement('div') }; l.div.className = 'pp-label'; labelLayer.appendChild(l.div); labels.set(el.id, l); }
        obj.updateMatrixWorld(true);
        const box = new THREE.Box3().setFromObject(obj);
        l.anchor = box.isEmpty() ? obj.getWorldPosition(new THREE.Vector3()) : new THREE.Vector3((box.min.x + box.max.x) / 2, box.max.y + 0.12, (box.min.z + box.max.z) / 2);
        const name = st?.attributes?.friendly_name ?? el.ha.entity;
        l.div.textContent = el.ha.label === 'name' ? `${name} · ${formatState(st)}` : formatState(st);
        l.div.classList.toggle('on', !!st && ON_STATES.has(st.state));
      }
    }
    for (const [id, l] of labels) if (!live.has(id)) { l.div.remove(); labels.delete(id); }
    view3d.redraw();
  }

  // keep labels on their element
  const v = new THREE.Vector3();
  view3d.onRender((camera, w, h) => {
    for (const l of labels.values()) {
      if (!l.anchor) continue;
      v.copy(l.anchor).project(camera);
      const hidden = v.z > 1 || v.x < -1.1 || v.x > 1.1 || v.y < -1.1 || v.y > 1.1;
      l.div.style.display = hidden || !enabled ? 'none' : '';
      l.div.style.transform = `translate(${((v.x + 1) / 2) * w}px, ${((1 - v.y) / 2) * h}px) translate(-50%, -100%)`;
    }
  });
  // items are rebuilt when edited: re-apply the looks
  view3d.onSync(() => { if (enabled) queueMicrotask(refresh); });

  /** a click on a 3D element: true if it was bound and handled */
  function click(id) {
    if (!enabled || !id) return false;
    const el = allElements(getProject()).find(e => e.id === id);
    if (!el?.ha?.entity) return false;
    const action = el.ha.click ?? 'toggle';
    if (action === 'info') source.moreInfo(el.ha.entity);
    else if (action === 'toggle') {
      const call = toggleCall(el.ha.entity);
      if (call) source.callService(call[0], call[1], { entity_id: el.ha.entity });
      else source.moreInfo(el.ha.entity);
    }
    return true;
  }

  function setEnabled(on) {
    enabled = on;
    labelLayer.hidden = !on;
    if (!on) {
      for (const el of allElements(getProject())) { const obj = view3d.getObject(el.id); if (obj) applyLook(obj, 'normal'); }
      view3d.redraw();
    } else refresh();
  }

  setSource(initialSource);
  return { refresh, click, setSource, setEnabled, getSource: () => source, isBound: id => !!allElements(getProject()).find(e => e.id === id)?.ha?.entity };
}
