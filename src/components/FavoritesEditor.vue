<script setup>
import { copyText } from '@/utilities/copyText';
import { ref } from 'vue';
import { useFavoritesStore } from '@/stores/favorites';
import FavoritesFriend from './FavoriteFriend.vue';
import { toast } from 'vue3-toastify';

// Actions d'une liste, présentées en feuille d'actions iOS
const favoritesStore = useFavoritesStore();
const props = defineProps({ favorite: Object });
const emit = defineEmits(['close']);
const sharing = ref(false);
const confirmDelete = ref(false);
const TOAST = { position: toast.POSITION.TOP_CENTER, autoClose: 1200, theme: 'dark' };

const isPublic = ref(props.favorite.share === 1);
let saving = false;
const togglePublic = async () => {
    if (saving) return;
    saving = true;
    isPublic.value = !isPublic.value;
    try {
        await favoritesStore.updatePrivacy(props.favorite.id);
    } catch {
        isPublic.value = !isPublic.value;
        toast.error('Could not change this list', TOAST);
    } finally {
        saving = false;
    }
};
const copyLink = () => {
    copyText(`${window.location.origin}/favorites/${props.favorite.id}`)
        .then(() => toast.success('Link copied', TOAST))
        .catch(() => toast.error('Could not copy the link', TOAST));
    emit('close');
};
const deleteFavorite = async () => {
    if (!confirmDelete.value) {
        confirmDelete.value = true;
        return;
    }
    await favoritesStore.deleteList(props.favorite.id);
    emit('close');
};
</script>

<template>
    <div class="ios-action-sheet" role="dialog" :aria-label="`${favorite.name} actions`" v-swipe-close="() => emit('close')">
        <div class="ios-action-sheet__group">
            <p class="ios-action-sheet__title">{{ favorite.name }}</p>
            <template v-if="!sharing">
                <router-link class="ios-action-sheet__btn" :to="`/favorites/${favorite.id}`" @click="emit('close')"><font-awesome-icon :icon="['fas', 'arrow-right']" />Open list</router-link>
                <template v-if="favorite.name !== 'like'">
                    <button class="ios-action-sheet__btn fav-public" role="switch" aria-label="Public list" :aria-checked="isPublic" @click="togglePublic">
                        <font-awesome-icon :icon="['fas', isPublic ? 'lock-open' : 'lock']" />
                        <span class="fav-public__text">{{ isPublic ? 'Public' : 'Private' }}<small>{{ isPublic ? 'Anyone with the link can see it' : 'Only its members can see it' }}</small></span>
                        <span class="ios-switch" :class="{ on: isPublic }"></span>
                    </button>
                    <button class="ios-action-sheet__btn" @click="sharing = true"><font-awesome-icon :icon="['fas', 'user-plus']" />People<span class="fav-people__count">{{ favorite.users?.length || 1 }}</span></button>
                    <button v-if="isPublic" class="ios-action-sheet__btn" @click="copyLink"><font-awesome-icon :icon="['fas', 'link']" />Copy link</button>
                    <button class="ios-action-sheet__btn is-danger" @click="deleteFavorite"><font-awesome-icon :icon="['fas', 'trash']" />{{ confirmDelete ? 'Tap again to delete' : 'Delete list' }}</button>
                </template>
            </template>
            <div v-else class="ios-action-sheet__share">
                <FavoritesFriend :favorite="favorite" />
            </div>
        </div>
        <button class="ios-action-sheet__btn ios-action-sheet__cancel" @click="sharing ? (sharing = false) : emit('close')">{{ sharing ? 'Back' : 'Cancel' }}</button>
    </div>
</template>
