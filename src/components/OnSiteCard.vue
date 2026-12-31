<script setup>
import SatelliteView from './SatelliteView.vue';
import { hasSatellite } from '@/utilities/satellite';
import { ref } from 'vue';
import { toast } from 'vue3-toastify';
import FieldStatus from './FieldStatus.vue';
import { onSite, later } from '@/utilities/proximity';
import { useExplorationStore } from '@/stores/exploration';
import { usePositionStore } from '@/stores/position';
import { useMapStore } from '@/stores/map';
import { useFavoritesStore } from '@/stores/favorites';
import { useLocationStore } from '@/stores/location';

const exploration = useExplorationStore();
const position = usePositionStore();
const mapStore = useMapStore();
const favoritesStore = useFavoritesStore();
const locationStore = useLocationStore();
const broken = ref(false);
const noSatellite = ref(false);

const onUpdated = (updated) => {
  exploration.patchSpot(updated.id, updated);
  mapStore.applyStatus(updated);
  const row = favoritesStore.locationsListItems?.list?.find((l) => l.id === updated.id);
  if (row) Object.assign(row, updated);
  onSite.value = null;
  if (!updated.pendingSync) toast.success(`${updated.name || 'Spot'} marked ${updated.status}`, { position: toast.POSITION.TOP_CENTER, autoClose: 2000, theme: 'dark' });
};

const onRemoved = (id) => {
  exploration.spots = exploration.spots.filter((l) => l.id !== id);
  mapStore.locations = mapStore.locations.filter((l) => l.id !== id);
  mapStore.syncCache(id, null);
  locationStore.locationsList = (locationStore.locationsList || []).filter((l) => l.id !== id);
  const items = favoritesStore.locationsListItems;
  if (Array.isArray(items?.list)) items.list = items.list.filter((l) => l.id !== id);
  onSite.value = null;
};
</script>

<template>
  <div class="ios-sheet-backdrop on-site" @click.self="later">
    <div class="ios-action-sheet" role="dialog" aria-labelledby="on-site-name">
      <div class="ios-action-sheet__group on-site__card">
        <div class="on-site__head">
          <img v-if="!broken && (onSite.image || onSite.image_maps)" class="on-site__img" :src="onSite.image || onSite.image_maps" alt="" @error="broken = true" />
          <span v-else-if="hasSatellite(onSite) && !noSatellite" class="on-site__img on-site__img--sat"><SatelliteView :key="onSite.id" :location="onSite" @unavailable="noSatellite = true" /></span>
          <span v-else class="on-site__img on-site__img--empty"><font-awesome-icon :icon="['fas', 'image']" /></span>
          <div class="on-site__text">
            <small>You're on site</small>
            <h3 id="on-site-name">{{ onSite.name || 'Unnamed spot' }}</h3>
            <span>{{ position.labelTo(onSite) }} away</span>
          </div>
        </div>
        <FieldStatus :key="onSite.id" :item="onSite" @updated="onUpdated" @removed="onRemoved" />
      </div>
      <button class="ios-action-sheet__btn ios-action-sheet__cancel" @click="later">Later</button>
    </div>
  </div>
</template>

<style lang="scss">
@use '@/assets/styles/base.scss' as *;
.ios-action-sheet__group.on-site__card { gap: 14px; padding: 14px; }
.on-site {
  &__head { display: flex; align-items: center; gap: 12px; min-width: 0; }
  &__img { flex: none; width: 64px; height: 64px; border-radius: 10px; object-fit: cover; background: $bg-3; }
  &__img--sat { position: relative; overflow: hidden; }
  &__img--empty { display: grid; place-items: center; color: $label-3; font-size: 22px; }
  &__text {
    min-width: 0; display: grid; gap: 2px;
    small { font: 600 12px $font-body; color: $primary; text-transform: uppercase; letter-spacing: 0.04em; }
    h3 { margin: 0; font: 600 17px/22px $font-body; color: $label; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
    span { font: 400 14px $font-body; color: $label-2; font-variant-numeric: tabular-nums; }
  }
}
</style>
