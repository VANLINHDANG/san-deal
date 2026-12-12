// Máy chủ Cloudflare Worker cho app Săn deal.
// - Phục vụ trang app tại "/"
// - API lưu sản phẩm và mã giảm giá trong KV (binding DEALS)
// - Tự lấy giá theo lịch (cron) và báo Telegram khi giá xuống mức bạn muốn

import APP_HTML from './app.html';
import { handleRequest, runScheduled } from './core.js';

const KEY = 'state';

const ctxOf = (env) => ({
  env,
  schedule: '8h, 11h, 14h, 17h, 20h',
  store: env.DEALS ? {
    get: () => env.DEALS.get(KEY, 'json'),
    put: (s) => env.DEALS.put(KEY, JSON.stringify(s)),
  } : null,
});

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    if (url.pathname.startsWith('/api/')) return handleRequest(req, ctxOf(env));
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
    ctx.waitUntil(runScheduled(ctxOf(env), event.scheduledTime));
  },
};
