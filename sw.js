// Service worker: chạy offline cho phần đo bằng micro/âm mẫu. Ưu tiên mạng (luôn lấy bản mới), mất mạng hoặc mạng quá chậm thì dùng bản đã lưu.
// Không đụng tới WebSocket /ws (micro điện thoại) và mọi yêu cầu không phải GET cùng nguồn.
const VERSION = 'vo-v4.0.0';
const SHELL = ['./', 'style.css', 'script.js', 'precision.js', 'tools.js', 'remote.js', 'sender.js', 'qrcode.js', 'manifest.webmanifest',
  'assets/record.png', 'assets/pause.png', 'assets/fumo-small.png', 'assets/fumo.wav', 'assets/icon-192.png', 'assets/icon-512.png'];
const TIMEOUT_MS = 4000;

self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSION).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== VERSION).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const req = e.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== self.location.origin || url.pathname === '/ws') return;
  e.respondWith(networkFirst(req));
});

async function networkFirst(req) {
  const cache = await caches.open(VERSION);
  try {
    const res = await Promise.race([fetch(req), new Promise((_, no) => setTimeout(() => no(new Error('timeout')), TIMEOUT_MS))]);
    if (res && res.status === 200 && res.type === 'basic') cache.put(req, res.clone()).catch(() => {});
    return res;
  } catch (err) {
    const hit = await cache.match(req, { ignoreSearch: true });
    if (hit) return hit;
    if (req.mode === 'navigate') { const home = await cache.match('./'); if (home) return home; }
    return Response.error();
  }
}
