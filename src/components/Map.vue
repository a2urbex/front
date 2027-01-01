<script setup>
import { LightCanvas } from '@/utilities/lightCanvas'
import { mapStyle } from '@/utilities/mapStyle'
import { satelliteLayers } from '@/utilities/aerialLayers'
import { keepGet, keepSet } from '@/utilities/sessionKeep'
import { isDeskPanel, desktopQuery } from '@/utilities/deskPanel'
import { toRaw, watch, ref, computed, nextTick, onBeforeUnmount } from 'vue';
import L from 'leaflet';
import { icon as faIcon } from '@fortawesome/fontawesome-svg-core';
import 'leaflet.markercluster';
import { useLocationStore } from '@/stores/location';
import { useRoute, useRouter } from 'vue-router';
import { useAuthStore } from '@/stores/auth';
import { useMapStore } from '@/stores/map';
import LocationCardDisplay from './LocationCardDisplay.vue';
import DateSlider from './DateSlider.vue';
import Filters from './Filters.vue';
import RouteSearch from './RouteSearch.vue';
import { useTripStore } from '@/stores/trip';
import { createZoneDraw } from '@/utilities/zoneDraw';
import { useFavoritesStore } from '@/stores/favorites';
import { useFilterStore } from '@/stores/filter';
import { useFilterUIStore } from '@/stores/filterUI';
import { request } from '@/services/api';
import { toast } from 'vue3-toastify';
import { statusEmoji, formatDistance } from '@/utilities/field';
import { usePositionStore } from '@/stores/position';
import { useExplorationStore } from '@/stores/exploration';
import { useSpotSheet } from '@/utilities/spotSheet';
import { restoredEntry } from '@/utilities/pageNav';

const locationStore = useLocationStore();

const props = defineProps({
    location: Object
});

const route = useRoute()
const router = useRouter()
const trip = useTripStore()
const mapStore = useMapStore();
const authStore = useAuthStore();
const isAdmin = computed(() => authStore.userProfile?.isAdmin || false);
const isAuthenticated = computed(() => !authStore.userProfile);
const userId = computed(() => authStore.userProfile?.id);

const center = [46.71109, 1.7191036];
const zoom = 6;

// Fiche d'un point : une seule, pour la carte et les listes, ouverte par ?spot= dans l'URL
const { spotId, opened, openSpot, closeSpot } = useSpotSheet()
const fetchedSpot = ref(null)
const sheetSpot = computed(() => {
  const id = spotId.value
  if (!id || route.path.startsWith('/location/')) return null
  if (String(opened.value?.id) === id) return opened.value
  for (const pool of [mapStore.locations, locationStore.locationsList, favoritesStore.locationsListItems?.list]) {
    const hit = pool?.find((l) => String(l.id) === id)
    if (hit) return hit
  }
  return String(fetchedSpot.value?.id) === id ? fetchedSpot.value : null
})
const sheetDetent = computed(() => (mapStore.open && !desktopQuery.matches ? 'medium' : 'large'))

// --- Carte Leaflet gérée en impératif (pas de composant par marker) ---
const mapEl = ref(null)      // <div> hôte de la carte Leaflet
let map = null               // instance L.Map
let cluster = null           // L.markerClusterGroup
let markersById = new Map()  // id location -> L.marker
let selectedEl = null        // élément DOM du marker actuellement sélectionné

const isNew = (item) => mapStore.highlightFrom && item.dateAdd && Date.parse(item.dateAdd) >= mapStore.highlightFrom

// Pin rond coloré par type + icône du type (SVG mis en cache par catégorie)
const glyphCache = new Map()
const glyph = (name) => {
  const key = (name || 'map-pin').replace(/^fa-/, '')
  if (!glyphCache.has(key)) glyphCache.set(key, faIcon({ prefix: 'fas', iconName: key })?.html?.[0] || faIcon({ prefix: 'fas', iconName: 'map-pin' })?.html?.[0] || '')
  return glyphCache.get(key)
}
// Palette maison : même saturation / luminosité pour tous les types (les couleurs DB sont trop hétérogènes)
// Couleurs pleines sourdes (icône blanche dessus, style Apple Plans) : lisibles sans éclairer l'écran
const TYPE_COLORS = {
  'fa-chess-rook': '#5f8a4c',
  'fa-hotel': '#8a6a52',
  'fa-film': '#a9483f',
  'fa-train': '#4b6ea3',
  'fa-hospital': '#3d8783',
  'fa-house': '#5e7796',
  'fa-industry': '#93802f',
  'fa-building': '#87507a',
  'fa-utensils': '#8c6b3a',
  'fa-jet-fighter-up': '#5c6a4c',
}
const FALLBACK = ['#5f8a4c', '#4b6ea3', '#a9483f', '#93802f', '#87507a', '#3d8783']
const typeColor = (item) => {
  const k = item.categoryIcon || ''
  if (TYPE_COLORS[k]) return TYPE_COLORS[k]
  let h = 0
  for (const ch of k) h = (h * 31 + ch.charCodeAt(0)) | 0
  return k ? FALLBACK[Math.abs(h) % FALLBACK.length] : '#d97f06'
}

const buildIcon = (item, extra) => L.divIcon({
  html: `<span class="map-dot" style="--c:${typeColor(item)}">${glyph(item.categoryIcon)}</span>`
    + (statusEmoji(item) ? `<span class="map-pin-status">${statusEmoji(item)}</span>` : '')
    + (isActiveList.value ? `<span class="map-pin-dist">${position.labelTo(item)}</span>` : ''),
  className: ['map-pin', extra, isNew(item) && 'map-pin--new', item.status === 'invalid' && 'map-pin--invalid'].filter(Boolean).join(' '),
  iconSize: [24, 24],
  iconAnchor: [12, 12],
})

