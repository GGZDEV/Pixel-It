// State sources for the interactive layer. All three share one small interface:
//   getState(id) → { state, attributes } | undefined
//   entities()   → [{ id, name, state }]
//   callService(domain, service, data)
//   moreInfo(id)
//   onChange(cb) → listener for state updates
//   kind: 'sim' | 'ws' | 'hass'

/** Home Assistant websocket API with a long-lived access token (used by the editor) */
export function connectHA(baseUrl, token) {
  return new Promise((resolve, reject) => {
    const url = baseUrl.replace(/\/+$/, '').replace(/^http/, 'ws') + '/api/websocket';
    let ws;
    try { ws = new WebSocket(url); } catch (e) { reject(e); return; }
    const states = new Map(), listeners = new Set(), pending = new Map();
    let id = 1, ready = false;
    const send = msg => { const mid = id++; ws.send(JSON.stringify({ id: mid, ...msg })); return mid; };
    const request = msg => new Promise((res, rej) => { pending.set(send(msg), { res, rej }); });
    const timer = setTimeout(() => { if (!ready) { ws.close(); reject(new Error('Pas de réponse de Home Assistant (adresse ?)')); } }, 8000);
    ws.onerror = () => { if (!ready) { clearTimeout(timer); reject(new Error('Connexion impossible (adresse, réseau ?)')); } };
    ws.onclose = () => { for (const cb of listeners) cb(null, { disconnected: true }); };
    ws.onmessage = async ev => {
      const msg = JSON.parse(ev.data);
      if (msg.type === 'auth_required') ws.send(JSON.stringify({ type: 'auth', access_token: token }));
      else if (msg.type === 'auth_invalid') { clearTimeout(timer); ws.close(); reject(new Error('Jeton refusé')); }
      else if (msg.type === 'auth_ok') {
        try {
          const all = await request({ type: 'get_states' });
          for (const s of all) states.set(s.entity_id, s);
          send({ type: 'subscribe_events', event_type: 'state_changed' });
          ready = true; clearTimeout(timer);
          resolve(source);
        } catch (e) { reject(e); }
      } else if (msg.type === 'result' && pending.has(msg.id)) {
        const p = pending.get(msg.id); pending.delete(msg.id);
        msg.success ? p.res(msg.result) : p.rej(new Error(msg.error?.message ?? 'erreur'));
      } else if (msg.type === 'event' && msg.event?.event_type === 'state_changed') {
        const { entity_id, new_state } = msg.event.data;
        if (new_state) states.set(entity_id, new_state); else states.delete(entity_id);
        for (const cb of listeners) cb(entity_id);
      }
    };
    const source = {
      kind: 'ws',
      getState: e => states.get(e),
      entities: () => [...states.values()].map(s => ({ id: s.entity_id, name: s.attributes?.friendly_name ?? s.entity_id, state: s.state })).sort((a, b) => a.id.localeCompare(b.id)),
      callService: (domain, service, data) => request({ type: 'call_service', domain, service, service_data: data }),
      moreInfo: e => { const s = states.get(e); alert(s ? `${s.attributes?.friendly_name ?? e}\n${s.state} ${s.attributes?.unit_of_measurement ?? ''}` : e); },
      onChange: cb => { listeners.add(cb); return () => listeners.delete(cb); },
      close: () => ws.close(),
    };
  });
}

/** fake states, to try the bindings without Home Assistant */
export function simulatedSource() {
  const states = new Map(), listeners = new Set();
  const make = e => {
    const d = e.split('.')[0];
    const def = d === 'sensor' ? { state: e.includes('hum') ? '48' : '21.5', attributes: { unit_of_measurement: e.includes('hum') ? '%' : '°C' } }
      : d === 'climate' ? { state: 'heat', attributes: { current_temperature: 20.5, temperature: 21 } }
      : d === 'media_player' ? { state: 'paused', attributes: { media_title: 'Lo-fi beats' } }
      : d === 'cover' ? { state: 'closed', attributes: {} }
      : { state: 'off', attributes: {} };
    states.set(e, { entity_id: e, ...def, attributes: { friendly_name: e.split('.')[1]?.replace(/_/g, ' '), ...def.attributes } });
    return states.get(e);
  };
  const emit = e => { for (const cb of listeners) cb(e); };
  return {
    kind: 'sim',
    getState: e => (e ? states.get(e) ?? make(e) : undefined),
    entities: () => [],
    callService: async (domain, service, data) => {
      const e = data?.entity_id; if (!e) return;
      const s = states.get(e) ?? make(e);
      const flip = { on: 'off', off: 'on', open: 'closed', closed: 'open', playing: 'paused', paused: 'playing', locked: 'unlocked', unlocked: 'locked' };
      if (service === 'turn_on') s.state = 'on'; else if (service === 'turn_off') s.state = 'off'; else s.state = flip[s.state] ?? s.state;
      emit(e);
    },
    moreInfo: e => { const s = states.get(e) ?? make(e); alert(`(simulation) ${e}\n${s.state}`); },
    onChange: cb => { listeners.add(cb); return () => listeners.delete(cb); },
    close() {},
  };
}

/** the `hass` object Home Assistant gives to a Lovelace card */
export function hassSource(card) {
  const listeners = new Set();
  return {
    kind: 'hass',
    getState: e => card._hass?.states?.[e],
    entities: () => Object.values(card._hass?.states ?? {}).map(s => ({ id: s.entity_id, name: s.attributes?.friendly_name ?? s.entity_id, state: s.state })),
    callService: (domain, service, data) => card._hass.callService(domain, service, data),
    moreInfo: e => card.dispatchEvent(new CustomEvent('hass-more-info', { detail: { entityId: e }, bubbles: true, composed: true })),
    onChange: cb => { listeners.add(cb); return () => listeners.delete(cb); },
    /** called by the card when HA pushes a new hass object */
    update(prev, next) {
      for (const [id, st] of Object.entries(next?.states ?? {})) if (prev?.states?.[id] !== st) for (const cb of listeners) cb(id);
    },
    close() {},
  };
}
