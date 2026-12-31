const EARTH = 40075016.686;
const WIDTH_M = 220;
export const MIN_ZOOM = 15;

// Tuiles (position et taille en %) d'un carré de 220 m centré sur le point, quelle que soit la latitude.
export const satelliteTiles = (lat, lon, zoom) => {
  const n = 2 ** zoom;
  const rad = (lat * Math.PI) / 180;
  const x = ((lon + 180) / 360) * n;
  const y = ((1 - Math.asinh(Math.tan(rad)) / Math.PI) / 2) * n;
  const span = (WIDTH_M * n) / (EARTH * Math.cos(rad));
  const left = x - span / 2;
  const top = y - span / 2;
  const tiles = [];
  for (let ty = Math.floor(top); ty < top + span; ty++) {
    for (let tx = Math.floor(left); tx < left + span; tx++) {
      tiles.push({
        // blankTile=false : vrai 404 quand la zone n'est pas couverte, au lieu d'une image « not available »
        url: `https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/${zoom}/${ty}/${((tx % n) + n) % n}?blankTile=false`,
        left: ((tx - left) / span) * 100,
        top: ((ty - top) / span) * 100,
        size: 100 / span,
      });
    }
  }
  return tiles;
};

export const hasSatellite = (l) => !l?.image && !l?.image_maps && l?.lat != null && l?.lon != null && Math.abs(l.lat) < 85;
