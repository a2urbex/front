<script setup>
import { watch } from 'vue';
import { pull } from '@/utilities/pullRefresh';

watch(() => [pull.y, pull.dragging], () => {
  const root = document.documentElement;
  root.style.setProperty('--pull', `${pull.y}px`);
  root.classList.toggle('is-pulling', pull.dragging);
});
</script>

<template>
  <div class="pull-indicator" :class="{ 'is-busy': pull.busy, 'is-armed': pull.armed }" :style="{ top: `${pull.top}px`, '--p': Math.min(1, pull.y / 64) }" role="status">
    <span class="ios-spinner" aria-hidden="true"></span>
    <span v-if="pull.busy" class="pull-indicator__sr">Refreshing</span>
  </div>
</template>

<style lang="scss">
@use '@/assets/styles/base.scss' as *;

.pull-indicator {
  position: fixed; z-index: 7; left: 50%; width: 24px; height: 24px; margin: 14px 0 0 -12px; display: grid; place-items: center; pointer-events: none;
  opacity: var(--p); transform: scale(calc(0.5 + 0.5 * var(--p))) rotate(calc(270deg * var(--p)));
  .ios-spinner { width: 20px; height: 20px; animation-play-state: paused; }
  &.is-armed .ios-spinner { border-top-color: var(--tint); }
  &.is-busy .ios-spinner { animation-play-state: running; }
  &__sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
  html:not(.is-pulling) & { transition: opacity var(--motion-slow) var(--ease-out), transform var(--motion-slow) var(--ease-out); }
}
@media (max-width: $md) {
  #app .content > :is(.ios-page, .locations-container, .list-head, .empty-state) {
    translate: 0 var(--pull, 0px);
    html:not(.is-pulling) & { transition: translate var(--motion-slow) var(--ease-out); }
  }
}
@media (min-width: $md) { .pull-indicator { display: none; } }
</style>
