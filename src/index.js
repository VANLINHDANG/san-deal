// Máy chủ Cloudflare Worker cho app Săn deal.
// - Phục vụ trang app tại "/"
// - API lưu sản phẩm và mã giảm giá trong KV (binding DEALS)
// - Tự lấy giá theo lịch (cron) và báo Telegram khi giá xuống mức bạn muốn

import APP_HTML from './app.html';
import { fetchPrice, detectShop, SHOPS } from './fetchers.js';

const KEY = 'state';
const MAX_HISTORY = 90;
const MAX_PER_RUN = 12; // giữ dưới giới hạn số lần gọi ra ngoài của gói miễn phí

// ---------- tiện ích ----------
const json = (data, status = 200) => new Response(JSON.stringify(data), {
  status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
});

// Ngày theo giờ Việt Nam, dạng YYYY-MM-DD
export function vnDate(ms = Date.now()) {
  return new Date(ms + 7 * 3600 * 1000).toISOString().slice(0, 10);
}

const fmt = (n) => new Intl.NumberFormat('vi-VN').format(n) + 'đ';

function sameToken(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  let x = 0;
  for (let i = 0; i < a.length; i++) x |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return x === 0;
}

const str = (v, max = 300) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const pos = (v) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.round(v) : null);
const okId = (id) => typeof id === 'string' && /^[A-Za-z0-9_-]{1,40}$/.test(id);

async function load(env) {
  const s = await env.DEALS.get(KEY, 'json');
  return { products: (s && s.products) || {}, vouchers: (s && s.vouchers) || {} };
}
const save = (env, s) => env.DEALS.put(KEY, JSON.stringify(s));

function cleanHistory(h) {
  if (!Array.isArray(h)) return [];
  return h
    .filter((x) => x && /^\d{4}-\d{2}-\d{2}$/.test(x.d) && pos(x.p))
    .map((x) => ({ d: x.d, p: pos(x.p), src: x.src === 'auto' ? 'auto' : 'tay' }))
    .slice(-MAX_HISTORY);
}

function cleanProduct(body, old) {
  const shop = SHOPS.includes(body.shop) ? body.shop : detectShop(str(body.url, 1000));
  const url = str(body.url, 1000);
  return {
    name: str(body.name, 200) || (old && old.name) || 'Sản phẩm',
    shop,
    url: /^https:\/\//i.test(url) ? url : '',
    target: pos(body.target),
    group: str(body.group, 120),
    auto: body.auto !== false,
    sample: body.sample === true,
    history: old ? old.history : cleanHistory(body.history),
    lastCheck: old ? old.lastCheck || null : null,
    lastError: old ? old.lastError || '' : '',
    alerted: old ? old.alerted ?? null : null,
    created: (old && old.created) || Date.now(),
  };
}

function cleanVoucher(b) {
  return {
    code: str(b.code, 60),
    shop: SHOPS.includes(b.shop) || b.shop === 'Tất cả sàn' ? b.shop : 'Khác',
    kind: b.kind === 'pct' ? 'pct' : 'amt',
    value: pos(b.value),
    max: pos(b.max),
    min: pos(b.min) || 0,
    exp: /^\d{4}-\d{2}-\d{2}$/.test(b.exp || '') ? b.exp : '',
    note: str(b.note, 300),
    used: b.used === true,
    sample: b.sample === true,
    created: pos(b.created) || Date.now(),
  };
}

export function addPrice(p, price, src) {
  const d = vnDate();
  const h = p.history || (p.history = []);
  const last = h[h.length - 1];
  if (last && last.d === d) { last.p = price; last.src = src; } else h.push({ d, p: price, src });
  if (h.length > MAX_HISTORY) h.splice(0, h.length - MAX_HISTORY);
}

// ---------- Telegram ----------
async function telegram(env, text) {
  if (!env.TELEGRAM_BOT_TOKEN || !env.TELEGRAM_CHAT_ID) return false;
  try {
    const r = await fetch(`https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/sendMessage`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ chat_id: env.TELEGRAM_CHAT_ID, text, disable_web_page_preview: true }),
    });
    return r.ok;
  } catch { return false; }
}

async function maybeAlert(env, p) {
  const cur = p.history.length ? p.history[p.history.length - 1].p : null;
  if (!cur || !p.target) return;
  if (cur <= p.target) {
    if (p.alerted !== cur) {
      const sent = await telegram(env,
        `Giá đã xuống: ${p.name} trên ${p.shop} còn ${fmt(cur)} (mức bạn muốn ${fmt(p.target)}).` +
        (p.url ? `\n${p.url}` : ''));
      if (sent) p.alerted = cur;
    }
  } else {
    p.alerted = null;
  }
}

// Lấy giá cho một sản phẩm, ghi vào lịch sử
async function refreshOne(env, p) {
  if (!p.url) { p.lastError = 'Chưa có link sản phẩm'; return { ok: false, error: p.lastError }; }
  const r = await fetchPrice(p.url);
  p.lastCheck = Date.now();
  if (r.ok) {
    addPrice(p, r.price, 'auto');
    p.lastError = '';
    if (!p.name || p.name === 'Sản phẩm') p.name = (r.name || p.name).slice(0, 200);
    await maybeAlert(env, p);
  } else {
    p.lastError = r.error;
  }
  return r;
}