// Groupes : la couleur dit combien il y a de spots, la taille varie peu pour laisser voir la carte
const HEAT = [[1000, '#ff375f'], [200, '#ff7a1a'], [20, '#ffb01f'], [0, '#2fb5c7']]
const heatOf = (n) => HEAT.find(([min]) => n >= min)[1]
const clusterIcon = (c) => {
  const n = c.getChildCount()
  const size = Math.round(20 + Math.min(1, Math.log10(n) / 3.3) * 11)
  const label = n >= 1000 ? `${(n / 1000).toFixed(n < 10000 ? 1 : 0)}k` : n
  return L.divIcon({ html: `<span style="--c:${heatOf(n)}">${label}</span>`, className: 'map-cluster', iconSize: [size, size] })
}

let loneMarker = null // spot ouvert depuis un petit point : il n'a pas de pastille, on la pose le temps de la fiche
const clearSelection = () => {
  loneMarker?.remove()
  loneMarker = null
  if (selectedEl) {
    selectedEl.classList.remove('map-pin--selected')
    selectedEl = null
  }
}

const selectMarker = (item) => {
  clearSelection()
  let marker = markersById.get(item.id)
  if (!marker && map && Number.isFinite(Number(item.lat)) && Number.isFinite(Number(item.lon))) {
    marker = loneMarker = L.marker([Number(item.lat), Number(item.lon)], { icon: buildIcon(item) }).addTo(map)
  }
  if (!marker) return
  marker.setZIndexOffset(1000)
  const el = marker.getElement() // null si le marker est replié dans un cluster
  if (el) {
    el.classList.add('map-pin--selected')
    selectedEl = el
  }
}

