import { computed, shallowRef } from 'vue';
import { useRoute, useRouter } from 'vue-router';

// Fiche d'un point dans l'URL (?spot=id) : le retour du téléphone la ferme, et revenir d'une autre page la rouvre.
// La fiche elle-même est montée une seule fois, par Map.vue (toujours présent), pour la carte comme pour les listes.
const opened = shallowRef(null);
let closing = false;

export const useSpotSheet = () => {
  const route = useRoute();
  const router = useRouter();
  const spotId = computed(() => (route.query.spot ? String(route.query.spot) : null));

  const openSpot = (item) => {
    opened.value = item;
    if (String(item.id) === spotId.value) return;
    // une fiche déjà ouverte est remplacée : un seul « retour » pour revenir à la carte ou à la liste
    router[spotId.value ? 'replace' : 'push']({ query: { ...route.query, spot: item.id } });
  };

  const closeSpot = () => {
    if (!spotId.value || closing) return;
    closing = true;
    const off = router.afterEach(() => { closing = false; off(); });
    const { spot, ...query } = route.query;
    if (window.history.state?.back === router.resolve({ query }).fullPath) router.back();
    else router.replace({ query });
  };

  return { spotId, opened, openSpot, closeSpot };
};
