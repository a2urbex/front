<script setup>
import { apiImage } from '@/utilities/apiImage';
import { onMounted, onBeforeUnmount, computed, ref, reactive, watch, nextTick } from 'vue';
import { useRouter } from 'vue-router';
import { statusEmoji, RATINGS, reasonOf } from '@/utilities/field';
import { feedTime, feedDay } from '@/utilities/activity';
import { useProfileStore } from '@/stores/profile';
import { useUsersStore } from '@/stores/users';
import { useAuthStore } from '@/stores/auth';
import { toast } from 'vue3-toastify';
import Title from '@/components/Title.vue';
import { usePullRefresh } from '@/utilities/pullRefresh';

// Amis : une recherche de personnes, quatre onglets (amis, demandes reçues, envoyées, activité), actions en feuille
const profileStore = useProfileStore();
const usersStore = useUsersStore();
const authStore = useAuthStore();
const TOAST = { position: toast.POSITION.TOP_CENTER, autoClose: 1200, theme: 'dark' };

const lists = computed(() => profileStore.friendsList || {});
const friends = computed(() => lists.value.friends || []);
const received = computed(() => lists.value.waiting || []);
const sent = computed(() => lists.value.pending || []);
const tab = ref('friends');
const query = ref('');
const sheetFor = ref(null);
const confirmRemove = ref(false);
const busy = ref(null);
const broken = reactive({}); // photos qui ne chargent pas → initiales
const router = useRouter();
const searchInput = ref(null);
const findPeople = () => searchInput.value?.focus();

const people = computed(() => {
  const q = query.value.trim().toLowerCase();
  if (!q) return [];
  return (usersStore.users || []).filter((u) => u.id !== authStore.userProfile?.id && (u.username || '').toLowerCase().includes(q)).slice(0, 30);
});

const avatar = (u) => apiImage(u.image);
const initials = (u) => (u.username || '?').split(/\s+/).map((w) => w[0]).join('').slice(0, 2).toUpperCase();
const relation = (u) => {
  if (friends.value.some((f) => f.id === u.id)) return 'Friend';
  if (sent.value.some((f) => f.id === u.id)) return 'Request sent';
  if (received.value.some((f) => f.id === u.id)) return 'Wants to be friends';
  return '';
};

const run = async (id, action, done) => {
  busy.value = id;
  try {
    await action(id);
    await profileStore.getFriends();
    toast.success(done, TOAST);
  } catch {
    toast.error('That did not work. Try again.', TOAST);
  } finally {
    busy.value = null;
  }
};
const accept = (u) => run(u.id, profileStore.acceptFriendRequest, `${u.username} is now your friend`);
const decline = (u) => run(u.id, profileStore.rejectFriendRequest, 'Request declined');

const openSheet = (u) => { sheetFor.value = u; confirmRemove.value = false; };
const closeSheet = () => { sheetFor.value = null; };
const removeOrCancel = async () => {
  const u = sheetFor.value;
  if (tab.value === 'friends' && !confirmRemove.value) { confirmRemove.value = true; return; }
  closeSheet();
  if (tab.value === 'friends') await run(u.id, profileStore.removeFriend, 'Friend removed');
  else await run(u.id, profileStore.cancelFriendRequest, 'Request cancelled');
};

// --- Activité des amis : chargée au premier affichage de l'onglet, puis par pages (curseur = date) ---
const feed = ref([]);
const feedNext = ref(null);
const feedLoaded = ref(false);
const feedLoading = ref(false);
const feedError = ref(false);
const thumbBroken = reactive({});

const loadFeed = async (more = false) => {
  if (feedLoading.value) return;
  feedLoading.value = true;
  feedError.value = false;
  try {
    const data = await profileStore.getFriendActivity(more ? feedNext.value : null);
    feed.value = more ? [...feed.value, ...(data?.list || [])] : data?.list || [];
    feedNext.value = data?.next || null;
    feedLoaded.value = true;
  } catch {
    feedError.value = true;
  } finally {
    feedLoading.value = false;
  }
};

// regroupé par jour, dans l'ordre reçu (du plus récent au plus ancien)
const feedDays = computed(() => {
  const days = [];
  for (const e of feed.value) {
    const label = feedDay(e.date);
    if (days.at(-1)?.label !== label) days.push({ label, items: [] });
    days.at(-1).items.push(e);
  }
  return days;
});

const statusLabel = (s) => {
  if (s?.status === 'valid') return RATINGS.find((r) => r.key === s.rating)?.label || 'Valid';
  if (s?.status === 'invalid') return reasonOf(s.invalidReason)?.label || 'Invalid';
  return '';
};
const thumb = (e) => (thumbBroken[e.spot.id + e.date] ? '' : apiImage(e.spot.image));
const catIcon = (e) => ['fas', (e.spot.categoryIcon || 'fa-location-dot').replace(/^fa-/, '')];
const openSpot = (e) => router.push('/location/' + e.spot.id);

