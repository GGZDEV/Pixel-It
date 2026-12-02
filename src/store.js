// Talks to the local file store (vite.config.js): plans/ folder, config.json, publish to Home Assistant.
async function call(method, url, body) {
  const res = await fetch(url, { method, headers: body ? { 'Content-Type': 'application/json' } : undefined, body: body ? JSON.stringify(body) : undefined });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
  return data;
}
export const store = {
  list: () => call('GET', '/api/plans'),
  load: file => call('GET', `/api/plans/${encodeURIComponent(file)}`),
  save: (file, plan) => call('PUT', `/api/plans/${encodeURIComponent(file)}`, plan),
  remove: file => call('DELETE', `/api/plans/${encodeURIComponent(file)}`),
  config: () => call('GET', '/api/config'),
  setConfig: c => call('PUT', '/api/config', c),
  publish: (plan, file) => call('POST', '/api/publish', { plan, file }),
  async available() { try { await call('GET', '/api/config'); return true; } catch { return false; } },
};
export const slug = s => String(s || 'plan').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^\w-]+/g, '-').replace(/^-+|-+$/g, '').toLowerCase() || 'plan';
