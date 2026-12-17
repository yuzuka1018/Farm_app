// public/js/actions.js
// 村木担当：農園アクション操作（種まき・水やり・収穫）

// 共通：JWT付きでPOSTリクエストを送るヘルパー関数
async function postAction(url, body = null) {
  const token = localStorage.getItem("token");
  if (!token) {
    alert("ログインが必要です");
    return null;
  }

  const options = {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
    },
  };

  if (body !== null) {
    options.headers["Content-Type"] = "application/json";
    options.body = JSON.stringify(body);
  }

  try {
    const res = await fetch(url, options);
    const data = await res.json().catch(() => ({}));

    if (!res.ok) {
      alert(data.error || "操作に失敗しました");
      return null;
    }

    // 成功時：メッセージがあれば表示（任意でトーストや画面表示に変更OK）
    if (data.message) {
      console.log(data.message);
    }

    // メンバーD（水野さん）が作る再描画関数を呼んで即座に畑を更新
    if (typeof window.refreshFarm === "function") {
      await window.refreshFarm();
    }

    return data;
  } catch (err) {
    console.error("通信エラー:", err);
    alert("サーバーとの通信に失敗しました");
    return null;
  }
}

// 1. 種をまく：POST /api/plots/:plotId/plant
async function plantCrop(plotId, crop = "tomato") {
  return await postAction(`/api/plots/${plotId}/plant`, { crop });
}

// 2. 水やりをする：POST /api/plots/:plotId/water
async function waterCrop(plotId) {
  return await postAction(`/api/plots/${plotId}/water`);
}

// 3. 収穫する：POST /api/plots/:plotId/harvest
async function harvestCrop(plotId) {
  return await postAction(`/api/plots/${plotId}/harvest`);
}

// petite-vue の createApp() にそのまま渡せるオブジェクト
window.farmActions = {
  plantCrop,
  waterCrop,
  harvestCrop,
};
