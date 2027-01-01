<script setup>
import { copyText } from '@/utilities/copyText';
import { wazeUrl } from '@/utilities/route';
import { openMapApp } from '@/utilities/openApp';
import { isDemo } from '@/demo/session';
const demo = isDemo();
import { computed, defineAsyncComponent, ref } from 'vue';
import { apiImage } from '@/utilities/apiImage';
import { toast } from 'vue3-toastify';
import { useAuthStore } from '@/stores/auth';
import { useLocationStore } from '@/stores/location';
import { useFavoritesStore } from '@/stores/favorites';
import FavoritesModal from './FavoriteModal.vue';
import LocationEdit from './LocationEdit.vue';
import UserRoleBadge from './UserRoleBadge.vue';
import ImagePlaceholder from './ImagePlaceholder.vue';
import FieldStatus from './FieldStatus.vue';
import LocationNotes from './LocationNotes.vue';
import ImageSlider from './ImageSlider.vue';
import SatelliteView from './SatelliteView.vue';
import { hasSatellite } from '@/utilities/satellite';
import { usePositionStore } from '@/stores/position';
import { desktopQuery } from '@/utilities/deskPanel';
import { useExplorationStore } from '@/stores/exploration';
const props = defineProps({
    location: Object,
    // palier d'ouverture sur mobile : 'medium' (moitié d'écran, la carte reste visible) ou 'large'
    detent: { type: String, default: 'large' },
});
const current = ref(props.detent);

const AerialViewer = defineAsyncComponent(() => import('./AerialViewer.vue'));
const aerial = ref(false);
const hasPosition = computed(() => !props.location.fake && props.location.lat != null && props.location.lon != null);

const imageError = ref(false);
const noSatellite = ref(false);
const avatarBroken = ref(false);
const position = usePositionStore();
// Statut terrain : l'objet vient de la liste du store, on le met à jour en place
const emit = defineEmits(['close', 'deleted', 'status-updated']);
const closing = ref(false);
const close = () => {
    if (!desktopQuery.matches) return emit('close');
    closing.value = true;
};
const exploration = useExplorationStore();
const onStatusUpdated = (updated) => {
    Object.assign(props.location, updated);
    exploration.patchSpot(props.location.id, { status: props.location.status });
    emit('status-updated', { ...props.location });
};
// Point masqué (« Bullshit ») : on le retire des listes affichées et on ferme la fiche
const locationStore = useLocationStore();
const favoritesStore = useFavoritesStore();
const onRemoved = (id) => {
    locationStore.locationsList = (locationStore.locationsList || []).filter((l) => l.id !== id);
    const items = favoritesStore.locationsListItems;
    if (Array.isArray(items?.list)) items.list = items.list.filter((l) => l.id !== id);
    emit('deleted', id);
    close();
};
const authStore = useAuthStore();
const isAdmin = computed(() => authStore.userProfile?.isAdmin || false);
const userId = computed(() => authStore.userProfile?.id || null);

// COPY LINK
const copyLink = (id) => {
    if (id) {
        const url = `${window.location.origin}/location/${id}`;
        copyText(url).then(() => {
            toast.success('Link copied to clipboard!', { position: toast.POSITION.TOP_CENTER, autoClose: 1000, pauseOnHover: true, theme: 'dark' });
        }).catch(err => {
            toast.error('Failed to copy link', { position: toast.POSITION.TOP_CENTER, autoClose: 1000, pauseOnHover: true, theme: 'dark' });
        });
    }
};

// Tuiles Save / More : un tap n'importe où sur la tuile déclenche son bouton (pas seulement sur l'icône)
const SLOT_TRIGGER = '.favorite-modal__trigger, .location-edit-trigger';
const tapSlot = (e) => {
    if (e.target.closest(SLOT_TRIGGER)) return; // tap direct sur le bouton : il gère déjà
    e.currentTarget.querySelector(SLOT_TRIGGER)?.click();
};

const handleImageError = () => {
    imageError.value = true;
};

