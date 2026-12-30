// 全ファイルを端末に保存し、次からは通信なしで開く。新しい版は裏で取り込み、次に開いたときに切り替わる。
const NAME = 'pikopiko-58dc82e1a6e7', FILES = ["./","assets/index-CaeaW5Pl.js","assets/dotgothic16-CJblcvMT.woff2","assets/index-Bu-sErf-.css","assets/render.worker-DBZFi6KR.js","DotGothic16-OFL.txt","icon-192.png","icon-512.png","manifest.webmanifest","art/cafe.png","art/classic.png","art/dance.png","art/drive.png","art/engawa.png","art/jazz.png","art/morning.png","art/rain.png","art/waltz.png"];
self.addEventListener('install', (e) => e.waitUntil(
  caches.open(NAME).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting()),
));
self.addEventListener('activate', (e) => e.waitUntil(
  caches.keys().then((all) => Promise.all(all.filter((n) => n.startsWith('pikopiko-') && n !== NAME).map((n) => caches.delete(n)))),
));
self.addEventListener('fetch', (e) => {
  const { request: r } = e;
  if (r.method !== 'GET' || new URL(r.url).origin !== location.origin) return;
  e.respondWith(caches.open(NAME).then(async (c) => (await c.match(r.mode === 'navigate' ? './' : r, { ignoreSearch: true })) ?? fetch(r)));
});
