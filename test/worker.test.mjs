import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdtempSync, copyFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

// Nạp index.js với app.html thay bằng chuỗi ngắn (Node không import được .html)
const here = dirname(fileURLToPath(import.meta.url));
const dir = mkdtempSync(join(tmpdir(), 'sandeal-'));
const src = readFileSync(join(here, '../src/index.js'), 'utf8').replace("import APP_HTML from './app.html';", "const APP_HTML = '<!DOCTYPE html>app';");
writeFileSync(join(dir, 'index.js'), src);
copyFileSync(join(here, '../src/fetchers.js'), join(dir, 'fetchers.js'));
copyFileSync(join(here, '../src/core.js'), join(dir, 'core.js'));
const mod = await import(pathToFileURL(join(dir, 'index.js')).href);
const worker = mod.default;

function kv() { const m = new Map(); return { async get(k, t) { const v = m.get(k); return v == null ? null : t === 'json' ? JSON.parse(v) : v; }, async put(k, v) { m.set(k, v); } }; }
const env = () => ({ DEALS: kv(), APP_TOKEN: 'bi-mat-123' });
const call = (e, method, path, body, token = 'bi-mat-123') => worker.fetch(new Request('https://x.workers.dev' + path, {
  method, headers: { 'content-type': 'application/json', 'x-app-token': token }, body: body ? JSON.stringify(body) : undefined,
}), e);

test('trang chủ và ping', async () => {
  const e = env();
  assert.equal(await (await call(e, 'GET', '/')).text(), '<!DOCTYPE html>app');
  assert.deepEqual(await (await call(e, 'GET', '/api/ping')).json(), { app: 'san-deal', ready: true });
});

test('sai mật khẩu bị từ chối', async () => {
  const r = await call(env(), 'GET', '/api/state', null, 'sai');
  assert.equal(r.status, 401);
});

test('thêm món, ghi giá, xóa', async () => {
  const e = env();
  let r = await call(e, 'PUT', '/api/products/p1', { name: 'Nồi', shop: 'Tiki', url: 'https://tiki.vn/a-p1.html', target: 900000, price: 1000000 });
  let p = await r.json();
  assert.equal(p.history.length, 1); assert.equal(p.history[0].p, 1000000);
  r = await call(e, 'POST', '/api/products/p1/price', { price: 950000 });
  p = await r.json();
  assert.equal(p.history.length, 1, 'cùng ngày thì thay giá'); assert.equal(p.history[0].p, 950000);
  r = await call(e, 'PUT', '/api/products/p1', { name: 'Nồi chiên', shop: 'Tiki', target: 900000, history: [] });
  p = await r.json();
  assert.equal(p.history[0].p, 950000, 'sửa món giữ lịch sử');
  const s = await (await call(e, 'GET', '/api/state')).json();
  assert.equal(Object.keys(s.products).length, 1);
  await call(e, 'DELETE', '/api/products/p1');
  assert.equal(Object.keys((await (await call(e, 'GET', '/api/state')).json()).products).length, 0);
});

test('mã giảm giá', async () => {
  const e = env();
  const v = await (await call(e, 'PUT', '/api/vouchers/v1', { code: 'SALE', shop: 'Shopee', kind: 'pct', value: 10, exp: '2026-12-31' })).json();
  assert.equal(v.code, 'SALE'); assert.equal(v.kind, 'pct');
  const bad = await (await call(e, 'PUT', '/api/vouchers/v2', { code: 'X', shop: '<script>', kind: 'zz', value: -5 })).json();
  assert.equal(bad.shop, 'Khác'); assert.equal(bad.kind, 'amt'); assert.equal(bad.value, null);
});

test('id lạ bị từ chối', async () => {
  const r = await call(env(), 'PUT', '/api/products/..%2Fx', { name: 'a' });
  assert.equal(r.status, 404);
});
