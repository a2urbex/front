<script setup>
import { computed, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { aerialViews, satelliteLayers, thumbUrl, viewLayer } from '@/utilities/aerialLayers';

const props = defineProps({ location: { type: Object, required: true } });
const emit = defineEmits(['close']);

const lat = Number(props.location.lat);
const lon = Number(props.location.lon);
const views = shallowRef(null);
const mode = ref('today');
const step = ref(0);
const loading = ref(false);
const searching = ref(true);
const mapEl = ref(null);
const closeBtn = ref(null);

const tabs = computed(() => {
  const v = views.value;
  if (!v) return [];
  return [v.today, v.past.length && { ...v.past[0], id: 'past', label: 'Past' }, ...v.others].filter(Boolean)
    .map((t) => ({ id: t.id, label: t.label, thumb: `url("${thumbUrl(t, lat, lon)}")` }));
});
const current = computed(() => {
  const v = views.value;
  if (!v || mode.value === 'today') return null;
  return mode.value === 'past' ? v.past[step.value] : v.others.find((o) => o.id === mode.value);
});
const timeTravelUrl = `https://remonterletemps.ign.fr/comparer/?lon=${lon}&lat=${lat}&z=17&layer1=10&layer2=19&mode=split-h`;

let map = null;
let shown = null;
const layers = new Set();
const dropOthers = (kept) => layers.forEach((l) => { if (l !== kept) { l.remove(); layers.delete(l); } });
watch(() => current.value?.url, () => {
  const view = current.value;
  if (!map) return;
  shown = view ? viewLayer(view, 'aerial__layer').addTo(map) : null;
  loading.value = !!shown;
  if (!shown) return dropOthers(null);
  const layer = shown;
  layers.add(layer);
  // l'ancienne image reste dessous jusqu'à l'arrivée de la nouvelle : pas de flash noir entre deux époques
  const reveal = () => { if (layer === shown) layer.getContainer()?.classList.add('is-ready'); };
  setTimeout(reveal, 2000);
  layer.once('load', () => {
    if (layer !== shown) return;
    reveal();
    loading.value = false;
    setTimeout(() => { if (layer === shown) dropOthers(layer); }, 300);
  });
});

const pick = (id, e) => {
  mode.value = id;
  e.currentTarget.scrollIntoView({ inline: 'center', block: 'nearest', behavior: 'smooth' });
  const limit = current.value?.maxZoom < 17 ? 16 : 0;
  if (limit && map.getZoom() > limit) map.setView([lat, lon], limit, { animate: false });
};

const onKey = (e) => {
  if (e.key !== 'Escape') return;
  e.preventDefault();
  e.stopPropagation();
  emit('close');
};

onMounted(async () => {
  window.addEventListener('keydown', onKey, true);
  closeBtn.value.focus({ preventScroll: true });
  map = L.map(mapEl.value, { center: [lat, lon], zoom: 17, minZoom: 12, maxZoom: 20, zoomControl: false, attributionControl: false });
  satelliteLayers().addTo(map);
  L.marker([lat, lon], { interactive: false, icon: L.divIcon({ className: 'aerial__pin', iconSize: [14, 14] }) }).addTo(map);
  await aerialViews(lat, lon, (found) => {
    if (!map) return;
    // une époque qui arrive avant celle affichée décale la liste : le curseur reste sur la même
    const at = mode.value === 'past' && found.past.findIndex((v) => v.id === current.value?.id);
    views.value = found;
    if (at > 0) step.value = at;
  });
  searching.value = false;
});
onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKey, true);
  map?.remove();
  map = null;
});
</script>

<template>
  <Teleport to="body">
    <div class="aerial" role="dialog" aria-modal="true" aria-label="Aerial views" @click.self="emit('close')">
      <div class="aerial__card">
        <header class="aerial__head">
          <h2>{{ location.name || 'Unnamed spot' }}</h2>
          <button ref="closeBtn" class="ld-round" aria-label="Close" @click="emit('close')"><font-awesome-icon :icon="['fas', 'xmark']" /></button>
        </header>
        <div class="aerial__stage">
          <div ref="mapEl" class="aerial__map"></div>
          <span v-if="loading || searching" class="aerial__loader"><i class="ios-spinner" aria-hidden="true"></i></span>
          <label v-if="mode === 'past'" class="aerial__time">
            <strong>{{ current.label }}</strong>
            <input v-if="views.past.length > 1" v-model.number="step" type="range" min="0" :max="views.past.length - 1" step="1" aria-label="Period" :aria-valuetext="current.label" />
          </label>
          <p v-else-if="current?.hint" class="aerial__hint">{{ current.hint }}</p>
        </div>
        <div class="aerial__views">
          <button v-for="t in tabs" :key="t.id" type="button" class="aerial__view" :class="{ on: mode === t.id }" :aria-pressed="mode === t.id" @click="pick(t.id, $event)">
            <span :style="{ backgroundImage: t.thumb }"></span>{{ t.label }}
          </button>
        </div>
        <footer class="aerial__foot">
          <span>{{ (current || views?.today)?.credit }}</span>
          <a v-if="views?.french" :href="timeTravelUrl" target="_blank" rel="noopener">Compare on Remonter le temps</a>
        </footer>
      </div>
    </div>
  </Teleport>
