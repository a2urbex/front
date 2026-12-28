import { watch } from 'vue';
import { toast } from 'vue3-toastify';
import { useExplorationStore } from '@/stores/exploration';
import { usePositionStore } from '@/stores/position';
import { distanceM, formatDistance } from '@/utilities/field';

// Alerte de proximité pendant une exploration : un spot pas encore visité de la liste à moins de RADIUS.
// Une seule alerte par spot et par exploration. Le navigateur ne suit la position que l'app ouverte
// (pas de géolocalisation en arrière-plan pour une PWA) : notification système si l'écran est ailleurs.
const RADIUS = 200;
const EVERY_MS = 10000;
const seenKey = (id) => `a2-near-${id}`;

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

  watch(() => position.pos, async (pos) => {
    const active = exploration.active;
    if (!pos || !active || Date.now() - last < EVERY_MS) return;
    last = Date.now();
    const spots = await exploration.loadSpots();
    let seen;
    try { seen = new Set(JSON.parse(sessionStorage.getItem(seenKey(active.favoriteId)) || '[]')); } catch { seen = new Set(); }
    let near = null, nearD = Infinity;
    for (const s of spots) {
      if (s.status || seen.has(s.id)) continue;
      const lat = Number(s.lat), lon = Number(s.lon);
      if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;
      const d = distanceM(pos, [lat, lon]);
      if (d <= RADIUS && d < nearD) { near = s; nearD = d; }
    }
    if (!near) return;
    seen.add(near.id);
    sessionStorage.setItem(seenKey(active.favoriteId), JSON.stringify([...seen]));
    notify(near, nearD);
  });
}
