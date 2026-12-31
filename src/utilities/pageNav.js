import { nextTick } from 'vue';
import { keepGet, keepSet } from './sessionKeep';
import { haptic } from './haptic';
import { isIOS, isStandalone } from './pwa';

// Navigation façon app (mobile) : la page suivante arrive de la droite, le retour la renvoie à droite, les onglets
// changent sans animation. Chaque entrée de l'historique garde son défilement et son mode carte/liste pour le retour.
const ROOTS = ['/locations', '/favorites', '/me'];
const mobile = window.matchMedia('(max-width: 990px)');
const calm = window.matchMedia('(prefers-reduced-motion: reduce)');
const content = () => document.querySelector('#app .content');
// en exploration, la liste explorée est l'onglet Explore (voir HeaderMobile)
const exploring = () => {
  try { return JSON.parse(localStorage.getItem('a2-exploration') || 'null')?.favoriteId; } catch { return null; }
};
const depth = (path) => {
  if (ROOTS.includes(path) || path === `/favorites/${exploring()}`) return 1;
  return path.split('/').filter(Boolean).length + (/^\/(friends|edit-profile|admin)\b/.test(path) ? 1 : 0);
};

let popped = false;
window.addEventListener('popstate', () => { popped = true; });

const entries = keepGet('entries') || {};
let here = null;
let restored = null;
export const restoredEntry = () => restored;

const resetScroll = () => {
  const reset = () => {
    const el = content();
    if (!el) return;
    el.style.overflowY = 'hidden'; // coupe l'élan iOS, sinon il continue sur la page suivante
    el.scrollTop = 0;
    requestAnimationFrame(() => { el.style.overflowY = ''; });
  };
  reset();
  requestAnimationFrame(reset);
};

// La page peut ne pas avoir encore sa hauteur (images, données) : on réessaie un court instant, sauf si l'on touche l'écran
const restoreScroll = (y) => {
  const el = content();
  if (!el) return;
  el.scrollTop = y;
  if (Math.abs(el.scrollTop - y) < 2) return;
  const until = Date.now() + 1500;
  let raf = 0;
  const stop = () => {
    cancelAnimationFrame(raf);
    el.removeEventListener('touchstart', stop);
    el.removeEventListener('wheel', stop);
  };
  const retry = () => {
    el.scrollTop = y;
    if (Math.abs(el.scrollTop - y) < 2 || Date.now() > until) return stop();
    raf = requestAnimationFrame(retry);
  };
  el.addEventListener('touchstart', stop, { passive: true });
  el.addEventListener('wheel', stop, { passive: true });
  raf = requestAnimationFrame(retry);
};

const direction = (to, from) => {
  if (popped) return (history.state?.position ?? 0) < (here ?? 0) ? 'back' : 'forward';
  const a = depth(from.path);
  const b = depth(to.path);
  if (a === 1 && b === 1) return null;
  return b < a ? 'back' : 'forward';
};

const animated = (to, from) =>
  from.matched.length && to.path !== from.path && to.path !== '/' && from.path !== '/'
  && mobile.matches && !calm.matches && !document.hidden && !!document.startViewTransition;

// Bascule sur place (carte <-> liste) : fondu enchaîné, avec retour haptique
export const crossfade = (update) => {
  haptic();
  if (!mobile.matches || calm.matches || !document.startViewTransition) return update();
  document.startViewTransition(async () => { update(); await nextTick(); }).ready.catch(() => {});
};

// iOS installé : pas de geste « retour » système. Un glissé depuis le bord gauche vaut le bouton Back de la page.
const edgeSwipeBack = () => {
  if (!isIOS() || !isStandalone()) return;
  let x0 = null;
  let y0 = 0;
  document.addEventListener('touchstart', (e) => {
    const t = e.touches[0];
    x0 = e.touches.length === 1 && t.clientX < 24 && !document.querySelector('.ld, .ios-sheet-backdrop') ? t.clientX : null;
    y0 = t.clientY;
  }, { passive: true });
  document.addEventListener('touchmove', (e) => {
    if (x0 === null) return;
    const t = e.touches[0];
    const dx = t.clientX - x0;
    const dy = Math.abs(t.clientY - y0);
    if (dy > 30 && dy > dx) { x0 = null; return; }
    if (dx < 70) return;
    x0 = null;
    const back = document.querySelector('#app .content .back-button');
    if (!back) return;
    haptic();
    back.click();
  }, { passive: true });
};

export const startPageNav = (router) => {
  here = history.state?.position ?? null;
  // fin de la mise à jour de chaque transition en cours, par navigation
  const pending = new Map();
  const finish = (to) => {
    pending.get(to)?.();
    pending.delete(to);
  };

  router.beforeEach((to, from) => {
    if (!from.matched.length || to.path === from.path) return;
    entries[here] = { y: content()?.scrollTop || 0, map: document.body.classList.contains('map-mode') };
    keepSet('entries', entries);
  });

  router.beforeResolve((to, from) => {
    const dir = animated(to, from) && direction(to, from);
    if (!dir) return;
    for (const other of [...pending.keys()]) finish(other);
    const root = document.documentElement;
    root.dataset.nav = dir;
    return new Promise((resolve) => {
      const vt = document.startViewTransition(() => new Promise((done) => { pending.set(to, done); resolve(); }));
      const clear = () => { if (root.dataset.nav === dir) delete root.dataset.nav; };
      vt.ready.catch(() => {});
      vt.finished.then(clear, clear);
    });
  });

  router.afterEach(async (to, from, failure) => {
    const pop = popped;
    popped = false;
    if (!failure) {
      here = history.state?.position ?? null;
      restored = pop ? entries[here] || {} : null;
      if (to.path !== from.path && from.matched.length) {
        if (!pop) for (const k of Object.keys(entries)) if (+k > here) delete entries[k];
        await nextTick();
        if (pop) restoreScroll(restored.y || 0);
        else resetScroll();
      }
    }
    finish(to);
  });

  edgeSwipeBack();
};
