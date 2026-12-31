<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { useTripStore } from '@/stores/trip';
import { useMapStore } from '@/stores/map';
import { useLocationStore } from '@/stores/location';
import { usePositionStore } from '@/stores/position';
import { desktopQuery } from '@/utilities/deskPanel';
import { searchPlaces } from '@/utilities/geocode';
import { apiImage } from '@/utilities/apiImage';

// Recherche le long d'un trajet : formulaire (plein écran sur mobile, panneau sur ordinateur) puis carte de résultat.
// Le tracé lui-même est dessiné par Map.vue.
const emit = defineEmits(['select', 'add', 'height']);
const trip = useTripStore();
const mapStore = useMapStore();
const locationStore = useLocationStore();
const position = usePositionStore();

const desk = ref(desktopQuery.matches);
const onDesk = (e) => { desk.value = e.matches; };
desktopQuery.addEventListener?.('change', onDesk);

const focusButton = () => nextTick(() => document.querySelector('.map-ctrl-btn--route')?.focus({ preventScroll: true }));

// --- Formulaire ---
const MINE = 'My location';
const dialog = ref(null);
const inputs = { from: ref(null), to: ref(null) };
const text = ref({ from: '', to: '' });
const field = ref(null);
const active = ref(-1);
const error = ref('');
const errorField = ref(null);
const places = ref([]);
const searching = ref(false);
const placeError = ref(false);
const locating = ref(false);
let timer = null, ctrl = null, locateId = 0;

const stopPlaces = () => { clearTimeout(timer); ctrl?.abort(); places.value = []; searching.value = false; placeError.value = false; };
const setError = (message, where = null) => { error.value = message; errorField.value = where; };

watch(() => trip.formOpen, async (open) => {
  stopPlaces();
  setError('');
  locating.value = false;
  locateId++;
  field.value = null;
  if (!open) return;
  text.value = { from: trip.from?.name || '', to: trip.to?.name || '' };
  await nextTick();
  if (!trip.from) inputs.from.value?.focus();
  else dialog.value?.focus();
}, { immediate: true });

// --- Point choisi sur la carte : le formulaire se masque (saisie gardée), Map.vue reçoit l'appui ---
const pickBar = ref(null);
const pickOnMap = (f) => {
  stopPlaces();
  setError('');
  locateId++;
  locating.value = false;
  field.value = null;
  trip.pick(f);
};
const onPickKey = (e) => { if (e.key === 'Escape') { e.stopPropagation(); trip.picking = null; } };
watch(() => trip.picking, async (f, old) => {
  window.removeEventListener('keydown', onPickKey, true);
  if (f) window.addEventListener('keydown', onPickKey, true);
  await nextTick();
  if (f) return pickBar.value?.focus({ preventScroll: true });
  if (!trip.formOpen) return;
  if (trip[old]) text.value[old] = trip[old].name;
  document.querySelector(`#trip-pick-${old}`)?.focus({ preventScroll: true });
});

const query = computed(() => (field.value ? text.value[field.value].trim() : ''));
const options = computed(() => {
  if (!field.value || trip[field.value]) return [];
  const mine = field.value === 'from' && MINE.toLowerCase().includes(query.value.toLowerCase());
  return [...(mine ? [{ key: 'mine', name: MINE, mine: true }] : []), ...places.value];
});
const showOptions = computed(() => !!field.value && !trip[field.value] && (options.value.length > 0 || query.value.length >= 3));

const onFocus = (f, e) => {
  if (field.value !== f) { stopPlaces(); active.value = -1; }
  field.value = f;
  e.target.select(); // champ rempli : la frappe remplace la ville
};

