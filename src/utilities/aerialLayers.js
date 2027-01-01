import L from 'leaflet';
import { CREDITS, FRANCE, ignUrl, inFrance, isBlank, tileUrl, TILES } from './satellite';

const layer = (url, maxNativeZoom, { map, ...options } = {}) =>
  L.tileLayer(url, { maxZoom: 20, maxNativeZoom, crossOrigin: 'anonymous', ...options })
    .on('tileload', (e) => { if (!map && isBlank(e.tile)) e.tile.style.visibility = 'hidden'; });

const ignLayer = (url, maxNativeZoom, options) =>
  L.layerGroup(FRANCE.map(([s, w, n, e]) => layer(url, maxNativeZoom, { bounds: [[s, w], [n, e]], ...options })));

// Esri partout, l'IGN posé dessus en France dès qu'on est assez près pour voir la différence
export const satelliteLayers = () => L.layerGroup([
  layer(TILES.esri.split('?')[0], 18, { attribution: 'Imagery &copy; Esri, Maxar, Earthstar Geographics' }),
  ignLayer(TILES.ign, 19, { minZoom: 13, attribution: '&copy; IGN', className: 'map-tiles-ign' }),
]);

const HISTORIC = { format: 'png', style: 'BDORTHOHISTORIQUE' };
const ign = (id, label, name, maxZoom, { hint, map, ...options }) => ({ id, label, url: ignUrl(name, options), maxZoom, credit: CREDITS.ign, hint, map });
const FRENCH_PAST = [
  ign('1950', '1950–1965', 'ORTHOIMAGERY.ORTHOPHOTOS.1950-1965', 18, { ...HISTORIC, set: 'PM_0_18' }),
  ign('1965', '1965–1980', 'ORTHOIMAGERY.ORTHOPHOTOS.1965-1980', 18, { ...HISTORIC, set: 'PM_3_18' }),
  ign('1980', '1980–1995', 'ORTHOIMAGERY.ORTHOPHOTOS.1980-1995', 18, { ...HISTORIC, set: 'PM_3_18' }),
  ign('2000', '2000–2005', 'ORTHOIMAGERY.ORTHOPHOTOS2000-2005', 18, { set: 'PM_6_18' }),
  ign('2006', '2006–2010', 'ORTHOIMAGERY.ORTHOPHOTOS2006-2010', 18, { set: 'PM_6_18' }),
  ign('2011', '2011–2015', 'ORTHOIMAGERY.ORTHOPHOTOS2011-2015', 18, { set: 'PM_6_18' }),
  ign('2016', '2016–2020', 'ORTHOIMAGERY.ORTHOPHOTOS2016-2020', 19, { set: 'PM_6_19' }),
  ign('2021', '2021–2023', 'ORTHOIMAGERY.ORTHOPHOTOS2021-2023', 19, { set: 'PM_6_19' }),
];
const LIDAR = { format: 'png', set: 'PM_0_18' };
// map : dessin sur fond blanc ou transparent, à ne pas confondre avec une image vide
const FRENCH_VIEWS = [
  ign('infrared', 'Infrared', 'ORTHOIMAGERY.ORTHOPHOTOS.IRC', 19, { set: 'PM_6_19', hint: 'Living plants show in red, roofs and concrete in blue.' }),
  ign('ground', 'Bare ground', 'IGNF_LIDAR-HD_MNT_ELEVATION.ELEVATIONGRIDCOVERAGE.SHADOW', 18, { ...LIDAR, hint: 'Laser scan without trees or buildings: old paths, trenches and bunkers stand out.' }),
  ign('surface', 'Laser relief', 'IGNF_LIDAR-HD_MNS_ELEVATION.ELEVATIONGRIDCOVERAGE.SHADOW', 18, { ...LIDAR, hint: 'Laser scan with trees and buildings: see whether the roof is still there.' }),
  ign('parcels', 'Parcels', 'CADASTRALPARCELS.PARCELLAIRE_EXPRESS', 19, { format: 'png', map: true, hint: 'Land registry: plot limits and buildings on record.' }),
  ign('map1950', '1950 map', 'GEOGRAPHICALGRIDSYSTEMS.MAPS.SCAN50.1950', 15, { set: 'PM_3_15', style: 'SCAN50_1950', map: true, hint: 'Topographic map from around 1950.' }),
  ign('map1850', '1850 map', 'GEOGRAPHICALGRIDSYSTEMS.ETATMAJOR40', 15, { set: 'PM_6_15', map: true, hint: 'Army survey map, 1820 to 1866.' }),
];