let fittedList = null // dernière liste de favoris cadrée
// Vue de chaque jeu de points (carte globale, chaque liste) : retrouvée telle quelle en y revenant
const viewKey = () => `${mapStore.type}:${mapStore.typeId}`
const views = new Map()
let resizeObs = null
const done = new WeakSet()
// Vue large : beaucoup de petits groupes, juste assez espacés pour rester lisibles. De près : seulement les pastilles (24 px) qui se chevauchent vraiment
const clusterRadius = (zoom) => (zoom <= 9 ? 22 : zoom <= 11 ? 16 : 10)
// Pastille posée sur un vrai point du groupe, pas sur sa moyenne : c'est ce point que markercluster espace, donc elles ne se recouvrent plus
const recalculate = L.MarkerCluster.prototype._recalculateBounds
if (!recalculate.spaced) {
  L.MarkerCluster.prototype._recalculateBounds = function () {
    recalculate.call(this)
    if (this._cLatLng && this._latlng) this._latlng = this._cLatLng
  }
  L.MarkerCluster.prototype._recalculateBounds.spaced = true
}
const isList = () => ['favorite', 'shared'].includes(mapStore.type)
const newCluster = () => {
  const c = L.markerClusterGroup({
    chunkedLoading: true,
    chunkProgress: (n, total) => { if (n === total) done.add(c) },
    maxClusterRadius: clusterRadius,
    disableClusteringAtZoom: isList() ? 0 : null, // une liste montre chaque spot avec l'icône de son type
    animate: false,            // pas d'animation de regroupement -> nettement moins de lag au zoom/pan
    removeOutsideVisibleBounds: true,
    iconCreateFunction: clusterIcon,
    showCoverageOnHover: false,
  })
  return c
}
// markercluster ajoute les points par lots (chunkedLoading) : un lot en attente planterait une fois le calque retiré
const neutralize = (c) => {
  const noop = () => {}
  c._addLayer = noop
  c._refreshClustersIcons = noop
  c._topClusterLevel = { _recalculateBounds: noop, _recursivelyAddChildrenToMap: noop }
}
let cellLayer = null
const renderCells = () => {
  cellLayer?.remove()
  cellLayer = null
  const cells = mapStore.world?.cells
  if (!map || !cells) return
  cellLayer = L.layerGroup(cells.map(({ n, lat, lon }) => L.marker([lat, lon], { icon: clusterIcon({ getChildCount: () => n }) })
    .on('click', () => map.setView([lat, lon], Math.min(map.getZoom() + 2, 18))))).addTo(map)
}
// Semis : un petit point par endroit où il y a des spots, sous les groupes, pour montrer la vraie densité
let dotLayer = null
let dotCanvas = null
const dotRadius = (zoom) => Math.min(5.5, Math.max(2.3, zoom * 0.65 - 1.5))
const dotHeat = (n) => (n >= 30 ? '#ff375f' : n >= 6 ? '#ff7a1a' : '#ffb01f')
// Leaflet renvoie le dernier point dessiné sous le doigt, on veut le plus proche
const nearestDot = (dots, at) => {
  const gap = ([lat, lon]) => map.latLngToContainerPoint([lat, lon]).distanceTo(at)
  return dots.reduce((best, d) => { const g = gap(d); return g < best.g ? { g, d } : best }, { g: Infinity }).d
}
const openDot = async ([lat, lon, n, what]) => {
  if (what?.id) return displayOverlay(what)
  const spot = (n === 1 || what) && await mapStore.spotAt(lat, lon)
  if (spot) displayOverlay(spot)
  else map?.setView([lat, lon], Math.min(map.getZoom() + 2, 18))
}
// Lumières de nuit : carte générale seulement, une liste ou un trajet garde ses pastilles
const isNight = () => mapStyle.value === 'night' && mapStore.type === 'location' && !trip.result
const TYPES_FROM = desktopQuery.matches ? 7 : 6 // l'icône des types connus, dès le premier zoom sur le pays
const PINS_FROM = 9 // puis l'épingle des autres spots
const GROUPS_FROM = 16 // tout près, le groupe sert à séparer les spots posés au même endroit
const styleNight = () => mapEl.value?.classList.toggle('is-night', isNight() && map.getZoom() < GROUPS_FROM)
let pinLayer = null
let nightDots = []
// Pastilles de nuit, espacées à l'écran : les spots qui n'ont pas la place restent des lumières
const renderNightPins = (dots) => {
  pinLayer?.remove()
  pinLayer = null
  const zoom = map.getZoom()
  if (!isNight() || zoom < TYPES_FROM || zoom >= GROUPS_FROM) return
  const iconOf = (d) => (typeof d[3] === 'string' ? d[3] : d[3]?.categoryIcon)
  const near = zoom >= 12 ? 14 : zoom >= 9 ? 26 : zoom >= 8 ? 32 : 40
  const kept = []
  const place = (d, gap) => {
    const at = map.project([d[0], d[1]], zoom)
    if (kept.every((k) => Math.max(Math.abs(k.at.x - at.x), Math.abs(k.at.y - at.y)) >= gap)) kept.push({ at, d })
  }
  dots.filter(iconOf).forEach((d) => place(d, near))
  if (zoom >= PINS_FROM) dots.filter((d) => !iconOf(d) && d[2] === 1).forEach((d) => place(d, zoom >= 12 ? 14 : 36))
  pinLayer = L.layerGroup(kept.map(({ d }) => L.marker([d[0], d[1]], { icon: buildIcon(d[3]?.id ? d[3] : { categoryIcon: d[3] }, 'map-pin--night') })
    .on('click', () => openDot(d)))).addTo(map)
}
// vue de loin, tout le pays est couvert : la base baisse pour que seules les zones denses brillent
const lightOf = (n, zoom) => Math.min(1, (!mapStore.world?.cells ? 0.95 : zoom < 7 ? 0.5 : zoom < 8 ? 0.65 : 0.85) + Math.log10(n) * 0.3)
const sizeOf = (n, zoom) => (isNight() ? dotRadius(zoom) * 2.2 * (1 + Math.min(0.5, Math.log10(n) * 0.25)) : dotRadius(zoom) + Math.min(1.2, Math.log10(n) * 0.6))
const renderDots = () => {
  dotLayer?.remove()
  dotLayer = null
  if (!map) return
  styleNight()
  nightDots = []
  renderNightPins(nightDots)
  if (isList()) return
  const night = isNight()
  if (dotCanvas && dotCanvas.night !== night) { dotCanvas.remove(); dotCanvas = null }
  if (!dotCanvas) dotCanvas = Object.assign(night ? new LightCanvas({ pane: 'dotPane', padding: 0.3 }) : L.canvas({ pane: 'dotPane', padding: 0.3, tolerance: 7 }), { night })
  const clip = mapStore.clipTo
  const spots = (mapStore.locations || []).filter((l) => !clip || !l.dateAdd || Date.parse(l.dateAdd) <= clip).map((l) => [Number(l.lat), Number(l.lon), 1, l]).filter((d) => Number.isFinite(d[0]) && Number.isFinite(d[1]))
  const dots = mapStore.world?.dots || spots
  nightDots = mapStore.world?.dots ? [...spots, ...dots] : spots
  renderNightPins(nightDots)
  dotLayer = L.layerGroup(dots.map(([lat, lon, n]) => L.circleMarker([lat, lon], {
    renderer: dotCanvas, color: '#14100a', weight: night ? 0 : 1, opacity: 0.7, fillColor: dotHeat(n), fillOpacity: 1,
    n, light: lightOf(n, map.getZoom()), radius: sizeOf(n, map.getZoom()),
  }).on('click', (e) => {
    if (drawMode.value || trip.picking) return // le tracé et le choix d'un trajet attendent le clic de la carte
    L.DomEvent.stopPropagation(e)
    openDot(nearestDot(dots, e.containerPoint))
  }))).addTo(map)
}
// Jeux de points déjà dessinés (carte globale, liste) : remis tels quels au retour, sans tout redessiner
let layerCache = []
let shown = null
const renderMarkers = (force = false) => {
  if (!map || !cluster) return
  const locations = mapStore.locations || []
  const clip = mapStore.clipTo
  if (!force && shown?.list === locations && shown.clip === clip) return
  clearSelection()
  if (force) layerCache = layerCache.filter((c) => c.list !== locations)
  else if (shown?.list.length && done.has(cluster)) layerCache = [shown, ...layerCache.filter((c) => c.list !== shown.list)].slice(0, 2)
  map.removeLayer(cluster)
  if (force || !done.has(cluster)) neutralize(cluster)
  const kept = !force && layerCache.find((c) => c.list === locations && c.clip === clip)
  if (kept) {
    shown = kept
    cluster = kept.cluster
    markersById = kept.markers
    map.addLayer(cluster)
    if (sheetSpot.value) selectMarker(sheetSpot.value)
    return
  }
  cluster = newCluster()
  map.addLayer(cluster)
  markersById = new Map()
  shown = { list: locations, clip, cluster, markers: markersById }
  const layers = []
  for (const item of locations) {
    if (clip && item.dateAdd && Date.parse(item.dateAdd) > clip) continue
    const lat = Number(item.lat)
    const lon = Number(item.lon)
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue // ignore les coordonnées invalides
    const marker = L.marker([lat, lon], { icon: buildIcon(item), title: item.name || '' })
    marker.on('click', () => displayOverlay(item))
    markersById.set(item.id, marker)
    layers.push(marker)
  }
  cluster.addLayers(layers)
  // Cadrage une fois par jeu de points : une liste (favoris ou partagée) sur ses spots ;
  // un point partagé seul à l'échelle du pays autour de lui (pas de gros zoom)
  const fitKey = `${mapStore.type}:${mapStore.typeId}`
  if (isList() && layers.length && fittedList !== fitKey) {
    fittedList = fitKey
    follow = false
    if (layers.length === 1) {
      map.setView(layers[0].getLatLng(), 6, { animate: false })
    } else {
      const bounds = L.latLngBounds(layers.map((m) => m.getLatLng()))
      // ordinateur : le panneau de droite couvre 420 px de carte, on n'y place pas de points
      const right = document.body.classList.contains('desk-panel') ? 492 : 48
      map.fitBounds(bounds, { paddingTopLeft: [48, 48], paddingBottomRight: [right, 48], maxZoom: 13, animate: false })
    }
  }
  if (position.pos && !target) onFix(position.pos)

  // ré-applique le highlight si une fiche est ouverte après un re-render (changement de filtres)
  if (sheetSpot.value) selectMarker(sheetSpot.value)
}

