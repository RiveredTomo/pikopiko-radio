// 全ファイルを端末に保存し、次からは通信なしで開く。新しい版は裏で取り込み、次に開いたときに切り替わる。
const NAME = 'pikopiko-d84317421275', FILES = ["./","assets/index-B1Mk9kb9.js","assets/dotgothic16-3fHVnaft.woff2","assets/index-dIx3Qj7u.css","assets/render.worker-4JW_iSvW.js","DotGothic16-OFL.txt","icon-192.png","icon-512.png","manifest.webmanifest","art/cafe.png","art/celtic.png","art/classic.png","art/dance.png","art/desert.png","art/drive.png","art/engawa.png","art/funk.png","art/jazz.png","art/latin.png","art/lofi.png","art/morning.png","art/rain.png","art/reggae.png","art/rock.png","art/tango.png","art/waltz.png","art/western.png"];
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
