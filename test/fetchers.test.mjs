import test from 'node:test';
import assert from 'node:assert/strict';
import { detectShop, toVnd, tikiId, parseTiki, shopeeIds, parseShopee, parsePage, fetchPrice } from '../src/fetchers.js';

test('nhận ra sàn từ link', () => {
  assert.equal(detectShop('https://shopee.vn/abc-i.123.456'), 'Shopee');
  assert.equal(detectShop('https://www.lazada.vn/products/x-i1.html'), 'Lazada');
  assert.equal(detectShop('https://tiki.vn/noi-chien-p12345.html'), 'Tiki');
  assert.equal(detectShop('https://www.bachhoaxanh.com/nuoc-giat/x'), 'Bách Hóa Xanh');
  assert.equal(detectShop('https://evil-shopee.vn.example.com/'), 'Khác');
  assert.equal(detectShop('không phải link'), 'Khác');
});

test('đổi giá ra số đồng', () => {
  assert.equal(toVnd('159.000 ₫'), 159000);
  assert.equal(toVnd('159000.00'), 159000);
  assert.equal(toVnd(159000), 159000);
  assert.equal(toVnd(''), null);
  assert.equal(toVnd(0), null);
});

test('Tiki: id và JSON', () => {
  assert.equal(tikiId('https://tiki.vn/noi-chien-khong-dau-p271974376.html?spid=1'), '271974376');
  assert.deepEqual(parseTiki({ name: 'Nồi chiên', price: 1090000, list_price: 1290000 }), { price: 1090000, name: 'Nồi chiên', listPrice: 1290000 });
  assert.equal(parseTiki({ error: 'x' }), null);
});

test('Shopee: id và JSON', () => {
  assert.deepEqual(shopeeIds('https://shopee.vn/Nuoc-giat-i.111.222?sp_atk=1'), { shop: '111', item: '222' });
  assert.deepEqual(shopeeIds('https://shopee.vn/product/111/222'), { shop: '111', item: '222' });
  assert.deepEqual(parseShopee({ data: { item: { name: 'Nước giặt', price_min: 15900000000 } } }), { price: 159000, name: 'Nước giặt' });
  assert.equal(parseShopee({ error: 90309999 }), null);
});

test('trang HTML: JSON-LD, meta, Lazada', () => {
  const ld = '<script type="application/ld+json">{"@type":"Product","name":"Tai nghe &amp; hộp","offers":{"@type":"Offer","price":"750000"}}</script>';
  assert.deepEqual(parsePage(ld), { price: 750000, name: 'Tai nghe & hộp' });
  const graph = '<script type="application/ld+json">{"@graph":[{"@type":"WebPage"},{"@type":["Product"],"name":"A","offers":[{"lowPrice":120000}]}]}</script>';
  assert.equal(parsePage(graph).price, 120000);
  const m = '<meta property="og:title" content="Sữa tắm"><meta property="product:price:amount" content="89000">';
  assert.deepEqual(parsePage(m), { price: 89000, name: 'Sữa tắm' });
  const lz = '<title>Nồi | Lazada</title><script>var x={"salePrice":{"text":"1.050.000 ₫","value":1050000}}</script>';
  assert.equal(parsePage(lz).price, 1050000);
  assert.equal(parsePage('<html>không có giá</html>'), null);
});

const res = (body, { status = 200, url = '' } = {}) => ({
  ok: status >= 200 && status < 300, status, url,
  json: async () => (typeof body === 'string' ? JSON.parse(body) : body),
  text: async () => (typeof body === 'string' ? body : JSON.stringify(body)),
});

test('fetchPrice: Tiki qua API', async () => {
  const calls = [];
  const f = async (u) => { calls.push(u); return res({ name: 'Nồi chiên', price: 990000 }); };
  const r = await fetchPrice('https://tiki.vn/noi-p42.html', f);
  assert.equal(r.ok, true); assert.equal(r.price, 990000); assert.equal(r.via, 'api');
  assert.equal(calls[0], 'https://tiki.vn/api/v2/products/42');
});

test('fetchPrice: Shopee bị chặn thì báo lỗi rõ', async () => {
  const f = async (u) => (u.includes('/api/') ? res({ error: 90309999 }, { status: 403 }) : res('<html>captcha</html>', { status: 403 }));
  const r = await fetchPrice('https://shopee.vn/x-i.1.2', f);
  assert.equal(r.ok, false); assert.match(r.error, /403/);
});

test('fetchPrice: trang có xác minh người thật', async () => {
  const r = await fetchPrice('https://www.lazada.vn/products/x.html', async () => res('<html>please slide to verify, punish</html>'));
  assert.equal(r.ok, false); assert.match(r.error, /xác minh/);
});

test('fetchPrice: link rút gọn', async () => {
  const f = async (u) => (u.startsWith('https://s.lazada.vn')
    ? res('', { url: 'https://www.lazada.vn/products/a.html' })
    : res('<meta property="product:price:amount" content="45000">'));
  const r = await fetchPrice('https://s.lazada.vn/abc', f);
  assert.equal(r.ok, true); assert.equal(r.shop, 'Lazada'); assert.equal(r.price, 45000);
});

test('fetchPrice: chỉ nhận https', async () => {
  const r = await fetchPrice('http://tiki.vn/x-p1.html', async () => res({}));
  assert.equal(r.ok, false);
});