// --- Position live : au tap, ou automatiquement pendant une exploration ---
const position = usePositionStore()
const exploration = useExplorationStore()
const userPos = computed(() => position.pos)
const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)')
const STILL_M = 3
const JUMP_M = 200
const GAP_MS = 10000
const GLIDE_MAX_MS = 3000
let userDot = null
let userRing = null
let centerOnFix = false
let follow = false
let zooming = false
let target = null
let glide = null
let raf = 0, frameAt = 0, fixAt = 0, movedAt = 0

const here = () => glide.from.map((v, i) => v + (glide.to[i] - v) * glide.k)

// Pas de rendu pendant un zoom : Leaflet reprojetterait le point au nouveau zoom dans un SVG encore mis à l'échelle
const drawUser = (now) => {
  raf = 0
  if (!map || zooming || !glide) return
  glide.k = Math.min(1, glide.k + Math.max(0, now - frameAt) / glide.ms)
  frameAt = now
  const p = here()
  if (!userDot) {
    userRing = L.circle(p, { radius: 0, interactive: false, weight: 1, color: '#2a7fff', opacity: 0.4, fillColor: '#2a7fff', fillOpacity: 0.12 }).addTo(map)
    userDot = L.circleMarker(p, { pane: 'userPane', radius: 8, color: '#fff', weight: 3, fillColor: '#2a7fff', fillOpacity: 1 }).addTo(map)
  }
  userDot.setLatLng(p)
  userRing.setLatLng(p).setRadius(position.accuracy || 0)
  if (glide.k < 1) raf = requestAnimationFrame(drawUser)
}

const animateUser = () => {
  frameAt = performance.now()
  raf ||= requestAnimationFrame(drawUser)
}

const onFix = (p) => {
  const now = performance.now()
  const gap = now - fixAt
  fixAt = now
  const d = target ? map.distance(target, p) : Infinity
  if (d >= Math.max(STILL_M, (position.accuracy || 0) / 3)) {
    const jump = d > JUMP_M || gap > GAP_MS || reduceMotion.matches
    const ms = Math.min(Math.max(now - movedAt, 250), GLIDE_MAX_MS)
    glide = { from: jump ? p : here(), to: p, k: jump ? 1 : 0, ms }
    target = p
    movedAt = now
    if (centerOnFix) { map.setView(p, Math.max(map.getZoom(), 14)); centerOnFix = false }
    else if (follow && !zooming) map.panTo(p, jump ? { animate: false } : { animate: true, duration: ms / 1000, easeLinearity: 1 })
  }
  animateUser()
}

const clearUser = () => {
  cancelAnimationFrame(raf)
  userDot?.remove()
  userRing?.remove()
  raf = 0
  userDot = userRing = target = glide = null
}

const locate = () => {
  touched = true
  follow = true
  if (position.pos && map) map.setView(position.pos, Math.max(map.getZoom(), 15))
  else centerOnFix = true
  position.start()
}

const isActiveList = computed(() => mapStore.type === 'favorite' && exploration.active?.favoriteId === mapStore.typeId)
// exploration lancée ou terminée sur la liste affichée : les pins gagnent ou perdent leur distance
watch(isActiveList, () => renderMarkers(true))

const updateDistances = () => {
  if (!isActiveList.value) return
  for (const [id, marker] of markersById) {
    const el = marker.getElement()?.querySelector('.map-pin-dist')
    if (!el) continue
    const item = (mapStore.locations || []).find((l) => l.id === id)
    el.textContent = item ? position.labelTo(item) : ''
  }
}

watch(() => position.pos, (p) => {
  if (!p) return clearUser()
  if (!map) return
  onFix(p)
  updateDistances()
})

// Prochain point non visité de la liste active
const nextPoint = computed(() => {
  if (!position.pos || mapStore.type !== 'favorite') return null
  let best = null
  for (const item of mapStore.locations || []) {
    if (item.status && item.status !== 'unvisited') continue
    const d = position.distanceTo(item)
    if (d !== null && (!best || d < best.d)) best = { item, d }
  }
  return best
})

const goToNext = () => {
  if (!nextPoint.value || !map) return
  touched = true
  follow = false
  const { item } = nextPoint.value
  map.setView([Number(item.lat), Number(item.lon)], Math.max(map.getZoom(), 16))
  displayOverlay(item)
}

const toggleInvalid = () => {
  mapStore.showInvalid = !mapStore.showInvalid
  if (canLoad()) mapStore.getMapLocations(true)
}

const onStatusUpdated = (updated) => {
  const hide = mapStore.applyStatus(updated)
  const items = favoritesStore.locationsListItems
  if (items?.list?.some((l) => l.id === updated.id)) items.list = hide ? items.list.filter((l) => l.id !== updated.id) : items.list.map((l) => (l.id === updated.id ? { ...l, ...updated } : l))
  if (hide && mapStore.open) closeSheet()
  else opened.value = updated
}

// Carte globale : rien n'est chargé avant « Load spots » ; les listes (favoris) se chargent toujours
const canLoad = () => mapStore.type !== 'location' || mapStore.spotsRequested || !!trip.result

// --- Zone dessinée + frise des imports (carte globale uniquement) ---
const favoritesStore = useFavoritesStore()
const filterStore = useFilterStore()
const filterUIStore = useFilterUIStore()
const activeFilterCount = computed(() => Object.values(filterStore.selectedFilters || {}).reduce((n, v) => n + (Array.isArray(v) ? v.length : 0), 0))
// La recherche ouvre le panneau plein écran du composant Filters de la page
const openSearch = async () => {
  filterUIStore.setShowContent(true)
  await nextTick()
  document.querySelector('.content .filter__search input')?.focus()
}
const isGlobal = computed(() => mapStore.type === 'location')
const drawMode = ref(null)
const polyPoints = ref(0)
const showSlider = ref(false)
const showFilters = ref(false)
const showListPicker = ref(false)
const adding = ref(false)
let zoneDraw = null

