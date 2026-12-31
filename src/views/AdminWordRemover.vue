<script setup>
import { computed, reactive, ref } from 'vue';
import { toast } from 'vue3-toastify';
import Title from '@/components/Title.vue';
import { request } from '@/services/api';
import { useLocationStore } from '@/stores/location';
import { useMapStore } from '@/stores/map';
import { haptic } from '@/utilities/haptic';

const TOAST = { position: toast.POSITION.TOP_CENTER, theme: 'dark', autoClose: 2500 };
const locationStore = useLocationStore();
const mapStore = useMapStore();

const query = ref('');
const whole = ref(false);
const word = ref('');
const list = ref(null);
const more = ref(false);
const failed = ref(false);
const loading = ref(false);
const busy = ref(false);
const confirming = ref(false);
const removed = ref(null);
const selected = reactive(new Set());
const broken = reactive({});

const spots = (n) => `${n.toLocaleString('en-GB')} spot${n === 1 ? '' : 's'}`;
const all = computed(() => !!list.value?.length && selected.size === list.value.length);
const savedCount = computed(() => (list.value || []).filter((l) => l.saved && selected.has(l.id)).length);

let seq = 0;
const search = async () => {
  const text = query.value.trim();
  if (text.length < 2 || busy.value) return;
  document.activeElement?.blur();
  const mine = ++seq;
  loading.value = true;
  failed.value = false;
  removed.value = null;
  selected.clear();
  try {
    const data = await request('GET', `/admin/spots?${new URLSearchParams({ q: text, whole: whole.value ? '1' : '0' })}`);
    if (mine !== seq) return;
    word.value = text;
    list.value = data.list;
    more.value = data.more;
  } catch {
    if (mine !== seq) return;
    list.value = null;
    failed.value = true;
  } finally {
    if (mine === seq) loading.value = false;
  }
};
const toggleWhole = () => {
  whole.value = !whole.value;
  if (list.value) search();
};

const toggle = (id) => {
  haptic();
  if (!selected.delete(id)) selected.add(id);
};
const toggleAll = () => {
  if (all.value) selected.clear();
  else list.value.forEach((l) => selected.add(l.id));
};

const refreshApp = () => {
  mapStore.dropSpots();
  locationStore.fetchLocations(1, locationStore.selectedFilters, false);
};
const remove = async () => {
  busy.value = true;
  try {
    const items = list.value.filter((l) => selected.has(l.id));
    const { count } = await request('POST', '/admin/spots/delete', { ids: items.map((l) => l.id), word: word.value });
    removed.value = { items, before: list.value, count };
    list.value = list.value.filter((l) => !selected.has(l.id));
    selected.clear();
    refreshApp();
  } catch {
    // l'erreur est déjà affichée par request()
  } finally {
    busy.value = false;
    confirming.value = false;
  }
};
const undo = async () => {
  busy.value = true;
  try {
    const { count } = await request('POST', '/admin/spots/restore', { ids: removed.value.items.map((l) => l.id), word: word.value });
    list.value = removed.value.before;
    removed.value = null;
    toast.success(`${spots(count)} restored`, TOAST);
    refreshApp();
  } catch {
    // l'erreur est déjà affichée par request()
  } finally {
    busy.value = false;
  }
};
</script>

<template>
  <Title title="Location remover" />
  <div class="ios-page word-remover">
    <section class="ios-section">
      <form class="word-remover__form" @submit.prevent="search">
        <label class="ios-search" for="word-query">
          <font-awesome-icon :icon="['fas', 'magnifying-glass']" />
          <input id="word-query" v-model="query" type="search" enterkeyhint="search" placeholder="Word in the spot name" autocomplete="off" maxlength="100" />
        </label>
        <button class="ios-pill ios-pill--tint" :disabled="query.trim().length < 2 || loading || busy">Search</button>
      </form>
      <div class="ios-group">
        <button class="ios-row ios-row--inset" role="switch" :aria-checked="whole" :disabled="busy" @click="toggleWhole">
          <span class="ios-row__label">Whole word only</span>
          <span class="ios-switch" :class="{ on: whole }"></span>
        </button>
      </div>
      <p class="ios-footer">{{ whole ? '"mine" finds "Old mine", not "Minerva".' : '"mine" also finds "Minerva".' }}</p>
    </section>

    <div v-if="removed" class="ios-group" role="status">
      <div class="ios-row ios-row--inset">
        <span class="ios-row__label">{{ spots(removed.count) }} deleted</span>
        <button class="ios-pill" :disabled="busy" @click="undo">Undo</button>
      </div>
    </div>

    <div v-if="loading" class="word-remover__grid" aria-busy="true"><span v-for="i in 9" :key="i" class="skeleton word-remover__ghost"></span></div>
    <div v-else-if="failed" class="empty-state">
      <font-awesome-icon :icon="['fas', 'triangle-exclamation']" class="empty-state__icon" />
      <p>The search failed.</p>
      <button class="ios-pill ios-pill--tint" @click="search">Try again</button>
    </div>
    <div v-else-if="list && !list.length && !removed" class="empty-state">
      <font-awesome-icon :icon="['fas', 'magnifying-glass']" class="empty-state__icon" />
      <p>No spot name contains "{{ word }}".</p>
    </div>
    <section v-else-if="list?.length" class="ios-section">
      <div class="word-remover__head">
        <span>{{ more ? `First ${spots(list.length)}` : spots(list.length) }}</span>
        <button class="word-remover__all" :disabled="busy" @click="toggleAll">{{ all ? 'Deselect all' : 'Select all' }}</button>
      </div>
      <p v-if="more" class="ios-footer">There are more. Delete these, then search again.</p>
      <div class="word-remover__grid">
        <button v-for="l in list" :key="l.id" class="word-tile" role="checkbox" :aria-checked="selected.has(l.id)" :disabled="busy" @click="toggle(l.id)">
          <span class="word-tile__media">
            <img v-if="l.image && !broken[l.id]" :src="l.image" alt="" loading="lazy" decoding="async" @error="broken[l.id] = true" />
            <font-awesome-icon v-else :icon="['fas', 'image']" />
            <i v-if="l.saved" class="word-tile__saved" title="In someone's list"><font-awesome-icon :icon="['fas', 'heart']" /></i>
            <i class="word-tile__check"><font-awesome-icon :icon="['fas', 'check']" /></i>
          </span>
          <b>{{ l.name }}</b>
          <small>{{ [l.categoryName, l.countryName].filter(Boolean).join(' · ') }}</small>
        </button>
      </div>
    </section>

    <Transition name="word-bar">
      <div v-if="selected.size" class="word-remover__bar">
        <span>{{ selected.size.toLocaleString('en-GB') }} selected</span>
        <button class="ios-pill word-remover__delete" :disabled="busy" @click="confirming = true"><font-awesome-icon :icon="['fas', 'trash']" />Delete</button>
      </div>
    </Transition>
  </div>

  <Transition name="sheet">
    <div v-if="confirming" class="ui-dialog-backdrop" @click.self="!busy && (confirming = false)">
      <div class="ui-dialog" role="alertdialog" aria-labelledby="word-title">
        <h3 id="word-title">Delete {{ spots(selected.size) }}?</h3>
        <p>They disappear for everyone<template v-if="savedCount">, and {{ savedCount.toLocaleString('en-GB') }} of them {{ savedCount === 1 ? 'is' : 'are' }} in someone's list</template>. You can undo right after.</p>
        <div class="ui-dialog__actions">
          <button class="ui-dialog__btn" :disabled="busy" @click="confirming = false">Cancel</button>
          <button class="ui-dialog__btn is-danger" :disabled="busy" @click="remove">{{ busy ? 'Deleting…' : 'Delete' }}</button>
        </div>
      </div>
    </div>
  </Transition>
