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
      if (this.type === 'location' && this.globalCache.key) this.globalCache = { ...this.globalCache, list: markRaw([...this.locations]) };
    },
    // Suppression en masse : les points gardés en mémoire et sur l'appareil sont relus au prochain affichage
    dropSpots() {
      this.globalCache = { key: null, list: null };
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