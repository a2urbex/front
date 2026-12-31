<script setup>
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import LocationCard from '@/components/LocationCard.vue';
import { cardLayout } from '@/utilities/cardLayout';

// Grille des points : quinconce (colonnes indépendantes, cartes hautes et basses en damier) ou grille régulière.
// Les colonnes sont remplies dans l'ordre (i % n) : ajouter une page ne réordonne pas les cartes déjà là.
// stops : numéro d'arrêt par id de point, quand un itinéraire est calculé
// skeleton : nombre de cartes fantômes à afficher pendant le premier chargement, à la place des points
const props = defineProps({ items: { type: Array, default: () => [] }, stops: { type: Map, default: null }, skeleton: { type: Number, default: 0 } });
const emit = defineEmits(['open-location']);

const arriving = ref(false);
watch(() => props.skeleton, (n, before) => { arriving.value = !n && !!before; });

const el = ref(null);
const cols = ref(2);
let ro = null;
const measure = () => {
  const w = el.value?.clientWidth || 0;
  cols.value = window.innerWidth < 990 ? 2 : Math.max(2, Math.floor(w / 220));
};
onMounted(() => {
  measure();
  ro = new ResizeObserver(measure);
  if (el.value) ro.observe(el.value);
});
onBeforeUnmount(() => ro?.disconnect());

const cells = computed(() => (props.skeleton ? Array.from({ length: props.skeleton }, (_, i) => ({ id: `skeleton-${i}`, skeleton: true })) : props.items));
const columns = computed(() => {
  const out = Array.from({ length: cols.value }, () => []);
  cells.value.forEach((item, i) => {
    const c = i % cols.value;
    // damier : une carte haute, une basse, décalées d'une colonne à l'autre
    out[c].push({ item, tall: (c + Math.floor(i / cols.value)) % 2 === 0 });
  });
  return out;
});
</script>

<template>
  <div ref="el" class="locations-container" :class="[cardLayout === 'grid' ? 'is-grid' : 'is-staggered', { 'is-arriving': arriving }]" :style="{ '--cols': cols }">
    <template v-if="cardLayout === 'grid'">
      <template v-for="item in cells" :key="item.id">
        <div v-if="item.skeleton" class="spot-card is-skeleton" aria-hidden="true"><span class="spot-card__media skeleton"></span><span class="spot-card__text"><b class="skeleton"></b><small class="skeleton"></small></span></div>
        <LocationCard v-else :location="item" :stop="stops?.get(item.id) || 0" @open-location="emit('open-location', $event)" />
      </template>
    </template>
    <template v-else>
      <div v-for="(col, c) in columns" :key="c" class="spot-col">
        <template v-for="cell in col" :key="cell.item.id">
          <div v-if="cell.item.skeleton" class="spot-card is-skeleton" :class="{ 'is-tall': cell.tall }" aria-hidden="true"><span class="spot-card__media skeleton"></span><span class="spot-card__text"><b class="skeleton"></b><small class="skeleton"></small></span></div>
          <LocationCard v-else :location="cell.item" :tall="cell.tall" :stop="stops?.get(cell.item.id) || 0" @open-location="emit('open-location', $event)" />
        </template>
      </div>
    </template>
  </div>
</template>