const startDraw = (m) => {
  if (!zoneDraw) return
  if (drawMode.value === m) { zoneDraw.clear(); drawMode.value = null; return }
  drawMode.value = m
  polyPoints.value = 0
  zoneDraw.start(m)
}

const closePolygon = () => {
  if (zoneDraw?.close()) drawMode.value = null
}

const clearZone = () => {
  zoneDraw?.clear()
  drawMode.value = null
}

// --- Recherche le long d'un trajet ---
const mapBox = ref(null)
let tripLayers = []
let bandParts = []
const TRIP_CREDIT = 'Route <a href="https://project-osrm.org" target="_blank" rel="noopener">OSRM</a> · <a href="https://www.openstreetmap.org/fixthemap" target="_blank" rel="noopener">Fix the map</a>'

const openTrip = async () => {
  if (trip.picking) { trip.picking = null; return } // retour au formulaire
  if (drawMode.value) clearZone()
  if (route.path !== '/locations') await router.push('/locations')
  trip.open()
}

// Bande de la distance choisie : un trait dont l'épaisseur suit le zoom. Découpée en tranches de latitude,
// car un même nombre de mètres fait plus de pixels au nord ; l'opacité est sur le calque, les raccords ne se voient pas
const styleBand = () => {
  if (!map || !trip.result) return
  for (const { layer, lat } of bandParts) {
    const px = (40075016.686 * Math.cos((lat * Math.PI) / 180)) / (256 * 2 ** map.getZoom())
    const weight = (2 * trip.result.radiusKm * 1000) / px
    // très zoomé : l'écran entier est dans la bande, inutile de dessiner un trait géant
    layer.setStyle({ weight: Math.max(1, weight), opacity: weight > 6000 ? 0 : 1 })
  }
}

const drawTrip = () => {
  if (!map) return
  tripLayers.forEach((l) => map.removeLayer(l))
  tripLayers = []
  bandParts = []
  map.attributionControl.removeAttribution(TRIP_CREDIT)
  if (!trip.result || !isGlobal.value) return

  const pts = trip.result.points
  const line = { pane: 'tripPane', interactive: false, lineCap: 'round', lineJoin: 'round' }
  let part = [pts[0]]
  for (let i = 1; i < pts.length; i++) {
    part.push(pts[i])
    if (i === pts.length - 1 || Math.abs(pts[i][0] - part[0][0]) > 0.5) {
      const layer = L.polyline(part, { ...line, pane: 'tripBandPane', color: '#0a84ff', noClip: true })
      bandParts.push({ layer, lat: (pts[i][0] + part[0][0]) / 2 })
      part = [pts[i]]
    }
  }
  const end = (p, letter) => L.marker(p, { pane: 'tripEndPane', interactive: false, keyboard: false, icon: L.divIcon({ html: letter, className: 'trip-end', iconSize: [24, 24] }) })
  tripLayers = [
    ...bandParts.map((b) => b.layer),
    L.polyline(pts, { ...line, color: '#000', opacity: 0.55, weight: 9 }),
    L.polyline(pts, { ...line, color: '#0a84ff', weight: 5 }),
    end(pts[0], 'A'),
    end(pts.at(-1), 'B'),
  ]
  tripLayers.forEach((l) => l.addTo(map))
  styleBand()
  map.attributionControl.addAttribution(TRIP_CREDIT)
}

// Trajet cadré dans la partie visible : à droite du panneau (ordinateur), entre la recherche et la carte du bas (mobile)
const fitTrip = async () => {
  await nextTick()
  if (!map || !trip.result || !isGlobal.value) return
  touched = true
  follow = false
  const dLat = (trip.result.radiusKm * 1000) / 111320
  const b = L.latLngBounds(trip.result.points)
  const dLon = dLat / Math.cos((b.getCenter().lat * Math.PI) / 180)
  const bounds = L.latLngBounds([b.getSouth() - dLat, b.getWest() - dLon], [b.getNorth() + dLat, b.getEast() + dLon])
  const box = mapEl.value.getBoundingClientRect()
  const bar = mapBox.value?.querySelector('.map-topbar')?.getBoundingClientRect()
  const card = mapBox.value?.querySelector('.trip-card')?.offsetHeight || 0
  const pad = desktopQuery.matches ? [[440, 24], [80, 24]] : [[24, (bar ? bar.bottom - box.top : 56) + 16], [68, card + 24]]
  map.fitBounds(bounds, { paddingTopLeft: pad[0], paddingBottomRight: pad[1], maxZoom: 14, animate: false })
}
const setTripHeight = (h) => mapBox.value?.style.setProperty('--trip-h', `${h}px`)

watch(() => [trip.result?.points, trip.result?.radiusKm, mapStore.type], drawTrip)
watch(() => trip.searchId, () => {
  zoneDraw?.clear(false)
  drawMode.value = null
  showSlider.value = false
  showListPicker.value = false
  fitTrip()
})
watch(() => trip.listOpen, () => { if (!desktopQuery.matches) fitTrip() })
watch(() => trip.result, (r) => { if (!r) showListPicker.value = false })

// Fiche ouverte depuis la liste du trajet : à la fermeture, le focus revient sur la même ligne
let returnFocus = null
const openFromTrip = (item) => {
  returnFocus = document.activeElement
  displayOverlay(item)
}

const openListPicker = async () => {
  showListPicker.value = true
  if (!favoritesStore.locationsList?.length) await favoritesStore.getList()
}

