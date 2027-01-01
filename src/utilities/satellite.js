const EARTH = 40075016.686;
const WIDTH_M = 220;
export const MIN_ZOOM = 15;

// IGN (Géoplateforme) : libre, sans clé, 20 cm/pixel en France. Esri ailleurs, et là où l'IGN n'a rien
export const ignUrl = (layer, { format = 'jpeg', set = 'PM', style = 'normal' } = {}) =>
  `https://data.geopf.fr/wmts?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=${layer}&STYLE=${style}&FORMAT=image/${format}&TILEMATRIXSET=${set}&TILEMATRIX={z}&TILEROW={y}&TILECOL={x}`;
export const TILES = {
  ign: ignUrl('ORTHOIMAGERY.ORTHOPHOTOS'),
  // blankTile=false : vrai 404 quand la zone n'est pas couverte, au lieu d'une image « not available »
  esri: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}?blankTile=false',
};
export const CREDITS = { ign: 'IGN', esri: 'Esri, Maxar' };
export const tileUrl = (template, z, x, y) => template.replace('{z}', z).replace('{x}', x).replace('{y}', y);

// sud, ouest, nord, est : métropole, Antilles, Guyane, Réunion, Mayotte
export const FRANCE = [[41.2, -5.3, 51.2, 9.7], [14.3, -63.2, 18.2, -60.7], [2, -54.7, 6, -51.5], [-21.5, 55.1, -20.8, 55.9], [-13.1, 44.9, -12.6, 45.4]];
export const inFrance = (lat, lon) => FRANCE.some(([s, w, n, e]) => lat >= s && lat <= n && lon >= w && lon <= e);

// Juste après la frontière, l'IGN répond par une image toute blanche au lieu d'une erreur
export const isBlank = (img) => {
  try {
    const ctx = Object.assign(document.createElement('canvas'), { width: 8, height: 8 }).getContext('2d');
    ctx.drawImage(img, 0, 0, 8, 8);
    const d = ctx.getImageData(0, 0, 8, 8).data;
    let blank = 0;
    for (let i = 0; i < d.length; i += 4) if (d[i + 3] < 10 || Math.min(d[i], d[i + 1], d[i + 2]) > 250) blank++;
    return blank > 32;
  } catch { return false; }
};

// Tuiles (position et taille en %) d'un carré de 220 m centré sur le point, quelle que soit la latitude.
export const satelliteTiles = (lat, lon, zoom, source = 'esri') => {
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
        zoom,
        source,
        url: tileUrl(TILES[source], zoom, ((tx % n) + n) % n, ty),
        left: ((tx - left) / span) * 100,
        top: ((ty - top) / span) * 100,
        size: 100 / span,
      });
    }
  }
  return tiles;
};

export const hasSatellite = (l) => !l?.image && !l?.image_maps && l?.lat != null && l?.lon != null && Math.abs(l.lat) < 85;
