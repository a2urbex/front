import { toRaw, markRaw } from 'vue';
import { defineStore } from 'pinia';

import { request } from '@/services/api';
import { useLocationStore } from './location';
import { useMapStore } from './map';

// Recherche le long d'un trajet. Départ, arrivée et tracé restent en mémoire :
// jamais dans l'URL ni dans le stockage du téléphone.
const TIMEOUT = 30000;
let ctrl = null;

const round = (n) => Number(Number(n).toFixed(3)); // environ 100 m : la position exacte ne sort pas du téléphone

// Message affiché sous le formulaire
const messageOf = (e) => {
  if (navigator.onLine === false) return "You're offline. Connect to search a route.";
  // refus expliqué par l'API : saisie, pas de route, trop long, trop de recherches
  if ([400, 422, 429].includes(e?.status)) return e.message;
  return 'Route search is unavailable. Try again in a moment.';
};

export const useTripStore = defineStore('trip', {
  state: () => ({
    formOpen: false,
    listOpen: false,
    picking: null, // 'from' | 'to' : le prochain appui sur la carte choisit ce point, le formulaire est masqué
    // saisie, gardée pendant la session
    from: null, // { name, lat, lon, mine, at }
    to: null,
    radiusKm: 5,
    loading: false,
    result: null, // { from, to, radiusKm, points, distanceM, truncated, key }
    list: [],
    searchId: 0, // change à chaque nouvelle recherche : la carte se recadre
  }),
  actions: {
    // mêmes filtres que la carte, sauf les pays : tous ceux du trajet sont inclus
    filters() {
      const map = useMapStore();
      const { countries, ...filters } = JSON.parse(JSON.stringify(toRaw(useLocationStore().selectedFilters) || {}));
      return { ...filters, showInvalid: map.showInvalid, dateFrom: map.dateFrom, dateTo: map.dateTo };
    },
    open() {
      this.picking = null;
      if (this.result) Object.assign(this, { from: this.result.from, to: this.result.to, radiusKm: this.result.radiusKm });
      this.formOpen = true;
    },
    close() {
      if (this.loading) this.abort();
      this.picking = null;
      this.formOpen = false;
    },
    pick(f) {
      if (this.loading) this.abort();
      this.picking = f;
    },
    setPicked(lat, lon, name) {
      this[this.picking] = { name, lat, lon };
      this.picking = null;
    },
    abort() {
      const pending = this.loading;
      ctrl?.abort();
      ctrl = null;
      this.loading = false;
      if (pending) this.catchUp();
    },
    // Filtres changés pendant un calcul qui n'a pas abouti : le trajet encore affiché doit les suivre
    catchUp() {
      if (this.result) useMapStore().getMapLocations();
    },
    async fetchSpots(from, to, radiusKm) {
      ctrl?.abort();
      const mine = (ctrl = new AbortController());
      const timer = setTimeout(() => mine.abort(new DOMException('Too slow', 'TimeoutError')), TIMEOUT);
      const filters = this.filters();
      try {
        const point = (p) => ({ lat: round(p.lat), lon: round(p.lon) });
        const data = await request('POST', `${import.meta.env.VITE_LOCATIONS_ENDPOINT}/route`, { ...filters, from: point(from), to: point(to), radiusKm }, { quiet: true, signal: mine.signal });
        if (mine !== ctrl) return null; // annulée ou remplacée entre-temps
        if (!data?.route) throw new Error('No data');
        this.list = markRaw(data.list || []);
        this.result = { from, to, radiusKm, points: markRaw(data.route.points), distanceM: data.route.distanceM, truncated: !!data.truncated, key: JSON.stringify(filters) };
        const map = useMapStore();
        if (map.type === 'location') map.locations = this.list;
        return this.result;
      } catch (e) {
        if (mine !== ctrl) return null;
        throw e;
      } finally {
        clearTimeout(timer);
      }
    },
    // Rend un message d'erreur, ou null. L'ancien résultat reste affiché tant que le nouveau n'est pas là.
    async search() {
      this.loading = true;
      try {
        if (!(await this.fetchSpots(this.from, this.to, this.radiusKm))) return null;
        this.loading = false;
        const map = useMapStore();
        map.zone = null;
        map.clipTo = null;
        this.formOpen = false;
        this.listOpen = false;
        this.searchId++;
        map.getMapLocations(); // filtres changés pendant le calcul : seconde lecture, sinon rien
        return null;
      } catch (e) {
        this.loading = false;
        this.catchUp();
        return messageOf(e);
      }
    },
    // Filtres changés : le trajet est gardé par l'API, seuls les spots sont relus
    refresh() {
      const { from, to, radiusKm } = this.result;
      return this.fetchSpots(from, to, radiusKm);
    },
    clear() {
      this.result = null; // avant abort : plus rien à relire
      this.abort();
      this.list = [];
      this.listOpen = false;
      const map = useMapStore();
      if (map.type !== 'location') return;
      map.locations = [];
      if (map.spotsRequested) map.getMapLocations();
    },
    errorMessage: messageOf,
  },
});
