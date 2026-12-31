<script setup>
import { isDeskPanel, isDeskWindow, mapPage, desktopQuery } from '@/utilities/deskPanel';
import { forceAppUpdate } from '@/utilities/appUpdate';
import HeaderComponent from '@/components/Header.vue';
import MapComponent from '@/components/Map.vue';
import AddLocationComponent from '@/components/LocationAdd.vue';
import PwaGate from '@/components/PwaGate.vue';
import NotifyPrompt from '@/components/NotifyPrompt.vue';
import OnSiteCard from '@/components/OnSiteCard.vue';
import PullIndicator from '@/components/PullIndicator.vue';
import { startPullRefresh } from '@/utilities/pullRefresh';
import { useAuthStore } from '@/stores/auth';
import { useExplorationStore } from '@/stores/exploration';
import { usePositionStore } from '@/stores/position';
import { startProximityAlerts, onSite } from '@/utilities/proximity';
import { startViewportLock } from '@/utilities/viewportLock';
import { startVisitSync } from '@/utilities/offlineVisits';
import { isDemo } from '@/demo/session';
import { ref, computed, watch, onMounted } from 'vue';
import { useVersionStore } from '@/stores/version';
import { useUIStore } from '@/stores/ui';
import { useRouter } from 'vue-router';

const showAddLocation = ref(false);
const showUpdatePopup = ref(false);
const versionStore = useVersionStore();
const uiStore = useUIStore();
const router = useRouter();
const authStore = useAuthStore();
const demo = isDemo();
const explorationStore = useExplorationStore();

const positionStore = usePositionStore();
startProximityAlerts();
startViewportLock(router);
startVisitSync();
startPullRefresh();
if (isDemo()) {
  document.body.classList.add('is-demo');
  const robots = document.createElement('meta');
  robots.name = 'robots';
  robots.content = 'noindex, nofollow';
  document.head.appendChild(robots);
}
watch(() => explorationStore.active, (a) => {
  document.body.classList.toggle('exploring', !!a);
  if (a) positionStore.start();
  else positionStore.stop();
}, { immediate: true });

// "Add a location" depuis l'onglet Profil
window.addEventListener('a2:add-location', () => { showAddLocation.value = true; });

// Rôle changé par un admin : le profil se met à jour au retour au premier plan, sans reconnexion
document.addEventListener('visibilitychange', () => {
  if (!document.hidden && authStore.token) authStore.fetchUserProfile().catch(() => {});
});

// Dès l'ouverture (connecté) : on demande la localisation une fois. Ensuite elle sert au pays par défaut
// et au bouton « ma position » de la carte (sans nouvelle question).
const askLocationOnce = () => {
  if (!authStore.token || isDemo() || !navigator.geolocation) return;
  navigator.geolocation.getCurrentPosition(() => {}, () => {}, { timeout: 15000, maximumAge: 600000 });
};

watch(() => authStore.token, (token) => {
  if (token) askLocationOnce();
  if (token) explorationStore.fetch().then(() => {
    const a = explorationStore.active;
    // mobile : l'exploration impose sa liste ; sur ordinateur, on laisse fermer le panneau (carte globale)
    if (a && router.currentRoute.value.path === '/locations' && !desktopQuery.matches) router.replace(`/favorites/${a.favoriteId}`);
  });
  else explorationStore.active = null;
}, { immediate: true });

const toggleAddLocation = () => {
  showAddLocation.value = !showAddLocation.value;
};

watch(
  () => uiStore.isTransitioning,
  (newValue) => {
    const appElement = document.getElementById('app');
    if (appElement) {
      if (newValue) {
        appElement.classList.add('is-transitioning');
      } else {
        appElement.classList.remove('is-transitioning');
      }
    }
  },
);

// Accueil : jamais de header, même avec le token fictif de la démo
const onHome = computed(() => router.currentRoute.value.path === '/');

// Ordinateur : pages dans un panneau à droite, carte au centre (classe sur <body>)
const deskWindow = ref(false);
const closeWindow = () => router.push(mapPage.value);
window.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape' || !deskWindow.value || e.defaultPrevented) return;
  if (/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName) || document.querySelector('.ui-dialog-backdrop, .ios-sheet-backdrop, .pwa-gate, .ld')) return;
  closeWindow();
});
const syncDeskPanel = () => {
  const { path } = router.currentRoute.value;
  deskWindow.value = isDeskWindow(path, !!authStore.token);
  document.body.classList.toggle('desk-window', deskWindow.value);
  document.body.classList.toggle('desk-panel', !deskWindow.value && isDeskPanel(path, !!authStore.token));
  if (path === '/locations' || path.startsWith('/favorites')) mapPage.value = path;
  // visiteur (lien partagé) ou accueil (démo) : pas de barre latérale, donc pas de place à lui réserver
  document.body.classList.toggle('guest', !authStore.token || onHome.value);
};
watch(() => [router.currentRoute.value.path, authStore.token], syncDeskPanel, { immediate: true });
desktopQuery.addEventListener?.('change', syncDeskPanel);

onMounted(async () => {
  await versionStore.getVersion();
});

watch(
  () => versionStore.status,
  (newStatus) => {
    if (newStatus === 'outdated') {
      showUpdatePopup.value = true;
    }
  },
);

// Met à jour directement (vide les caches et recharge), sans passer par le Profil
const updating = ref(false);
const goToUpdate = async () => {
  updating.value = true;
  await forceAppUpdate();
};
</script>

<template>
  <!-- Header -->
  <HeaderComponent v-if="!uiStore.isTransitioning && !onHome" @toggle-add-location="toggleAddLocation" />

  <!-- Map -->
  <MapComponent />

  <PwaGate v-if="!demo" />
  <NotifyPrompt v-if="authStore.token && !demo" />
  <Transition name="sheet"><OnSiteCard v-if="onSite && authStore.token" /></Transition>

  <!-- Add Location -->
  <AddLocationComponent v-if="showAddLocation" @close="showAddLocation = false" />

  <PullIndicator />

  <Transition name="desk-scrim"><div v-if="deskWindow" class="desk-scrim" @click="closeWindow"></div></Transition>

  <!-- Content -->
  <div class="content">
    <router-view :key="$route.path" />
  </div>

  <!-- Update Popup -->
  <Transition name="sheet">
  <div v-if="showUpdatePopup" class="ui-dialog-backdrop" @click.self="showUpdatePopup = false">
    <div class="ui-dialog" role="alertdialog" aria-labelledby="update-title">
      <h3 id="update-title">Update available</h3>
      <p>Version {{ versionStore.latest_version }} is ready. Update now to get the latest changes.</p>
      <div class="ui-dialog__actions">
        <button class="ui-dialog__btn" @click="showUpdatePopup = false">Later</button>
        <button class="ui-dialog__btn is-primary" :disabled="updating" @click="goToUpdate">{{ updating ? 'Updating…' : 'Update' }}</button>
      </div>
    </div>
  </div>
  </Transition>

  <!-- <div class="version-info m-none">
    <span>You are using version: {{ versionStore.code_version }}. </span>
    <span> <b>This version is still in development</b></span>
  </div> -->
</template>