const canEdit = computed(() => !demo && userId.value && (isAdmin.value || props.location.userId === userId.value));
const coords = computed(() => `${Number(props.location.lat).toFixed(5)}, ${Number(props.location.lon).toFixed(5)}`);
// Itinéraire : toujours Google Maps (l'app s'ouvre si elle est installée, sinon le site)
const directionsUrl = computed(() => `https://www.google.com/maps/dir/?api=1&destination=${props.location.lat},${props.location.lon}`);
const copyCoords = () => {
    copyText(coords.value).then(() => toast.success('Coordinates copied', { position: toast.POSITION.TOP_CENTER, autoClose: 1000, theme: 'dark' })).catch(() => {});
};

const googleMapsUrl = computed(() => {
    return `https://www.google.com/maps?t=k&q=${props.location.lat},${props.location.lon}`;
});

const wazeLink = computed(() => wazeUrl(props.location));

const contributor = computed(() => {
    if (props.location?.userId && props.location?.userUsername) {
        return {
            name: props.location.userUsername,
            image: apiImage(props.location.userImage),
            isUser: true,
        };
    }
    return {
        name: props.location?.contributorHidden ? 'Private member' : 'A2urbex',
        image: '/logox192.png',
        isUser: false,
    };
});
</script>

<template>
    <!-- Monté dans <body> partout (carte et listes) : dans .content, le défilement de la page volait le geste « glisser pour fermer » -->
    <Teleport to="body">
    <div v-if="location">
        <div class="ld-backdrop" :class="{ 'is-clear': current === 'medium' }" @click="close"></div>
        <transition name="translate" mode="out-in" appear>
            <div class="location-card-display ld" :class="{ 'is-closing': closing }" v-swipe-close="{ close: () => $emit('close'), detents: true, start: detent, onDetent: (d) => (current = d) }" @animationend.self="closing && emit('close')">
                <span class="ld-grabber"></span>
                <span class="ld-more" aria-hidden="true"></span>
                <!-- Partager / fermer : collés en haut de la fiche, toujours visibles même quand on fait défiler (notes…) -->
                <div class="ld-float">
                    <div class="ld-media__buttons">
                        <button class="ld-round" @click="copyLink(location.id)" aria-label="Copy link"><font-awesome-icon :icon="['fas', 'arrow-up-from-bracket']" /></button>
                        <button class="ld-round" @click="close" aria-label="Close"><font-awesome-icon :icon="['fas', 'xmark']" /></button>
                    </div>
                </div>
                <div class="ld-media">
                    <!-- Photo + vue Google Maps : défilables quand les deux existent -->
                    <div v-if="location.image && location.image_maps" class="location-card-display__slider">
                        <ImageSlider :images="[location.image, location.image_maps]" />
                    </div>
                    <img v-else-if="!imageError && (location.image || location.image_maps)" :src="location.image || location.image_maps" alt="" @error="handleImageError">
                    <SatelliteView v-else-if="hasSatellite(location) && !noSatellite" :location="location" :zoom="18" credit @unavailable="noSatellite = true" />
                    <ImagePlaceholder v-else />
                </div>

                <div class="ld-body">
                    <header class="ld-head">
                        <p class="location-card-display__fake" v-if="location.fake">Demo data · this place does not exist</p>
                        <h2>{{ location.name || 'Unnamed spot' }}</h2>
                        <p class="ld-sub">
                            <span class="ld-sub__type">{{ location.categoryName ? location.categoryName : 'Unknown type' }}</span>
                            <template v-if="position.pos"> · {{ position.labelTo(location) }} away</template>
                        </p>
                    </header>

                    <div class="ld-actions" data-peek>
                        <a class="ld-action ld-action--primary" :href="directionsUrl" target="_blank" rel="noopener" @click="openMapApp(directionsUrl, $event)">
                            <font-awesome-icon :icon="['fas', 'diamond-turn-right']" /><span>Directions</span>
                        </a>
                        <a class="ld-action" :href="wazeLink" target="_blank" rel="noopener" @click="openMapApp(wazeLink, $event)">
                            <font-awesome-icon :icon="['fab', 'waze']" /><span>Waze</span>
                        </a>
                        <div v-if="userId" class="ld-action ld-action--slot" @click="tapSlot"><FavoritesModal :fids="location.fids" :id="location.id" /><span>Save</span></div>
                        <div v-if="canEdit" class="ld-action ld-action--slot" @click="tapSlot"><LocationEdit :location="location" @close="close" @deleted="(id) => $emit('deleted', id)" /><span>More</span></div>
                        <button v-else class="ld-action" @click="copyLink(location.id)"><font-awesome-icon :icon="['fas', 'link']" /><span>Link</span></button>
                    </div>

                    <FieldStatus v-if="userId" data-peek :key="location.id" :item="location" @updated="onStatusUpdated" @removed="onRemoved" />

                    <!-- Notes privées : superusers (leur note) et admins (toutes) -->
                    <LocationNotes v-if="userId && !demo && authStore.userProfile?.isSuperUser" :key="`notes-${location.id}`" :location-id="location.id" />

                    <div class="ios-group">
                        <router-link v-if="contributor.isUser && userId" :to="`/profile/${location.userId}`" class="ios-row">
                            <img v-if="contributor.image && !avatarBroken" :src="contributor.image" alt="" class="ld-avatar" @error="avatarBroken = true" />
                            <span v-else class="ld-avatar ld-avatar--initials">{{ (contributor.name || '?').split(/\s+/).map((w) => w[0]).join('').slice(0, 2).toUpperCase() }}</span>
                            <span class="ios-row__label">Added by</span>
                            <span class="ios-row__value">{{ contributor.name }}</span>
                            <svg class="ios-chev" viewBox="0 0 8 13" aria-hidden="true"><path d="M1.4 0 0 1.4 5.1 6.5 0 11.6 1.4 13l6.5-6.5Z" /></svg>
                        </router-link>
                        <div v-else class="ios-row">
                            <img v-if="contributor.image && !avatarBroken" :src="contributor.image" alt="" class="ld-avatar" @error="avatarBroken = true" />
                            <span v-else class="ld-avatar ld-avatar--initials">{{ (contributor.name || '?').split(/\s+/).map((w) => w[0]).join('').slice(0, 2).toUpperCase() }}</span>
                            <span class="ios-row__label">Added by</span>
                            <span class="ios-row__value">{{ contributor.name }}</span>
                        </div>
                        <button class="ios-row" @click="copyCoords">
                            <span class="ld-row-icon"><font-awesome-icon :icon="['fas', 'location-dot']" /></span>
                            <span class="ios-row__label">Coordinates</span>
                            <span class="ios-row__value ld-mono">{{ coords }}</span>
                        </button>
                        <button v-if="hasPosition" class="ios-row" @click="aerial = true">
                            <span class="ld-row-icon"><font-awesome-icon :icon="['fas', 'layer-group']" /></span>
                            <span class="ios-row__label">Aerial views</span>
                            <span class="ios-row__value">Past, infrared, laser</span>
                            <svg class="ios-chev" viewBox="0 0 8 13" aria-hidden="true"><path d="M1.4 0 0 1.4 5.1 6.5 0 11.6 1.4 13l6.5-6.5Z" /></svg>
                        </button>
                        <a class="ios-row" :href="googleMapsUrl" target="_blank" rel="noopener" @click="openMapApp(googleMapsUrl, $event)">
                            <span class="ld-row-icon"><font-awesome-icon :icon="['fas', 'earth-europe']" /></span>
                            <span class="ios-row__label">Google satellite</span>
                            <svg class="ios-chev" viewBox="0 0 8 13" aria-hidden="true"><path d="M1.4 0 0 1.4 5.1 6.5 0 11.6 1.4 13l6.5-6.5Z" /></svg>
                        </a>
                    </div>
                </div>
            </div>
        </transition>
        <AerialViewer v-if="aerial" :location="location" @close="aerial = false" />
    </div>
    </Teleport>
</template>

<style lang="scss">
@use '../assets/styles/components/locationCardDisplay.scss' as *;
</style>
