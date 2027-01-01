// Données de démo : générées aléatoirement à chaque chargement, en mémoire, jamais persistées.
// Aucun lien avec les vrais points, images, utilisateurs ou listes.

import { OUTLINES } from './outlines';

const rand = (a, b) => a + Math.random() * (b - a);
const int = (a, b) => Math.floor(rand(a, b + 1));
const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
const id = (prefix, n) => `${prefix}${n.toString(16).padStart(6, '0')}${Math.random().toString(16).slice(2, 20)}`.padEnd(24, '0');

// Types d'urbex (taxonomie publique de l'app, pas des données)
export const CATEGORIES = [
  { id: 1, name: 'castle', icon: 'fa-chess-rook', words: ['Castle', 'Manor', 'Keep', 'Château'] },
  { id: 2, name: 'hostel', icon: 'fa-hotel', words: ['Hotel', 'Inn', 'Guesthouse'] },
  { id: 3, name: 'cinema', icon: 'fa-film', words: ['Cinema', 'Theatre', 'Picture house'] },
  { id: 4, name: 'train', icon: 'fa-train', words: ['Station', 'Depot', 'Railyard', 'Signal box'] },
  { id: 5, name: 'hospital', icon: 'fa-hospital', words: ['Sanatorium', 'Hospital', 'Asylum', 'Clinic'] },
  { id: 6, name: 'house', icon: 'fa-house', words: ['House', 'Villa', 'Farmhouse', 'Cottage'] },
  { id: 7, name: 'factory', icon: 'fa-industry', words: ['Factory', 'Mill', 'Foundry', 'Brickworks'] },
  { id: 8, name: 'building', icon: 'fa-building', words: ['School', 'Office block', 'Tower', 'Seminary'] },
  { id: 9, name: 'restaurant', icon: 'fa-utensils', words: ['Restaurant', 'Diner', 'Brasserie'] },
  { id: 10, name: 'military', icon: 'fa-jet-fighter-up', words: ['Bunker', 'Barracks', 'Airbase', 'Fort'] },
];

// Toute la planète : chaque pays est généré à la demande (voir ensureCountries).
const C = (id, code, name) => ({ id, code, name, rings: OUTLINES[code] });
export const COUNTRIES = [
  C(1, 'FR', 'France'),
  C(2, 'BE', 'Belgium'),
  C(3, 'DE', 'Germany'),
  C(4, 'IT', 'Italy'),
  C(5, 'ES', 'Spain'),
  C(6, 'PT', 'Portugal'),
  C(7, 'CH', 'Switzerland'),
  C(8, 'PL', 'Poland'),
  C(9, 'NL', 'Netherlands'),
  C(10, 'GB', 'United Kingdom'),
  C(11, 'AT', 'Austria'),
  C(12, 'CZ', 'Czechia'),
  C(13, 'IE', 'Ireland'),
  C(14, 'DK', 'Denmark'),
  C(15, 'NO', 'Norway'),
  C(16, 'SE', 'Sweden'),
  C(17, 'FI', 'Finland'),
  C(18, 'IS', 'Iceland'),
  C(19, 'GR', 'Greece'),
  C(20, 'HU', 'Hungary'),
  C(21, 'RO', 'Romania'),
  C(22, 'BG', 'Bulgaria'),
  C(23, 'UA', 'Ukraine'),
  C(24, 'RS', 'Serbia'),
  C(25, 'HR', 'Croatia'),
  C(26, 'SK', 'Slovakia'),
  C(27, 'SI', 'Slovenia'),
  C(28, 'LT', 'Lithuania'),
  C(29, 'LV', 'Latvia'),
  C(30, 'EE', 'Estonia'),
  C(31, 'BY', 'Belarus'),
  C(32, 'RU', 'Russia'),
  C(33, 'TR', 'Türkiye'),
  C(34, 'JP', 'Japan'),
  C(35, 'KR', 'South Korea'),
  C(36, 'CN', 'China'),
  C(37, 'IN', 'India'),
  C(38, 'TH', 'Thailand'),
  C(39, 'ID', 'Indonesia'),
  C(40, 'KZ', 'Kazakhstan'),
  C(41, 'MN', 'Mongolia'),
  C(42, 'IR', 'Iran'),
  C(43, 'SA', 'Saudi Arabia'),
  C(44, 'IL', 'Israel'),
  C(45, 'MA', 'Morocco'),
  C(46, 'DZ', 'Algeria'),
  C(47, 'EG', 'Egypt'),
  C(48, 'NG', 'Nigeria'),
  C(49, 'KE', 'Kenya'),
  C(50, 'ZA', 'South Africa'),
  C(51, 'ET', 'Ethiopia'),
  C(52, 'TZ', 'Tanzania'),
  C(53, 'CD', 'DR Congo'),
  C(54, 'US', 'United States'),
  C(55, 'CA', 'Canada'),
  C(56, 'MX', 'Mexico'),
  C(57, 'BR', 'Brazil'),
  C(58, 'AR', 'Argentina'),
  C(59, 'CL', 'Chile'),
  C(60, 'CO', 'Colombia'),
  C(61, 'PE', 'Peru'),
  C(62, 'AU', 'Australia'),
  C(63, 'NZ', 'New Zealand'),
];

