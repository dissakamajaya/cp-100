import test from 'node:test'; import assert from 'node:assert/strict';
import worker from './worker.mjs';
import { parsePresets, MAX_BODY } from './presets.mjs';

const URL_ = 'https://demo-cp100.houseofexp.com/api/presets';
const preset = (hz, level = 35) => ({ frequencyHz: hz, levelPct: level, wave: 'sine', foldPct: 0, harmonics: 'odd' });
const file = (presets) => ({ schema: 'chladni-08', version: 4, folding: 'parity-fold-v2', presets });
const valid = () => file([preset(1096), preset(1360, 80), null, null, null, null, null, null]);

function fakeEnv({ limiterOk = true } = {}) {
  let row = null; const env = { writes: 0 };
  env.DB = { prepare: (sql) => ({
    first: async () => row,
    bind: (...args) => ({ run: async () => { env.writes++; row = { data: args[0], updated_at: args[1] }; } }),
  }) };
  env.ASSETS = { fetch: () => new Response('asset') };
  env.DEMO_LIMITER = { idFromName: (ip) => ip, get: () => ({ hit: async () => ({ ok: limiterOk }) }) };
  return env;
}
const put = (body, env, headers = {}) => worker.fetch(new Request(URL_, { method: 'PUT', body: typeof body === 'string' ? body : JSON.stringify(body), headers: { 'cf-connecting-ip': '1.2.3.4', ...headers } }), env);

test('GET before any save is 404, uncached', async () => {
  const r = await worker.fetch(new Request(URL_), fakeEnv());
  assert.equal(r.status, 404); assert.equal(r.headers.get('cache-control'), 'no-store');
});
test('PUT then GET returns the same presets with updatedAt', async () => {
  const env = fakeEnv();
  const w = await put(valid(), env); assert.equal(w.status, 200);
  const r = await worker.fetch(new Request(URL_), env); const body = await r.json();
  assert.equal(r.status, 200); assert.deepEqual(body.presets, valid().presets); assert.ok(body.updatedAt);
});
test('values are rounded like the full panel (0.1 Hz, whole %)', () => {
  const out = parsePresets(JSON.stringify(file([{ ...preset(1096.04), levelPct: 35.6, foldPct: 12.34 }, null, null, null, null, null, null, null])));
  assert.deepEqual(out.presets[0], { frequencyHz: 1096, levelPct: 36, wave: 'sine', foldPct: 12.3, harmonics: 'odd' });
});
test('invalid bodies are rejected without writing', async () => {
  const env = fakeEnv();
  const bad = [
    'not json', file([preset(1096)]), { ...valid(), version: 3 },
    file([preset(10), null, null, null, null, null, null, null]), file([preset(5000), null, null, null, null, null, null, null]),
    file([preset(440, 101), null, null, null, null, null, null, null]), file([{ ...preset(440), wave: 'square' }, null, null, null, null, null, null, null]),
    file([{ ...preset(440), extra: '<script>' }, null, null, null, null, null, null, null]), file(['x', null, null, null, null, null, null, null]),
  ];
  for (const b of bad) assert.equal((await put(b, env)).status, 400, JSON.stringify(b));
  assert.equal(env.writes, 0);
});
test('oversized body is 413', async () => {
  const env = fakeEnv();
  assert.equal((await put('x'.repeat(MAX_BODY + 1), env)).status, 413); assert.equal(env.writes, 0);
});
test('rate limited write is 429 and not stored', async () => {
  const env = fakeEnv({ limiterOk: false });
  assert.equal((await put(valid(), env)).status, 429); assert.equal(env.writes, 0);
});
test('limiter failure fails open', async () => {
  const env = fakeEnv(); env.DEMO_LIMITER.get = () => ({ hit: async () => { throw new Error('down'); } });
  assert.equal((await put(valid(), env)).status, 200);
});
test('other methods 405; other /api paths 404; everything else is assets', async () => {
  const env = fakeEnv();
  assert.equal((await worker.fetch(new Request(URL_, { method: 'DELETE' }), env)).status, 405);
  assert.equal((await worker.fetch(new Request('https://demo-cp100.houseofexp.com/api/other'), env)).status, 404);
  assert.equal(await (await worker.fetch(new Request('https://demo-cp100.houseofexp.com/ipad2/'), env)).text(), 'asset');
});