const edit = (f, value) => {
  if (trip.loading) trip.abort();
  locateId++;
  locating.value = false;
  text.value[f] = value;
  trip[f] = null;
  field.value = f;
  active.value = -1;
  setError('');
  stopPlaces();
  const q = value.trim();
  if (q.length < 3) return;
  searching.value = true;
  timer = setTimeout(async () => {
    const mine = (ctrl = new AbortController());
    try {
      const found = await searchPlaces(q, mine.signal, { layers: ['city', 'locality', 'district'], strict: true });
      if (!mine.signal.aborted) places.value = found;
    } catch {
      if (!mine.signal.aborted) placeError.value = true;
    } finally {
      if (!mine.signal.aborted) searching.value = false;
    }
  }, 300);
};
const swap = () => {
  if (trip.loading) trip.abort();
  locateId++;
  locating.value = false;
  stopPlaces();
  setError('');
  field.value = null;
  [trip.from, trip.to] = [trip.to, trip.from];
  text.value = { from: text.value.to, to: text.value.from };
};
const wipe = (f) => { edit(f, ''); inputs[f].value?.focus(); };

const next = async (f) => {
  stopPlaces();
  setError('');
  field.value = null;
  await nextTick();
  if (f === 'from' && !trip.to) inputs.to.value?.focus();
  else inputs[f].value?.blur();
};

const POSITION_MAX_AGE = 2 * 60000;
// Rend true si la position est trouvée
const locateMe = async () => {
  if (locating.value) return false;
  const id = ++locateId;
  locating.value = true;
  setError('');
  const pos = await position.quick();
  if (id !== locateId) return false; // champ modifié ou formulaire fermé entre-temps
  locating.value = false;
  if (!pos) {
    setError(position.error === 'denied' || position.error === 'insecure'
      ? 'Location is blocked. Allow it in your device settings or enter a start.'
      : "Can't find your location. Try again or enter a start.", 'from');
    return false;
  }
  trip.from = { name: MINE, mine: true, at: Date.now(), lat: pos[0], lon: pos[1] };
  text.value.from = MINE;
  return true;
};

const pick = async (option) => {
  if (option.mine) { if (await locateMe()) next('from'); return; }
  const f = field.value;
  trip[f] = { name: option.name, lat: option.center[0], lon: option.center[1] };
  text.value[f] = option.name;
  next(f);
};

const onKey = (e) => {
  const n = options.value.length;
  if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && showOptions.value && n) {
    e.preventDefault();
    active.value = (active.value + (e.key === 'ArrowDown' ? 1 : active.value < 0 ? 0 : -1) + n) % n;
  } else if (e.key === 'Enter') {
    e.preventDefault();
    if (showOptions.value && n) pick(options.value[Math.max(0, active.value)]);
    else if (!showOptions.value) submit();
  }
};
const cancel = () => { trip.close(); focusButton(); };
const onEscape = (e) => {
  e.stopPropagation();
  if (showOptions.value) { field.value = null; dialog.value?.focus(); } else cancel();
};
// Plein écran : la tabulation reste dans le formulaire
const onTab = (e) => {
  if (desk.value) return;
  const all = [...dialog.value.querySelectorAll('button:not(:disabled), input')];
  const edge = e.shiftKey ? all[0] : all.at(-1);
  if (document.activeElement === edge || (e.shiftKey && document.activeElement === dialog.value)) {
    e.preventDefault();
    (e.shiftKey ? all.at(-1) : all[0]).focus();
  }
};