// Pays de la démo : déduit de la langue de l'appareil (la démo ne contacte jamais le serveur, donc pas d'IP).
// « pl-PL » → PL ; « pl » → PL ; « en » sans région → GB ; inconnu → France.
const LANG_TO_COUNTRY = { fr: 'FR', de: 'DE', it: 'IT', es: 'ES', pt: 'PT', pl: 'PL', nl: 'NL', en: 'GB', cs: 'CZ', sv: 'SE', da: 'DK', nb: 'NO', no: 'NO', fi: 'FI', el: 'GR', hu: 'HU', ro: 'RO', uk: 'UA', ru: 'RU', tr: 'TR', ja: 'JP', ko: 'KR', zh: 'CN', hi: 'IN', th: 'TH', id: 'ID', he: 'IL', ar: 'EG', is: 'IS', sk: 'SK', sl: 'SI', hr: 'HR', sr: 'RS', bg: 'BG', lt: 'LT', lv: 'LV', et: 'EE', be: 'BY' };
export const demoCountry = (() => {
  const langs = (navigator.languages && navigator.languages.length ? navigator.languages : [navigator.language || 'fr']);
  for (const l of langs) {
    const [lang, region] = String(l).split('-');
    const code = (region && region.toUpperCase()) || LANG_TO_COUNTRY[lang?.toLowerCase()];
    const found = COUNTRIES.find((c) => c.code === code) || COUNTRIES.find((c) => c.code === LANG_TO_COUNTRY[lang?.toLowerCase()]);
    if (found) return found;
  }
  return COUNTRIES[0];
})();

