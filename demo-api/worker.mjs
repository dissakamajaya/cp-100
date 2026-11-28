// demo-cp100.houseofexp.com: static simulator assets plus one shared preset row in D1.
// GET /api/presets -> saved presets (404 when none yet); PUT /api/presets -> replace them.
// Writes are open (owner's choice) but strictly validated, size-capped and rate limited per IP.
import { parsePresets, MAX_BODY } from './presets.mjs';

const json = (body, status = 200) => new Response(JSON.stringify(body), {
  status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
});

async function allowWrite(request, env, url) {
  const ip = request.headers.get('cf-connecting-ip');
  if (!env.DEMO_LIMITER || !ip) return true;
  const hit = await env.DEMO_LIMITER.get(env.DEMO_LIMITER.idFromName(ip))
    .hit(url.hostname, Number(env.DEMO_WRITES_PER_MIN) || 30)
    .catch(e => { console.error('cp100 api: limiter error', e); return { ok: true }; }); // fail open
  return hit.ok;
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname !== '/api/presets') {
      return url.pathname.startsWith('/api/') ? json({ error: 'not found' }, 404) : env.ASSETS.fetch(request);
    }
    if (request.method === 'GET' || request.method === 'HEAD') {
      const row = await env.DB.prepare('SELECT data, updated_at FROM presets WHERE id = 1').first();
      if (!row) return json({ error: 'no presets saved' }, 404);
      return json({ ...JSON.parse(row.data), updatedAt: row.updated_at });
    }
    if (request.method !== 'PUT') return json({ error: 'method not allowed' }, 405);
    if (Number(request.headers.get('content-length')) > MAX_BODY) return json({ error: 'too large' }, 413);
    const text = await request.text();
    if (text.length > MAX_BODY) return json({ error: 'too large' }, 413);
    const data = parsePresets(text);
    if (!data) return json({ error: 'invalid presets' }, 400);
    if (!await allowWrite(request, env, url)) return json({ error: 'too many writes, wait a minute' }, 429);
    const updatedAt = new Date().toISOString();
    await env.DB.prepare('INSERT INTO presets (id, data, updated_at) VALUES (1, ?1, ?2) '
      + 'ON CONFLICT(id) DO UPDATE SET data = excluded.data, updated_at = excluded.updated_at')
      .bind(JSON.stringify(data), updatedAt).run();
    return json({ ...data, updatedAt });
  },
};
