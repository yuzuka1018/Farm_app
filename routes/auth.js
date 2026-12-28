//メンバーB担当の登録・ログイン・JWT認証を実装

import { Hono } from 'hono';
import { sign, verify } from 'hono/jwt';

export const authRoute = new Hono();
export const JWT_SECRET = Deno.env.get('JWT_SECRET') || 'farm-app-secret-key';
const kv = await Deno.openKv();

async function sha256(text) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

export async function authMiddleware(c, next) {
  const authHeader = c.req.header('Authorization');
  if (!authHeader?.startsWith('Bearer ')) {
    return c.json({ error: '認証が必要です' }, 401);
  }

  try {
    const payload = await verify(authHeader.slice(7), JWT_SECRET);
    const userId = payload.userId || payload.sub;
    if (!userId) return c.json({ error: '無効なトークンです' }, 401);
    c.set('userId', String(userId));
    await next();
  } catch (_err) {
    return c.json({ error: 'トークンの検証に失敗しました' }, 401);
  }
}

authRoute.post('/register', async (c) => {
  const body = await c.req.json().catch(() => null);
  const userId = String(body?.userId || '').trim();
  const password = String(body?.password || '');
  if (!userId || password.length < 4) {
    return c.json({ error: 'ユーザーIDと4文字以上のパスワードが必要です' }, 400);
  }

  const key = ['users', userId];
  const existing = await kv.get(key);
  if (existing.value) return c.json({ error: 'そのユーザーIDは既に使用されています' }, 409);

  await kv.set(key, { userId, passwordHash: await sha256(password) });
  await kv.set(['users', userId, 'harvestCount'], 0);
  const token = await sign({ sub: userId, userId, exp: Math.floor(Date.now() / 1000) + 86400 }, JWT_SECRET);
  return c.json({ token, userId }, 201);
});

authRoute.post('/login', async (c) => {
  const body = await c.req.json().catch(() => null);
  const userId = String(body?.userId || '').trim();
  const password = String(body?.password || '');
  const result = await kv.get(['users', userId]);
  const user = result.value;

  if (!user || user.passwordHash !== (await sha256(password))) {
    return c.json({ error: 'ユーザーIDまたはパスワードが違います' }, 401);
  }

  const token = await sign({ sub: userId, userId, exp: Math.floor(Date.now() / 1000) + 86400 }, JWT_SECRET);
  return c.json({ token, userId });
});
