// 手机网页的后台小程序：收推送、显示通知、接「分享」、没网络时也能打开页面
const SHELL = 'agc-shell-v1';
const FILES = ['./', 'index.html', 'app.js', 'style.css', 'manifest.webmanifest', 'icon-192.png'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(SHELL).then((c) => c.addAll(FILES)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (url.origin !== location.origin) return; // Google 的请求不经手
  // 别的 app 用「分享」送东西进来：先存着，再打开页面
  if (e.request.method === 'POST' && url.pathname.endsWith('/share')) {
    e.respondWith((async () => {
      try {
        const form = await e.request.formData();
        const file = form.get('files');
        const cache = await caches.open('agc-share');
        const isFile = file && typeof file !== 'string';
        await cache.put('meta', new Response(JSON.stringify({
          title: String(form.get('title') || ''), text: String(form.get('text') || ''), url: String(form.get('url') || ''),
          fileName: isFile ? file.name : '', fileType: isFile ? file.type : '',
        })));
        if (isFile) await cache.put('file', new Response(file)); else await cache.delete('file');
      } catch (_) { /* 带不进来就让用户自己贴 */ }
      return Response.redirect('./?shared=1', 303);
    })());
    return;
  }
  if (e.request.method !== 'GET') return;
  // 页面本身：有网络就拿新的（顺便更新存档），没网络用存档
  e.respondWith(fetch(e.request).then((res) => {
    if (res.ok) { const copy = res.clone(); caches.open(SHELL).then((c) => c.put(e.request, copy)).catch(() => {}); }
    return res;
  }).catch(() => caches.match(e.request, { ignoreSearch: true }).then((r) => r || caches.match('index.html'))));
});

self.addEventListener('push', (e) => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch (_) { /* 不是 JSON */ }
  e.waitUntil((async () => {
    await self.registration.showNotification(d.title || 'AI 群聊', {
      body: d.body || '', tag: d.attId ? `att-${d.attId}` : `ev-${d.seq || Date.now()}`,
      icon: 'icon-192.png', badge: 'icon-192.png', data: { key: d.key || '', tab: d.tab || '' },
    });
    for (const c of await self.clients.matchAll({ type: 'window' })) c.postMessage('refresh');
  })());
});

self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const page = e.notification.data && /^need|^quota|^taskStuck|^violation/.test(e.notification.data.key) ? './' : './#feed';
  // AI 的回答：直接打开那个对话
  const tab = (e.notification.data && e.notification.data.tab) || '';
  e.waitUntil((async () => {
    const all = await self.clients.matchAll({ type: 'window' });
    if (all.length) { await all[0].focus(); all[0].postMessage(tab ? { open: tab } : 'refresh'); return; }
    await self.clients.openWindow(tab ? `./#chat=${encodeURIComponent(tab)}` : page);
  })());
});
