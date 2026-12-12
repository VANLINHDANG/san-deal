// Tự lấy giá sản phẩm từ link các sàn.
// Mỗi sàn chặn máy chủ ở mức khác nhau. Khi không lấy được, hàm trả về
// { ok: false, error } để app cho bạn nhập giá bằng tay.

export const SHOPS = [
  'Shopee', 'Lazada', 'Tiki', 'TikTok Shop',
  'Bách Hóa Xanh', 'WinMart', 'Co.op Online', 'Khác',
];

const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';

const HEADERS = {
  'user-agent': UA,
  'accept-language': 'vi-VN,vi;q=0.9,en;q=0.6',
  accept: 'text/html,application/xhtml+xml,application/json;q=0.9,*/*;q=0.8',
};

function host(url) {
  try { return new URL(url).hostname.toLowerCase(); } catch { return ''; }
}

const on = (h, d) => h === d || h.endsWith('.' + d);

export function detectShop(url) {
  const h = host(url);
  if (!h) return 'Khác';
  if (on(h, 'shopee.vn') || on(h, 'shp.ee')) return 'Shopee';
  if (on(h, 'lazada.vn')) return 'Lazada';
  if (on(h, 'tiki.vn')) return 'Tiki';
  if (on(h, 'tiktok.com')) return 'TikTok Shop';
  if (on(h, 'bachhoaxanh.com')) return 'Bách Hóa Xanh';
  if (on(h, 'winmart.vn')) return 'WinMart';
  if (on(h, 'cooponline.vn')) return 'Co.op Online';
  return 'Khác';
}

// Link rút gọn của sàn (shp.ee, s.lazada.vn, vt.tiktok.com...) cần mở ra link thật trước.
export function isShortLink(url) {
  const h = host(url);
  return on(h, 'shp.ee') || h === 's.shopee.vn' || h === 's.lazada.vn' ||
    h === 'c.lazada.vn' || h === 'vt.tiktok.com' || h === 'vm.tiktok.com' || h === 'ti.ki';
}

// Đổi giá dạng số hoặc chữ ("159.000 ₫", "159000.00", 159000) thành số đồng.
export function toVnd(v) {
  if (typeof v === 'number') return Number.isFinite(v) && v > 0 ? Math.round(v) : null;
  if (typeof v !== 'string') return null;
  const s = v.trim();
  if (/^\d+(\.\d{1,2})?$/.test(s)) { const n = parseFloat(s); return n > 0 ? Math.round(n) : null; }
  const d = s.replace(/[^\d]/g, '');
  if (!d) return null;
  const n = parseInt(d, 10);
  return n > 0 ? n : null;
}

// ---------- Tiki: có API công khai trả JSON ----------
export function tikiId(url) {
  const m = url.match(/-p(\d+)\.html/) || url.match(/[?&](?:id|product_id)=(\d+)/);
  return m ? m[1] : null;
}

export function parseTiki(j) {
  if (!j || typeof j !== 'object') return null;
  const price = toVnd(j.price);
  if (!price) return null;
  return { price, name: typeof j.name === 'string' ? j.name : '', listPrice: toVnd(j.list_price) };
}

// ---------- Shopee: API thường đòi đăng nhập hoặc chữ ký, hay bị chặn ----------
export function shopeeIds(url) {
  const m = url.match(/-i\.(\d+)\.(\d+)/) || url.match(/\/product\/(\d+)\/(\d+)/);
  return m ? { shop: m[1], item: m[2] } : null;
}

export function parseShopee(j) {
  if (!j || typeof j !== 'object' || j.error) return null;
  const d = (j.data && (j.data.item || j.data)) || j.item;
  if (!d || typeof d !== 'object') return null;
  // Giá Shopee lưu theo đơn vị x100000.
  const raw = d.price_min ?? d.price;
  if (typeof raw !== 'number' || raw <= 0) return null;
  const price = Math.round(raw / 100000);
  return price > 0 ? { price, name: d.name || d.title || '' } : null;
}

// ---------- Trang HTML bất kỳ: JSON-LD, thẻ meta, dữ liệu Lazada ----------
function findProduct(node, out) {
  if (!node || typeof node !== 'object' || out.price) return;
  if (Array.isArray(node)) { node.forEach((n) => findProduct(n, out)); return; }
  const type = node['@type'];
  const isProduct = type === 'Product' || (Array.isArray(type) && type.includes('Product'));
  if (isProduct && node.offers) {
    const offers = Array.isArray(node.offers) ? node.offers : [node.offers];
    for (const o of offers) {
      const p = toVnd(o.price ?? o.lowPrice);
      if (p) { out.price = p; out.name = out.name || node.name || ''; return; }
    }
  }
  if (node['@graph']) findProduct(node['@graph'], out);
}