const fail = (message, f) => { setError(message, f); if (f) inputs[f].value?.focus(); };
const same = (a, b) => a.lat.toFixed(3) === b.lat.toFixed(3) && a.lon.toFixed(3) === b.lon.toFixed(3);
const submit = async () => {
  if (trip.loading || locating.value) return;
  if (!trip.from) return fail('Pick a start from the list or the map.', 'from');
  if (!trip.to) return fail('Pick a destination from the list or the map.', 'to');
  // « My location » gardé d'une recherche précédente : on a pu rouler depuis
  if (trip.from.mine && Date.now() - trip.from.at > POSITION_MAX_AGE && !(await locateMe())) return;
  if (same(trip.from, trip.to)) return fail('Start and destination are the same.', 'to');
  setError('');
  field.value = null;
  const id = trip.searchId;
  const message = await trip.search();
  if (message) return setError(message);
  if (trip.searchId === id) return; // annulée
  await nextTick();
  title.value?.focus({ preventScroll: true });
};
const setKm = (e) => { if (trip.loading) trip.abort(); trip.radiusKm = Number(e.target.value); };
const onKmKey = (e) => {
  const step = { PageUp: 5, PageDown: -5 }[e.key];
  if (!step) return;
  e.preventDefault();
  if (trip.loading) trip.abort();
  trip.radiusKm = Math.min(50, Math.max(1, trip.radiusKm + step));
};

// --- Résultat ---
const title = ref(null);
const card = ref(null);
const PAGE = 50;
const limit = ref(PAGE);
watch(() => trip.searchId, () => { limit.value = PAGE; });
const rows = computed(() => trip.list.slice(0, limit.value));
const onScroll = (e) => {
  const el = e.target;
  if (limit.value < trip.list.length && el.scrollTop + el.clientHeight > el.scrollHeight - 400) limit.value += PAGE;
};

const num = (n) => n.toLocaleString('en-US');
const count = computed(() => trip.list.length);
const summary = computed(() => {
  const r = trip.result;
  const spots = r.truncated ? `Closest ${num(count.value)} spots to the route`
    : `${count.value ? num(count.value) : 'No'} spot${count.value === 1 ? '' : 's'} within ${r.radiusKm} km`;
  return `${spots} · ${num(Math.max(1, Math.round(r.distanceM / 1000)))} km drive`;
});
const filtered = computed(() => !!(mapStore.dateFrom || mapStore.dateTo)
  || Object.entries(locationStore.selectedFilters || {}).some(([k, v]) => k !== 'countries' && v?.length));
const hint = computed(() => {
  if (trip.result.radiusKm >= 50) return filtered.value ? 'Try fewer filters.' : '';
  return filtered.value ? 'Try a larger distance or fewer filters.' : 'Try a larger distance.';
});
const off = (m) => {
  if (m < 50) return 'On the route';
  return m < 975 ? `${Math.round(m / 50) * 50} m off route` : `${Math.round(m / 1000)} km off route`;
};
const typeIcon = (l) => ['fas', (l.categoryIcon || 'fa-map-pin').replace(/^fa-/, '')];
const broken = ref(new Set());
const showList = computed(() => count.value > 0 && (desk.value || trip.listOpen));
const showCard = computed(() => !!trip.result && !trip.picking && !(desk.value && trip.formOpen));
const clear = () => { trip.clear(); trip.close(); focusButton(); };

// Hauteur prise en bas de la carte (mobile) : l'attribution et le cadrage du trajet en tiennent compte
const observer = new ResizeObserver(() => emit('height', desk.value ? 0 : card.value?.offsetHeight || 0));
watch(card, (el, old) => {
  if (old) observer.unobserve(old);
  if (el) observer.observe(el);
  else emit('height', 0);
}, { flush: 'post' });

onMounted(() => { if (card.value) observer.observe(card.value); });
onBeforeUnmount(() => {
  window.removeEventListener('keydown', onPickKey, true);
  trip.picking = null;
  stopPlaces();
  locateId++;
  observer.disconnect();
  desktopQuery.removeEventListener?.('change', onDesk);
});
</script>

