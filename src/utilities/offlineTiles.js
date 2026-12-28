// Carte hors ligne d'une exploration : tuiles autour des spots de la liste, rangées dans un cache dédié
// que le service worker consulte avant le cache de tuiles ordinaire (jamais purgé par l'expiration).
export const OFFLINE_CACHE = 'a2-offline-tiles';
const META_KEY = 'a2-offline-map';

export const TILE_SOURCES = {
  map: { url: (z, x, y) => `https://tile.openstreetmap.org/${z}/${x}/${y}.png`, avgKb: 14 },
  satellite: { url: (z, x, y) => `https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/${z}/${y}/${x}`, avgKb: 24 },
};

// Le plan OSM est demandé sur a/b/c.tile.openstreetmap.org : même clé pour tous
export const normalizeTileUrl = (href) => href.replace(/^https:\/\/[abc]\.tile\.openstreetmap\.org\//, 'https://tile.openstreetmap.org/');

const MAX_TILES = 1500;
const lon2x = (lon, z) => Math.floor(((lon + 180) / 360) * 2 ** z);
const lat2y = (lat, z) => {
  const r = (Math.max(-85, Math.min(85, lat)) * Math.PI) / 180;
  return Math.floor(((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * 2 ** z);
};
const kmToLat = (km) => km / 111.32;
const kmToLon = (km, lat) => km / (111.32 * Math.cos((lat * Math.PI) / 180));

const addBox = (set, z, s, w, n, e) => {
  const x0 = lon2x(w, z), x1 = lon2x(e, z), y0 = lat2y(n, z), y1 = lat2y(s, z);
  for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) set.add(`${z}/${x}/${y}`);
};
const around = (set, z, p, km) =>
  addBox(set, z, p[0] - kmToLat(km), p[1] - kmToLon(km, p[0]), p[0] + kmToLat(km), p[1] + kmToLon(km, p[0]));

// Vue d'ensemble (z9-13) sur l'emprise de la liste, détail (z14-16) seulement autour de chaque spot.
// Une liste trop étalée perd d'abord la vue d'ensemble fine, puis le zoom le plus fort.
export function tilesFor(spots) {
  const pts = spots.map((s) => [Number(s.lat), Number(s.lon)]).filter(([a, b]) => Number.isFinite(a) && Number.isFinite(b));
  if (!pts.length) return [];
  const lats = pts.map((p) => p[0]), lons = pts.map((p) => p[1]);
  const mid = (Math.min(...lats) + Math.max(...lats)) / 2;
  const s = Math.min(...lats) - kmToLat(3), n = Math.max(...lats) + kmToLat(3);
  const w = Math.min(...lons) - kmToLon(3, mid), e = Math.max(...lons) + kmToLon(3, mid);

  const levels = [];
  for (let z = 9; z <= 13; z++) {
    const set = new Set();
    addBox(set, z, s, w, n, e);
    // emprise trop grande à ce zoom : on se limite aux abords des spots
    if (set.size > 400) {
      set.clear();
      pts.forEach((p) => around(set, z, p, 4));
    }
    levels.push(set);
  }
  [[14, 2.5], [15, 1.2], [16, 0.6]].forEach(([z, km]) => {
    const set = new Set();
    pts.forEach((p) => around(set, z, p, km));
    levels.push(set);
  });

  let all = levels.flatMap((l) => [...l]);
  while (all.length > MAX_TILES && levels.length > 3) {
    levels.pop();
    all = levels.flatMap((l) => [...l]);
  }
  return all.slice(0, MAX_TILES).map((k) => k.split('/').map(Number));
}

export const estimateMb = (count, layer) => Math.max(1, Math.round((count * TILE_SOURCES[layer].avgKb) / 1024));

export const readMeta = () => {
  try { return JSON.parse(localStorage.getItem(META_KEY) || 'null'); } catch { return null; }
};

export async function clearOfflineTiles() {
  localStorage.removeItem(META_KEY);
  await window.caches?.delete(OFFLINE_CACHE).catch(() => {});
}

// Photo principale de chaque spot (servie par l'API sous /img/locations/) : rangée dans le même cache que les tuiles,
// effacée avec elles à la fin de l'exploration. Réponse opaque (no-cors) : pas besoin d'en-têtes CORS sur les images.
export const photosFor = (spots) => [...new Set(spots.map((s) => s?.image).filter((u) => typeof u === 'string' && u.includes('/img/locations/')))];

// Télécharge les tuiles 3 par 3 (le serveur OSM demande de rester sobre), puis les photos. onProgress(fait, total).
export async function downloadTiles({ favoriteId, spots, layer, onProgress, signal }) {
  if (!window.caches) throw new Error('Offline storage is not available in this browser.');
  const tiles = tilesFor(spots);
  if (!tiles.length) throw new Error('No spot with a position in this list.');
  const photos = photosFor(spots);
  const total = tiles.length + photos.length;
  await navigator.storage?.persist?.().catch(() => {});
  await window.caches.delete(OFFLINE_CACHE);
  const cache = await window.caches.open(OFFLINE_CACHE);
  const src = TILE_SOURCES[layer];
  let done = 0, failed = 0, i = 0;
  const worker = async () => {
    while (i < tiles.length) {
      if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');
      const [z, x, y] = tiles[i++];
      const url = src.url(z, x, y);
      try {
        const res = await fetch(url, { mode: 'cors', signal });
        if (res.ok) await cache.put(url, res);
        else failed++;
      } catch (e) {
        if (e.name === 'AbortError') throw e;
        failed++;
      }
      onProgress?.(++done, total);
    }
  };
  await Promise.all([worker(), worker(), worker()]);
  if (failed > tiles.length / 2) throw new Error('Most map tiles failed to download. Check your connection.');
  let photosSaved = 0, j = 0;
  const photoWorker = async () => {
    while (j < photos.length) {
      if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');
      const url = photos[j++];
      try {
        const res = await fetch(url, { mode: 'no-cors', signal });
        if (res.ok || res.type === 'opaque') { await cache.put(url, res); photosSaved++; }
      } catch (e) {
        if (e.name === 'AbortError') throw e;
      }
      onProgress?.(++done, total);
    }
  };
  await Promise.all([photoWorker(), photoWorker(), photoWorker()]);
  const meta = { favoriteId, layer, count: tiles.length - failed, photos: photosSaved, at: Date.now() };
  localStorage.setItem(META_KEY, JSON.stringify(meta));
  return meta;
}
