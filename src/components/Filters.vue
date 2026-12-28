<script setup>
import { ref, onMounted, toRaw, computed, watch } from 'vue';
import { searchPlaces } from '@/utilities/geocode';
import { useLocationStore } from '@/stores/location';
import { useFilterUIStore } from '@/stores/filterUI';
import { useAuthStore } from '@/stores/auth';
import { useFilterStore } from '../stores/filter';
import { useTripStore } from '@/stores/trip';

const props = defineProps({
  idPrefix: {
    type: String,
    default: '',
  },
  hideSearch: {
    type: Boolean,
    default: false,
  },
});

const locationStore = useLocationStore();
const authStore = useAuthStore();
const filterUIStore = useFilterUIStore();
const filterStore = useFilterStore();
const trip = useTripStore();

const isAdmin = computed(() => authStore.userProfile?.isAdmin || false);

const filteredFilters = computed(() => {
  if (!filterStore.filters) return {};

  const filtersCopy = { ...filterStore.filters };
  if (!isAdmin.value && 'sources' in filtersCopy) delete filtersCopy.sources;

  return filtersCopy;
});

onMounted(async () => {
  filterStore.init();
});

// Recherche : le texte tapé ne filtre rien tout de suite. On propose d'abord les villes,
// puis une ligne « spots dont le nom contient… » (aussi validée par Entrée).
const text = ref(filterStore.query);
watch(() => filterStore.query, (q) => { text.value = q; }); // ville choisie ou filtres réinitialisés
const typed = computed(() => text.value.trim());
const showSuggestions = computed(() => typed.value.length >= 2 && typed.value !== filterStore.query.trim());

const places = ref([]);
const placesLoading = ref(false);
let placeTimer = null;
let placeCtrl = null;
watch(typed, (q) => {
  clearTimeout(placeTimer);
  placeCtrl?.abort();
  places.value = [];
  if (props.hideSearch || q.length < 3) { placesLoading.value = false; return; }
  placesLoading.value = true;
  placeTimer = setTimeout(async () => {
    placeCtrl = new AbortController();
    try {
      places.value = await searchPlaces(q, placeCtrl.signal);
      placesLoading.value = false;
    } catch { /* requête annulée (nouvelle frappe) ou hors ligne */ }
  }, 300);
});

const pickPlace = (place) => {
  places.value = [];
  filterStore.goToPlace(place);
};

const searchSpots = () => {
  filterStore.query = typed.value;
  filterStore.applyFilters();
};

// Champ vidé : on retire tout de suite le filtre par nom
const onInput = () => {
  if (!typed.value && filterStore.query) searchSpots();
};

const pressTimer = ref(null);
const pressTriggered = ref(false);

const startSourcePress = (value) => {
  pressTriggered.value = false;
  pressTimer.value = setTimeout(() => {
    pressTriggered.value = true;
    filterStore.toggleExcludedSource(value);
  }, 500);
};

const cancelSourcePress = (event) => {
  if (pressTimer.value) {
    clearTimeout(pressTimer.value);
    pressTimer.value = null;
  }
  if (pressTriggered.value && event) {
    event.preventDefault();
    event.stopPropagation();
  }
};
</script>

