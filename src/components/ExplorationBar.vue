<script setup>
import { computed, ref } from 'vue';
import { useRouter } from 'vue-router';
import { useExplorationStore } from '@/stores/exploration';
import { usePositionStore } from '@/stores/position';

const exploration = useExplorationStore();
const router = useRouter();
const confirming = ref(false);
const position = usePositionStore();
const GPS = { insecure: 'Location needs HTTPS', denied: 'Location blocked in settings', unavailable: 'No GPS signal' };
const gpsIssue = computed(() => (!position.pos ? GPS[position.error] || '' : ''));

// Carte hors ligne : proposée tant qu'elle n'est pas enregistrée, avancement pendant le téléchargement
const off = computed(() => exploration.offline);
const pct = computed(() => (off.value.total ? Math.round((off.value.done / off.value.total) * 100) : 0));
const offTitle = computed(() => ({
  idle: `Save the map around these spots for offline use (≈ ${exploration.offlinePlan.mb} MB)`,
  saving: 'Saving the offline map. Tap to stop.',
  ready: 'Map saved for offline use',
  error: off.value.error,
}[off.value.state]));
const offlineTap = () => {
  if (off.value.state === 'saving') exploration.cancelOffline();
  else if (off.value.state !== 'ready') exploration.saveOffline();
};

const end = async () => {
  await exploration.end();
  confirming.value = false;
};
</script>

<template>
  <div class="exploration-bar" v-if="exploration.active">
    <span class="exploration-bar__dot"></span>
    <button class="exploration-bar__name" @click="router.push(`/favorites/${exploration.active.favoriteId}`)">
      {{ exploration.active.name || 'Exploration' }}
    </button>
    <span v-if="gpsIssue" class="exploration-bar__gps" :title="gpsIssue" :aria-label="gpsIssue" role="img">⌖<span class="exploration-bar__gps-text"> {{ gpsIssue }}</span></span>
    <button v-if="!confirming" class="exploration-bar__offline" :class="`is-${off.state}`" :title="offTitle" :aria-label="offTitle" @click="offlineTap">
      <font-awesome-icon :icon="['fas', off.state === 'ready' ? 'check' : off.state === 'error' ? 'triangle-exclamation' : 'cloud-arrow-down']" />
      <span>{{ off.state === 'saving' ? `${pct}%` : off.state === 'ready' ? 'Offline' : off.state === 'error' ? 'Retry' : 'Save map' }}</span>
    </button>
    <button v-if="!confirming" class="exploration-bar__end" @click="confirming = true">End</button>
    <template v-else>
      <button class="exploration-bar__end" @click="end">Confirm</button>
      <button class="exploration-bar__cancel" @click="confirming = false">✕</button>
    </template>
  </div>
</template>

<style lang="scss">
@use '@/assets/styles/base.scss' as *;
// Barre « exploration en cours » : rangée iOS posée sur la barre d'onglets (comme le mini-lecteur de Musique)
.exploration-bar {
  display: flex;
  align-items: center;
  gap: 10px;
  height: $explorationBarHeight;
  padding: 0 10px 0 14px;
  background: transparent;
  box-shadow: inset 0 -0.5px 0 $separator;
  color: $label;
  font: 400 15px/20px $font-body;
  .header-desktop & { height: auto; flex-wrap: wrap; row-gap: 6px; padding: 10px 12px; margin: 0 0 12px; background: $bg-2; border-radius: 10px; box-shadow: none; }
  // barre latérale étroite : le nom sur sa ligne, les actions dessous
  .header-desktop & &__name { flex-basis: calc(100% - 20px); }
  .header-desktop & &__offline { margin-left: 8px; padding: 0; }
  .header-desktop & &__end, .header-desktop & &__cancel { margin-left: auto; }
  .header-desktop & &__end + &__cancel { margin-left: 0; }
  &__dot { width: 8px; height: 8px; flex: none; border-radius: 50%; background: $primary; box-shadow: 0 0 0 4px color-mix(in srgb, var(--tint) 18%, transparent); animation: expl-pulse 2s ease infinite; }
  &__name { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; background: none; border: 0; color: inherit; font: 600 15px/20px $font-body; text-align: left; cursor: pointer; }
  &__gps { flex: none; font-size: 12px; color: $red; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 45%; }
  // barre du bas (mobile) : l'alerte GPS se réduit à son icône, le nom de la liste reste lisible
  &__gps-text { display: none; }
  .header-desktop & &__gps { flex: 1 0 100%; order: 1; max-width: none; }
  .header-desktop & &__gps-text { display: inline; }
  &__end { height: 30px; padding: 0 14px; border: 0; border-radius: 15px; background: $fill; color: $label; font: 600 14px $font-body; cursor: pointer; }
  &__offline {
    display: inline-flex; align-items: center; gap: 5px; height: 30px; padding: 0 10px; border: 0; border-radius: 15px;
    background: transparent; color: var(--tint); font: 500 13px $font-body; white-space: nowrap; cursor: pointer;
    svg { font-size: 13px; }
    span { font-variant-numeric: tabular-nums; }
    &.is-ready { color: $label-2; cursor: default; }
    &.is-error { color: $red; }
  }
  &__cancel { width: 30px; height: 30px; border: 0; border-radius: 15px; background: $fill; color: $label-2; cursor: pointer; }
}
@keyframes expl-pulse { 50% { opacity: .45; } }
</style>