const addZoneToList = async (fav) => {
  if (adding.value) return
  adding.value = true
  try {
    const ids = (mapStore.locations || []).map((l) => l.id)
    const res = await request('POST', `${import.meta.env.VITE_FAVORITES_ENDPOINT}/${fav.id}/locations`, { ids })
    toast.success(`${res.added.toLocaleString('en-US')} spot${res.added === 1 ? '' : 's'} added to “${fav.name}”`, { position: toast.POSITION.TOP_CENTER, autoClose: 1500, theme: 'dark' })
    showListPicker.value = false
  } finally {
    adding.value = false
  }
}

// Vue de départ : position ou pays de la personne (filterStore.defaultView, résolu en async après l'ouverture),
// appliquée tant que la carte n'a pas été touchée ; France par défaut
let touched = false
const markTouched = () => { touched = true }
const applyDefaultView = () => {
  const view = filterStore.defaultView
  // carte globale seulement : une liste (favoris ou partagée) se cadre sur ses propres points
  if (!map || !view || touched || mapStore.type !== 'location') return
  if (view.bounds) map.fitBounds(view.bounds, { padding: [24, 24], animate: false })
  else map.setView(view.center, view.zoom)
}
watch(() => filterStore.defaultView, applyDefaultView)

// Ville choisie dans la recherche : cadrée sur son emprise, sinon centrée à l'échelle d'une ville
const applyFocus = () => {
  const f = mapStore.focus
  if (!map || !f) return
  touched = true
  follow = false
  if (f.bounds) map.fitBounds(f.bounds, { padding: [24, 24], maxZoom: 14 })
  else map.setView(f.center, 13)
  mapStore.focus = null
}
watch(() => mapStore.focus, applyFocus)

// Fond de carte : plan OSM assombri en CSS (.map-tiles-dark) ou photo satellite Esri, tous deux sans clé
const satellite = ref(localStorage.getItem('mapSatellite') === '1')
let baseLayer = null
const setBaseLayer = () => {
  if (!map) return
  if (baseLayer) map.removeLayer(baseLayer)
  baseLayer = satellite.value
    ? satelliteLayers()
    : L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
        maxZoom: 19,
        className: 'map-tiles-dark',
      })
  baseLayer.addTo(map)
}
const toggleSatellite = () => {
  satellite.value = !satellite.value
  localStorage.setItem('mapSatellite', satellite.value ? '1' : '0')
  setBaseLayer()
}


let viewTimer = 0
const shareView = () => {
  if (!map) return
  const b = map.getBounds()
  mapStore.setView([b.getSouth(), b.getWest(), b.getNorth(), b.getEast()], map.getZoom())
}

const initMap = () => {
  if (map || !mapEl.value) return
  map = L.map(mapEl.value, { center, zoom })
  touched = false
  // vue gardée pour la session (iOS peut recharger la PWA en arrière-plan) : on la reprend telle quelle.
  // Ordinateur : toujours le pays entier à l'arrivée
  const kept = !desktopQuery.matches && keepGet('mapView')
  if (kept && mapStore.type === 'location') { map.setView(kept.center, kept.zoom, { animate: false }); touched = true }
  map.on('moveend', () => {
    if (!map) return
    const view = { center: map.getCenter(), zoom: map.getZoom() }
    views.set(viewKey(), view)
    if (mapStore.type === 'location') keepSet('mapView', view)
    clearTimeout(viewTimer)
    viewTimer = setTimeout(shareView, 150)
  })
  resizeObs = new ResizeObserver(() => map?.invalidateSize())
  resizeObs.observe(mapEl.value)
  mapEl.value.addEventListener('pointerdown', markTouched)
  mapEl.value.addEventListener('wheel', markTouched, { passive: true })
  applyDefaultView()
  const dotPane = map.createPane('dotPane').style
  dotPane.zIndex = 340
  map.on('zoomend', () => { styleNight(); renderNightPins(nightDots); dotLayer?.eachLayer((d) => { d.options.light = lightOf(d.options.n, map.getZoom()); d.setRadius(sizeOf(d.options.n, map.getZoom())) }) })
  map.createPane('userPane').style.zIndex = 650
  const band = map.createPane('tripBandPane').style
  band.zIndex = 350
  band.opacity = 0.2
  map.createPane('tripPane').style.zIndex = 360
  const ends = map.createPane('tripEndPane').style
  ends.zIndex = 640
  ends.pointerEvents = 'none'
  map.on('zoomend', styleBand)
  map.on('zoomstart', () => { zooming = true })
  map.on('zoomend', () => { zooming = false; animateUser() })
  map.on('dragstart', () => { follow = false })
  map.on('click', (e) => {
    if (!trip.picking) return spotId.value && closeSheet()
    const { lat, lng } = e.latlng.wrap()
    trip.setPicked(lat, lng, 'Point on map')
  })
  zoneDraw = createZoneDraw(map, (zone) => {
    drawMode.value = null
    mapStore.setZone(zone)
  }, (n) => { polyPoints.value = n })
  setBaseLayer()
  cluster = newCluster()
  map.addLayer(cluster)
  drawTrip()
  // recalcule la taille après l'animation d'ouverture du conteneur
  setTimeout(() => {
    if (!map) return
    map.invalidateSize()
    applyDefaultView() // recadre avec la vraie taille
    applyFocus() // ville choisie pendant que la carte était fermée
  }, 250)
  renderMarkers()
  renderCells()
  renderDots()
  shareView()
}

// Carte masquée (liste, autre onglet) : Leaflet, ses tuiles et ses points restent en place pour le retour ;
// seuls les outils (zone, dates) et la position live s'arrêtent, comme avant à la fermeture
const resetTools = () => {
  clearSelection()
  if (!exploration.active) position.stop()
  follow = false
  zoneDraw?.clear(false)
  drawMode.value = null
  showSlider.value = false
  showListPicker.value = false
  mapStore.zone = null
  mapStore.dateFrom = mapStore.dateTo = mapStore.clipTo = mapStore.highlightFrom = null
}

