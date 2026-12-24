// server.js
import { Hono } from 'hono';
import { serveStatic } from 'hono/deno';

// 各メンバーの担当ファイルを読み込み
import { farmRoute, initFarmPlots } from './routes/farm.js'; //A担当
import { authRoute } from './routes/auth.js'; // B担当
import { actionsRoute } from './routes/actions.js'; // C担当

const app = new Hono();

// サーバー起動時に畑1〜9の初期データをセットアップ
await initFarmPlots();

// ファイル合体
app.route('/api/farm', farmRoute);
app.route('/api/auth', authRoute);
app.route('/api', actionsRoute);

//login.html を表示
app.get('/', serveStatic({ path: './public/login.html' }));
app.use('/*', serveStatic({ root: './public' }));

// サーバー起動
Deno.serve({ port: 3000 }, app.fetch);