const boxOf = (points) => {
  const lats = points.map((p) => p[0]), lons = points.map((p) => p[1]);
  return [Math.min(...lats), Math.max(...lats), Math.min(...lons), Math.max(...lons)];
};
const inRing = (ring, lat, lon) => {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [yi, xi] = ring[i], [yj, xj] = ring[j];
    if (yi > lat !== yj > lat && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
};
const holds = (c, lat, lon) => c.rings.some((r) => inRing(r, lat, lon));

// Pays d'une position (démo) : celui qui la contient, sinon celui dont le contour est le plus proche (≤ ~700 km)
export const countryAt = (lat, lon) => {
  const found = COUNTRIES.find((c) => holds(c, lat, lon));
  if (found) return found;
  const k = Math.cos((lat * Math.PI) / 180);
  let best = null, bestD = 6.5;
  for (const c of COUNTRIES) for (const [y, x] of c.rings.flat()) {
    const d = Math.hypot(y - lat, (x - lon) * k);
    if (d < bestD) [best, bestD] = [c, d];
  }
  return best;
};

// Cadre de la carte pour un pays de la démo
export const boundsOf = (c) => {
  const [s, n, w, e] = boxOf(c.rings.flat());
  return [[s, w], [n, e]];
};

// Noms de lieux inventés (syllabes), jamais de vraies villes
const SYL_A = ['Var', 'Kos', 'Bel', 'Mor', 'Tal', 'Ven', 'Dra', 'Sol', 'Grim', 'Hal', 'Lur', 'Ost', 'Pel', 'Rav', 'Sev', 'Tor', 'Ul', 'Wes'];
const SYL_B = ['ne', 'ra', 'li', 'mo', 'ten', 'ver', 'dor', 'sa', 'gan', 'bel', 'ri', 'lan'];
const SYL_C = ['lles', 'trau', 'mont', 'dal', 'ville', 'heim', 'stein', 'mar', 'court', 'bourg', 'ac', 'ona'];
const place = () => pick(SYL_A) + pick(SYL_B) + pick(SYL_C);
const ADJ = ['Old', 'Forgotten', 'Silent', 'Grey', 'Northern', 'Lower', 'Former', 'Abandoned', 'Hollow', 'Red'];

const FIRST = ['Nora', 'Theo', 'Lina', 'Malo', 'Iris', 'Jonas', 'Ada', 'Elio', 'Mira', 'Sven', 'Yara', 'Basile'];
const LAST = ['Vale', 'Marsh', 'Okafor', 'Lindqvist', 'Moreau', 'Kade', 'Ferro', 'Holt', 'Brand', 'Ruiz'];

const svg = (s) => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(s)}`;

// Image abstraite (silhouette de bâtiment floue) : jamais une vraie photo
const fakeImage = (hue) => {
  const w = 600, h = 400;
  const bars = Array.from({ length: int(3, 7) }, () => {
    const bw = int(40, 140), bh = int(80, 260), x = int(0, w - bw);
    const win = Array.from({ length: int(2, 8) }, () => `<rect x="${x + int(6, bw - 16)}" y="${h - bh + int(10, bh - 30)}" width="8" height="12" fill="hsl(${hue},30%,8%)"/>`).join('');
    return `<rect x="${x}" y="${h - bh}" width="${bw}" height="${bh}" fill="hsl(${hue},12%,${int(14, 24)}%)"/>${win}`;
  }).join('');
  // pastille « Demo image » centrée en bas (visible même rognée en carte haute), typo système (plus de gros FAKE DATA au milieu)
  return svg(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}"><defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="hsl(${hue},14%,${int(24, 32)}%)"/><stop offset="1" stop-color="hsl(${hue},10%,7%)"/></linearGradient><filter id="b"><feGaussianBlur stdDeviation="${rand(2.5, 5).toFixed(1)}"/></filter></defs><rect width="${w}" height="${h}" fill="url(#g)"/><g filter="url(#b)" opacity=".85">${bars}</g></svg>`);
};

const avatar = (name, hue) =>
  svg(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" fill="hsl(${hue},28%,26%)"/><text x="32" y="41" text-anchor="middle" font-family="Arial, sans-serif" font-weight="700" font-size="26" fill="#f2eee6">${name.split(' ').map((p) => p[0]).join('')}</text></svg>`);

// Le contour est grossier : un point trop près du bord pourrait tomber en mer
const SHORE = 0.12;
const pointIn = (country) => {
  const [s, n, w, e] = boxOf(country.rings.flat());
  for (let i = 0; ; i++) {
    const lat = rand(s, n), lon = rand(w, e);
    const clear = i > 2000 || [[SHORE, 0], [-SHORE, 0], [0, SHORE], [0, -SHORE]].every(([y, x]) => holds(country, lat + y, lon + x));
    if (clear && holds(country, lat, lon)) return [+lat.toFixed(6), +lon.toFixed(6)];
  }
};

// Même densité partout : nombre de points proportionnel à la surface (bornée pour les très grands pays)
const DENSITY = 2.5 / 1000; // points par km²
const ringKm2 = (ring) => {
  let a = 0;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) a += (ring[j][1] - ring[i][1]) * (ring[j][0] + ring[i][0]);
  const [s, n] = boxOf(ring);
  return (Math.abs(a) / 2) * 111 * 111 * Math.cos((((s + n) / 2) * Math.PI) / 180);
};
const areaKm2 = (c) => c.rings.reduce((sum, r) => sum + ringKm2(r), 0);
const countFor = (c) => Math.max(25, Math.min(700, Math.round(areaKm2(c) * DENSITY)));

const RATINGS = ['amazing', 'nice', 'meh', 'empty'];
const REASONS = ['no_access', 'demolished', 'guarded', 'reused', 'not_found'];