const destroyMap = () => {
  resetTools()
  clearUser()
  zooming = false
  resizeObs?.disconnect()
  if (map) {
    map.remove()
    map = null
  }
  if (cluster) neutralize(cluster)
  cluster = null
  cellLayer = dotLayer = dotCanvas = loneMarker = null
  shown = null
  layerCache = []
  markersById = new Map()
}

// Changement de page : l'onglet Carte (/locations) s'ouvre toujours sur la carte, le reste sur la liste ;
// le panneau de recherche se referme (sinon il masquait la pilule Liste au retour)
// Ordinateur (panneau à droite) : la carte reste ouverte sur toutes les pages, sans rechargement
// Liens partagés : un point (/location/:id) ouvre toujours la carte ; une liste (/favorites/:id) aussi pour un visiteur non connecté
const isSharedRoute = () => route.path.startsWith('/location/') || (!authStore.token && route.path.startsWith('/favorites/'))
// Retour sur Locations : carte ou liste, comme on l'avait laissée
const syncOpen = () => {
  const kept = route.path === '/locations' ? restoredEntry()?.map : undefined
  mapStore.open = kept ?? (route.path === '/locations' || isDeskPanel(route.path, !!authStore.token) || isSharedRoute())
}
watch(() => route.path, () => {
  syncOpen()
  filterUIStore.setShowContent(false)
  if (trip.formOpen) trip.close()
}, { immediate: true })
desktopQuery.addEventListener?.('change', syncOpen)

// Autre jeu de points (carte globale <-> une liste) : on vide puis on recharge si la carte est ouverte
watch(() => [mapStore.type, mapStore.typeId], () => {
  mapStore.world = null
  mapStore.locations = []
  mapStore.loaded = { type: null, typeId: null, filters: null }
  const view = views.get(viewKey())
  if (map && view) {
    map.setView(view.center, view.zoom, { animate: false })
    fittedList = viewKey()
    touched = true
  }
  if (mapStore.open && map && canLoad()) mapStore.getMapLocations()
})

watch(() => mapStore.open, (open) => document.body.classList.toggle('map-mode', open), { immediate: true });

const mapMounted = ref(false)
watch(() => mapStore.open, async (open) => {
  if (open) {
    mapMounted.value = true
    await nextTick()
    initMap()
    if (canLoad()) mapStore.getMapLocations()
  } else {
    resetTools()
  }
}, { immediate: true });

watch(() => [mapStore.locations, mapStore.clipTo], () => renderMarkers());
watch(() => mapStore.world, renderCells);
watch(() => [mapStore.world, mapStore.locations, mapStore.clipTo, mapStyle.value, trip.result], renderDots);

watch(() => locationStore.selectedFilters, async () => {
  if (mapStore.open && canLoad()) mapStore.getMapLocations();
}, { deep: true });

const displayOverlay = (item) => {
  // choix d'un point du trajet : un spot touché devient ce point
  if (trip.picking) return trip.setPicked(Number(item.lat), Number(item.lon), item.name || 'Unnamed spot')
  // point partagé (/location/:id) : la page a déjà sa fiche, on la rouvre au lieu d'en empiler une seconde
  if (route.path.startsWith('/location/')) { mapStore.sharedCardOpen = true; return }
  openSpot(toRaw(item))
}

const emit = defineEmits(['close']);

const closeSheet = () => {
  closeSpot()
  if (returnFocus?.isConnected) returnFocus.focus({ preventScroll: true })
  returnFocus = null
}

watch(spotId, async (id) => {
  if (!id || sheetSpot.value) return
  try {
    const data = await request('GET', `${import.meta.env.VITE_LOCATIONS_ENDPOINT}/${id}`)
    if (data?.id) fetchedSpot.value = data
  } catch {}
}, { immediate: true })
// Fiche à mi-hauteur : le point reste visible au-dessus d'elle
watch(sheetSpot, async (spot) => {
  if (!spot || !mapStore.open) return clearSelection()
  selectMarker(spot)
  const lat = Number(spot.lat)
  const lon = Number(spot.lon)
  await nextTick()
  const peek = parseInt(document.querySelector('.location-card-display.ld')?.style.getPropertyValue('--peek')) || window.innerHeight * 0.5
  if (map && sheetDetent.value === 'medium' && Number.isFinite(lat) && Number.isFinite(lon)) {
    map.panInside([lat, lon], { paddingTopLeft: [40, 120], paddingBottomRight: [40, Math.round(peek) + 40] })
  }
})

// Suppression depuis le menu ⋮ de la fiche : on retire le pin
const onDeleted = (id) => {
  mapStore.locations = mapStore.locations.filter((loc) => loc.id !== id)
  mapStore.syncCache(id, null)
  closeSheet()
}

onBeforeUnmount(destroyMap)
</script>

