// ログイン・新規登録UIを動かす

window.authApp = function () {
  return {
    mode: 'login',
    userId: '',
    password: '',
    message: '',

    async submit() {
      this.message = '';
      const endpoint = this.mode === 'register' ? '/api/auth/register' : '/api/auth/login';
      try {
        const response = await fetch(endpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ userId: this.userId, password: this.password })
        });
        const data = await response.json().catch(() => ({}));
        if (!response.ok) {
          this.message = data.error || '認証に失敗しました';
          return;
        }
        localStorage.setItem('token', data.token);
        localStorage.setItem('userId', data.userId);
        location.href = '/index.html';
      } catch (_error) {
        this.message = 'サーバーとの通信に失敗しました';
      }
    }
  };
};

//認証画面の要素がある場合だけ初期化する。
if (window.PetiteVue && document.querySelector('#auth-app')) {
  window.PetiteVue.createApp().mount();
}
