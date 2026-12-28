<script setup>
import { ref, onMounted, onBeforeUnmount, computed, watch, nextTick } from 'vue';
import { useAuthStore } from '@/stores/auth';
import { useRoute } from 'vue-router';
import Title from '@/components/Title.vue';
import { useFavoritesStore } from '@/stores/favorites';
import { useMapStore } from '@/stores/map';
import { useExplorationStore } from '@/stores/exploration';
import { usePositionStore } from '@/stores/position';
import { toast } from 'vue3-toastify';
import { optimizeRoute, googleLegs, wazeUrl } from '@/utilities/route';
import { formatDistance } from '@/utilities/field';


import SpotGrid from '@/components/SpotGrid.vue';
import LocationCardDisplay from '@/components/LocationCardDisplay.vue';
import PreLoader from '../components/PreLoader.vue';
import MapHeader from '@/components/MapHeader.vue';


const route = useRoute();
const favoritesStore = useFavoritesStore();
const mapStore = useMapStore();
const authStore = useAuthStore();

const listItems = computed(() => favoritesStore.locationsListItems.list || []);
// Itinéraire calculé : la liste s'affiche dans l'ordre de passage
const route_ = ref(null);
const locationsListItems = computed(() => {
    if (!route_.value) return listItems.value;
    const rank = new Map(route_.value.order.map((s, i) => [s.id, i]));
    return [...listItems.value].sort((a, b) => (rank.get(a.id) ?? 1e9) - (rank.get(b.id) ?? 1e9));
});
const stops = computed(() => (route_.value ? new Map(route_.value.order.map((s, i) => [s.id, i + 1])) : null));
const selectedLocation = ref(null);
const isLoading = computed(() => favoritesStore.loading);

function showLocationCardDisplay(location) {
    selectedLocation.value = location;
}

// Visiteur non connecté (lien de partage) : uniquement la carte avec les points de la liste
const loggedIn = computed(() => !!authStore.token);
const sharedMissing = ref(false);
// session expirée sans réseau : la liste explorée est ouverte depuis sa copie hors ligne (voir router.js)
const offlineGuest = ref(false);
const syncOnline = () => { offlineGuest.value = !loggedIn.value && navigator.onLine === false; };
syncOnline();
window.addEventListener('online', syncOnline);
window.addEventListener('offline', syncOnline);
onBeforeUnmount(() => { window.removeEventListener('online', syncOnline); window.removeEventListener('offline', syncOnline); });

onMounted(async () => {
    const id = route.params.id;
    if (!loggedIn.value) {
        mapStore.sharedLoaded = false;
        mapStore.setType('shared', id);
        await nextTick();
        if (id) await favoritesStore.getFavorites(id);
        sharedMissing.value = !locationsListItems.value.length;
        mapStore.locations = [...locationsListItems.value];
        return;
    }
    if (id) await favoritesStore.getFavorites(id);
    mapStore.setType('favorite', id);
});

const exploration = useExplorationStore();
const listId = computed(() => route.params.id);
const isExploring = computed(() => exploration.active?.favoriteId === listId.value);
const listStatus = ref('upcoming');
const position = usePositionStore();
const starting = ref(false);
const STATUS = { in_progress: 'In progress', finished: 'Explored' };
// Une seule exploration à la fois : bloquée si une autre liste est en cours
const otherRunning = computed(() => !!exploration.active && !isExploring.value);

watch(() => favoritesStore.locationsListItems, (l) => {
    listStatus.value = l?.status || 'upcoming';
}, { immediate: true });

