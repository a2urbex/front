import { distanceM } from '@/utilities/field';

// Ordre de visite le plus court (à vol d'oiseau) : plus proche voisin depuis le départ, puis 2-opt.
// Trajet ouvert : on ne revient pas au point de départ.
const ptOf = (s) => [Number(s.lat), Number(s.lon)];
const hasPos = (s) => Number.isFinite(Number(s?.lat)) && Number.isFinite(Number(s?.lon));

export function optimizeRoute(spots, start = null) {
  const list = spots.filter(hasPos);
  if (list.length < 2) return { order: list, meters: 0 };
  const pts = list.map(ptOf);
  const origin = start || pts[0];
  const n = pts.length;
  const d = (a, b) => distanceM(a, b);

  // plus proche voisin
  const left = new Set(pts.keys());
  const path = [];
  let cur = origin;
  while (left.size) {
    let best = -1, bestD = Infinity;
    for (const i of left) {
      const dd = d(cur, pts[i]);
      if (dd < bestD) { bestD = dd; best = i; }
    }
    path.push(best);
    left.delete(best);
    cur = pts[best];
  }

  // 2-opt : retourne un segment tant que ça raccourcit le trajet (depuis l'origine)
  const at = (k) => (k < 0 ? origin : pts[path[k]]);
  let improved = true, guard = 0;
  while (improved && guard++ < 50) {
    improved = false;
    for (let i = 0; i < n - 1; i++) {
      for (let j = i + 1; j < n; j++) {
        const before = d(at(i - 1), at(i)) + (j + 1 < n ? d(at(j), at(j + 1)) : 0);
        const after = d(at(i - 1), at(j)) + (j + 1 < n ? d(at(i), at(j + 1)) : 0);
        if (after + 0.5 < before) {
          path.splice(i, j - i + 1, ...path.slice(i, j + 1).reverse());
          improved = true;
        }
      }
    }
  }

  let meters = 0;
  for (let k = 0; k < n; k++) meters += d(at(k - 1), at(k));
  return { order: path.map((i) => list[i]), meters };
}

// Google Maps : un lien accepte peu d'arrêts (9 au plus, moins sur certains mobiles). Le trajet complet est donc
// découpé en étapes de 9 arrêts qui s'enchaînent : la 1re part de la position actuelle, les suivantes du dernier
// arrêt de l'étape précédente.
export const GOOGLE_LEG_STOPS = 9;
const ll = (s) => `${Number(s.lat)},${Number(s.lon)}`;
export function googleMapsUrl(stops, origin = null) {
  const pts = stops.map(ll);
  const p = new URLSearchParams({ api: '1', destination: pts.pop(), travelmode: 'driving' });
  if (origin) p.set('origin', ll(origin));
  if (pts.length) p.set('waypoints', pts.join('|'));
  return `https://www.google.com/maps/dir/?${p}`;
}
export function googleLegs(order) {
  const legs = [];
  for (let i = 0; i < order.length; i += GOOGLE_LEG_STOPS) {
    const stops = order.slice(i, i + GOOGLE_LEG_STOPS);
    legs.push({ from: i + 1, to: i + stops.length, url: googleMapsUrl(stops, i ? order[i - 1] : null) });
  }
  return legs;
}

// Waze ne gère qu'une destination : le prochain arrêt
export const wazeUrl = (s) => `https://waze.com/ul?ll=${Number(s.lat)},${Number(s.lon)}&navigate=yes`;
