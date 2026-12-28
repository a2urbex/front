import { defineStore } from 'pinia';
import { request } from '@/services/api';
import { applyPending } from '@/utilities/offlineVisits';
import { downloadTiles, clearOfflineTiles, readMeta, tilesFor, photosFor, estimateMb } from '@/utilities/offlineTiles';

const EP = '/exploration';
const SPOTS_TTL = 2 * 60 * 1000;
const KEEP = 'a2-exploration';
const stored = () => {
  try { return JSON.parse(localStorage.getItem(KEEP) || 'null'); } catch { return null; }
};

export const useExplorationStore = defineStore('Exploration', {
  state: () => ({
    active: null,
    timer: null,
    // spots de la liste explorée (alerte de proximité, carte hors ligne)
    spots: [],
    spotsAt: 0,
    // carte hors ligne : idle | saving | ready | error
    offline: { state: 'idle', done: 0, total: 0, error: '' },
    offlineAbort: null,
  }),
  getters: {
    offlinePlan: (s) => {
      const layer = localStorage.getItem('mapSatellite') === '1' ? 'satellite' : 'map';
      const count = tilesFor(s.spots).length;
      // photos des spots : ~0,3 Mo chacune en moyenne
      const photos = photosFor(s.spots).length;
      return { layer, count, photos, mb: count ? Math.round(estimateMb(count, layer) + photos * 0.3) : 0 };
    },
  },
  actions: {
    async fetch() {
      try {
        this.active = await request('GET', EP);
      } catch (e) {
        // hors réseau sur le terrain : on garde l'exploration connue (et sa carte hors ligne)
        const offline = e instanceof TypeError || !navigator.onLine;
        this.active = offline ? stored() : null;
        if (offline) return this.afterChange(false);
      }
      this.afterChange();
    },
    async start(favoriteId) {
      this.active = await request('POST', EP, { favoriteId });
      this.afterChange();
    },
    async end(reset = false) {
      await request('DELETE', `${EP}${reset ? '?reset=1' : ''}`);
      this.active = null;
      this.afterChange();
    },
    afterChange(online = true) {
      if (online) {
        if (this.active) localStorage.setItem(KEEP, JSON.stringify(this.active));
        else localStorage.removeItem(KEEP);
      }
      this.schedule();
      const meta = readMeta();
      if (!this.active) {
        this.spots = [];
        this.spotsAt = 0;
        this.offlineAbort?.abort();
        // la carte hors ligne ne sert qu'à l'exploration : on libère la place à la fin
        if (meta) clearOfflineTiles();
        this.offline = { state: 'idle', done: 0, total: 0, error: '' };
        return;
      }
      if (meta && meta.favoriteId !== this.active.favoriteId) clearOfflineTiles();
      else if (meta && this.offline.state !== 'saving') this.offline = { state: 'ready', done: meta.count, total: meta.count, error: '' };
      this.loadSpots(true);
    },
    async loadSpots(force = false) {
      const id = this.active?.favoriteId;
      if (!id || (!force && Date.now() - this.spotsAt < SPOTS_TTL)) return this.spots;
      this.spotsAt = Date.now();
      try {
        const data = await request('GET', `${import.meta.env.VITE_FAVORITES_ENDPOINT}/${id}`);
        if (this.active?.favoriteId === id) this.spots = applyPending(data?.list || []);
      } catch {
        // hors ligne : on garde les spots déjà connus
      }
      return this.spots;
    },
    // Statut changé depuis une fiche : l'alerte de proximité ne doit plus le proposer
    patchSpot(id, fields) {
      const s = this.spots.find((x) => x.id === id);
      if (s) Object.assign(s, fields);
    },
    async saveOffline() {
      if (!this.active || this.offline.state === 'saving') return;
      await this.loadSpots(!this.spots.length);
      const ctrl = new AbortController();
      this.offlineAbort = ctrl;
      this.offline = { state: 'saving', done: 0, total: 0, error: '' };
      try {
        const meta = await downloadTiles({
          favoriteId: this.active.favoriteId,
          spots: this.spots,
          layer: this.offlinePlan.layer,
          signal: ctrl.signal,
          onProgress: (done, total) => { this.offline.done = done; this.offline.total = total; },
        });
        this.offline = { state: 'ready', done: meta.count, total: meta.count, error: '' };
      } catch (e) {
        if (e.name === 'AbortError') {
          this.offline = { state: 'idle', done: 0, total: 0, error: '' };
          clearOfflineTiles();
        } else {
          this.offline = { state: 'error', done: 0, total: 0, error: e.message || 'Download failed.' };
        }
      } finally {
        this.offlineAbort = null;
      }
    },
    cancelOffline() {
      this.offlineAbort?.abort();
    },
    // Expiration auto : re-vérifie côté serveur à l'échéance
    schedule() {
      clearTimeout(this.timer);
      if (!this.active?.expiresAt) return;
      const ms = Date.parse(this.active.expiresAt) - Date.now();
      this.timer = setTimeout(() => this.fetch(), Math.max(1000, Math.min(ms + 1000, 2 ** 31 - 1)));
    },
  },
});