const toggleExploration = async () => {
    if (otherRunning.value) return;
    if (isExploring.value) {
        await exploration.end();
        listStatus.value = 'finished';
    } else {
        // Localisation obligatoire : le tap déclenche le prompt si elle n'est pas encore autorisée
        if (starting.value) return;
        starting.value = true;
        const ok = await position.request();
        starting.value = false;
        if (!ok) {
            const why = { insecure: 'Location needs a secure (HTTPS) connection.', denied: 'Location is blocked. Allow it in your browser settings to start.' }[position.error] || 'Unable to get your location. Try again outside.';
            toast.error(why, { position: toast.POSITION.TOP_CENTER, autoClose: 3500, theme: 'dark' });
            return;
        }
        await exploration.start(listId.value);
        listStatus.value = 'in_progress';
        mapStore.open = true;
    }
};

// Itinéraire : spots pas encore visités (tous s'ils le sont tous), depuis la position si on l'a
const routing = ref(false);
const routable = computed(() => listItems.value.filter((s) => Number.isFinite(Number(s.lat)) && Number.isFinite(Number(s.lon))));
const planRoute = async () => {
    if (route_.value) { route_.value = null; return; }
    routing.value = true;
    if (!position.pos) await position.request();
    routing.value = false;
    const todo = routable.value.filter((s) => !s.status);
    const { order, meters } = optimizeRoute(todo.length ? todo : routable.value, position.pos);
    route_.value = { order, meters, fromHere: !!position.pos };
};
const legs = computed(() => (route_.value ? googleLegs(route_.value.order) : []));
const openUrl = (url) => window.open(url, '_blank', 'noopener');
const openWaze = () => openUrl(wazeUrl(route_.value.order[0]));
watch(listItems, () => { route_.value = null; });

// Carte hors ligne de l'exploration en cours
const offPct = computed(() => (exploration.offline.total ? Math.round((exploration.offline.done / exploration.offline.total) * 100) : 0));

const listName = computed(() => favoritesStore.locationsListItems.name || 'No List Name');
</script>

