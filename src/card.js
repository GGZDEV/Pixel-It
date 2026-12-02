import { createScene3D } from './scene3d.js';
import { normalize } from './model.js';
import { registerEmbeddedModels } from './models.js';
import { createInteractive } from './interactive.js';
import { hassSource } from './ha-client.js';

/**
 * Home Assistant Lovelace card.
 *
 *   type: custom:pixel-plan-card
 *   plan: /local/pixel-plan/mes-combles.json
 *   height: 450            # px (optional)
 *   view: saved | iso-se | iso-so | iso-ne | iso-no | dessus | 3d   (default: the view saved in the editor)
 *   walls: coupe | tous | bas      roof: cache | coupe | visible   (default: the dashboard settings of the plan)
 *   controls: true         # ⟲ ⟳ ⌂ buttons (optional)
 *   pixel_size: 3          # optional
 */
const CSS = `
  :host { display: block; }
  ha-card { overflow: hidden; position: relative; background: #1c1a2e; }
  .wrap { position: relative; width: 100%; }
  .pixel-canvas { width: 100% !important; height: 100% !important; image-rendering: pixelated; display: block; touch-action: none; }
  .pp-labels { position: absolute; inset: 0; pointer-events: none; overflow: hidden; }
  .pp-label { position: absolute; left: 0; top: 0; white-space: nowrap; font: 15px/1.1 'VT323', ui-monospace, monospace;
    background: rgba(20, 18, 34, 0.86); color: #f0e9d2; border: 2px solid #0b0a16; padding: 1px 6px; box-shadow: 2px 2px 0 #0b0a16; }
  .pp-label.on { color: #ffcc4d; }
  .title { position: absolute; left: 10px; top: 8px; font: 12px 'Press Start 2P', ui-monospace, monospace; color: #ffcc4d; text-shadow: 2px 2px 0 #0b0a16; pointer-events: none; }
  .err { padding: 16px; color: #ff8a8a; font-family: monospace; }
  .ctrl { position: absolute; right: 8px; bottom: 8px; display: flex; gap: 4px; }
  .ctrl button { font: 16px/1 ui-monospace, monospace; width: 30px; height: 28px; background: rgba(36, 33, 61, 0.88); color: #f0e9d2;
    border: 2px solid #0b0a16; box-shadow: 2px 2px 0 #0b0a16; cursor: pointer; padding: 0; }
  .ctrl button:active { transform: translate(1px, 1px); box-shadow: 1px 1px 0 #0b0a16; }
`;

class PixelPlanCard extends HTMLElement {
  setConfig(config) {
    if (!config?.plan) throw new Error('pixel-plan-card : indique « plan: /local/pixel-plan/<fichier>.json »');
    this.config = { height: 450, view: 'saved', ...config };
    if (this._ready) this._load();
  }
  set hass(hass) {
    const prev = this._hass;
    this._hass = hass;
    if (!this._started) { this._started = true; this._setup(); }
    else this._source?.update(prev, hass);
  }
  getCardSize() { return Math.ceil((this.config?.height ?? 450) / 50); }

  _setup() {
    const root = this.attachShadow({ mode: 'open' });
    root.innerHTML = `<style>${CSS}</style><ha-card><div class="wrap"></div></ha-card>`;
    this._wrap = root.querySelector('.wrap');
    this._wrap.style.height = `${this.config.height}px`;
    this._ready = true;
    this._load();
  }

  async _load() {
    try {
      const res = await fetch(`${this.config.plan}${this.config.plan.includes('?') ? '&' : '?'}v=${Date.now()}`);
      if (!res.ok) throw new Error(`plan introuvable (${res.status}) : ${this.config.plan}`);
      const raw = await res.json();
      if (raw.modelsData) registerEmbeddedModels(raw.modelsData);
      const project = normalize(raw);
      const s = project.settings;
      if (this.config.walls) s.walls = this.config.walls;
      if (this.config.pixel_size) s.pixelSize = this.config.pixel_size;
      this._project = project;
      this._wrap.innerHTML = '';
      if (this.config.title) { const t = document.createElement('div'); t.className = 'title'; t.textContent = this.config.title; this._wrap.appendChild(t); }

      const view3d = createScene3D(this._wrap, {
        canDrag: () => false,
        onPick: id => { this._inter?.click(id); },
      });
      view3d.sync(project);
      const dash = { walls: 'coupe', roof: 'cache', preset: 'iso-se', ...(project.settings.dashboard ?? {}) };
      view3d.setDisplay({ walls: this.config.walls ?? dash.walls, roof: this.config.roof ?? dash.roof });
      const saved = project.settings.homeView;
      const home = () => {
        if ((this.config.view ?? 'saved') === 'saved' && saved) view3d.setView(saved);
        else view3d.setPreset(this.config.view && this.config.view !== 'saved' ? this.config.view : (dash.preset === 'custom' ? 'iso-se' : dash.preset));
      };
      // wait for the card to have its size before framing
      requestAnimationFrame(() => { view3d.resize(); home(); });
      if (this.config.controls !== false) {
        const ctrl = document.createElement('div'); ctrl.className = 'ctrl';
        for (const [label, title, fn] of [['⟲', 'Tourner', () => view3d.rotateAround(-90)], ['⟳', 'Tourner', () => view3d.rotateAround(90)], ['⬇', 'Vue de dessus', () => view3d.setPreset('dessus')], ['⌂', 'Vue de départ', home]]) {
          const b = document.createElement('button'); b.textContent = label; b.title = title;
          b.addEventListener('click', e => { e.stopPropagation(); fn(); });
          b.addEventListener('pointerdown', e => e.stopPropagation());
          ctrl.appendChild(b);
        }
        this._wrap.appendChild(ctrl);
      }
      this._source = hassSource(this);
      this._inter = createInteractive({ view3d, container: this._wrap, getProject: () => this._project, source: this._source });
      // pointer cursor over bound elements
      this._wrap.addEventListener('pointermove', ev => { if (ev.buttons) return; view3d.setCursor(this._inter.isBound(view3d.pickAt(ev)) ? 'pointer' : 'grab'); });
    } catch (e) {
      this._wrap.innerHTML = `<div class="err">Pixel Plan : ${e.message}</div>`;
    }
  }
}

if (!customElements.get('pixel-plan-card')) customElements.define('pixel-plan-card', PixelPlanCard);
window.customCards = window.customCards || [];
if (!window.customCards.some(c => c.type === 'pixel-plan-card')) {
  window.customCards.push({ type: 'pixel-plan-card', name: 'Pixel Plan', description: 'Plan 3D pixel art interactif (lumières, capteurs, ouvertures).', preview: false });
}
