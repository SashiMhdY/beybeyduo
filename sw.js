// BeyBeyDuo : mode hors ligne. Le site s'ouvre sans internet après une première visite.
// Pages et scripts : réseau d'abord (tu as toujours la dernière version), cache en secours.
// Réseau lent (salle, sous-sol) : si la page ne répond pas en 3 s, l'appli s'ouvre depuis le cache, et tout ce chargement vient du cache
// (même version partout). Photos, sons, polices, avatars : cache d'abord, ils ne changent pas.
const CACHE = 'beybeyduo-v13';
// Cœur de l'appli : doit être complet, sinon la mise à jour est refusée et l'ancienne version reste active (pas d'appli à moitié à jour).
const CORE = ['./', 'index.html', 'style.css', 'boot.js', 'js/langue.js', 'js/fond.js', 'js/donnees.js', 'js/interface.js', 'js/collection.js', 'js/profil.js', 'js/partage.js', 'js/match.js', 'js/historique.js', 'js/video.js', 'js/accueil.js', 'data.js', 'catalogue.js', 'catalogue-ajouts.js', 'ph.js','stats.js', 'lib/qrcode.js', 'lib/jsQR.js', 'manifest.json'];
// Le reste est mis en cache au mieux : s'il manque, l'appli marche quand même.
const EXTRA = ['CREDITS.txt', 'icon-192.png', 'icon-512.png', 'apple-touch-icon.png',
  'sons/cd.mp3', 'sons/cd_en.mp3', 'sons/next.mp3', 'sons/nul.mp3', 'sons/p1.mp3', 'sons/p2.mp3', 'sons/sc.mp3',
  'fonts/inter-latin-400-normal.woff2', 'fonts/inter-latin-500-normal.woff2', 'fonts/inter-latin-600-normal.woff2', 'fonts/chakra-petch-latin-400-normal.woff2', 'fonts/chakra-petch-latin-500-normal.woff2', 'fonts/chakra-petch-latin-600-normal.woff2', 'fonts/chakra-petch-latin-700-normal.woff2'].concat(Array.from({length:16},(_,i)=>'avatars/a'+String(i+1).padStart(2,'0')+'.webp'));
const GROS = /\/(photos|sons|fonts|avatars)\//;
const SLOW = 3000;
const fresh = u => new Request(u, { cache: 'reload' });

self.addEventListener('install', e => {
  e.waitUntil((async () => {
    const c = await caches.open(CACHE);
    await c.addAll(CORE.map(fresh));
    await Promise.all(EXTRA.map(u => c.add(fresh(u)).catch(() => {})));
    // photos déjà vues : on les garde d'une version à l'autre (toujours disponibles hors ligne)
    for (const n of await caches.keys()) {
      if (!n.startsWith('beybeyduo-') || n === CACHE) continue;
      const old = await caches.open(n);
      for (const r of await old.keys()) {
        if (!/\/(photos|avatars)\//.test(r.url) || await c.match(r)) continue;
        const res = await old.match(r); if (res) await c.put(r, res).catch(() => {});
      }
    }
    await self.skipWaiting();
  })());
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(k => Promise.all(k.filter(n => n.startsWith('beybeyduo-') && n !== CACHE).map(n => caches.delete(n)))).then(() => self.clients.claim()));
});

async function ranged(req, res) {
  // Les sons demandent des morceaux (Range) : on les redécoupe depuis le fichier en cache.
  const m = /bytes=(\d*)-(\d*)/.exec(req.headers.get('range') || '');
  const buf = await res.arrayBuffer(), n = buf.byteLength;
  let s = m && m[1] ? +m[1] : 0, f = m && m[2] ? +m[2] : n - 1;
  if (s > f || s >= n) return new Response(null, { status: 416, headers: { 'Content-Range': 'bytes */' + n } });
  f = Math.min(f, n - 1);
  return new Response(buf.slice(s, f + 1), { status: 206, headers: { 'Content-Type': res.headers.get('Content-Type') || 'audio/mpeg', 'Content-Range': `bytes ${s}-${f}/${n}`, 'Content-Length': String(f - s + 1), 'Accept-Ranges': 'bytes' } });
}
async function fromCache(cache, req) {
  const isRange = req.headers.has('range');
  const hit = await cache.match(req, { ignoreSearch: true, ignoreVary: true }) || (isRange ? await cache.match(req.url) : null)
    || (req.mode === 'navigate' ? await cache.match('index.html') : null);
  if (!hit) return null;
  return isRange && hit.status === 200 ? ranged(req, hit) : hit;
}
async function network(cache, req) {
  const isRange = req.headers.has('range');
  // Pages, scripts et données : on revalide toujours (sinon GitHub Pages sert l'ancienne version jusqu'à 10 min).
  const res = await fetch(req, isRange || GROS.test(req.url) ? undefined : { cache: 'no-cache' });
  if (res.status === 200 && !isRange) cache.put(req, res.clone()).catch(() => {});
  return res;
}
// chargement ouvert depuis le cache parce que le réseau traînait : jusqu'à cette heure, les fichiers de l'appli viennent aussi du cache
let slowUntil = 0;

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    if (GROS.test(req.url)) {
      const hit = await fromCache(cache, req);
      if (hit) return hit;
      try { return await network(cache, req); } catch (err) { return Response.error(); }
    }
    if (req.mode === 'navigate') {
      const cached = await fromCache(cache, req);
      if (cached) {
        const net = fetch(req, { cache: 'no-cache' });
        const won = await Promise.race([net.then(r => r, () => null), new Promise(r => setTimeout(() => r(null), SLOW))]);
        if (won && won.ok) { slowUntil = 0; if (won.status === 200) cache.put(req, won.clone()).catch(() => {}); return won; }
        // réseau coupé ou trop lent : la page en cache, et le reste de ce chargement aussi
        slowUntil = Date.now() + 15000;
        net.catch(() => {});
        return cached;
      }
    } else if (Date.now() < slowUntil) {
      const hit = await fromCache(cache, req);
      if (hit) return hit;
    }
    try { return await network(cache, req); }
    catch (err) { return await fromCache(cache, req) || Response.error(); }
  })());
});
