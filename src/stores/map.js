import { toRaw, markRaw } from 'vue';
import { defineStore } from 'pinia';
import { toast } from 'vue3-toastify';

import { request } from '@/services/api';
import { useLocationStore } from './location';
import { useAuthStore } from './auth';
import { useTripStore } from './trip';
import { isDemo } from '@/demo/session';
import { keepGet, keepSet, bigGet, bigSet } from '@/utilities/sessionKeep';

let wanted = null;
let view = null; // cadre affiché par la carte : { bbox, zoom }
let waiting = null; // filtres demandés avant que la carte ait un cadre

// Carte générale : les cadres déjà chargés restent en mémoire et se complètent à l'écran (le plus adapté au zoom
// d'abord, les autres autour). Au dézoom ou en glissant, rien ne disparaît pendant que le serveur répond.
// Cadre : { key, bbox, zoom, at, whole, cells, points, list } ; whole = tous ses spots, valable à tous les zooms
const MAX_FRAMES = 12;
const FRESH_MS = 3 * 60 * 1000; // plus vieux : toujours affiché, mais relu
const MAX_RETRY = 3;
let frames = [];
let active = null; // clé (compte + filtres) des cadres affichés
let pending = []; // cadres demandés, pas encore reçus
let run = 0; // change avec les filtres : une réponse d'avant est ignorée
let failures = 0;
let retryTimer = 0;
let aroundTimer = 0;

const inside = (a, b) => a[0] >= b[0] && a[1] >= b[1] && a[2] <= b[2] && a[3] <= b[3];
const holds = (b, lat, lon) => lat >= b[0] && lon >= b[1] && lat <= b[2] && lon <= b[3];
const grow = ([s, w, n, e], k) => [s - (n - s) * k, w - (e - w) * k, n + (n - s) * k, e + (e - w) * k];

const restart = (key) => {
  active = key;
  run++;
  pending = [];
  failures = 0;
  clearTimeout(retryTimer);
  clearTimeout(aroundTimer);
};

const makeFrame = (key, bbox, zoom, data) => {
  const list = data.list || [];
  const points = [];
  const left = new Set(list);
  if (data.dots) {
    // un spot isolé arrive deux fois (petit point + spot complet) : un seul est gardé, le complet
    const digits = zoom < 8 ? 4 : 5; // arrondi du serveur
    const at = (lat, lon) => `${Number(lat).toFixed(digits)}:${Number(lon).toFixed(digits)}`;
    const full = new Map(list.map((l) => [at(l.lat, l.lon), l]));
    for (const [lat, lon, n, icon] of data.dots) {
      const item = n === 1 ? full.get(at(lat, lon)) : null;
      if (item) left.delete(item);
      points.push([lat, lon, n, item || icon]);
    }
  }
  for (const l of left) points.push([Number(l.lat), Number(l.lon), 1, l]);
  return { key, bbox, zoom, at: Date.now(), whole: !data.cells, cells: data.cells || [], points: points.filter((p) => Number.isFinite(p[0]) && Number.isFinite(p[1])), list };
};

// Cadre plus fin que l'écran = trop de points serrés : un cadre plus large passe avant lui dès deux zooms d'écart
const cost = (f, zoom) => (f.whole ? -1 : f.zoom > zoom ? (f.zoom - zoom) * 2 : zoom - f.zoom);

const compose = (key, { bbox, zoom }) => {
  const used = [];
  for (const f of frames.filter((f) => f.key === key).sort((a, b) => cost(a, zoom) - cost(b, zoom))) {
    if (!used.some((u) => inside(f.bbox, u.bbox))) used.push(f);
  }
  // premier cadre qui couvre l'écran : les suivants ne servent qu'autour, en petits points et groupes
  const last = Math.max(0, used.findIndex((f) => inside(bbox, f.bbox)));
  const points = [], cells = [], list = [];
  const seen = new Set();
  used.forEach((f, i) => {
    const free = (lat, lon) => { for (let j = 0; j < i; j++) if (holds(used[j].bbox, lat, lon)) return false; return true; };
    for (const p of f.points) if (!seen.has(p[3]?.id) && free(p[0], p[1])) points.push(p);
    for (const c of f.cells) if (free(c.lat, c.lon)) cells.push(c);
    if (last && i <= last) for (const l of f.list) if (!seen.has(l.id) && free(Number(l.lat), Number(l.lon))) list.push(l);
    for (const l of f.list) seen.add(l.id);
  });
  // un seul cadre suffit : sa liste telle quelle, la carte voit que rien n'a changé et ne redessine pas ses pastilles
  return { used, main: used[last], points, cells, list: last ? list : used[0].list };
};

