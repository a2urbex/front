import { toast } from 'vue3-toastify';
import { request } from '@/services/api';
import { useAuthStore } from '@/stores/auth';

// Statuts terrain donnés sans réseau : gardés sur le téléphone (un seul par spot, le dernier gagne) puis envoyés
// au retour du réseau. Chaque entrée garde l'utilisateur : un autre compte connecté plus tard ne les envoie pas.
const KEY = 'a2-pending-visits';
const TOAST = { position: 'top-center', autoClose: 2500, theme: 'dark' };

const read = () => {
  try { return JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch { return {}; }
};
const write = (all) => {
  if (Object.keys(all).length) localStorage.setItem(KEY, JSON.stringify(all));
  else localStorage.removeItem(KEY);
};
const me = () => useAuthStore().userProfile?.id || null;

// requête refusée faute de réseau (et non par le serveur)
export const isNetworkError = (e) => e instanceof TypeError || e?.name === 'AbortError' || e?.name === 'TimeoutError' || navigator.onLine === false;

// Ce que le serveur aurait renvoyé, pour mettre la fiche à jour tout de suite
export const optimistic = (body) => ({
  status: body.status,
  rating: body.status === 'valid' ? body.rating : null,
  invalidReason: body.status === 'invalid' ? body.reason : null,
  danger: !!body.danger,
  visitedAt: new Date().toISOString(),
  pendingSync: true,
});

export function queueVisit(locationId, body) {
  const all = read();
  all[locationId] = { body, userId: me(), at: Date.now() };
  write(all);
}

// Statuts en attente appliqués sur une liste reçue (copie hors ligne de l'API, plus ancienne qu'eux)
export function applyPending(list) {
  const all = read();
  const uid = me();
  if (!Array.isArray(list) || !Object.keys(all).length) return list;
  for (const item of list) {
    const p = all[item?.id];
    if (p && (!p.userId || p.userId === uid)) Object.assign(item, optimistic(p.body));
  }
  return list;
}

export const pendingCount = () => {
  const uid = me();
  return Object.values(read()).filter((p) => !p.userId || p.userId === uid).length;
};

let flushing = null;
export function flushVisits() {
  if (flushing) return flushing;
  flushing = (async () => {
    const auth = useAuthStore();
    if (!auth.token || navigator.onLine === false) return 0;
    const uid = me();
    let sent = 0;
    for (const [id, p] of Object.entries(read())) {
      if (p.userId && uid && p.userId !== uid) continue;
      try {
        const res = await request('POST', `${import.meta.env.VITE_LOCATIONS_ENDPOINT}/${id}/visit`, p.body, { quiet: true, timeout: 15000 });
        if (res === undefined && !useAuthStore().token) break; // session expirée : on garde la file pour la reconnexion
        sent++;
      } catch (e) {
        if (isNetworkError(e)) break; // toujours hors ligne : on réessaiera
        // refus du serveur (spot supprimé, plus d'accès…) : inutile de réessayer
      }
      const all = read();
      if (all[id]?.at === p.at) delete all[id];
      write(all);
    }
    if (sent) {
      // la mention « waiting for network » disparaît des listes déjà affichées
      const [{ useFavoritesStore }, { useExplorationStore }] = await Promise.all([import('@/stores/favorites'), import('@/stores/exploration')]);
      const left = read();
      for (const it of [...(useFavoritesStore().locationsListItems?.list || []), ...(useExplorationStore().spots || [])]) {
        if (it?.pendingSync && !left[it.id]) delete it.pendingSync;
      }
    }
    if (sent) toast.success(sent === 1 ? 'Offline status synced' : `${sent} offline statuses synced`, TOAST);
    return sent;
  })().finally(() => { flushing = null; });
  return flushing;
}

export function startVisitSync() {
  window.addEventListener('online', () => setTimeout(flushVisits, 1500));
  document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && flushVisits());
  setTimeout(flushVisits, 3000);
}