function meta(html, key) {
  const re = new RegExp(
    `<meta[^>]+(?:property|name|itemprop)=["']${key}["'][^>]*content=["']([^"']+)["']` +
    `|<meta[^>]+content=["']([^"']+)["'][^>]*(?:property|name|itemprop)=["']${key}["']`, 'i');
  const m = html.match(re);
  return m ? (m[1] || m[2]) : null;
}

function decode(s) {
  return String(s)
    .replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;|&#x27;/g, "'")
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').trim();
}

export function parsePage(html) {
  if (typeof html !== 'string' || !html) return null;
  const out = { price: null, name: '' };

  const ld = /<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  let m;
  while (!out.price && (m = ld.exec(html))) {
    try { findProduct(JSON.parse(m[1].trim()), out); } catch { /* bỏ qua khối hỏng */ }
  }

  if (!out.price) out.price = toVnd(meta(html, 'product:price:amount') || meta(html, 'og:price:amount') || meta(html, 'price'));

  if (!out.price) {
    const lz = html.match(/"salePrice"\s*:\s*\{[^{}]*?"value"\s*:\s*"?([\d.]+)/) ||
      html.match(/"pdt_price"\s*:\s*"([^"]+)"/);
    if (lz) out.price = toVnd(lz[1]);
  }

  if (!out.price) return null;
  if (!out.name) {
    const t = meta(html, 'og:title') || (html.match(/<title[^>]*>([^<]+)<\/title>/i) || [])[1];
    out.name = t ? decode(t) : '';
  } else {
    out.name = decode(out.name);
  }
  return out;
}

const BOT_WALL = /captcha|punish|x5sec|verify you are human|access denied|robot check/i;

// Lấy giá từ một link. fetchImpl cho phép thay fetch khi chạy thử.
export async function fetchPrice(rawUrl, fetchImpl = fetch) {
  let url = String(rawUrl || '').trim();
  if (!/^https:\/\//i.test(url)) return { ok: false, error: 'Link phải bắt đầu bằng https://' };
  let shop = detectShop(url);
  try {
    if (isShortLink(url)) {
      const r = await fetchImpl(url, { headers: HEADERS, redirect: 'follow' });
      if (r.url) { url = r.url; shop = detectShop(url); }
    }

    if (shop === 'Tiki') {
      const id = tikiId(url);
      if (id) {
        const r = await fetchImpl(`https://tiki.vn/api/v2/products/${id}`, {
          headers: { ...HEADERS, accept: 'application/json' },
        });
        if (r.ok) {
          const p = parseTiki(await r.json().catch(() => null));
          if (p) return { ok: true, shop, url, via: 'api', ...p };
        }
      }
    }

    if (shop === 'Shopee') {
      const ids = shopeeIds(url);
      if (ids) {
        const r = await fetchImpl(
          `https://shopee.vn/api/v4/pdp/get_pc?item_id=${ids.item}&shop_id=${ids.shop}`,
          { headers: { ...HEADERS, accept: 'application/json', referer: url } });
        if (r.ok) {
          const p = parseShopee(await r.json().catch(() => null));
          if (p) return { ok: true, shop, url, via: 'api', ...p };
        }
      }
    }

    const r = await fetchImpl(url, { headers: HEADERS, redirect: 'follow' });
    if (!r.ok) {
      const blocked = r.status === 403 || r.status === 429 || r.status === 418;
      return { ok: false, shop, url, error: `Sàn trả lỗi ${r.status}${blocked ? ', đang chặn máy chủ' : ''}` };
    }
    const html = await r.text();
    const p = parsePage(html);
    if (p && p.price) return { ok: true, shop, url, via: 'page', ...p };
    return {
      ok: false, shop, url,
      error: BOT_WALL.test(html) ? 'Sàn bắt xác minh người thật, chặn máy chủ' : 'Không tìm thấy giá trong trang',
    };
  } catch (e) {
    return { ok: false, shop, url, error: 'Không kết nối được tới sàn' };
  }
}
