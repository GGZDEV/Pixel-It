import { defineConfig } from 'vite';
import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

// Local file storage for the editor: plans are saved as JSON in ./plans, settings in ./config.json,
// and "Publier vers Home Assistant" builds the Lovelace card and copies it with the plan
// into <Home Assistant www>/pixel-plan/.
const ROOT = path.dirname(fileURLToPath(import.meta.url));
// In Docker, PIXEL_DATA_DIR points to a persistent volume (plans/, config.json, ha-export/).
const DATA = process.env.PIXEL_DATA_DIR ? path.resolve(process.env.PIXEL_DATA_DIR) : ROOT;
const PLANS = path.join(DATA, 'plans');
const CONFIG = path.join(DATA, 'config.json');
const slug = s => String(s || 'plan').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^\w-]+/g, '-').replace(/^-+|-+$/g, '').toLowerCase() || 'plan';

function readConfig() {
  try { return JSON.parse(fs.readFileSync(CONFIG, 'utf8')); } catch { return { haWww: path.join(DATA, 'ha-export') }; }
}
function body(req) {
  return new Promise((resolve, reject) => {
    let data = '';
    req.on('data', c => { data += c; });
    req.on('end', () => { try { resolve(data ? JSON.parse(data) : {}); } catch (e) { reject(e); } });
    req.on('error', reject);
  });
}
function send(res, status, obj) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(obj));
}

function api(req, res, next) {
  if (!req.url.startsWith('/api/')) return next();
  const url = new URL(req.url, 'http://x');
  const parts = url.pathname.split('/').filter(Boolean).slice(1); // after "api"
  (async () => {
    fs.mkdirSync(PLANS, { recursive: true });
    // ---- plans
    if (parts[0] === 'plans' && !parts[1] && req.method === 'GET') {
      const list = fs.readdirSync(PLANS).filter(f => f.endsWith('.json')).map(f => {
        const st = fs.statSync(path.join(PLANS, f));
        let name = f.replace(/\.json$/, '');
        try { name = JSON.parse(fs.readFileSync(path.join(PLANS, f), 'utf8')).name || name; } catch { /* keep file name */ }
        return { file: f.replace(/\.json$/, ''), name, mtime: st.mtimeMs, size: st.size };
      }).sort((a, b) => b.mtime - a.mtime);
      return send(res, 200, list);
    }
    if (parts[0] === 'plans' && parts[1]) {
      const file = path.join(PLANS, `${slug(decodeURIComponent(parts[1]))}.json`);
      if (req.method === 'GET') {
        if (!fs.existsSync(file)) return send(res, 404, { error: 'introuvable' });
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        return res.end(fs.readFileSync(file));
      }
      if (req.method === 'PUT') {
        const plan = await body(req);
        if (fs.existsSync(file)) fs.copyFileSync(file, `${file}.bak`);   // one level of backup
        fs.writeFileSync(file, JSON.stringify(plan));
        return send(res, 200, { ok: true, file: path.basename(file, '.json'), path: file });
      }
      if (req.method === 'DELETE') { if (fs.existsSync(file)) fs.unlinkSync(file); return send(res, 200, { ok: true }); }
    }
    // ---- settings
    if (parts[0] === 'config') {
      if (req.method === 'GET') return send(res, 200, readConfig());
      if (req.method === 'PUT') { const c = { ...readConfig(), ...(await body(req)) }; fs.writeFileSync(CONFIG, JSON.stringify(c, null, 2)); return send(res, 200, c); }
    }
    // ---- publish to Home Assistant
    if (parts[0] === 'publish' && req.method === 'POST') {
      const { plan, file } = await body(req);
      const cfg = readConfig();
      const out = path.join(cfg.haWww || path.join(DATA, 'ha-export'), 'pixel-plan');
      execSync('npx vite build --config vite.card.config.js', { cwd: ROOT, stdio: 'pipe' });
      fs.mkdirSync(out, { recursive: true });
      fs.copyFileSync(path.join(ROOT, 'dist-card', 'pixel-plan-card.js'), path.join(out, 'pixel-plan-card.js'));
      const name = slug(file || plan.name);
      fs.writeFileSync(path.join(out, `${name}.json`), JSON.stringify(plan));
      return send(res, 200, { ok: true, folder: out, card: '/local/pixel-plan/pixel-plan-card.js', plan: `/local/pixel-plan/${name}.json`, version: Date.now() });
    }
    send(res, 404, { error: 'route inconnue' });
  })().catch(e => send(res, 500, { error: String(e.message || e) }));
}

export default defineConfig({
  server: { port: 5190 },
  // Production (Docker): `vite preview` behind the reverse proxy of pixelit.ggz.ovh.
  preview: { port: 5190, allowedHosts: ['pixelit.ggz.ovh', 'localhost'] },
  plugins: [{
    name: 'pixel-plan-store',
    configureServer(server) { server.middlewares.use(api); },
    configurePreviewServer(server) { server.middlewares.use(api); },
  }],
});
