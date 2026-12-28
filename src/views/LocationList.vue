<script setup>
import { ref, onMounted, computed } from 'vue';
import { useLocationStore } from '@/stores/location';
import { useMapStore } from '@/stores/map';
import SpotGrid from '@/components/SpotGrid.vue';
import LocationCardDisplay from '@/components/LocationCardDisplay.vue';
import Filters from '@/components/Filters.vue';
import PreLoader from '../components/PreLoader.vue';
import MapHeader from '@/components/MapHeader.vue';
import { useFilterStore } from '@/stores/filter';

const locationStore = useLocationStore();
const mapStore = useMapStore();

const locationsList = computed(() => locationStore.locationsList);
const isLoading = computed(() => locationStore.loading);
const selectedLocation = ref(null);

// Aucun résultat : filtres trop serrés (on propose de les retirer) ou pays encore sans spot
const filterStore = useFilterStore();
const isEmpty = computed(() => !isLoading.value && locationStore.totalLocations !== null && !locationsList.value.length);
const narrowed = computed(() => !!filterStore.query.trim() || filterStore.excludedSources.length > 0
  || Object.entries(filterStore.selectedFilters).some(([k, v]) => k !== 'countries' && (Array.isArray(v) ? v.length : v)));
const addLocation = () => window.dispatchEvent(new Event('a2:add-location'));
const loadMoreTrigger = ref(null);

function showLocationCardDisplay(location) {
  selectedLocation.value = location;
}

function setupInfiniteScroll() {
  const observer = new IntersectionObserver(
    (entries) => {
      const trigger = entries[0];
      if (trigger.isIntersecting && !isLoading.value && locationStore.locationsList.length) {
        locationStore.fetchNextPage();
      }
    },
    {
      rootMargin: '100px',
    },
  );

  if (loadMoreTrigger.value) {
    observer.observe(loadMoreTrigger.value);
  }

  return () => observer.disconnect();
}

onMounted(() => {
  // locationStore.fetchLocations(1);
  mapStore.setType('location');
  setupInfiniteScroll();
});
</script>

<template>
  <Filters class="d-none" />
  <MapHeader />

  <transition name="fade" mode="out-in">
    <PreLoader msg="Locations" v-if="isLoading && locationsList.length === 0" key="preloader" />
  </transition>

  <div v-if="isEmpty" class="empty-state">
    <font-awesome-icon :icon="['fas', narrowed ? 'sliders' : 'map-pin']" class="empty-state__icon" />
    <template v-if="narrowed">
      <p>No spot matches these filters.</p>
      <button class="ios-pill ios-pill--tint" @click="filterStore.clearFilters()">Clear filters</button>
    </template>
    <template v-else>
      <p>No spot in this country yet. Pick another country in the filters, or add the first one.</p>
      <button class="ios-pill ios-pill--tint" @click="addLocation">Add a location</button>
    </template>
  </div>
  <SpotGrid v-else :items="locationsList" @open-location="showLocationCardDisplay" />
  <div ref="loadMoreTrigger" class="load-more-trigger"></div>

  <LocationCardDisplay v-if="selectedLocation" :location="selectedLocation" @close="selectedLocation = null" />

  <div v-if="isLoading && locationsList.length > 0" class="loading-more">
    <svg class="loading-svg" viewBox="0 0 50 50">
      <circle class="path" cx="25" cy="25" r="20" fill="none" stroke-width="5"></circle>
    </svg>
  </div>
</template>

<style lang="scss">
@use '../assets/styles/components/locationList.scss' as *;
</style>