// Dernière version publiée chaque année dans les archives Esri (World Imagery Wayback)
const WAYBACK = { 2014: 5844, 2015: 28163, 2016: 18966, 2017: 25521, 2018: 23448, 2019: 4756, 2020: 29260, 2021: 26120, 2022: 45134, 2023: 56102, 2024: 16453, 2025: 13192, 2026: 12718 };
const WAYBACK_ROOT = 'https://wayback.maptiles.arcgis.com/arcgis/rest/services/World_Imagery';

const tileAt = (lat, lon, z) => {
  const p = L.CRS.EPSG3857.latLngToPoint(L.latLng(lat, lon), z).divideBy(256).floor();
  return [z, p.x, p.y];
};

export const thumbUrl = ({ url, maxZoom }, lat, lon) => tileUrl(url, ...tileAt(lat, lon, Math.min(16, maxZoom)));

const covers = ({ url, maxZoom, map }, lat, lon) => new Promise((resolve) => {
  const img = new Image();
  img.crossOrigin = 'anonymous';
  img.onload = () => resolve(!!map || !isBlank(img));
  img.onerror = () => resolve(false);
  img.src = thumbUrl({ url, maxZoom }, lat, lon);
});
// Une version d'archive ne change pas partout : on ne garde que les années où l'image du lieu est différente
const waybackPast = async (lat, lon) => {
  const [z, x, y] = tileAt(lat, lon, 17);
  const found = await Promise.all(Object.entries(WAYBACK).map(async ([year, release]) => {
    try {
      const r = await (await fetch(`${WAYBACK_ROOT}/MapServer/tilemap/${release}/${z}/${y}/${x}`)).json();
      return r.data?.[0] ? { year, release: r.select?.[0] || release } : null;
    } catch { return null; }
  }));
  const seen = new Set();
  return found.filter((f) => f && !seen.has(f.release) && seen.add(f.release)).map(({ year, release }) => ({
    id: year, label: year, maxZoom: 17, credit: CREDITS.esri,
    url: `${WAYBACK_ROOT}/WMTS/1.0.0/default028mm/MapServer/tile/${release}/{z}/{y}/{x}`,
  }));
};

// Seulement ce qui existe à cet endroit, annoncé au fur et à mesure : une couche lente ne retient pas les autres
export const aerialViews = async (lat, lon, onChange) => {
  const today = (key, maxZoom) => ({ id: 'today', label: 'Today', url: TILES[key], maxZoom, credit: CREDITS[key] });
  const ok = new Set();
  const ignToday = today('ign', 19);
  const tell = (found) => onChange({ french: true, today: ignToday, past: FRENCH_PAST.filter((v) => ok.has(v)), others: FRENCH_VIEWS.filter((v) => ok.has(v)), ...found });
  if (!inFrance(lat, lon) || !await covers(ignToday, lat, lon)) {
    const found = { french: false, today: today('esri', 18), past: [] };
    tell(found);
    return tell({ ...found, past: await waybackPast(lat, lon) });
  }
  tell();
  await Promise.all([...FRENCH_PAST, ...FRENCH_VIEWS].map(async (v) => { if (await covers(v, lat, lon)) { ok.add(v); tell(); } }));
};

export const viewLayer = ({ url, maxZoom, map }, className) => layer(url, maxZoom, { className, map });