<template>
  <template v-if="loggedIn">
    <Title :title="listName" :backgroundTransparent="false" />
    <MapHeader class="small-header" />

    <!-- En-tête de liste : résumé + bouton d'exploration -->
    <div class="list-head" v-if="!isLoading && locationsListItems.length">
        <p class="list-head__meta">
            {{ locationsListItems.length }} spot{{ locationsListItems.length === 1 ? '' : 's' }}
            <span v-if="STATUS[isExploring ? 'in_progress' : listStatus]" class="list-badge" :class="isExploring ? 'is-live' : 'is-done'">{{ STATUS[isExploring ? 'in_progress' : listStatus] }}</span>
        </p>
        <div class="list-head__actions">
            <button class="list-head__go" :class="{ on: isExploring }" :disabled="otherRunning" @click="toggleExploration">
                <font-awesome-icon :icon="['fas', isExploring ? 'xmark' : 'compass']" />
                {{ isExploring ? 'End exploration' : starting ? 'Locating…' : 'Start exploration' }}
            </button>
            <button v-if="routable.length > 1" class="list-head__go list-head__go--2" :class="{ active: route_ }" @click="planRoute">
                <font-awesome-icon :icon="['fas', route_ ? 'xmark' : 'diamond-turn-right']" />
                {{ route_ ? 'Clear route' : routing ? 'Locating…' : 'Route' }}
            </button>
        </div>
        <p v-if="otherRunning" class="list-head__note">"{{ exploration.active.name }}" is being explored. End it first.</p>

        <div v-if="route_" class="list-route">
            <p class="list-route__sum">
                {{ route_.order.length }} stops · {{ formatDistance(route_.meters) }} as the crow flies{{ route_.fromHere ? ' from you' : '' }}
            </p>
            <div class="list-route__open">
                <button v-if="legs.length === 1" @click="openUrl(legs[0].url)">Google Maps<small>all stops</small></button>
                <button @click="openWaze">Waze<small>next stop</small></button>
            </div>
            <!-- plus de 9 arrêts : un lien Google Maps par étape, à ouvrir l'un après l'autre -->
            <div v-if="legs.length > 1" class="list-route__legs">
                <span class="list-route__legs-label">Google Maps, in {{ legs.length }} parts</span>
                <button v-for="(leg, i) in legs" :key="i" @click="openUrl(leg.url)">
                    <span>Part {{ i + 1 }}</span><small>stops {{ leg.from }}–{{ leg.to }}</small>
                </button>
            </div>
        </div>

        <div v-if="isExploring" class="list-offline" :class="`is-${exploration.offline.state}`">
            <font-awesome-icon :icon="['fas', exploration.offline.state === 'ready' ? 'check' : 'cloud-arrow-down']" class="list-offline__icon" />
            <span class="list-offline__text">
                <template v-if="exploration.offline.state === 'ready'">Map saved for offline use</template>
                <template v-else-if="exploration.offline.state === 'saving'">Saving map… {{ offPct }}%</template>
                <template v-else-if="exploration.offline.state === 'error'">{{ exploration.offline.error }}</template>
                <template v-else>Save the map of this area for when there's no signal<small> ≈ {{ exploration.offlinePlan.mb }} MB</small></template>
            </span>
            <button v-if="exploration.offline.state === 'saving'" @click="exploration.cancelOffline()">Stop</button>
            <button v-else-if="exploration.offline.state !== 'ready'" @click="exploration.saveOffline()">{{ exploration.offline.state === 'error' ? 'Retry' : 'Save' }}</button>
            <span v-if="exploration.offline.state === 'saving'" class="list-offline__bar" :style="{ width: offPct + '%' }"></span>
        </div>
    </div>

    <transition name="fade" mode="out-in">
        <PreLoader msg="List" v-if="isLoading" key="preloader" /> 
    </transition>

    <div v-if="!isLoading && !locationsListItems.length" class="empty-state">
        <font-awesome-icon :icon="['fas', 'heart']" class="empty-state__icon" />
        <p>This list is empty. Open a spot and tap Save to add it here.</p>
        <router-link to="/locations" class="ios-pill ios-pill--tint" @click="mapStore.open = true">Browse the map</router-link>
    </div>
    <SpotGrid v-else class="favorites-containers" :items="locationsListItems" :stops="stops" @open-location="showLocationCardDisplay" />

    <LocationCardDisplay 
        v-if="selectedLocation" 
        :location="selectedLocation" 
        @close="selectedLocation = null"
    />
  </template>
  <template v-else>
    <div class="share-chip">
      <img src="/logox192.png" alt="" />
      <span class="share-chip__title">{{ favoritesStore.locationsListItems.name || 'Shared list' }}<small v-if="locationsListItems.length"> · {{ locationsListItems.length }} spots</small></span>
      <router-link to="/" class="share-chip__login">Log in</router-link>
    </div>
    <p v-if="offlineGuest" class="share-note">Offline copy of your exploration. Log in again once you're back online.</p>
    <p v-else-if="sharedMissing && !isLoading" class="share-note">This list is private, or it doesn't exist anymore.</p>
    <!-- Vue liste (carte fermée) : les spots de la liste, fiche simplifiée au tap -->
    <div v-if="!mapStore.open && locationsListItems.length" class="guest-list">
      <SpotGrid class="favorites-containers" :items="locationsListItems" @open-location="showLocationCardDisplay" />
    </div>
    <LocationCardDisplay v-if="selectedLocation && !mapStore.open" :location="selectedLocation" @close="selectedLocation = null" />
    <button v-if="locationsListItems.length" class="view-toggle view-toggle--guest" @click="mapStore.open = !mapStore.open" :aria-label="mapStore.open ? 'Show as list' : 'Show on map'">
      <font-awesome-icon :icon="['fas', mapStore.open ? 'list-ul' : 'map-location-dot']" />
      {{ mapStore.open ? 'List' : 'Map' }}
    </button>
  </template>
</template>

<style lang="scss">
@use '../assets/styles/components/locationList.scss' as *;
</style>
