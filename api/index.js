// Máy chủ cho Vercel. Mọi đường dẫn /api/... được vercel.json chuyển về file này.
// Dữ liệu lưu trong Upstash Redis (thêm từ mục Storage của dự án trên Vercel).

import { handleRequest } from '../src/core.js';

const KEY = 'sandeal:state';

function redisStore(env) {
  const url = env.KV_REST_API_URL || env.UPSTASH_REDIS_REST_URL;
  const token = env.KV_REST_API_TOKEN || env.UPSTASH_REDIS_REST_TOKEN;
  if (!url || !token) return null;
  const base = url.replace(/\/+$/, '');
  const call = async (path, body) => {
    const r = await fetch(`${base}${path}`, {
      method: body === undefined ? 'GET' : 'POST',
      headers: { authorization: `Bearer ${token}` },
      body,
    });
    if (!r.ok) throw new Error('redis ' + r.status);
    return (await r.json()).result;
  };
  return {
    async get() {
      const v = await call(`/get/${KEY}`);
      return v ? JSON.parse(v) : null;
    },
    async put(state) {
      await call(`/set/${KEY}`, JSON.stringify(state));
    },
  };
}

export const config = { maxDuration: 120 };

export default {
  async fetch(req) {
    const env = process.env;
    const url = new URL(req.url);
    const sub = url.searchParams.get('__path');
    const path = sub != null ? '/' + sub.replace(/^\/+/, '') : url.pathname.replace(/^\/api/, '') || '/';
    return handleRequest(req, { env, store: redisStore(env), schedule: 'mỗi sáng một lần (khoảng 8h đến 9h)' }, path);
  },
};
