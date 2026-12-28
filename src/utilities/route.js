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

// Google Maps : destination + 9 étapes au plus (limite des liens). Départ = position actuelle.
export const GOOGLE_MAX_STOPS = 10;
export function googleMapsUrl(order) {
  const stops = order.slice(0, GOOGLE_MAX_STOPS).map((s) => `${Number(s.lat)},${Number(s.lon)}`);
  const dest = stops.pop();
  const p = new URLSearchParams({ api: '1', destination: dest, travelmode: 'driving' });
  if (stops.length) p.set('waypoints', stops.join('|'));
  return `https://www.google.com/maps/dir/?${p}`;
}

// Waze ne gère qu'une destination : le prochain arrêt
export const wazeUrl = (s) => `https://waze.com/ul?ll=${Number(s.lat)},${Number(s.lon)}&navigate=yes`;