</template>

<style lang="scss">
@use '@/assets/styles/base.scss' as *;

.word-remover__form { display: flex; align-items: center; gap: 10px; margin-bottom: 10px; .ios-search { flex: 1; min-width: 0; } .ios-pill { height: 36px; border-radius: 18px; flex: none; } }
.word-remover__head { display: flex; align-items: center; justify-content: space-between; min-height: 44px; color: $label-2; font: 400 15px $font-body; }
.word-remover__all { height: 44px; padding: 0 4px; border: 0; background: none; color: $primary; font: 600 15px $font-body; cursor: pointer; }
.word-remover__grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(104px, 1fr)); gap: 14px 8px; }
.word-remover__ghost { aspect-ratio: 1; border-radius: 12px; }
.word-tile {
  display: grid; align-content: start; gap: 2px; min-width: 0; padding: 0; border: 0; background: none; color: $label; text-align: left; cursor: pointer;
  content-visibility: auto; contain-intrinsic-size: auto 160px;
  b { margin-top: 4px; font: 600 13px/17px $font-body; display: -webkit-box; -webkit-line-clamp: 4; -webkit-box-orient: vertical; overflow: hidden; overflow-wrap: anywhere; }
  small { color: $label-2; font: 400 12px/16px $font-body; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
  &:focus-visible { outline: 2px solid var(--tint); outline-offset: 2px; border-radius: 12px; }
}
.word-tile__media {
  position: relative; display: grid; place-items: center; aspect-ratio: 1; border-radius: 12px; overflow: hidden; background: $bg-2; color: $label-3; font-size: 20px;
  transition: transform var(--motion-press) var(--ease-out);
  img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; }
  i { position: absolute; display: grid; place-items: center; width: 24px; height: 24px; border-radius: 50%; font-size: 11px; }
}
.word-tile__saved { top: 6px; left: 6px; background: rgba(0, 0, 0, 0.55); color: $red; }
.word-tile__check { right: 6px; bottom: 6px; border: 1.5px solid #fff; background: rgba(0, 0, 0, 0.35); color: transparent; box-shadow: 0 1px 4px rgba(0, 0, 0, 0.4); }
.word-tile[aria-checked='true'] {
  .word-tile__media { transform: scale(0.94); &::after { content: ''; position: absolute; inset: 0; border-radius: inherit; box-shadow: inset 0 0 0 3px var(--tint); background: rgba(0, 0, 0, 0.25); } }
  .word-tile__check { z-index: 1; background: var(--tint); color: var(--on-tint); }
}
.word-remover__bar {
  position: sticky; z-index: 5; bottom: 16px; display: flex; align-items: center; justify-content: space-between; padding: 8px 8px 8px 18px; border-radius: 26px;
  background: $bg-3; color: $label; font: 600 15px $font-body; font-variant-numeric: tabular-nums; box-shadow: 0 8px 28px rgba(0, 0, 0, 0.55);
  @media (max-width: $md) { bottom: calc(#{$bottomHeaderHeight} + var(--nav-extra, 0px) + env(safe-area-inset-bottom, 0px) + 12px); }
}
.word-remover__delete { display: inline-flex; align-items: center; gap: 8px; height: 36px; border-radius: 18px; background: $red; color: #fff; }
.word-bar-enter-active, .word-bar-leave-active { transition: opacity var(--motion-base) var(--ease-out), transform var(--motion-base) var(--ease-out); }
.word-bar-enter-from, .word-bar-leave-to { opacity: 0; transform: translateY(12px); }
</style>