<template>
  <Teleport to="body" :disabled="desk">
    <section
      v-if="trip.formOpen"
      v-show="!trip.picking"
      ref="dialog"
      class="trip-form"
      :role="desk ? 'region' : 'dialog'"
      :aria-modal="desk ? undefined : 'true'"
      aria-labelledby="trip-title"
      tabindex="-1"
      @keydown.esc="onEscape"
      @keydown.tab="onTab"
    >
      <header class="trip-form__head">
        <button v-if="!desk" type="button" class="trip-link" @click="cancel">Cancel</button>
        <h2 id="trip-title">Route search</h2>
        <button v-if="desk" type="button" class="trip-round" aria-label="Close" @click="cancel"><font-awesome-icon :icon="['fas', 'xmark']" /></button>
      </header>
      <div class="trip-form__body">
        <div class="ios-section">
          <div class="ios-group trip-ends">
            <div v-for="(label, f) in { from: 'Start', to: 'Destination' }" :key="f" class="ios-row ios-row--inset ios-field trip-field" :class="{ 'is-on': field === f }">
              <span v-if="desk" class="trip-end-mark" aria-hidden="true">{{ f === 'from' ? 'A' : 'B' }}</span>
              <label class="ios-field__label" :for="`trip-${f}`">{{ label }}</label>
              <input
                :id="`trip-${f}`"
                :ref="(el) => (inputs[f].value = el)"
                type="text"
                role="combobox"
                aria-autocomplete="list"
                aria-controls="trip-options"
                :aria-expanded="showOptions && field === f"
                :aria-activedescendant="field === f && active >= 0 && showOptions ? `trip-option-${active}` : undefined"
                :aria-invalid="errorField === f"
                :aria-describedby="error ? 'trip-error' : undefined"
                :placeholder="desk ? label : 'City'"
                autocomplete="off"
                autocorrect="off"
                spellcheck="false"
                enterkeyhint="search"
                :value="text[f]"
                @focus="onFocus(f, $event)"
                @input="edit(f, $event.target.value)"
                @keydown="onKey"
              />
              <button v-if="text[f]" type="button" class="trip-wipe" :aria-label="`Clear ${label.toLowerCase()}`" @click="wipe(f)">
                <font-awesome-icon :icon="['fas', 'xmark']" />
              </button>
              <button :id="`trip-pick-${f}`" type="button" class="trip-wipe trip-pin" :aria-label="`Choose ${label.toLowerCase()} on the map`" title="Choose on the map" @click="pickOnMap(f)">
                <font-awesome-icon :icon="['fas', 'map-location-dot']" />
              </button>
            </div>
            <button v-if="desk" type="button" class="trip-swap" aria-label="Swap start and destination" title="Swap" @click="swap">
              <font-awesome-icon :icon="['fas', 'arrow-right-arrow-left']" />
            </button>
          </div>
          <p v-if="error" id="trip-error" class="trip-error" role="alert">{{ error }}</p>
        </div>

        <div v-if="showOptions" id="trip-options" class="ios-group" role="listbox" aria-label="Suggestions">
          <button
            v-for="(o, i) in options"
            :id="`trip-option-${i}`"
            :key="o.key"
            type="button"
            role="option"
            tabindex="-1"
            class="ios-row ios-row--inset trip-option"
            :class="{ 'is-on': i === active, 'ios-row--link': o.mine }"
            :aria-selected="i === active"
            @click="pick(o)"
          >
            <i v-if="desk" class="trip-option__icon" aria-hidden="true"><font-awesome-icon :icon="['fas', o.mine ? 'location-arrow' : 'location-dot']" /></i>
            <span>{{ o.mine && locating ? 'Locating…' : o.name }}</span>
            <small v-if="o.context">{{ o.context }}</small>
          </button>
          <p v-if="query.length >= 3 && !places.length" class="trip-empty" role="status">
            {{ searching ? 'Searching…' : placeError ? 'City search is unavailable. Try again in a moment.' : 'No place found' }}
          </p>
        </div>

        <template v-else>
          <div class="ios-section">
            <div class="ios-group trip-range">
              <div class="trip-range__head"><label for="trip-km">Distance from route</label><b>{{ trip.radiusKm }} km</b></div>
              <input
                id="trip-km" type="range" min="1" max="50" step="1"
                :value="trip.radiusKm"
                :aria-valuetext="`${trip.radiusKm} kilometre${trip.radiusKm === 1 ? '' : 's'}`"
                :style="{ '--p': `${((trip.radiusKm - 1) / 49) * 100}%` }"
                @input="setKm" @keydown="onKmKey"
              />
              <div class="trip-range__ends" aria-hidden="true"><span>1 km</span><span>50 km</span></div>
            </div>
            <p class="ios-footer">Straight-line distance on each side of the route. All countries on the way are included.</p>
          </div>
          <button type="button" class="ios-primary trip-go" :aria-busy="trip.loading" @click="submit">
            <span v-if="trip.loading || locating" class="ios-spinner" aria-hidden="true"></span>
            {{ locating ? 'Locating…' : trip.loading ? 'Finding spots…' : 'Find spots' }}
          </button>
          <!-- la carte de résultat peut être masquée (page ouverte à droite) : on peut toujours arrêter d'ici -->
          <div v-if="trip.result" class="ios-group">
            <button type="button" class="ios-row ios-row--danger" @click="clear">Clear route</button>
          </div>
        </template>
      </div>
    </section>
  </Teleport>

  <div v-if="trip.picking" ref="pickBar" class="trip-pick" tabindex="-1">
    <span role="status">Tap the map to set the {{ trip.picking === 'from' ? 'start' : 'destination' }}</span>
    <button type="button" class="trip-link" @click="trip.picking = null">Cancel</button>
  </div>

  <section v-if="showCard" ref="card" class="trip-card" :class="{ 'is-open': showList }" aria-labelledby="trip-result">
    <div class="trip-card__top">
      <div class="trip-card__head">
        <div class="trip-card__text">
          <h2 id="trip-result" ref="title" tabindex="-1">{{ trip.result.from.name }} → {{ trip.result.to.name }}</h2>
          <p role="status">{{ summary }}</p>
        </div>
        <template v-if="desk">
          <button type="button" class="trip-round" aria-label="Edit route" title="Edit" @click="trip.open()"><font-awesome-icon :icon="['fas', 'pencil']" /></button>
          <button type="button" class="trip-round" aria-label="Clear route" title="Clear" @click="clear"><font-awesome-icon :icon="['fas', 'xmark']" /></button>
        </template>
        <template v-else>
          <button type="button" class="trip-link" @click="trip.open()">Edit</button>
          <button type="button" class="trip-link" @click="clear">Clear</button>
        </template>
      </div>
      <p v-if="!count && hint" class="trip-card__hint">{{ hint }}</p>
      <div v-if="count" class="trip-card__actions">
        <button v-if="!desk" type="button" class="trip-btn" :aria-expanded="trip.listOpen" @click="trip.listOpen = !trip.listOpen">{{ trip.listOpen ? 'Hide list' : 'Show list' }}</button>
        <button type="button" class="trip-btn trip-btn--main" @click="emit('add')">{{ trip.result.truncated ? `Add these ${num(count)} to a list` : 'Add all to a list' }}</button>
      </div>
    </div>
    <div v-show="showList" class="trip-card__list" @scroll.passive="onScroll">
      <button v-for="l in rows" :key="l.id" type="button" class="ios-row trip-row" @click="emit('select', l)">
        <img v-if="l.image && !broken.has(l.id)" class="feed-row__thumb" :src="apiImage(l.image)" alt="" loading="lazy" @error="broken.add(l.id)" />
        <span v-else class="feed-row__thumb"><font-awesome-icon :icon="typeIcon(l)" /></span>
        <span class="list-row__text"><b>{{ l.name || 'Unnamed' }}</b><small>{{ l.categoryName || 'Unknown type' }} · {{ off(l.offRouteM) }}</small></span>
        <span class="trip-row__at">km {{ Math.round(l.routeM / 1000) }}</span>
      </button>
    </div>
  </section>
</template>