<template>
      <div ref="mapBox" :class="['map-container', { 'full-height': !isAuthenticated, 'has-trip': isGlobal && trip.result, 'is-picking': trip.picking, 'is-hidden': !mapStore.open }]" id="map" v-if="mapMounted">
        <div class="map-leaflet" ref="mapEl"></div>

        <!-- Colonne de contrôles translucide (haut droite) -->
        <div v-if="authStore.token" class="map-ctrls">
          <button class="map-ctrl-btn" :class="{ active: userPos }" @click="locate" title="My position" aria-label="My position">
            <font-awesome-icon :icon="['fas', 'location-arrow']" />
          </button>
          <button v-if="isGlobal" class="map-ctrl-btn map-ctrl-btn--route" :class="{ active: trip.result || trip.formOpen }" @click="openTrip" title="Search along a route" aria-label="Search along a route">
            <font-awesome-icon :icon="['fas', 'route']" />
          </button>
          <!-- Outils de zone et frise des dates : sur ordinateur seulement -->
          <template v-if="isGlobal">
            <button class="map-ctrl-btn map-ctrl-btn--desk" :class="{ active: drawMode === 'circle' }" @click="startDraw('circle')" :disabled="!!(trip.result || trip.picking)" :title="trip.result ? 'Clear the route first' : 'Circle zone'" aria-label="Draw a circle zone">
              <font-awesome-icon :icon="['fas', 'circle-dot']" />
            </button>
            <button class="map-ctrl-btn map-ctrl-btn--desk" :class="{ active: drawMode === 'polygon' }" @click="startDraw('polygon')" :disabled="!!(trip.result || trip.picking)" :title="trip.result ? 'Clear the route first' : 'Polygon zone'" aria-label="Draw a polygon zone">
              <font-awesome-icon :icon="['fas', 'draw-polygon']" />
            </button>
            <button class="map-ctrl-btn map-ctrl-btn--desk" :class="{ active: showSlider || mapStore.dateFrom || mapStore.dateTo }" @click="showSlider = !showSlider" title="Import date" aria-label="Import date">
              <font-awesome-icon :icon="['fas', 'calendar-days']" />
            </button>
          </template>
          <button class="map-ctrl-btn" :class="{ active: satellite }" @click="toggleSatellite" :title="satellite ? 'Map view' : 'Satellite view'" :aria-label="satellite ? 'Map view' : 'Satellite view'" :aria-pressed="satellite">
            <font-awesome-icon :icon="['fas', 'satellite']" />
          </button>
          <button class="map-ctrl-btn" :class="{ active: mapStore.showInvalid }" @click="toggleInvalid" title="Show invalid points" aria-label="Show invalid points">
            <font-awesome-icon :icon="['fas', 'ban']" />
          </button>
        </div>

        <!-- Barre du haut (mobile) : recherche, qui ouvre aussi les filtres -->
        <div v-if="isGlobal" class="map-topbar d-none">
          <button class="map-topbar__search" @click="openSearch">
            <font-awesome-icon :icon="['fas', 'magnifying-glass']" />
            <span>{{ filterStore.query || 'City, spot or filters' }}</span>
            <small v-if="mapStore.locations?.length && !mapStore.world?.cells">{{ mapStore.locations.length.toLocaleString('en-US') }}</small>
            <b v-if="activeFilterCount" :key="activeFilterCount" class="map-topbar__count" :aria-label="`${activeFilterCount} filters on`">{{ activeFilterCount }}</b>
          </button>
        </div>

        <div class="map-filters" v-if="isGlobal && showFilters">
          <span class="map-card__grabber d-none"></span>
          <div class="map-filters__head">
            <span>Filters</span>
            <button @click="showFilters = false" aria-label="Close"><font-awesome-icon :icon="['fa', 'xmark']" /></button>
          </div>
          <Filters idPrefix="map-" :hideSearch="true" />
        </div>

        <div class="map-zone-bar" v-if="isGlobal && (drawMode || mapStore.zone)">
          <template v-if="drawMode === 'circle'"><span>Tap the centre, then the edge</span></template>
          <template v-else-if="drawMode === 'polygon'">
            <span>Tap the corners</span>
            <button class="zb-btn" :disabled="polyPoints < 3" @click="closePolygon">Done</button>
          </template>
          <template v-else>
            <span :key="mapStore.locations?.length" class="zb-count">{{ mapStore.locations?.length || 0 }} pts</span>
            <button class="zb-btn zb-btn--main" @click="openListPicker" :disabled="!mapStore.locations?.length">
              <font-awesome-icon :icon="['fas', 'folder-plus']" /> Add to a list
            </button>
          </template>
          <button class="zb-btn" @click="clearZone">Clear</button>
        </div>

        <div class="map-list-picker" v-if="showListPicker">
          <div class="map-list-picker__head">
            <span>Add {{ mapStore.locations?.length.toLocaleString('en-US') }} spots to…</span>
            <button @click="showListPicker = false" aria-label="Close"><font-awesome-icon :icon="['fa', 'xmark']" /></button>
          </div>
          <button v-for="fav in favoritesStore.locationsList" :key="fav.id" class="map-list-picker__item" :disabled="adding" @click="addZoneToList(fav)">
            {{ fav.name }} <small v-if="fav.count !== undefined">{{ fav.count }}</small>
          </button>
          <p v-if="!favoritesStore.locationsList?.length" class="map-list-picker__empty">No list yet. Create one in Lists first.</p>
        </div>

        <RouteSearch v-if="isGlobal && authStore.token" @select="openFromTrip" @add="openListPicker" @height="setTripHeight" />

        <DateSlider v-if="isGlobal && showSlider" class="map-date-slider" />

        <button class="map-next" v-if="nextPoint" @click="goToNext" title="Closest unvisited spot">
          <font-awesome-icon class="map-next__icon" :icon="['fas', 'location-arrow']" />
          <span class="map-next__name">{{ nextPoint.item.name || 'Unnamed' }}</span>
          <span class="map-next__dist">{{ formatDistance(nextPoint.d) }}</span>
        </button>

        <!-- Premier passage : on ne charge les points qu'à la demande (évite de bloquer l'ouverture de l'app) -->
        <transition name="map-veil">
        <div v-if="(isGlobal && !mapStore.spotsRequested && !trip.result && !trip.picking) || (mapStore.type === 'shared' && !mapStore.sharedLoaded)" class="map-veil">
          <button class="map-load" @click="isGlobal ? mapStore.requestSpots() : (mapStore.sharedLoaded = true)">
            <font-awesome-icon :icon="['fas', 'map-location-dot']" />
            Load map
          </button>
        </div>
        </transition>

        <transition name="map-loader">
          <div class="map-loading" v-if="mapStore.loading" role="status">
            <span class="ios-spinner" aria-hidden="true"></span>
            Loading spots
          </div>
        </transition>

      </div>

      <LocationCardDisplay
        v-if="sheetSpot"
        :key="sheetSpot.id"
        :location="sheetSpot"
        :detent="sheetDetent"
        @close="closeSheet"
        @deleted="onDeleted"
        @status-updated="onStatusUpdated"
      />
</template>

<style lang="scss">
@use '../assets/styles/components/map.scss' as *;
</style>