// défilement infini : la ligne « Load more » charge la suite dès qu'elle devient visible
const sentinel = ref(null);
let io = null;
watch(sentinel, (el) => {
  io?.disconnect();
  if (!el || typeof IntersectionObserver === 'undefined') return;
  io = new IntersectionObserver((entries) => { if (entries.some((x) => x.isIntersecting) && feedNext.value) loadFeed(true); });
  io.observe(el);
});
onBeforeUnmount(() => io?.disconnect());

watch(tab, (t) => { if (t === 'activity' && !feedLoaded.value) loadFeed(); });

usePullRefresh(() => Promise.all([profileStore.getFriends(), usersStore.getAll(), tab.value === 'activity' && loadFeed()]));

onMounted(() => {
  profileStore.getFriends().catch(() => {});
  usersStore.getAll().catch(() => {});
});
</script>

<template>
  <Title title="Friends" />
  <div class="ios-page friends-page">
    <label class="ios-search" for="friends-search">
      <font-awesome-icon :icon="['fas', 'magnifying-glass']" />
      <input id="friends-search" ref="searchInput" v-model="query" type="search" placeholder="Search people" autocomplete="off" />
    </label>

    <!-- Résultats de recherche -->
    <section v-if="query.trim()" class="ios-section">
      <h3 class="ios-header">People</h3>
      <div class="ios-group" v-if="people.length">
        <router-link v-for="u in people" :key="u.id" class="ios-row" :to="'/profile/' + u.id">
          <img v-if="avatar(u) && !broken[u.id]" class="ios-avatar" :src="avatar(u)" alt="" @error="broken[u.id] = true" />
          <span v-else class="ios-avatar">{{ initials(u) }}</span>
          <span class="ios-row__label">{{ u.username }}</span>
          <span class="ios-row__value">{{ relation(u) }}</span>
          <svg class="ios-chev" viewBox="0 0 8 13" aria-hidden="true"><path d="M1.4 0 0 1.4 5.1 6.5 0 11.6 1.4 13l6.5-6.5Z" /></svg>
        </router-link>
      </div>
      <p v-else class="ios-footer">Nobody matches "{{ query }}".</p>
    </section>

    <template v-else>
      <div class="ios-segmented" role="tablist">
        <button role="tab" :aria-selected="tab === 'friends'" :class="{ on: tab === 'friends' }" @click="tab = 'friends'">Friends</button>
        <button role="tab" :aria-selected="tab === 'received'" :class="{ on: tab === 'received' }" @click="tab = 'received'">
          Requests<span v-if="received.length" :key="received.length" class="ios-badge">{{ received.length }}</span>
        </button>
        <button role="tab" :aria-selected="tab === 'sent'" :class="{ on: tab === 'sent' }" @click="tab = 'sent'">Sent</button>
        <button role="tab" :aria-selected="tab === 'activity'" :class="{ on: tab === 'activity' }" @click="tab = 'activity'">Activity</button>
      </div>

      <section class="ios-section" v-if="tab === 'friends'">
        <div class="ios-group" v-if="friends.length">
          <div v-for="u in friends" :key="u.id" class="ios-row friends-row">
            <router-link class="friends-row__main" :to="'/profile/' + u.id">
              <img v-if="avatar(u) && !broken[u.id]" class="ios-avatar" :src="avatar(u)" alt="" @error="broken[u.id] = true" />
              <span v-else class="ios-avatar">{{ initials(u) }}</span>
              <span class="ios-row__label">{{ u.username }}</span>
            </router-link>
            <button class="list-row__more" :aria-label="`Actions for ${u.username}`" @click="openSheet(u)"><font-awesome-icon :icon="['fas', 'ellipsis']" /></button>
          </div>
        </div>
        <div v-else class="friends-empty">
          <font-awesome-icon :icon="['fas', 'users']" class="friends-empty__icon" />
          <p>No friends yet. Their spots and visits show up here once they accept.</p>
          <button class="ios-pill ios-pill--tint" @click="findPeople">Find people</button>
        </div>
      </section>

      <section class="ios-section" v-if="tab === 'received'">
        <div class="ios-group friends-requests" v-if="received.length">
          <div v-for="u in received" :key="u.id" class="ios-row friends-row">
            <router-link class="friends-row__main" :to="'/profile/' + u.id">
              <img v-if="avatar(u) && !broken[u.id]" class="ios-avatar" :src="avatar(u)" alt="" @error="broken[u.id] = true" />
              <span v-else class="ios-avatar">{{ initials(u) }}</span>
              <span class="ios-row__label">{{ u.username }}<small class="friends-row__hint">Wants to be friends</small></span>
            </router-link>
            <span class="friends-row__actions">
              <button class="ios-pill" :disabled="busy === u.id" @click="decline(u)">Decline</button>
              <button class="ios-pill ios-pill--tint" :disabled="busy === u.id" @click="accept(u)">Accept</button>
            </span>
          </div>
        </div>
        <div v-else class="friends-empty">
          <p>No friend requests right now.</p>
        </div>
      </section>

      <section class="ios-section" v-if="tab === 'sent'">
        <div class="ios-group" v-if="sent.length">
          <div v-for="u in sent" :key="u.id" class="ios-row friends-row">
            <router-link class="friends-row__main" :to="'/profile/' + u.id">
              <img v-if="avatar(u) && !broken[u.id]" class="ios-avatar" :src="avatar(u)" alt="" @error="broken[u.id] = true" />
              <span v-else class="ios-avatar">{{ initials(u) }}</span>
              <span class="ios-row__label">{{ u.username }}</span>
              <span class="ios-row__value">Waiting</span>
            </router-link>
            <button class="list-row__more" :aria-label="`Actions for ${u.username}`" @click="openSheet(u)"><font-awesome-icon :icon="['fas', 'ellipsis']" /></button>
          </div>
        </div>
        <div v-else class="friends-empty">
          <p>No request waiting for an answer.</p>
        </div>
      </section>

      <section class="ios-section friends-feed" v-if="tab === 'activity'">
        <template v-if="feed.length">
          <div v-for="day in feedDays" :key="day.label" class="ios-section">
            <h3 class="ios-header">{{ day.label }}</h3>
            <div class="ios-group">
              <button v-for="e in day.items" :key="e.type + e.spot.id + e.friend.id + e.date" class="ios-row feed-row" @click="openSpot(e)">
                <img v-if="avatar(e.friend) && !broken[e.friend.id]" class="ios-avatar" :src="avatar(e.friend)" alt="" @error="broken[e.friend.id] = true" />
                <span v-else class="ios-avatar">{{ initials(e.friend) }}</span>
                <span class="feed-row__text">
                  <span class="feed-row__line">
                    <b>{{ e.friend.username }}</b>
                    <template v-if="e.type === 'added'"> added <b>{{ e.spot.name }}</b></template>
                    <template v-else> marked <b>{{ e.spot.name }}</b> as <span class="feed-row__status" :class="'is-' + e.spot.status">{{ statusEmoji(e.spot) }} {{ statusLabel(e.spot) }}</span></template>
                  </span>
                  <small>{{ feedTime(e.date) }}<template v-if="e.spot.danger"> · <span class="feed-row__danger">Danger</span></template></small>
                </span>
                <img v-if="thumb(e)" class="feed-row__thumb" :src="thumb(e)" alt="" loading="lazy" @error="thumbBroken[e.spot.id + e.date] = true" />
                <span v-else class="feed-row__thumb"><font-awesome-icon :icon="catIcon(e)" /></span>
              </button>
            </div>
          </div>
          <div v-if="feedNext" class="ios-group">
            <button ref="sentinel" class="ios-row ios-row--link feed-more" :disabled="feedLoading" @click="loadFeed(true)">{{ feedLoading ? 'Loading…' : 'Load more' }}</button>
          </div>
        </template>
        <div v-else-if="feedError" class="friends-empty">
          <p>Couldn't load activity.</p>
          <button class="ios-pill" @click="loadFeed()">Try again</button>
        </div>
        <div v-else-if="feedLoaded && !friends.length" class="friends-empty">
          <font-awesome-icon :icon="['fas', 'users']" class="friends-empty__icon" />
          <p>Add friends to see the spots they add and visit.</p>
          <button class="ios-pill ios-pill--tint" @click="findPeople">Find people</button>
        </div>
        <div v-else-if="feedLoaded" class="friends-empty">
          <p>Nothing new from your friends yet.</p>
        </div>
      </section>
    </template>
  </div>

  <Teleport to="body">
    <Transition name="sheet">
    <div v-if="sheetFor" class="ios-sheet-backdrop" @click.self="closeSheet">
      <div class="ios-action-sheet" role="dialog" :aria-label="`${sheetFor.username} actions`" v-swipe-close="closeSheet">
        <div class="ios-action-sheet__group">
          <p class="ios-action-sheet__title">{{ sheetFor.username }}</p>
          <router-link class="ios-action-sheet__btn" :to="'/profile/' + sheetFor.id" @click="closeSheet"><font-awesome-icon :icon="['fas', 'circle-user']" />View profile</router-link>
          <button class="ios-action-sheet__btn is-danger" @click="removeOrCancel">
            <font-awesome-icon :icon="['fas', tab === 'friends' ? 'trash' : 'xmark']" />
            <template v-if="tab === 'friends'">{{ confirmRemove ? 'Tap again to remove' : 'Remove friend' }}</template>
            <template v-else>Cancel request</template>
          </button>
        </div>
        <button class="ios-action-sheet__btn ios-action-sheet__cancel" @click="closeSheet">Cancel</button>
      </div>
    </div>
    </Transition>
  </Teleport>
</template>
