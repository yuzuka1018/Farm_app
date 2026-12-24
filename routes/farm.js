// routes/farm.js
import { Hono } from 'hono';
import { authMiddleware } from './auth.js'; // メンバーBの認証チェックを利用

export const farmRoute = new Hono();
const kv = await Deno.openKv();

// 1. Deno KV の初期データ（畑1〜9）セットアップ

export async function initFarmPlots() {
  for (let plotId = 1; plotId <= 9; plotId++) {
    const plotKey = ['plots', plotId];
    const current = await kv.get(plotKey);

    // まだデータが存在しない場合のみ「空の畑」として作成
    if (!current.value) {
      await kv.set(plotKey, {
        plotId,
        status: 'empty',
        crop: null,
        plantedBy: null,
        plantedAt: null,
        growTime: 0,
        waterCount: 0,
        lastWateredAt: null,
      });
    }
  }
  console.log('畑1〜9の初期データセットアップ完了');
}

// 作物マスタ（actions.js と同じ基準で時間計算を行う）
const DEFAULT_CROPS = {
  tomato: {
    name: 'トマト',
    growTime: 3600000, // 60分
    waterBonusMs: 300000, // 水やり1回で5分短縮
    baseScore: 100,
  },
  radish: {
    name: 'テスト用ラディッシュ',
    growTime: 15000, // 発表デモ用：15秒
    waterBonusMs: 5000, // 水やり1回で5秒短縮
    baseScore: 50,
  },
};

async function getCropMaster(cropType) {
  if (!cropType) return null;
  const res = await kv.get(['crops', cropType]);
  return res.value || DEFAULT_CROPS[cropType] || null;
}

// 2. GET /api/farm（タイムスタンプから成長率・収穫可否を計算）

farmRoute.get('/', authMiddleware, async (c) => {
  const userId = c.get('userId');
  const now = Date.now();
  const plots = [];

  for (let plotId = 1; plotId <= 9; plotId++) {
    const res = await kv.get(['plots', plotId]);
    const plot = res.value || { plotId, status: 'empty' };

    if (plot.status === 'empty' || !plot.crop) {
      plots.push({
        plotId,
        status: 'empty',
        crop: null,
        cropName: null,
        plantedBy: null,
        waterCount: 0,
        progress: 0,
        harvestable: false,
        remainingMs: 0,
      });
      continue;
    }

    const cropMaster = await getCropMaster(plot.crop);
    const waterBonusMs = cropMaster?.waterBonusMs ?? 300000;
    const growTime = plot.growTime || cropMaster?.growTime || 3600000;

    // 経過時間 ＋ 水やり回数分の短縮時間
    const effectiveElapsed = now - plot.plantedAt + (plot.waterCount || 0) * waterBonusMs;
    const progress = Math.min(100, Math.floor((effectiveElapsed / growTime) * 100));
    const harvestable = effectiveElapsed >= growTime;
    const remainingMs = Math.max(0, growTime - effectiveElapsed);

    plots.push({
      plotId: plot.plotId,
      status: harvestable ? 'harvestable' : 'growing',
      crop: plot.crop,
      cropName: cropMaster?.name || plot.crop,
      plantedBy: plot.plantedBy,
      plantedAt: plot.plantedAt,
      waterCount: plot.waterCount || 0,
      lastWateredAt: plot.lastWateredAt,
      progress, // 成長率（0〜100%）
      harvestable, // 収穫可能か（true / false）
      remainingMs, // 残り時間（ミリ秒）
    });
  }

  // ユーザーの収穫数（KVにあれば取得、なければ0）
  const harvestRes = await kv.get(['users', userId, 'harvestCount']);
  const harvestCount = harvestRes.value ?? 0;

  return c.json({
    plots,
    harvestCount,
    serverTime: now,
  });
});