<template>
  <div class="filter__container" :class="{ active: filterUIStore.showContent && !hideSearch }">
    <div class="filter__wrapper" :class="{ active: filterUIStore.showContent && !hideSearch }">
      <div class="filter__search" v-if="!hideSearch">
        <label class="ios-search filter__field" :for="`${idPrefix}filter-q`">
          <font-awesome-icon :icon="['fas', 'magnifying-glass']" />
          <input :id="`${idPrefix}filter-q`" type="search" placeholder="City or spot name" autocomplete="off" enterkeyhint="search" @focus="filterUIStore.setShowContent(true)" v-model="text" @input="onInput" @keydown.enter.prevent="searchSpots" />
        </label>
        <button
          class="filter__search-close d-none"
          v-if="filterUIStore.showContent"
          @click="filterUIStore.setShowContent(false)"
          style="animation: fadeIn 0.1s ease-in"
        >
          Close
        </button>
      </div>

      <div class="filter__filters" v-show="filterUIStore.showContent || hideSearch">
        <div v-if="showSuggestions && !hideSearch" class="filter__suggest">
          <template v-if="typed.length >= 3">
            <p class="filter__suggest-head">Cities</p>
            <div class="filter__suggest-group">
              <button v-for="place in places" :key="place.key" type="button" class="filter__place" @click="pickPlace(place)">
                <font-awesome-icon :icon="['fas', 'location-dot']" />
                <span class="filter__place-name">{{ place.name }}</span>
                <span v-if="place.context" class="filter__place-context">{{ place.context }}</span>
              </button>
              <p v-if="!places.length" class="filter__place-empty">{{ placesLoading ? 'Searching…' : 'No city found' }}</p>
            </div>
          </template>
          <p class="filter__suggest-head">Spots</p>
          <div class="filter__suggest-group">
            <button type="button" class="filter__place" @click="searchSpots">
              <font-awesome-icon :icon="['fas', 'magnifying-glass']" />
              <span class="filter__place-name">Name contains “{{ typed }}”</span>
            </button>
          </div>
        </div>

        <template v-else>
        <div class="filter__group">
        <div v-for="(filterItems, filterKey) in filteredFilters" :key="filterKey" class="filter-section">
          <input class="filter__item" type="checkbox" :id="`${idPrefix}${filterKey.charAt(0).toUpperCase() + filterKey.slice(1)}`" />
          <label :for="`${idPrefix}${filterKey.charAt(0).toUpperCase() + filterKey.slice(1)}`">
            <p class="filter__item-content-title">
              <span class="filter__name">{{ filterKey.charAt(0).toUpperCase() + filterKey.slice(1) }}</span>
              <span class="filter__value">{{ trip.result && filterKey === 'countries' ? 'Not used for route' : filterStore.selectedCount(filterKey) ? `${filterStore.selectedCount(filterKey)} selected` : 'All' }}</span>
              <span class="close-item">
                <font-awesome-icon :icon="['fas', 'angle-left']" />
              </span>
            </p>

            <div class="filter__item-content">
              <div class="filter__item-input-container">
                <div
                  class="filter__item-input"
                  :class="{ excluded: filterKey === 'sources' && filterStore.isExcludedSource(value) }"
                  v-for="(label, value) in filterItems"
                  :key="value"
                  @dblclick.prevent="filterKey === 'sources' && filterStore.toggleExcludedSource(value)"
                  @touchstart="filterKey === 'sources' && startSourcePress(value)"
                  @touchend="filterKey === 'sources' && cancelSourcePress($event)"
                  @touchmove="filterKey === 'sources' && cancelSourcePress()"
                  @touchcancel="filterKey === 'sources' && cancelSourcePress()"
                  :title="filterKey === 'sources' ? 'Double-click (or long-press) to hide this source on the map' : ''"
                >
                  <input
                    type="checkbox"
                    :id="`${idPrefix}${filterKey}-${value}`"
                    :value="value"
                    @change="(event) => filterStore.handleFilterChange(event, filterKey)"
                    :checked="filterStore.selectedFilters[filterKey]?.includes(value) || (!filterStore.isCleared && label.toLowerCase() === 'france' && !filterStore.selectedFilters[filterKey])"
                  />
                  <label :for="`${idPrefix}${filterKey}-${value}`">{{ label }}</label>
                </div>
              </div>
            </div>
          </label>
        </div>
        </div>
        <div class="filter__results d-none" v-if="locationStore.totalLocations !== null && !trip.result">
          {{ Number(locationStore.totalLocations).toLocaleString('en-US') }} spot{{ locationStore.totalLocations !== 1 ? 's' : '' }} match
        </div>
        <button @click="filterStore.clearFilters" class="filter__clear">Reset filters</button>
        </template>
      </div>
    </div>
  </div>
</template>

<style lang="scss" scoped>
@use '../assets/styles/components/filters.scss' as *;
</style>
