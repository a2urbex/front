<script setup>
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { satelliteTiles, MIN_ZOOM } from '@/utilities/satellite';

const props = defineProps({
  location: { type: Object, required: true },
  zoom: { type: Number, default: 17 },
  credit: { type: Boolean, default: false },
});
const emit = defineEmits(['unavailable']);

const level = ref(props.zoom);
const ready = ref(false);
const loaded = ref(0);
const near = ref(false);
const root = ref(null);
let io = null;
onMounted(() => {
  io = new IntersectionObserver(([e]) => {
    if (!e.isIntersecting) return;
    near.value = true;
    io.disconnect();
  }, { rootMargin: '300px' });
  io.observe(root.value);
});
onBeforeUnmount(() => io?.disconnect());

const tiles = computed(() => near.value ? satelliteTiles(Number(props.location.lat), Number(props.location.lon), level.value) : []);
const loading = computed(() => near.value && loaded.value < tiles.value.length);
watch(tiles, () => { ready.value = false; loaded.value = 0; });

const onLoad = (e) => {
  e.target.style.opacity = 1;
  ready.value = true;
  loaded.value += 1;
};

const onError = (zoom) => {
  if (zoom !== level.value) return;
  if (level.value > MIN_ZOOM) level.value -= 1;
  else emit('unavailable');
};
</script>

<template>
  <div ref="root" class="sat-view" :class="{ 'is-ready': ready }" role="img" aria-label="Satellite view">
    <div class="skeleton sat-view__wait"></div>
    <div class="sat-view__square">
      <img
        v-for="t in tiles"
        :key="t.url"
        :src="t.url"
        alt=""
        decoding="async"
        crossorigin="anonymous"
        :style="{ left: `${t.left}%`, top: `${t.top}%`, width: `calc(${t.size}% + 1px)`, height: `calc(${t.size}% + 1px)` }"
        @load="onLoad"
        @error="onError(level)"
      />
      <i class="sat-view__dot"></i>
    </div>
    <Transition name="sat-load"><span v-if="loading" class="sat-view__loader"><i class="ios-spinner" aria-hidden="true"></i></span></Transition>
    <small v-if="credit" class="sat-view__credit">Satellite · Esri, Maxar</small>
  </div>
</template>

<style lang="scss">
@use '@/assets/styles/base.scss' as *;

.sat-view {
  position: absolute; inset: 0; overflow: hidden; background: #18181a; container-type: size;
  &__wait { position: absolute; inset: 0; transition: opacity var(--motion-slow) var(--ease-out); }
  &__square {
    position: absolute; top: 50%; left: 50%; width: max(100cqw, 100cqh); height: max(100cqw, 100cqh);
    transform: translate(-50%, -50%) scale(1.04); opacity: 0;
    transition: opacity var(--motion-slow) var(--ease-out), transform 500ms var(--ease-out);
    img { position: absolute; inset: auto; max-width: none; max-height: none; object-fit: fill; filter: brightness(0.86); opacity: 0; transition: opacity var(--motion-slow) var(--ease-out); }
  }
  &.is-ready &__square { opacity: 1; transform: translate(-50%, -50%); }
  &.is-ready &__wait { opacity: 0; animation-play-state: paused; }
  &__dot {
    position: absolute; top: 50%; left: 50%; width: 10px; height: 10px; margin: -5px 0 0 -5px; border-radius: 50%;
    background: var(--tint); box-shadow: 0 0 0 2px #fff, 0 1px 6px rgba(0, 0, 0, 0.7);
  }
  &__loader {
    position: absolute; top: 50%; left: 50%; width: 30px; height: 30px; margin: -15px 0 0 -15px; display: grid; place-items: center;
    border-radius: 50%; background: rgba(0, 0, 0, 0.45);
    .ios-spinner { width: 20px; height: 20px; }
  }
  .sat-load-enter-active { transition: opacity var(--motion-base) var(--ease-out) 150ms; }
  .sat-load-leave-active { transition: opacity var(--motion-base) var(--ease-out); }
  .sat-load-enter-from, .sat-load-leave-to { opacity: 0; }
  &__credit {
    position: absolute; z-index: 2; left: 12px; top: 16px; padding: 3px 8px; border-radius: 10px;
    background: rgba(0, 0, 0, 0.6); color: #fff; font: 500 11px/14px $font-body;
  }
}
@media (prefers-reduced-motion: reduce) { .sat-view__square { transition: none; } }
</style>
