'use strict';
// سيرفر Dunya RP: بيقدم ملفات اللعبة (للمتصفح) + WebSocket للعب الأونلاين
const http = require('http');
const fs = require('fs');
const path = require('path');
const { WebSocketServer } = require('ws');
const { createStore } = require('./db.js');
const { Game } = require('./game.js');

const PORT = Number(process.env.PORT) || 3000;
const CLIENT_DIR = path.join(__dirname, '..', 'client');
const THREE_DIR = process.env.THREE_DIR || path.join(__dirname, '..', 'node_modules', 'three', 'build');
const ADDONS_DIR = process.env.THREE_ADDONS_DIR || path.join(__dirname, '..', 'node_modules', 'three', 'examples', 'jsm');

const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.webp': 'image/webp', '.woff2': 'font/woff2',
  '.glb': 'model/gltf-binary', '.gltf': 'model/gltf+json', '.bin': 'application/octet-stream', '.hdr': 'application/octet-stream', '.ktx2': 'image/ktx2',
};

function safeJoin(base, rel) {
  const p = path.normalize(path.join(base, rel));
  return p.startsWith(base) ? p : null;
}

function serveFile(res, file) {
  fs.stat(file, (err, st) => {
    if (err || !st.isFile()) { res.writeHead(404, { 'Content-Type': 'text/plain' }); return res.end('Not found'); }
    const ext = path.extname(file).toLowerCase();
    res.writeHead(200, {
      'Content-Type': MIME[ext] || 'application/octet-stream',
      'Content-Length': st.size,
      'Cache-Control': file.startsWith(THREE_DIR) || file.startsWith(ADDONS_DIR) ? 'public, max-age=604800' : file.includes(path.sep + 'assets' + path.sep) ? 'public, max-age=86400' : 'no-cache',
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer',
    });
    fs.createReadStream(file).pipe(res);
  });
}

const server = http.createServer((req, res) => {
  let url;
  try { url = decodeURIComponent((req.url || '/').split('?')[0]); } catch (e) { res.writeHead(400); return res.end(); }
  if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405); return res.end(); }
  if (url === '/health') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    return res.end(JSON.stringify({ ok: true, online: game ? game.onlineCount() : 0, db: store.kind }));
  }
  if (url.startsWith('/vendor/three-addons/')) {
    const f = safeJoin(ADDONS_DIR, url.slice('/vendor/three-addons/'.length));
    return f ? serveFile(res, f) : (res.writeHead(403), res.end());
  }
  if (url.startsWith('/vendor/three/')) {
    const f = safeJoin(THREE_DIR, url.slice('/vendor/three/'.length));
    return f ? serveFile(res, f) : (res.writeHead(403), res.end());
  }
  if (url === '/') url = '/index.html';
  const f = safeJoin(CLIENT_DIR, url);
  if (!f) { res.writeHead(403); return res.end(); }
  serveFile(res, f);
});

const store = createStore();
let game = null;

async function main() {
  await store.init();
  console.log(`[db] using ${store.kind}`);
  if (store.kind === 'file') console.warn('[db] تحذير: بتستخدم ملف JSON. على Railway ضيف PostgreSQL عشان البيانات متضيعش.');
  if (!process.env.SECRET_PEPPER) console.warn('[security] نصيحة: حط SECRET_PEPPER في متغيرات البيئة لحماية أقوى للباسوردات.');
  game = new Game(store);

  const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 8 * 1024 });
  wss.on('connection', (ws, req) => {
    const fwd = req.headers['x-forwarded-for'];
    const ip = (typeof fwd === 'string' && fwd.split(',')[0].trim()) || req.socket.remoteAddress || 'unknown';
    game.onConnection(ws, ip);
  });
  setInterval(() => game.heartbeat(), 25000).unref();

  server.listen(PORT, () => console.log(`[server] Dunya RP شغال على البورت ${PORT}`));
}

async function shutdown() {
  console.log('[server] بيقفل...');
  try { if (game) await game.shutdown(); await store.close(); } catch (e) { console.error(e); }
  process.exit(0);
}
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);

main().catch((e) => { console.error(e); process.exit(1); });
