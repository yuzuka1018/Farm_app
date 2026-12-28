//畑一覧と収穫数を表示する

window.farmApp = function () {
  return {
    plots: [],
    harvestCount: 0,
    message: '',

    async mounted() {
      window.farmScope = this;
      await this.refreshFarm();
    },

    async refreshFarm() {
      const token = localStorage.getItem('token');
      if (!token) {
        location.href = '/';
        return;
      }

      try {
        const response = await fetch('/api/farm', {
          headers: { Authorization: `Bearer ${token}` }
        });
        const data = await response.json().catch(() => ({}));
        if (!response.ok) {
          this.message = data.error || '畑情報の取得に失敗しました';
          return;
        }
        this.plots = data.plots || [];
        this.harvestCount = data.harvestCount || 0;
      } catch (_error) {
        this.message = 'サーバーとの通信に失敗しました';
      }
    }
  };
};

//actions.jsから呼ばれる更新入口。
window.refreshFarm = async function () {
  if (window.farmScope?.refreshFarm) await window.farmScope.refreshFarm();
};

//畑画面の要素がある場合だけ初期化する。
if (window.PetiteVue && document.querySelector('#farm-app')) {
  window.PetiteVue.createApp().mount();
}