export const useMapStore = defineStore('Map', {
  state: () => ({
    open: false,
    type: 'location', // carte globale par défaut (panneau ordinateur : la carte est visible sur toutes les pages)
    typeId: null,
    locations: [],
    loading: false,
    showInvalid: false,
    zone: null,
    dateFrom: null,
    dateTo: null,
    clipTo: null,
    highlightFrom: null,
    loaded: { type: null, typeId: null, filters: null },
    // Carte globale : les points ne se chargent qu'après « Load spots » (une fois par ouverture de l'app),
    // puis restent en mémoire tant que les filtres ne changent pas (navigation entre menus = pas de rechargement)
    spotsRequested: isDemo() || !!keepGet('spotsRequested'), // démo : tout de suite ; sinon une fois par session
    resumed: !!keepGet('spotsRequested'), // page rechargée en cours de session (iOS) : copie locale des points autorisée
    globalCache: { key: null, list: null },
    needsCountry: false,
    world: null, // aucun pays coché : { used, grouped, count, cells, points } composé des cadres chargés (grouped faux = vrais points seulement)
    // Lien partagé (un point ou une liste) : points fournis par la page, carte floutée jusqu'à « Load map »
    sharedLoaded: false,
    sharedCardOpen: true, // fiche du point partagé (page /location/:id), rouverte par un tap sur le point
    focus: null, // ville choisie dans la recherche : { center, bounds }, la carte s'y cadre
  }),
  actions: {
    setType(type, typeId = null) {
      this.type = type;
      this.typeId = typeId;
    },
    setView(bbox, zoom) {
      view = { bbox, zoom };
      if (waiting) this.loadWorld(waiting);
      else if (active && this.type === 'location' && this.loaded.filters) this.loadWorld();
    },
    setZone(zone) {
      this.zone = zone;
      this.getMapLocations();
    },
    setDateRange(from, to, highlightFrom = null) {
      this.dateFrom = from ? new Date(from).toISOString() : null;
      this.dateTo = to ? new Date(to).toISOString() : null;
      this.highlightFrom = highlightFrom;
      this.getMapLocations();
    },
    async getMapLocations(force = false) {
      const location = useLocationStore();
      const filters = toRaw(location.selectedFilters)
      const filtersSnapshot = { ...JSON.parse(JSON.stringify(filters)), showInvalid: this.showInvalid, zone: this.zone, dateFrom: this.dateFrom, dateTo: this.dateTo }
      // Cache seulement s'il y a réellement des points en mémoire (la liste est vidée à chaque changement de page)
      const isSamePage = !force && this.locations?.length > 0 && this.type === this.loaded.type && this.typeId === this.loaded.typeId;

      this.loading = true;
      try {
        if (this.type === 'shared') return this.locations;

        if(this.type === 'favorite') {
          if(isSamePage) return this.locations;
          const id = this.typeId;
          const list = await this.loadFavorite(id);
          // échec, ou autre liste ouverte entre-temps : les points affichés restent
          if (!list || this.type !== 'favorite' || this.typeId !== id) return this.locations;
          this.locations = list;
        }

        // la frise des dates rejoue les points un par un : elle a besoin du pays entier
        const framed = Array.isArray(filtersSnapshot.countries) && (!filtersSnapshot.countries.length || !(this.dateFrom || this.dateTo || isDemo()));
        if (this.type === 'location' && !useTripStore().result && !this.zone && framed) return await this.loadWorld(filtersSnapshot, force);
        if (this.world) { this.world = null; this.locations = []; }
        wanted = null;
        restart(null);

        // trajet affiché : ses spots, relus seulement si les filtres ont changé (le cache du pays n'est pas touché)
        const trip = useTripStore();
        if (this.type === 'location' && trip.result) {
          if (trip.loading) return this.locations;
          if (!force && trip.result.key === JSON.stringify(trip.filters())) this.locations = trip.list;
          else {
            try { await trip.refresh(); } catch (e) {
              if (this.type !== 'location') return this.locations; // une liste a été ouverte entre-temps
              this.locations = trip.list;
              toast.error(trip.errorMessage(e), { position: toast.POSITION.TOP_CENTER, autoClose: 2500, theme: 'dark' });
            }
          }
          return this.locations;
        }

        if(this.type === 'location') {
          // jamais toute la base : sans pays (et sans zone), on attend que le pays par défaut soit connu
          if (!filtersSnapshot.countries?.length && !this.zone) { this.needsCountry = true; return this.locations; }
          this.needsCountry = false;
          // le compte fait partie de la clé : jamais les points d'un autre compte. Compte inconnu : pas de copie sur l'appareil
          const account = useAuthStore().userProfile?.id;
          const key = JSON.stringify({ account, ...filtersSnapshot });
          // après un rechargement par iOS : les points de la session sont relus depuis l'appareil, sans réseau
          if (!force && !this.globalCache.list && this.resumed && account && !isDemo()) {
            const kept = await bigGet('spots');
            if (kept?.key === key && Array.isArray(kept.list)) this.globalCache = { key, list: markRaw(kept.list) };
          }
          if (!force && this.globalCache.key === key && this.globalCache.list) {
            this.locations = this.globalCache.list;
          } else {
            wanted = key;
            const list = await this.loadLocation(filtersSnapshot);
            // un échec n'est jamais gardé en mémoire : la carte resterait vide jusqu'au prochain changement de filtre
            if (!list || wanted !== key) return this.locations;
            // markRaw : 10 000 points sans proxies réactifs, beaucoup plus léger
            this.globalCache = { key, list: markRaw(list) };
            // un trajet a pu s'afficher pendant le chargement : ses spots restent à l'écran
            if (!trip.result && this.type === 'location') this.locations = this.globalCache.list;
            if (account && !isDemo()) bigSet('spots', { key, list: toRaw(list) });
          }
        }

        this.loaded = { type: this.type, typeId: this.typeId, filters: filtersSnapshot };
      } finally {
        this.loading = false;
      }
    },
    // Seul le cadre affiché est demandé (avec une marge), un pays ou la base entière ne passent jamais
    async loadWorld(filters = this.loaded.filters, force = false) {
      waiting = view ? null : filters;
      if (!view) return;
      const key = JSON.stringify({ account: useAuthStore().userProfile?.id, ...filters });
      if (force) frames = [];
      if (force || key !== active) restart(key);
      wanted = null;
      this.needsCountry = false;
      this.loaded = { type: this.type, typeId: this.typeId, filters };
      this.showWorld();
      const { bbox, zoom } = view;
      const fits = (f) => (f.whole || f.zoom === zoom) && inside(bbox, f.bbox);
      if (frames.some((f) => f.key === key && Date.now() - f.at < FRESH_MS && fits(f))) return this.loadAround();
      if (!pending.some(fits)) await this.loadFrame(grow(bbox, 0.35), zoom) // un peu plus que la marge du canvas;
    },
    async loadFrame(bbox, zoom, quiet = failures > 0) {
      const key = active, mine = run, job = { bbox, zoom };
      pending.push(job);
      let data = null, status = 0;
      try { data = await request('POST', `${import.meta.env.VITE_LOCATIONS_ENDPOINT}/world`, { ...this.loaded.filters, bbox, zoom }, { quiet }); } catch (error) { status = error?.status || 0; console.error('Error fetching world:', error); }
      if (mine !== run) return;
      pending = pending.filter((j) => j !== job);
      if (!data) {
        // réseau faible ou serveur occupé : on redemande, sinon la zone resterait vide jusqu'au prochain geste
        if ((status && status < 500) || failures >= MAX_RETRY) return;
        failures++;
        clearTimeout(retryTimer);
        retryTimer = setTimeout(() => { if (mine === run && this.type === 'location') this.loadWorld(); }, failures * 2000);
        return;
      }
      failures = 0;
      frames = [makeFrame(key, bbox, zoom, data), ...frames.filter((f) => f.key !== key || f.zoom !== zoom || !inside(f.bbox, bbox))].slice(0, MAX_FRAMES);
      if (this.type !== 'location' || useTripStore().result) return;
      this.showWorld();
      this.loadAround();
    },
    // Vue plus large, demandée au calme : elle est déjà là quand on dézoome ou qu'on glisse loin
    loadAround() {
      clearTimeout(aroundTimer);
      const mine = run;
      aroundTimer = setTimeout(() => {
        if (mine !== run || !view || pending.length || this.type !== 'location' || navigator.connection?.saveData) return;
        const { bbox, zoom } = view;
        if (zoom < 4) return;
        const wide = grow(bbox, 1);
        if (frames.some((f) => f.key === active && (f.whole || f.zoom < zoom) && inside(wide, f.bbox))) return;
        const z = Math.max(2, zoom - 3);
        this.loadFrame(grow(bbox, (2 ** (zoom - z) * 1.4 - 1) / 2), z, true);
      }, 400);
    },
    showWorld(force = false) {
      if (!view || !frames.some((f) => f.key === active)) return;
      const { used, main, points, cells, list } = compose(active, view);
      if (!force && this.world?.used.length === used.length && this.world.used.every((f, i) => f === used[i])) return;
      this.world = markRaw({ used, main, grouped: !main.whole, count: main.list.length, cells, points });
      this.locations = markRaw(list);
    },
    // Petit point touché : le serveur n'envoie que sa position, on lui demande le spot au même endroit, avec les mêmes filtres
    async spotAt(lat, lon) {
      const d = 0.0002;
      try {
        const data = await request('POST', `${import.meta.env.VITE_LOCATIONS_ENDPOINT}/world`, { ...this.loaded.filters, bbox: [lat - d, lon - d, lat + d, lon + d], zoom: 18 });
        const gap = (l) => Math.hypot(Number(l.lat) - lat, Number(l.lon) - lon);
        return [...(data?.list || [])].sort((a, b) => gap(a) - gap(b))[0] || null;
      } catch { return null; }
    },
    // Garde le cache aligné après une modification locale (statut, suppression)
    // Trajet affiché : seul le spot modifié change dans le cache du pays (updated = null : spot retiré)
    syncCache(id, updated) {
      const trip = useTripStore();
      if (this.type === 'location' && trip.result) {
        trip.list = markRaw([...this.locations]);
        const list = this.globalCache.list;
        if (list) this.globalCache = { ...this.globalCache, list: markRaw(updated ? list.map((l) => (l.id === id ? { ...l, ...updated } : l)) : list.filter((l) => l.id !== id)) };
        return;
      }
      if (this.type === 'location' && this.world) {
        const fix = (l) => (l.id === id ? { ...l, ...updated } : l);
        frames = frames.map((f) => (!f.list.some((l) => l.id === id) ? f : {
          ...f,
          list: updated ? f.list.map(fix) : f.list.filter((l) => l.id !== id),
          points: updated ? f.points.map((p) => (p[3]?.id === id ? [p[0], p[1], p[2], fix(p[3])] : p)) : f.points.filter((p) => p[3]?.id !== id),
        }));
        this.showWorld(true);
      }
      else if (this.type === 'location' && this.globalCache.key) this.globalCache = { ...this.globalCache, list: markRaw([...this.locations]) };
    },
    // Suppression en masse : les points gardés en mémoire et sur l'appareil sont relus au prochain affichage
    dropSpots() {
      this.globalCache = { key: null, list: null };
      frames = [];
      restart(null);
      this.world = null;
      this.locations = [];
      return bigSet('spots', null);
    },
    // Liste relue : la carte affiche exactement les mêmes points, sans se redessiner si rien n'a changé
    syncFavorite(id, list) {
      if (this.type !== 'favorite' || this.typeId !== id) return;
      if (this.showInvalid) return this.open && this.getMapLocations(true);
      if (JSON.stringify(this.locations) !== JSON.stringify(list)) this.locations = [...list];
    },
    applyStatus(updated) {
      const hide = updated.status === 'invalid' && !this.showInvalid;
      if (!this.locations?.some((l) => l.id === updated.id)) return hide;
      this.locations = hide
        ? this.locations.filter((l) => l.id !== updated.id)
        : this.locations.map((l) => (l.id === updated.id ? { ...l, ...updated } : l));
      this.syncCache(updated.id, hide ? null : updated);
      return hide;
    },
    requestSpots() {
      this.spotsRequested = true;
      keepSet('spotsRequested', true);
      return this.getMapLocations();
    },
    async loadLocation(filters) {
      try {
        const data = await request('POST', `${import.meta.env.VITE_LOCATIONS_ENDPOINT}/map`, filters);
        return data.list || []
      } catch (error) {
        console.error('Error fetching favorites:', error);
      }
    },
    async loadFavorite(id) {
      try {
        const data = await request('GET', `${import.meta.env.VITE_FAVORITES_ENDPOINT}/${id}${this.showInvalid ? '?showInvalid=1' : ''}`);
        const list = data.list || []
        navigator.serviceWorker?.controller?.postMessage({
          type: 'CACHE_LIST',
          urls: list.flatMap((l) => [l.image, l.image_maps]),
        })
        return list
      } catch (error) {
        console.error('Error fetching favorites:', error);
      }
    }
  }
})