import test from 'node:test';
import assert from 'node:assert/strict';

// Giả lập Upstash Redis REST: GET /get/key, POST /set/key
const db = new Map();
const realFetch = globalThis.fetch;
globalThis.fetch = async (input, init = {}) => {
  const u = new URL(typeof input === 'string' ? input : input.url);
  if (u.host !== 'redis.test') return realFetch(input, init);
  assert.equal(init.headers.authorization, 'Bearer tok');
  const [, op, key] = u.pathname.split('/');
  if (op === 'get') return Response.json({ result: db.get(key) ?? null });
  if (op === 'set') { db.set(key, init.body); return Response.json({ result: 'OK' }); }
  return new Response('bad', { status: 400 });
};

Object.assign(process.env, { APP_TOKEN: 'bi-mat-123', KV_REST_API_URL: 'https://redis.test/', KV_REST_API_TOKEN: 'tok', CRON_SECRET: 'cron-123' });
const { default: fn } = await import('../api/index.js');

const call = (method, path, body, headers = { 'x-app-token': 'bi-mat-123' }) => {
  const [p, q] = path.split('?');
  const sub = p.replace(/^\/api\/?/, '');
  // giống rewrite trong vercel.json: /api/:path* -> /api?__path=:path*
  return fn.fetch(new Request(`https://x.vercel.app/api?__path=${sub}${q ? '&' + q : ''}`, {
    method, headers: { 'content-type': 'application/json', ...headers }, body: body ? JSON.stringify(body) : undefined,
  }));
};

test('vercel: ping, lưu và đọc qua Redis', async () => {
  assert.deepEqual(await (await call('GET', '/api/ping')).json(), { app: 'san-deal', ready: true });
  await call('PUT', '/api/products/p1', { name: 'Nồi', shop: 'Tiki', target: 900000, price: 1000000 });
  const s = await (await call('GET', '/api/state')).json();
  assert.equal(s.products.p1.history[0].p, 1000000);
  assert.match(s.schedule, /mỗi sáng/);
  assert.ok(db.get('sandeal:state'));
});

test('vercel: cron cần CRON_SECRET', async () => {
  assert.equal((await call('GET', '/api/cron', null, {})).status, 401);
  assert.equal((await call('GET', '/api/cron', null, { authorization: 'Bearer sai' })).status, 401);
  const r = await call('GET', '/api/cron', null, { authorization: 'Bearer cron-123' });
  assert.equal(r.status, 200);
});
