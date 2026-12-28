// iOS (Safari et surtout la PWA installée) : quand le clavier s'ouvre, iOS fait défiler la PAGE pour montrer le champ,
// et ne la remet pas toujours en place une fois le clavier fermé (connexion, recherche…). La page reste alors décalée :
// les barres fixes ne sont plus au bon endroit et le geste de défilement part dans la page au lieu de .content,
// d'où l'impression d'être bloqué. Seul .content doit défiler : on ramène la page à 0 dès qu'aucun champ n'est actif.
const isField = (el) => !!el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName));

let pending = 0;
const reset = () => {
  cancelAnimationFrame(pending);
  pending = requestAnimationFrame(() => {
    if (isField(document.activeElement)) return; // clavier ouvert : iOS a besoin de ce décalage
    if (window.scrollY || window.scrollX || document.documentElement.scrollTop || document.body.scrollTop) {
      window.scrollTo(0, 0);
      document.documentElement.scrollTop = 0;
      document.body.scrollTop = 0;
    }
  });
};

export function startViewportLock(router) {
  // clavier fermé : focusout part avant la fin de l'animation du clavier, on revérifie un peu plus tard
  document.addEventListener('focusout', () => {
    reset();
    setTimeout(reset, 350);
  });
  window.addEventListener('scroll', reset, { passive: true });
  window.visualViewport?.addEventListener('resize', reset);
  window.addEventListener('orientationchange', () => setTimeout(reset, 300));
  document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && reset());
  router?.afterEach(() => reset());
  reset();
}