</template>

<style lang="scss">
@use '@/assets/styles/base.scss' as *;

.aerial {
  position: fixed; inset: 0; z-index: 1350; display: grid; place-items: center;
  padding: calc(16px + env(safe-area-inset-top, 0px)) 12px calc(16px + env(safe-area-inset-bottom, 0px));
  background: rgba(0, 0, 0, 0.5); backdrop-filter: blur(18px); -webkit-backdrop-filter: blur(18px);
  animation: ui-fade var(--motion-base) var(--ease-out);
  &__card {
    display: flex; flex-direction: column; width: min(860px, 100%); height: min(680px, 84dvh); overflow: hidden; border-radius: 22px;
    background: $bg-2; box-shadow: 0 24px 80px rgba(0, 0, 0, 0.6), 0 0 0 0.5px rgba(255, 255, 255, 0.14);
    animation: aerial-in var(--motion-slow) var(--ease-out);
  }
  @media (max-width: $md) { padding-inline: 8px; &__card { height: 78dvh; } }
  &__head {
    display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 12px 12px 12px 18px;
    h2 { margin: 0; overflow: hidden; font: 600 17px/22px $font-display; color: $label; text-overflow: ellipsis; white-space: nowrap; }
    .ld-round { flex: none; background: rgba(255, 255, 255, 0.12); }
  }
  &__stage { position: relative; flex: 1; min-height: 0; }
  &__map { position: absolute; inset: 0; z-index: 0; background: #18181a; }
  &__layer { opacity: 0 !important; transition: opacity var(--motion-base) var(--ease-out); }
  &__layer.is-ready { opacity: 1 !important; }
  &__pin { border: 2px solid #fff; border-radius: 50%; background: $primary; box-shadow: 0 1px 6px rgba(0, 0, 0, 0.7); }
  &__loader { position: absolute; z-index: 1; top: 12px; right: 12px; display: grid; place-items: center; width: 30px; height: 30px; border-radius: 50%; background: rgba(0, 0, 0, 0.55); .ios-spinner { width: 18px; height: 18px; } }
  &__time, &__hint {
    position: absolute; z-index: 1; left: 50%; bottom: 12px; width: min(420px, calc(100% - 24px)); margin: 0; padding: 10px 14px; transform: translateX(-50%);
    border-radius: 14px; background: rgba(28, 28, 30, 0.8); backdrop-filter: blur(20px) saturate(1.6); -webkit-backdrop-filter: blur(20px) saturate(1.6); color: #fff;
  }
  &__time {
    display: flex; align-items: center; gap: 14px;
    strong { flex: none; min-width: 86px; font: 700 16px/22px $font-display; font-variant-numeric: tabular-nums; }
    input { flex: 1; min-width: 0; height: 28px; margin: 0; accent-color: var(--tint); }
  }
  &__hint { width: max-content; max-width: calc(100% - 24px); font: 400 13px/18px $font-body; text-align: center; }
  &__views { display: flex; gap: 10px; padding: 14px 16px 8px; overflow-x: auto; scrollbar-width: none; &::-webkit-scrollbar { display: none; } }
  &__view {
    flex: none; display: grid; justify-items: center; gap: 6px; width: 76px; padding: 0; border: 0; background: none; color: $label-2; font: 500 12px/16px $font-body; cursor: pointer;
    span { width: 68px; height: 52px; border-radius: 12px; background: #2c2c2e center / cover; box-shadow: inset 0 0 0 0.5px rgba(255, 255, 255, 0.2); transition: box-shadow var(--motion-fast) var(--ease-out), transform var(--motion-press) var(--ease-out); }
    &.on { color: $label; font-weight: 600; span { box-shadow: 0 0 0 2px $bg-2, 0 0 0 4px var(--tint); } }
    &:active span { transform: scale(0.95); }
  }
  &__foot {
    display: flex; justify-content: space-between; gap: 12px; padding: 4px 18px 14px; font: 400 12px/16px $font-body; color: $label-2;
    a { color: var(--tint); font-weight: 600; text-decoration: none; }
  }
}
@keyframes aerial-in { from { opacity: 0; transform: translateY(12px) scale(0.97); } }
@media (prefers-reduced-motion: reduce) { .aerial, .aerial__card { animation: none; } }
</style>
