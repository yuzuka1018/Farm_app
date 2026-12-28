//種まき・水やり・収穫の POST API（Hono + Deno KV）

import { Hono } from 'hono';
import { verify } from 'hono/jwt';

const kv = await Deno.openKv();
export const actionsRoute = new Hono();

const JWT_SECRET = Deno.env.get('JWT_SECRET') || 'farm-app-secret-key';

async function authMiddleware(c, next) {
  const authHeader = c.req.header('Authorization');
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return c.json({ error: '認証が必要です' }, 401);
  }

  const token = authHeader.slice(7);
  try {
    const payload = await verify(token, JWT_SECRET);
    const userId = payload.userId || payload.sub;
    if (!userId) {
      return c.json({ error: '無効なトークンです' }, 401);
    }
    c.set('userId', userId);
    await next();
  } catch (_err) {
    return c.json({ error: 'トークンの検証に失敗しました' }, 401);
  }
}

const DEFAULT_CROPS = {
  tomato: {
    name: 'トマト',
    growTime: 3600000, // 60分
    waterBonusMs: 300000, // 水やり1回で5分短縮
    baseScore: 100
  },
  radish: {
    name: 'テスト用ラディッシュ',
    growTime: 15000, // 発表デモ用：15秒
    waterBonusMs: 5000, // 水やり1回で5秒短縮
    baseScore: 50
  }
};

async function getCropMaster(cropType) {
  const res = await kv.get(['crops', cropType]);
  return res.value || DEFAULT_CROPS[cropType] || null;
}

// 1. 種をまく: POST /api/plots/:plotId/plant
//
actionsRoute.post('/plots/:plotId/plant', authMiddleware, async (c) => {
  const plotId = Number(c.req.param('plotId'));
  const userId = c.get('userId');

  if (!Number.isInteger(plotId) || plotId <= 0) {
    return c.json({ error: '無効な区画IDです' }, 400);
  }

  let body;
  try {
    body = await c.req.json();
  } catch (_err) {
    return c.json({ error: 'JSON形式で送信してください' }, 400);
  }

  const cropType = body?.crop;
  const cropMaster = await getCropMaster(cropType);
  if (!cropMaster) {
    return c.json({ error: '指定された作物が存在しません' }, 400);
  }

  const plotKey = ['plots', plotId];
  const current = await kv.get(plotKey);

  // すでに作物が植えられている場合はブロック
  if (current.value && current.value.status !== 'empty') {
    return c.json({ error: 'すでに作物が植えられています' }, 400);
  }

  const newPlot = {
    plotId,
    status: 'growing',
    crop: cropType,
    plantedBy: userId,
    plantedAt: Date.now(),
    growTime: cropMaster.growTime,
    waterCount: 0,
    lastWateredAt: null
  };

  // atomic() で二重植えを防止
  const result = await kv.atomic().check(current).set(plotKey, newPlot).commit();

  if (!result.ok) {
    return c.json({ error: '他のユーザーと同時に操作されました。もう一度お試しください' }, 409);
  }

  return c.json(
    {
      message: '種をまきました',
      plotId,
      crop: cropType
    },
    201
  );
});

// 2. 水やりをする: POST /api/plots/:plotId/water

actionsRoute.post('/plots/:plotId/water', authMiddleware, async (c) => {
  const plotId = Number(c.req.param('plotId'));
  if (!Number.isInteger(plotId) || plotId <= 0) {
    return c.json({ error: '無効な区画IDです' }, 400);
  }

  const plotKey = ['plots', plotId];

  // 同時水やり時の上書きを防ぐため、競合したら最大3回リトライ
  for (let i = 0; i < 3; i++) {
    const current = await kv.get(plotKey);
    const plot = current.value;

    if (!plot || plot.status === 'empty') {
      return c.json({ error: '作物がありません' }, 400);
    }

    const cropMaster = await getCropMaster(plot.crop);
    const waterBonusMs = cropMaster?.waterBonusMs ?? 300000;

    const updatedPlot = {
      ...plot,
      waterCount: (plot.waterCount || 0) + 1,
      lastWateredAt: Date.now()
    };

    const effectiveElapsed = Date.now() - updatedPlot.plantedAt + updatedPlot.waterCount * waterBonusMs;
    const harvestable = effectiveElapsed >= updatedPlot.growTime;

    const result = await kv.atomic().check(current).set(plotKey, updatedPlot).commit();

    if (result.ok) {
      return c.json({
        message: '水やりをしました',
        waterCount: updatedPlot.waterCount,
        harvestable
      });
    }
  }

  return c.json({ error: '混雑しています。もう一度お試しください' }, 409);
});

// 3. 収穫する: POST /api/plots/:plotId/harvest

actionsRoute.post('/plots/:plotId/harvest', authMiddleware, async (c) => {
  const plotId = Number(c.req.param('plotId'));
  const userId = c.get('userId');

  if (!Number.isInteger(plotId) || plotId <= 0) {
    return c.json({ error: '無効な区画IDです' }, 400);
  }

  const plotKey = ['plots', plotId];
  const current = await kv.get(plotKey);
  const plot = current.value;

  if (!plot || plot.status === 'empty') {
    return c.json({ error: '作物がありません' }, 400);
  }

  // 所有権チェック（自分が植えた作物のみ収穫可能にする場合）
  if (plot.plantedBy && plot.plantedBy !== userId) {
    return c.json({ error: '他の人が植えた作物は収穫できません' }, 403);
  }

  const cropMaster = await getCropMaster(plot.crop);
  const waterBonusMs = cropMaster?.waterBonusMs ?? 300000;
  const growTime = plot.growTime || cropMaster?.growTime || 3600000;
  const effectiveElapsed = Date.now() - plot.plantedAt + (plot.waterCount || 0) * waterBonusMs;

  if (effectiveElapsed < growTime) {
    return c.json({ error: 'まだ収穫できません' }, 400);
  }

  const harvestKey = ['users', userId, 'harvestCount'];
  const harvestResult = await kv.get(harvestKey);
  const newHarvestCount = (harvestResult.value ?? 0) + 1;

  const emptyPlot = {
    plotId,
    status: 'empty',
    crop: null,
    plantedBy: null,
    plantedAt: null,
    growTime: 0,
    waterCount: 0,
    lastWateredAt: null
  };

  const result = await kv.atomic().check(current).set(plotKey, emptyPlot).set(harvestKey, newHarvestCount).commit();

  if (!result.ok) {
    return c.json({ error: '他のユーザーと同時に操作されました。もう一度お試しください' }, 409);
  }

  return c.json({
    message: '収穫しました',
    plotId,
    crop: plot.crop,
    harvestCount: newHarvestCount
  });
});
