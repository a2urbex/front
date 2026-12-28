<script setup>
import { isDemo, stopDemo } from '@/demo/session';

const demo = isDemo();
const exit = () => {
  stopDemo();
  window.location.replace('/');
};
</script>

<template>
  <div class="demo-banner" v-if="demo" role="status">
    <span class="demo-banner__tag"><span class="demo-banner__dot" aria-hidden="true"></span>Demo</span>
    <span class="demo-banner__text">Sample data, nothing is saved</span>
    <button class="demo-banner__exit" @click="exit">Exit</button>
  </div>
</template>

<style lang="scss">
@use '@/assets/styles/base.scss' as *;
// Bandeau démo : neutre, seul le point jaune signale le mode ; texte court pour tenir sur une ligne
.demo-banner {
  display: flex; align-items: center; gap: 10px; height: $demoBarHeight; padding: 0 16px;
  background: $bg-2; box-shadow: inset 0 0.5px 0 $separator;
  color: $label-2; font: 400 13px $font-body; white-space: nowrap; overflow: hidden;
  &__tag { display: inline-flex; align-items: center; gap: 6px; flex: none; color: $label; font-weight: 600; }
  &__dot { width: 7px; height: 7px; border-radius: 50%; background: #ffd60a; box-shadow: 0 0 0 3px rgba(255, 214, 10, 0.18); }
  &__text { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; }
  &__exit {
    flex: none; height: 26px; padding: 0 12px; border: 0; border-radius: 13px;
    background: rgba(255, 255, 255, 0.08); color: $label; font: 600 13px $font-body; cursor: pointer;
    &:hover { background: rgba(255, 255, 255, 0.12); }
    &:active { opacity: 0.7; }
  }
  // la nav mobile impose font-size à ses enfants directs
  .header-mobile & { font-size: 13px !important; justify-content: flex-start !important;
    .demo-banner__exit { height: 22px; padding: 0 10px; font-size: 12px; } }
  // barre latérale : même ligne, posée comme une carte
  .header-desktop & {
    height: auto; margin: 4px 12px 0; padding: 10px 10px 10px 12px; border-radius: 10px; box-shadow: none;
    display: grid; grid-template-columns: 1fr auto; row-gap: 2px; white-space: normal;
    .demo-banner__tag { font-size: 14px; }
    .demo-banner__text { grid-row: 2; font-size: 12px; line-height: 16px; }
    .demo-banner__exit { grid-row: 1 / span 2; align-self: center; }
  }
}
</style>
