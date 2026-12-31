import { haptic } from '@/utilities/haptic';

// v-swipe-close="fermer" : glisser une feuille vers le bas pour la fermer (mobile).
// - depuis la zone du haut (poignée, image, titre de la feuille) : toujours possible ;
// - ailleurs : seulement quand le contenu touché est tout en haut de son défilement
//   (le geste peut démarrer en cours de route, dès que le défilement revient à 0).
// Un geste surtout horizontal (diaporama photo/vue Maps, rangées défilantes) est laissé tel quel.
// v-swipe-close="{ close, detents: true, start: 'medium', onDetent }" : feuille à paliers (moitié / plein écran),
// comme les feuilles iOS. À mi-hauteur, tout glissé vertical déplace la feuille (son contenu ne défile pas).
const GRAB = '.ld-grabber, .ld-media, .ios-action-sheet__title, [data-swipe-grab]';
const SKIP = 'input, textarea, select, [data-no-swipe]';
const EASE = 'transform 0.3s cubic-bezier(0.2, 0.8, 0.2, 1)';
const isMobile = () => window.matchMedia('(max-width: 990px)').matches;

const scrolledBetween = (node, root) => {
  for (let n = node; n && n !== root.parentElement; n = n.parentElement) {
    if (n.scrollTop > 0) return true;
  }
  return false;
};

const options = (value) => (typeof value === 'function' ? { close: value } : value || {});

export default {
  mounted(el, binding) {
    el._swipe = options(binding.value);
    let startX = 0, startY = 0, lastY = 0, startT = 0, dy = 0, state = 'idle', grab = false, target = null;
    let detent = el._swipe.detents ? el._swipe.start || 'large' : null;
    let base = 0, samples = [];

    // moitié d'écran, ou plus s'il le faut pour montrer [data-peek] en entier, avec la place du dégradé dessous
    const peekHeight = () => {
      const min = window.innerHeight * 0.5;
      const peek = [...el.querySelectorAll('[data-peek]')].at(-1);
      if (!peek) return Math.round(min);
      const bottom = peek.getBoundingClientRect().bottom - el.getBoundingClientRect().top + el.scrollTop;
      return Math.round(Math.min(Math.max(min, bottom + 48), window.innerHeight * 0.75));
    };
    const mediumOffset = () => Math.max(0, el.offsetHeight - peekHeight());
    const hasMedium = () => mediumOffset() > 40;
    const offsetOf = (d) => (d === 'medium' && hasMedium() ? mediumOffset() : 0);
    const setDetent = (d, animate) => {
      if (!isMobile()) { el.style.transform = ''; return; }
      if (d === 'medium' && !hasMedium()) d = 'large';
      const changed = d !== detent;
      detent = d;
      el.dataset.detent = d;
      if (d === 'medium') {
        el.scrollTop = 0;
        el.style.setProperty('--peek', `${peekHeight()}px`);
      }
      el.style.transition = animate ? EASE : 'none';
      el.style.transform = offsetOf(d) ? `translateY(${offsetOf(d)}px)` : '';
      if (changed || !animate) el._swipe.onDetent?.(d);
    };
    const dismiss = () => {
      el.style.transition = EASE;
      el.style.transform = 'translateY(110%)';
      haptic();
      setTimeout(() => el._swipe.close?.(), 200);
    };

    const start = (e) => {
      if (!isMobile() || e.touches.length !== 1 || e.target.closest(SKIP)) { state = 'idle'; return; }
      target = e.target;
      grab = detent === 'medium' || !!e.target.closest(GRAB);
      startX = e.touches[0].clientX;
      startY = lastY = e.touches[0].clientY;
      startT = Date.now();
      dy = 0;
      state = 'maybe';
    };
    const move = (e) => {
      if (state === 'idle') return;
      const { clientX: x, clientY: y } = e.touches[0];
      if (state === 'maybe') {
        // on ne commence que vers le bas, et seulement si rien n'est défilé sous le doigt
        if (y - lastY < 0 && !grab) { lastY = y; startY = y; startX = x; return; }
        if (!grab && scrolledBetween(target, el)) { lastY = y; startY = y; startX = x; return; }
        const ax = Math.abs(x - startX);
        const ay = detent ? Math.abs(y - startY) : y - startY;
        if (ax > 6 && ax > ay) { state = 'idle'; return; }
        if (ay < 3) return; // simple tremblement du doigt : le défilement normal reste possible
        // bloqué dès le premier mouvement : sinon le défilement natif s'empare du geste et ne le rend plus
        if (e.cancelable) e.preventDefault();
        if (ay < 6) return;
        state = 'drag';
        el.dataset.dragging = '';
        startY = y;
        startT = Date.now();
        base = detent ? offsetOf(detent) : 0;
        samples = [];
        el.style.transition = 'none';
      }
      dy = y - startY;
      if (!detent) dy = Math.max(0, dy);
      samples.push([Date.now(), y]);
      if (samples.length > 5) samples.shift();
      if (e.cancelable) e.preventDefault();
      const pos = base + dy;
      el.style.transform = `translateY(${pos < 0 ? pos / 4 : pos}px)`;
    };
    const end = () => {
      if (state !== 'drag') { state = 'idle'; return; }
      state = 'idle';
      delete el.dataset.dragging;
      if (detent) {
        const [t0, y0] = samples[0] || [startT, startY];
        const [t1, y1] = samples[samples.length - 1] || [Date.now(), startY];
        const velocity = (y1 - y0) / Math.max(1, t1 - t0);
        const projected = base + dy + velocity * 180;
        const stops = [['large', 0], ...(hasMedium() ? [['medium', mediumOffset()]] : []), ['close', el.offsetHeight]];
        const [next] = stops.reduce((a, b) => (Math.abs(b[1] - projected) < Math.abs(a[1] - projected) ? b : a));
        if (next === 'close') return dismiss();
        if (next !== detent) haptic();
        return setDetent(next, true);
      }
      const fast = dy > 40 && dy / Math.max(1, Date.now() - startT) > 0.5;
      if (dy > 110 || fast) return dismiss();
      el.style.transition = EASE;
      el.style.transform = '';
      setTimeout(() => { el.style.transition = ''; }, 260);
    };
    const relayout = () => detent && setDetent(detent, false);

    if (detent) setDetent(detent, false);
    el.addEventListener('touchstart', start, { passive: true });
    el.addEventListener('touchmove', move, { passive: false });
    el.addEventListener('touchend', end);
    el.addEventListener('touchcancel', end);
    window.addEventListener('resize', relayout);
    const grown = new ResizeObserver(() => { if (detent === 'medium' && state !== 'drag' && el.style.getPropertyValue('--peek') !== `${peekHeight()}px`) setDetent('medium', true); });
    if (detent && el.querySelector('.ld-body')) grown.observe(el.querySelector('.ld-body'));
    el._swipeOff = () => {
      el.removeEventListener('touchstart', start);
      el.removeEventListener('touchmove', move);
      el.removeEventListener('touchend', end);
      el.removeEventListener('touchcancel', end);
      window.removeEventListener('resize', relayout);
      grown.disconnect();
    };
  },
  updated(el, binding) {
    el._swipe = options(binding.value);
  },
  unmounted(el) {
    el._swipeOff?.();
  },
};
