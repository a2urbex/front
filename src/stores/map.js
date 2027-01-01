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
let kept = null; // dernier cadre chargé, remis tel quel au retour d'une liste

const inside = (a, b) => a[0] >= b[0] && a[1] >= b[1] && a[2] <= b[2] && a[3] <= b[3];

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
    world: null, // aucun pays coché : { key, bbox, zoom, cells, dots } du dernier cadre chargé (cells null = vrais points seulement)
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
      else if (this.world) this.loadWorld();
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
      if (!force && !this.world && kept?.world.key === key) {
        this.world = kept.world;
        this.locations = kept.list;
      }
      const same = !force && this.world?.key === key && inside(view.bbox, this.world.bbox);
      if (same && (!this.world.cells || this.world.zoom === view.zoom)) return;
      const [s, w, n, e] = view.bbox;
      const [dy, dx] = [(n - s) * 0.3, (e - w) * 0.3];
      const { zoom } = view;
      const bbox = [s - dy, w - dx, n + dy, e + dx];
      const mine = (wanted = Symbol());
      this.needsCountry = false;
      this.loaded = { type: this.type, typeId: this.typeId, filters };
      let data = null;
      try { data = await request('POST', `${import.meta.env.VITE_LOCATIONS_ENDPOINT}/world`, { ...filters, bbox, zoom }); } catch (error) { console.error('Error fetching world:', error); }
      if (!data || wanted !== mine || this.type !== 'location' || useTripStore().result) return;
      this.world = markRaw({ key, bbox, zoom, cells: data.cells || null, dots: data.dots || null });
      this.locations = markRaw(data.list || []);
      kept = { world: this.world, list: this.locations };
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
      if (this.type === 'location' && this.world) kept = { world: this.world, list: markRaw([...this.locations]) };
      else if (this.type === 'location' && this.globalCache.key) this.globalCache = { ...this.globalCache, list: markRaw([...this.locations]) };
    },
    // Suppression en masse : les points gardés en mémoire et sur l'appareil sont relus au prochain affichage
    dropSpots() {
      this.globalCache = { key: null, list: null };
      this.world = kept = null;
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