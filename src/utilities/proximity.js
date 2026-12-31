import { ref, watch } from 'vue';
import { toast } from 'vue3-toastify';
import { useExplorationStore } from '@/stores/exploration';
import { usePositionStore } from '@/stores/position';
import { formatDistance } from '@/utilities/field';

// Alerte de proximité pendant une exploration : un spot pas encore visité de la liste à moins de RADIUS.
// Une seule alerte par spot et par exploration. Le navigateur ne suit la position que l'app ouverte
// (pas de géolocalisation en arrière-plan pour une PWA) : notification système si l'écran est ailleurs.
// « Later » : marge d'erreur GPS déduite avant de considérer qu'on est ressorti, sinon un saut du point relance la carte.
const RADIUS = 200;
const ON_SITE = 40;
const MAX_ACCURACY = 50;
const LEAVE = 100;
const FIXES = 2;
const EVERY_MS = 10000;
const seenKey = (id) => `a2-near-${id}`;
const laterKey = (id) => `a2-later-${id}`;

export const onSite = ref(null);

const readSet = (key) => {
  try { return new Set(JSON.parse(sessionStorage.getItem(key) || '[]')); } catch { return new Set(); }
};
const writeSet = (key, set) => sessionStorage.setItem(key, JSON.stringify([...set]));

let streak = { id: null, n: 0 };

export function later() {
  const id = useExplorationStore().active?.favoriteId;
  const spot = onSite.value;
  onSite.value = null;
  streak = { id: null, n: 0 };
  if (!id || !spot) return;
  const set = readSet(laterKey(id));
  writeSet(laterKey(id), set.add(spot.id));
}

export function startProximityAlerts() {
  const exploration = useExplorationStore();
  const position = usePositionStore();
  let last = 0;

  const notify = async (spot, d) => {
    const title = `${spot.name || 'A spot'} is ${formatDistance(d)} away`;
    const body = `Not visited yet · ${exploration.active?.name || 'your list'}`;
    navigator.vibrate?.([120, 80, 120]);
    if (document.hidden && 'Notification' in window && Notification.permission === 'granted') {
      const reg = await navigator.serviceWorker?.ready.catch(() => null);
      reg?.showNotification(title, { body, icon: '/logox192.png', badge: '/logox192.png', tag: `near-${spot.id}`, data: { url: `/location/${spot.id}` } });
    } else {
      toast.info(`${title}. ${body}`, { position: toast.POSITION.TOP_CENTER, autoClose: 6000, theme: 'dark' });
    }
  };

  watch(() => exploration.active?.favoriteId, () => {
    onSite.value = null;
    streak = { id: null, n: 0 };
  });

  watch(() => position.pos, async (pos) => {
    const id = exploration.active?.favoriteId;
    if (!pos || !id) return;
    const spots = await exploration.loadSpots();
    const acc = position.accuracy ?? Infinity;
    const seen = readSet(seenKey(id));
    const snoozed = readSet(laterKey(id));
    const snoozedBefore = snoozed.size;
    let near = null, nearD = Infinity, here = null, hereD = Infinity;
    for (const s of spots) {
      if (s.status && s.status !== 'unvisited') continue;
      const d = position.distanceTo(s);
      if (d === null) continue;
      if (snoozed.has(s.id) && d - acc > LEAVE) snoozed.delete(s.id);
      if (!seen.has(s.id) && d <= RADIUS && d < nearD) { near = s; nearD = d; }
      if (acc <= MAX_ACCURACY && !snoozed.has(s.id) && d <= ON_SITE && d < hereD) { here = s; hereD = d; }
    }
    if (snoozed.size !== snoozedBefore) writeSet(laterKey(id), snoozed);

    streak = here ? { id: here.id, n: streak.id === here.id ? streak.n + 1 : 1 } : { id: null, n: 0 };
    if (here && streak.n >= FIXES && !onSite.value) {
      onSite.value = here;
      seen.add(here.id);
      writeSet(seenKey(id), seen);
      return;
    }

    if (!near || Date.now() - last < EVERY_MS) return;
    last = Date.now();
    seen.add(near.id);
    writeSet(seenKey(id), seen);
    notify(near, nearD);
  });
}
