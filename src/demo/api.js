// Backend simulé de la démo : mêmes routes et mêmes formats que l'API, tout en mémoire.
// Les écritures « jouables » (statut terrain, exploration, ajout à une liste) restent locales ;
// toutes les autres sont bloquées (DemoBlocked). Rien ne quitte le navigateur.
import { generate, CATEGORIES, COUNTRIES, demoCountry, boundsOf, ensureCountries, countryAt } from './data';
import { DemoBlocked } from './session';

const PAGE = 50;
const db = generate();
let exploration = null;
let countrySetting = null;

const clone = (v) => JSON.parse(JSON.stringify(v));
const publicUser = (u) => ({ id: u.id, username: u.username, image: u.image });
const publicLoc = ({ _n, _countryId, _categoryId, ...l }) => l;
const findLoc = (id) => db.locations.find((l) => l.id === id);
const findFav = (id) => db.favorites.find((f) => f.id === id);

const R = 6371000;
const rad = (d) => (d * Math.PI) / 180;
const inZone = (z, lat, lon) => {
  if (z.type === 'circle') {
    const h = Math.sin(rad(lat - z.lat) / 2) ** 2 + Math.cos(rad(z.lat)) * Math.cos(rad(lat)) * Math.sin(rad(lon - z.lon) / 2) ** 2;
    return 2 * R * Math.asin(Math.sqrt(h)) <= z.radius;
  }
  let inside = false;
  const p = z.points;
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
    const [yi, xi] = p[i], [yj, xj] = p[j];
    if (yi > lat !== yj > lat && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
};

const filterLocations = (f = {}, base = null) => {
  const cats = (f.categories || []).map(Number);
  const countries = (f.countries || []).map(Number);
  // un pays pas encore généré l'est maintenant (même densité partout sur la planète)
  if (!base) { ensureCountries(db, countries); base = db.locations; }
  const str = (f.string || '').toLowerCase();
  const from = f.dateFrom ? Date.parse(f.dateFrom) : null;
  const to = f.dateTo ? Date.parse(f.dateTo) : null;
  return base.filter((l) =>
    (!str || l.name.toLowerCase().includes(str)) &&
    (!cats.length || cats.includes(l._categoryId)) &&
    (!countries.length || countries.includes(l._countryId)) &&
    (!f.statuses?.length || f.statuses.includes(l.status)) &&
    (!f.ratings?.length || f.ratings.includes(l.rating)) &&
    (f.showInvalid || l.status !== 'invalid') &&
    (!from || Date.parse(l.dateAdd) >= from) &&
    (!to || Date.parse(l.dateAdd) <= to) &&
    (!f.zone || inZone(f.zone, l.lat, l.lon)),
  );
};

// Fil d'activité des amis : leurs points ajoutés + des statuts posés récemment, générés une seule fois
let activity = null;
const DEMO_RATINGS = ['amazing', 'nice', 'meh', 'empty'];
const DEMO_REASONS = ['no_access', 'demolished', 'guarded', 'reused', 'not_found'];
const friendActivity = () => {
  if (activity) return activity;
  const byId = Object.fromEntries(db.friends.map((f) => [f.id, f]));
  const spot = (l) => ({ id: l.id, name: l.name, image: l.image, categoryIcon: l.categoryIcon });
  const added = db.locations.filter((l) => byId[l.userId]).map((l) => ({ type: 'added', date: l.dateAdd, friend: publicUser(byId[l.userId]), spot: spot(l) }));
  const now = Date.now();
  const marked = Array.from({ length: 40 }, (_, i) => {
    const l = db.locations[Math.floor(Math.random() * db.locations.length)];
    const valid = Math.random() < 0.65;
    // plus dense ces derniers jours : Today / Yesterday ont toujours quelque chose
    const date = new Date(now - (i < 4 ? i * 2.5 * 3600000 + 600000 : Math.pow(Math.random(), 1.7) * 45 * 86400000)).toISOString();
    return {
      type: 'status', date, friend: publicUser(db.friends[i % db.friends.length]),
      spot: {
        ...spot(l), status: valid ? 'valid' : 'invalid',
        rating: valid ? DEMO_RATINGS[Math.floor(Math.random() * 4)] : null,
        invalidReason: valid ? null : DEMO_REASONS[Math.floor(Math.random() * 5)],
        danger: Math.random() < 0.08,
      },
    };
  });
  activity = [...added, ...marked].sort((a, z) => Date.parse(z.date) - Date.parse(a.date));
  return activity;
};

const favList = () =>
  db.favorites.map((f) => ({ id: f.id, name: f.name, share: f.share, disabled: f.disabled, status: f.status, count: f.ids.size, users: f.users.map(publicUser) }));

const routes = [
  // Compte
  ['GET', /^\/account$/, () => ({ id: db.me.id, username: db.me.username, image: db.me.image, isAdmin: false, isDemo: true })],
  // Pays par défaut (démo) : réglage du compte > position (si autorisée) > langue de l'appareil
  ['GET', /^\/account\/country/, (_m, _b, q) => {
    const lat = parseFloat(q?.get('lat')), lon = parseFloat(q?.get('lon'));
    const fromPosition = Number.isFinite(lat) && Number.isFinite(lon) ? countryAt(lat, lon) : null;
    const country = (countrySetting && COUNTRIES.find((c) => c.code === countrySetting)) || fromPosition || demoCountry;
    const source = countrySetting ? 'account' : fromPosition ? 'geolocation' : 'language';
    return { setting: countrySetting, code: country.code, countryId: country.id, source, bounds: boundsOf(country), countries: COUNTRIES.map(({ code, name }) => ({ code, name })) };
  }],
  ['PUT', /^\/account\/country$/, (_m, b) => { countrySetting = b?.code || null; return { setting: countrySetting }; }],
  ['GET', /^\/account\/([0-9a-z]{24,})$/, ([, uid]) => {
    const u = [db.me, ...db.people].find((p) => p.id === uid) || db.me;
    const owned = db.locations.filter((l) => l.userId === u.id);
    return {
      username: u.username, about: 'Fake demo profile. This person does not exist.', youtube: null, tiktok: null, instagram: null,
      image: u.image, banner: null, urbexCount: owned.length, friendCount: db.friends.length,
      friendStatus: db.friends.some((f) => f.id === u.id) ? 1 : 0, images: owned.filter((l) => l.image).slice(0, 12).map((l) => l.image), roles: u.roles,
    };
  }],

  // Points
  ['GET', /^\/location\/filter$/, () => ({
    categories: Object.fromEntries(CATEGORIES.map((c) => [c.id, c.name])),
    countries: Object.fromEntries(COUNTRIES.map((c) => [c.id, c.name])),
  })],
  ['GET', /^\/location\/count$/, () => ({ total: db.locations.length })],
  ['POST', /^\/location\/p\/(\d+)$/, ([, page], b) => {
    const list = filterLocations(b).sort((a, z) => z._n - a._n);
    return { count: list.length, list: list.slice((page - 1) * PAGE, page * PAGE).map(publicLoc) };
  }],
  ['POST', /^\/location\/map$/, (_m, b) => {
    const list = filterLocations(b);
    return { count: list.length, list: list.map(publicLoc) };
  }],
  ['POST', /^\/location\/world$/, (_m, b) => {
    const list = filterLocations(b);
    return { count: list.length, list: list.map(publicLoc) };
  }],
  // Trajet de démo : ligne légèrement courbe, sans appel réseau
  ['POST', /^\/location\/route$/, (_m, b) => {
    const from = [b.from.lat, b.from.lon], to = [b.to.lat, b.to.lon], n = 80;
    const points = Array.from({ length: n + 1 }, (_, i) => {
      const t = i / n, bend = Math.sin(t * Math.PI) * 0.06 + Math.sin(t * 21) * 0.006;
      return [from[0] + (to[0] - from[0]) * t + (to[1] - from[1]) * bend, from[1] + (to[1] - from[1]) * t - (to[0] - from[0]) * bend];
    });
    const along = [0];
    const dist = (p, q) => 2 * R * Math.asin(Math.sqrt(Math.sin(rad(q[0] - p[0]) / 2) ** 2 + Math.cos(rad(p[0])) * Math.cos(rad(q[0])) * Math.sin(rad(q[1] - p[1]) / 2) ** 2));
    for (let i = 1; i <= n; i++) along.push(along[i - 1] + dist(points[i - 1], points[i]));
    ensureCountries(db, [...new Set(points.map((p) => countryAt(...p)?.id).filter(Boolean))]);
    const locate = (l) => {
      const k = Math.cos(rad(l.lat)) * rad(1) * R, ky = rad(1) * R;
      let best = { offRouteM: Infinity };
      for (let i = 1; i <= n; i++) {
        const [a, c] = [points[i - 1], points[i]];
        const ax = (a[1] - l.lon) * k, ay = (a[0] - l.lat) * ky, dx = (c[1] - a[1]) * k, dy = (c[0] - a[0]) * ky;
        const t = Math.max(0, Math.min(1, -(ax * dx + ay * dy) / (dx * dx + dy * dy || 1)));
        const d = Math.hypot(ax + t * dx, ay + t * dy);
        if (d < best.offRouteM) best = { offRouteM: Math.round(d), routeM: Math.round(along[i - 1] + t * (along[i] - along[i - 1])) };
      }
      return best;
    };
    const near = filterLocations({ ...b, countries: [] }).map((l) => ({ ...publicLoc(l), ...locate(l) })).filter((l) => l.offRouteM <= b.radiusKm * 1000);
    const list = near.sort((x, y) => x.offRouteM - y.offRouteM).slice(0, 5000).sort((x, y) => x.routeM - y.routeM);
    return { count: near.length, truncated: near.length > 5000, route: { points, distanceM: Math.round(along[n]) }, list };
  }],
  ['POST', /^\/location\/histogram$/, (_m, b) => {
    const weeks = new Map();
    for (const l of filterLocations({ ...b, dateFrom: null, dateTo: null })) {
      const d = new Date(l.dateAdd);
      d.setUTCHours(0, 0, 0, 0);
      d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
      const k = d.toISOString().slice(0, 10);
      weeks.set(k, (weeks.get(k) || 0) + 1);
    }
    return [...weeks].sort().map(([week, total]) => ({ week, total }));
  }],
  ['GET', /^\/location\/([0-9a-z]{24,})$/, ([, lid]) => publicLoc(findLoc(lid) || db.locations[0])],
  ['POST', /^\/location\/([0-9a-z]{24,})\/visit$/, ([, lid], b) => {
    const l = findLoc(lid);
    if (!l) return {};
    l.status = b.status;
    l.rating = b.status === 'valid' ? b.rating || null : null;
    l.invalidReason = b.status === 'invalid' ? b.reason || 'not_found' : null;
    l.danger = b.danger ? 1 : 0;
    l.visitedAt = new Date().toISOString();
    // « Bullshit » : le point disparaît, comme sur le vrai serveur
    if (l.invalidReason === 'bullshit') {
      db.locations = db.locations.filter((x) => x !== l);
      return { removed: true };
    }
    return publicLoc(l);
  }],

  // Listes
  ['GET', /^\/favorite$/, favList],
  ['GET', /^\/favorite\/summary$/, () => favList()],
  ['PUT', /^\/favorite\/([0-9a-z]{24,})\/share$/, ([, fid]) => { const f = findFav(fid); f.share = f.share ? 0 : 1; return {}; }],
  ['GET', /^\/favorite\/([0-9a-z]{24,})\/search/, () => db.people.map(publicUser)],
  ['GET', /^\/favorite\/([0-9a-z]{24,})$/, ([, fid], _b, q) => {
    const f = findFav(fid);
    if (!f) return { name: 'Unknown list', status: 'upcoming', count: 0, list: [] };
    const list = filterLocations({ showInvalid: q.get('showInvalid') === '1' }, db.locations.filter((l) => f.ids.has(l.id)));
    return { name: f.name, status: f.status, count: list.length, list: list.map(publicLoc) };
  }],
  ['PUT', /^\/favorite\/([0-9a-z]{24,})\/location\/([0-9a-z]{24,})$/, ([, fid, lid]) => {
    const f = findFav(fid), l = findLoc(lid);
    if (!f || !l) return {};
    if (f.ids.has(lid)) { f.ids.delete(lid); l.fids = l.fids.filter((x) => x !== fid); }
    else { f.ids.add(lid); l.fids.push(fid); }
    return {};
  }],
  ['POST', /^\/favorite\/([0-9a-z]{24,})\/locations$/, ([, fid], b) => {
    const f = findFav(fid);
    let added = 0;
    for (const lid of b?.ids || []) if (f && !f.ids.has(lid) && findLoc(lid)) { f.ids.add(lid); findLoc(lid).fids.push(fid); added++; }
    return { added };
  }],

  // Exploration (une à la fois, en mémoire)
  ['GET', /^\/exploration$/, () => exploration],
  ['POST', /^\/exploration$/, (_m, b) => {
    const f = findFav(b?.favoriteId);
    if (!f) return null;
    if (exploration && exploration.favoriteId !== f.id) throw new Error(`"${exploration.name}" is already being explored`);
    f.status = 'in_progress';
    const now = Date.now();
    exploration = { favoriteId: f.id, name: f.name, startedAt: new Date(now).toISOString(), expiresAt: new Date(now + 12 * 3600000).toISOString() };
    return exploration;
  }],
  ['DELETE', /^\/exploration$/, (_m, _b, q) => {
    if (exploration) findFav(exploration.favoriteId).status = q.get('reset') === '1' ? 'upcoming' : 'finished';
    exploration = null;
    return null;
  }],

  // Amis
  ['GET', /^\/friend$/, () => ({ friends: db.friends.map(publicUser), pending: db.pending.map(publicUser), waiting: db.waiting.map(publicUser) })],
  ['GET', /^\/friend\/activity/, (_m, _b, q) => {
    const before = q.get('before') ? Date.parse(q.get('before')) : Infinity;
    const limit = Math.min(Math.max(parseInt(q.get('limit')) || 30, 1), 50);
    const list = friendActivity().filter((e) => Date.parse(e.date) < before).slice(0, limit);
    return { list, next: list.length === limit ? list.at(-1).date : null };
  }],
  ['GET', /^\/friend\/search/, (_m, _b, q) => {
    const s = (q.get('string') || '').toLowerCase();
    return db.people.filter((p) => p.username.toLowerCase().includes(s)).map(publicUser);
  }],

  // Notifications : indisponibles en démo
  ['GET', /^\/push\/key$/, () => ({ key: null })],
  ['GET', /^\/push\/preferences$/, () => []],
];

export const demoRequest = async (method, route, body) => {
  const url = new URL(route, 'http://demo.local');
  for (const [m, re, handler] of routes) {
    if (m !== method) continue;
    const match = url.pathname.match(re);
    if (match) return clone(handler(match, body, url.searchParams) ?? null);
  }
  // Toute autre écriture (ajout de point, création de liste, profil, amis…) est désactivée
  if (method !== 'GET') throw new DemoBlocked();
  return null;
};
