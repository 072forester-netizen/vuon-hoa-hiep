// Vườn Hòa Hiệp: chạy khi mất mạng. Trang và số liệu: lấy mạng trước, mất mạng thì dùng bản đã lưu.
const C = 'vhh-v6';
const SHELL = ['./', 'index.html', 'data/web.json', 'data/prices.json', 'manifest.webmanifest', 'icon.svg', 'icon-192.png', 'qr.svg'];
self.addEventListener('install', e => { e.waitUntil(caches.open(C).then(c => c.addAll(SHELL)).catch(() => {})); self.skipWaiting(); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== C).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  const r = e.request; if (r.method !== 'GET') return;
  const u = new URL(r.url);
  const font = /fonts\.(googleapis|gstatic)\.com$/.test(u.hostname);
  if (u.origin !== location.origin && !font) return;
  if (font) { // phông chữ: dùng bản lưu trước
    e.respondWith(caches.match(r).then(m => m || fetch(r).then(res => { const cp = res.clone(); caches.open(C).then(c => c.put(r, cp)); return res; })));
    return;
  }
  const key = new Request(u.origin + u.pathname); // bỏ ?v=… để khớp bản lưu
  e.respondWith(fetch(r).then(res => { if (res.ok) { const cp = res.clone(); caches.open(C).then(c => c.put(key, cp)); } return res; })
    .catch(() => caches.match(key).then(m => m || caches.match('index.html'))));
});
// bấm vào thông báo nhắc việc: mở trang (tab Vườn)
self.addEventListener('notificationclick', e => { e.notification.close(); e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(cs => { const c = cs.find(x => x.url.includes(self.registration.scope)); return c ? c.focus() : self.clients.openWindow('./#vuon'); })); });