export const generate = () => {
  const DAY = 86400000;
  const now = Date.now();

  const me = { id: id('u', 0), username: 'Demo Explorer', roles: ['ROLE_USER', 'ROLE_DEMO'] };
  me.image = avatar(me.username, 25);

  const people = Array.from({ length: 7 }, (_, i) => {
    const username = `${pick(FIRST)} ${pick(LAST)}`;
    return { id: id('u', i + 1), username, image: avatar(username, int(0, 360)), roles: ['ROLE_USER'] };
  });
  const friends = people.slice(0, 5);
  const pending = people.slice(5, 6);
  const waiting = people.slice(6, 7);

  ctx = { me, friends, now, DAY, n: 0 };
  const locations = makeLocations(demoCountry);
  return finish({ me, people, friends, pending, waiting, locations });
};

// Contexte partagé avec la génération à la demande des autres pays
let ctx = null;
export const makeLocations = (country) => {
  const { me, friends, now, DAY } = ctx;
  return Array.from({ length: countFor(country) }, () => {
    const i = ctx.n++;
    const cat = pick(CATEGORIES);
    const [lat, lon] = pointIn(country);
    const owner = Math.random() < 0.35 ? pick([me, ...friends]) : null;
    const roll = Math.random();
    const status = roll < 0.72 ? 'unvisited' : roll < 0.9 ? 'valid' : 'invalid';
    // Imports plus denses récemment, pour que la frise des dates ait du relief
    const age = Math.pow(Math.random(), 1.8) * 420;
    const hue = int(0, 360);
    return {
      id: id('l', i),
      _n: i,
      _countryId: country.id,
      _categoryId: cat.id,
      userId: owner?.id ?? null,
      userUsername: owner?.username ?? null,
      userImage: owner?.image ?? null,
      userRoles: owner?.roles ?? [],
      disabled: null,
      image: Math.random() < 0.85 ? fakeImage(hue) : null,
      image_maps: null,
      lat,
      lon,
      name: `${Math.random() < 0.5 ? pick(ADJ) + ' ' : ''}${pick(cat.words)} of ${place()}`,
      description: 'Fake demo spot. This place does not exist.',
      status,
      rating: status === 'valid' ? pick(RATINGS) : null,
      invalidReason: status === 'invalid' ? pick(REASONS) : null,
      danger: Math.random() < 0.08 ? 1 : 0,
      visitedAt: status === 'unvisited' ? null : new Date(now - rand(1, 200) * DAY).toISOString(),
      dateAdd: new Date(now - age * DAY).toISOString(),
      categoryName: cat.name,
      categoryIcon: cat.icon,
      categoryColor: '#888888',
      fids: [],
      fake: true,
    };
  });
};

// Pays généré seulement quand on le demande (filtre pays) : toute la planète sans tout calculer d'avance
export const ensureCountries = (db, ids) => {
  db.generated = db.generated || new Set([demoCountry.id]);
  for (const cid of ids) {
    if (db.generated.has(cid)) continue;
    const country = COUNTRIES.find((c) => c.id === cid);
    if (!country) continue;
    db.generated.add(cid);
    db.locations.push(...makeLocations(country));
  }
};

const finish = ({ me, people, friends, pending, waiting, locations }) => {
  // Listes autour d'un point d'ancrage, pour qu'une liste ressemble à une vraie sortie de week-end
  const LIST_NAMES = ['Weekend — north loop', 'Rail ghosts', 'Sanatorium tour', 'Backlog'];
  const favorites = LIST_NAMES.map((name, i) => {
    const anchor = pick(locations);
    const near = locations
      .filter((l) => l.status !== 'invalid')
      .map((l) => [l, (l.lat - anchor.lat) ** 2 + (l.lon - anchor.lon) ** 2])
      .sort((a, b) => a[1] - b[1])
      .slice(0, int(6, 14))
      .map(([l]) => l.id);
    const fav = { id: id('f', i), name, share: i === 0 ? 1 : 0, disabled: 0, status: i === 3 ? 'finished' : 'upcoming', ids: new Set(near), users: [me, ...friends.slice(0, int(0, 2))] };
    near.forEach((lid) => locations.find((l) => l.id === lid).fids.push(fav.id));
    return fav;
  });

  return { me, people, friends, pending, waiting, locations, favorites };
};
