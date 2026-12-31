import { onBeforeUnmount, onMounted, reactive } from 'vue';
import { haptic } from './haptic';

// Tirer vers le bas pour actualiser (mobile). Chaque page déclare sa relecture avec usePullRefresh.
const THRESHOLD = 64;
const HOLD = 52;
const MAX = 110;
export const pull = reactive({ y: 0, top: 0, armed: false, busy: false, dragging: false });

let refresh = null;
export const usePullRefresh = (fn) => {
  onMounted(() => { refresh = fn; });
  onBeforeUnmount(() => { if (refresh === fn) refresh = null; });
};

const run = async () => {
  pull.busy = true;
  pull.y = HOLD;
  try {
    await Promise.all([refresh(), new Promise((r) => setTimeout(r, 450))]);
  } catch {
    // l'erreur est déjà affichée par request()
  } finally {
    pull.busy = false;
    pull.armed = false;
    pull.y = 0;
  }
};

export const startPullRefresh = () => {
  const mobile = window.matchMedia('(max-width: 990px)');
  let el = null;
  let x0 = 0;
  let y0 = 0;

  document.addEventListener('touchstart', (e) => {
    el = null;
    if (!refresh || pull.busy || !mobile.matches || e.touches.length !== 1) return;
    const box = e.target.closest?.('#app .content');
    if (!box || box.scrollTop > 0 || document.body.classList.contains('map-mode') || document.querySelector('.ld, .ios-sheet-backdrop, .ui-dialog-backdrop')) return;
    el = box;
    x0 = e.touches[0].clientX;
    y0 = e.touches[0].clientY;
  }, { passive: true });

  document.addEventListener('touchmove', (e) => {
    if (!el) return;
    const dx = Math.abs(e.touches[0].clientX - x0);
    const dy = e.touches[0].clientY - y0;
    if (!pull.dragging) {
      if (dy < 0 || dx > Math.max(8, dy) || el.scrollTop > 0) { el = null; return; }
      if (dy < 1) return;
      // bloqué dès le premier mouvement : iOS ne rend plus un défilement natif déjà commencé
      if (e.cancelable) e.preventDefault();
      if (dy < 8) return;
      pull.dragging = true;
      pull.top = el.querySelector(':scope > :is(.ios-page, .locations-container, .list-head, .empty-state)')?.getBoundingClientRect().top || 0;
    }
    if (e.cancelable) e.preventDefault();
    pull.y = MAX * (1 - Math.exp(-Math.max(0, dy - 8) / 150));
    const armed = pull.y >= THRESHOLD;
    if (armed && !pull.armed) haptic();
    pull.armed = armed;
  }, { passive: false });

  const end = (e) => {
    if (!el) return;
    el = null;
    if (!pull.dragging) return;
    pull.dragging = false;
    if (pull.armed && refresh && e.type === 'touchend') run();
    else { pull.armed = false; pull.y = 0; }
  };
  document.addEventListener('touchend', end);
  document.addEventListener('touchcancel', end);
};