export async function runScheduled(env, now = Date.now()) {
  const s = await load(env);
  const list = Object.values(s.products)
    .filter((p) => p.auto && p.url && !p.sample)
    .sort((a, b) => (a.lastCheck || 0) - (b.lastCheck || 0))
    .slice(0, MAX_PER_RUN);
  for (const p of list) {
    await refreshOne(env, p);
    await new Promise((res) => setTimeout(res, 1200)); // đi chậm để sàn ít chặn
  }

  // 8h sáng giờ Việt Nam: nhắc mã giảm giá sắp hết hạn
  if (new Date(now).getUTCHours() === 1) {
    const today = vnDate(now);
    const tomorrow = vnDate(now + 86400000);
    const soon = Object.values(s.vouchers).filter((v) => !v.used && !v.sample && (v.exp === today || v.exp === tomorrow));
    if (soon.length) {
      await telegram(env, 'Mã giảm giá sắp hết hạn:\n' +
        soon.map((v) => `- ${v.code} (${v.shop}) hết hạn ${v.exp === today ? 'hôm nay' : 'ngày mai'}`).join('\n'));
    }
  }
  await save(env, s);
}

// ---------- API ----------
async function api(req, env, path) {
  if (!env.APP_TOKEN) return json({ error: 'Máy chủ chưa đặt APP_TOKEN' }, 503);
  if (!sameToken(req.headers.get('x-app-token') || '', env.APP_TOKEN)) return json({ error: 'Sai mật khẩu app' }, 401);

  const m = req.method;
  const body = m === 'GET' || m === 'DELETE' ? {} : await req.json().catch(() => ({}));
  const parts = path.split('/').filter(Boolean); // ví dụ ['products', 'abc', 'price']

  if (m === 'GET' && path === '/state') {
    const s = await load(env);
    return json({ ...s, telegram: !!(env.TELEGRAM_BOT_TOKEN && env.TELEGRAM_CHAT_ID) });
  }

  if (m === 'POST' && path === '/fetch') {
    return json(await fetchPrice(body.url));
  }

  if (m === 'POST' && path === '/test-telegram') {
    const ok = await telegram(env, 'Săn deal: báo Telegram đã chạy.');
    return ok ? json({ ok }) : json({ error: 'Chưa gửi được. Kiểm tra TELEGRAM_BOT_TOKEN và TELEGRAM_CHAT_ID.' }, 400);
  }

  if (m === 'POST' && path === '/refresh-all') {
    await runScheduled(env);
    return json(await load(env));
  }

  if (parts[0] === 'products' && okId(parts[1])) {
    const id = parts[1];
    const s = await load(env);
    const old = s.products[id];
    if (m === 'PUT' && parts.length === 2) {
      const p = cleanProduct(body, old);
      const first = pos(body.price);
      if (!old && first && !p.history.length) addPrice(p, first, 'tay');
      s.products[id] = p;
      await save(env, s);
      return json(p);
    }
    if (m === 'DELETE' && parts.length === 2) {
      delete s.products[id];
      await save(env, s);
      return json({ ok: true });
    }
    if (!old) return json({ error: 'Không có sản phẩm này' }, 404);
    if (m === 'POST' && parts[2] === 'price') {
      const price = pos(body.price);
      if (!price) return json({ error: 'Giá không hợp lệ' }, 400);
      addPrice(old, price, 'tay');
      old.lastError = '';
      await maybeAlert(env, old);
      await save(env, s);
      return json(old);
    }
    if (m === 'POST' && parts[2] === 'refresh') {
      const r = await refreshOne(env, old);
      await save(env, s);
      return json({ product: old, result: r });
    }
  }

  if (parts[0] === 'vouchers' && okId(parts[1])) {
    const s = await load(env);
    if (m === 'PUT') {
      s.vouchers[parts[1]] = cleanVoucher(body);
      await save(env, s);
      return json(s.vouchers[parts[1]]);
    }
    if (m === 'DELETE') {
      delete s.vouchers[parts[1]];
      await save(env, s);
      return json({ ok: true });
    }
  }

  return json({ error: 'Không có đường dẫn này' }, 404);
}

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    if (url.pathname === '/api/ping') return json({ app: 'san-deal', ready: !!env.APP_TOKEN });
    if (url.pathname.startsWith('/api/')) {
      try { return await api(req, env, url.pathname.slice(4)); } catch (e) {
        return json({ error: 'Máy chủ gặp lỗi' }, 500);
      }
    }
    if (url.pathname === '/' || url.pathname === '/index.html') {
      return new Response(APP_HTML, {
        headers: {
          'content-type': 'text/html; charset=utf-8',
          'cache-control': 'no-store',
          'x-content-type-options': 'nosniff',
          'referrer-policy': 'no-referrer',
        },
      });
    }
    return new Response('Không tìm thấy', { status: 404 });
  },

  async scheduled(event, env, ctx) {
    ctx.waitUntil(runScheduled(env, event.scheduledTime));
  },
};
