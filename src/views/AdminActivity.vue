<script setup>
import Title from '@/components/Title.vue'
import { ref, reactive, computed, watch, onMounted, onBeforeUnmount, nextTick } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { request } from '@/services/api'
import { apiImage } from '@/utilities/apiImage'
import { feedTime, feedDay } from '@/utilities/activity'
import { statusEmoji, RATINGS, reasonOf } from '@/utilities/field'
import { useUsersStore } from '@/stores/users'

// Journal d'activité (admins) : connexions, comptes, spots, statuts, notes, listes, amis, actions d'admin
const router = useRouter()
const route = useRoute()
const usersStore = useUsersStore()

const GROUPS = [
  { key: '', label: 'Everything' },
  { key: 'accounts', label: 'Accounts' },
  { key: 'spots', label: 'Spots' },
  { key: 'social', label: 'Lists & friends' },
  { key: 'admin', label: 'Admin' },
]
// deux onglets : le fil d'activité, et la sécurité (accès refusés, scraping…) qu'on consulte exprès
// une alerte de sécurité (notification) ouvre directement /admin/activity?tab=security&ip=…
const tab = ref(route.query.tab === 'security' ? 'security' : 'activity')
const group = ref('')
const userFilter = ref('')
const ipFilter = ref(typeof route.query.ip === 'string' ? route.query.ip.slice(0, 45) : '')
const groupLabel = computed(() => GROUPS.find((g) => g.key === group.value)?.label)

const items = ref([])
const next = ref(null)
const loading = ref(false)
const loaded = ref(false)
const error = ref(false)
const broken = reactive({})
let seq = 0

const load = async (more = false) => {
  if (loading.value && more) return
  const my = ++seq
  loading.value = true
  error.value = false
  const p = new URLSearchParams({ limit: '50' })
  const g = tab.value === 'security' ? 'security' : group.value
  if (g) p.set('group', g)
  if (userFilter.value) p.set('user', userFilter.value)
  if (ipFilter.value) p.set('ip', ipFilter.value)
  if (more && next.value) {
    p.set('before', next.value.before)
    p.set('beforeId', String(next.value.beforeId))
  }
  try {
    const res = await request('GET', `/admin/activity?${p}`)
    if (my !== seq) return
    items.value = more ? [...items.value, ...(res?.list || [])] : res?.list || []
    next.value = res?.next || null
  } catch {
    if (my === seq) error.value = true
  } finally {
    if (my === seq) {
      loading.value = false
      loaded.value = true
    }
  }
}

watch([tab, group, userFilter, ipFilter], () => {
  items.value = []
  next.value = null
  loaded.value = false
  load()
})

// Défilement infini : la ligne « Load more » déclenche la page suivante en arrivant à l'écran
const sentinel = ref(null)
let observer = null
const observe = () => {
  observer?.disconnect()
  if (!sentinel.value) return
  observer = new IntersectionObserver((e) => e[0].isIntersecting && next.value && load(true), { rootMargin: '300px' })
  observer.observe(sentinel.value)
}
watch(next, () => nextTick(observe))
onMounted(() => {
  load()
  if (!usersStore.users.length) usersStore.getAll().catch(() => {})
})
onBeforeUnmount(() => observer?.disconnect())

const people = computed(() => [...usersStore.users].sort((a, b) => (a.username || '').localeCompare(b.username || '')))
const filterName = computed(() => people.value.find((u) => u.id === userFilter.value)?.username || 'Everyone')

const days = computed(() => {
  const out = []
  for (const e of items.value) {
    const label = feedDay(e.date)
    if (out[out.length - 1]?.label !== label) out.push({ label, items: [] })
    out[out.length - 1].items.push(e)
  }
  return out
})

// --- Phrase de chaque ligne : morceaux de texte, en gras pour les noms (pas de v-html) ---
const ROLE = { ROLE_ADMIN: 'Admin', ROLE_SUPERUSER: 'Superuser', ROLE_USER: 'User' }
const roles = (r) => (Array.isArray(r) ? r.map((x) => ROLE[x] || x).join(', ') : '')
const statusText = (m) => {
  if (m?.status === 'valid') return `${statusEmoji({ status: 'valid', rating: m.rating })} ${RATINGS.find((r) => r.key === m.rating)?.label || 'Valid'}`
  if (m?.status === 'invalid') return `${statusEmoji({ status: 'invalid', invalidReason: m.reason })} ${reasonOf(m.reason)?.label || 'Invalid'}`
  return m?.status || ''
}
const lcFirst = (s) => (s ? s[0].toLowerCase() + s.slice(1) : '')

const sentence = (e) => {
  const t = { b: e.target?.label || 'something' }
  const m = e.meta || {}
  const list = { b: m.list || 'a list' }
  const S = {
    session: ['opened the app'],
    login: ['logged in'],
    login_failed: e.actor ? ['failed to log in'] : ['Failed login with ', { b: m.email || 'an unknown email' }],
    register: ['created an account'],
    password_forgot: ['asked for a password reset email'],
    password_reset: ['reset their password'],
    password_change: ['changed their password'],
    password_change_failed: ['typed a wrong current password while changing it'],
    profile_update: ['updated their profile'],
    location_add: ['added ', t],
    location_edit: ['edited ', t],
    location_delete: ['deleted ', t],
    location_status: ['marked ', t, ' as ', { s: statusText(m) }],
    note_save: ['wrote a note on ', t],
    note_delete: ['deleted a note on ', t],
    list_create: ['created the list ', t],
    list_delete: ['deleted the list ', t],
    list_leave: ['left the shared list ', t],
    list_add: ['saved ', t, ' to ', list],
    list_remove: ['removed ', t, ' from ', list],
    list_add_many: [`added ${m.count || 'several'} spots to `, t],
    list_share: ['turned on link sharing for ', t],
    list_unshare: ['turned off link sharing for ', t],
    list_invite: ['added ', t, ' to the list ', list],
    friend_request: ['sent a friend request to ', t],
    friend_accept: ['is now friends with ', t],
    friend_decline: ['declined the friend request from ', t],
    friend_cancel: ['cancelled the friend request to ', t],
    friend_remove: ['removed ', t, ' from friends'],
    exploration_start: ['started exploring ', t],
    exploration_end: ['finished exploring ', t],
    exploration_reset: ['reset the exploration of ', t],
    admin_action: [lcFirst(e.target?.label || 'made an admin change')],
    admin_roles: ['changed the roles of ', t, ` to ${roles(m.to) || 'none'}`],
    admin_approve: ['gave access to ', t],
    admin_reject: ['declined the access request of ', t],
    admin_suspend: ['put ', t, ' back on hold'],
    admin_user_delete: ['deleted the account ', t],
    backup_download: ['downloaded a backup: ', t],
    backup_password_failed: ['typed a wrong password to download a backup'],
    security_forbidden: ['Access refused: ', { b: e.target?.label || 'a private page' }],
    security_unauthenticated: ['Request without a session: ', { b: e.target?.label || '' }],
    security_bad_token: ['Forged or broken session token on ', { b: e.target?.label || '' }],
    security_rate_limited: ['Blocked by the rate limit on ', { b: e.target?.label || '' }],
    security_scrape: [`${m.requests || 'Many'} requests in ${m.minutes || 5} min from one address`],
    security_probe: [`${m.misses || 'Many'} refused or missing IDs in ${m.minutes || 10} min`],
    security_bruteforce:
      m.kind === 'account'
        ? [`${m.failures || 'Many'} failed logins in ${m.minutes || 15} min on `, { b: m.email || 'one account' }]
        : [`${m.failures || 'Many'} failed logins in ${m.minutes || 15} min from one address`],
  }
  return (S[e.action] || [e.action.replace(/_/g, ' ')]).map((p) => (typeof p === 'string' ? { text: p } : p.b !== undefined ? { bold: p.b } : { status: p.s }))
}

const FAILED = new Set(['login_failed', 'password_change_failed', 'backup_password_failed'])
const SECURITY_TAG = { security_scrape: 'Possible scraping', security_probe: 'ID probing', security_bad_token: 'Forged token', security_bruteforce: 'Brute force' }

// navigateur lisible à partir du user-agent (robots et scripts repérés tels quels)
const agent = (ua) => {
  if (!ua) return ''
  const bot = ua.match(/(python-requests|curl|wget|httpie|go-http-client|okhttp|axios|node-fetch|scrapy|headless\w*|[a-z]*bot|spider|crawler)/i)
  if (bot) return bot[1]
  const os = /iPhone|iPad/.test(ua) ? 'iOS' : /Android/.test(ua) ? 'Android' : /Mac OS/.test(ua) ? 'macOS' : /Windows/.test(ua) ? 'Windows' : /Linux/.test(ua) ? 'Linux' : ''
  const br = /Edg\//.test(ua) ? 'Edge' : /Firefox\//.test(ua) ? 'Firefox' : /Chrome\//.test(ua) ? 'Chrome' : /Safari\//.test(ua) ? 'Safari' : 'Browser'
  return [br, os].filter(Boolean).join(' · ')
}
// détail sous la phrase : heure, précisions, IP
const detail = (e) => {
  const m = e.meta || {}
  const bits = [feedTime(e.date)]
  if (e.action === 'login' && m.keep) bits.push('stays signed in')
  if (e.action === 'login_failed' && m.why) bits.push(m.why)
  if (Array.isArray(m.changed) && m.changed.length) bits.push(m.changed.join(', '))
  if (e.action === 'note_save' && m.excerpt) bits.push(`“${m.excerpt}”`)
  if (e.action === 'location_status' && m.global) bits.push('for everyone')
  if (e.action === 'location_status' && m.danger) bits.push('danger')
  if (m.country) bits.push(m.country)
  if (m.history) bits.push('from history')
  if (m.reason && e.action.startsWith('security_') && e.action !== 'security_bad_token') bits.push(m.reason)
  if (m.lastPath) bits.push(m.lastPath)
  if (m.ua) bits.push(agent(m.ua))
  if (m.repeatedBefore) bits.push(`+${m.repeatedBefore} repeats`)
  if (e.ip) bits.push(e.ip)
  return bits.join(' · ')
}

const avatar = (a) => (a && !broken[a.id] ? apiImage(a.image) : '')
const initials = (a) => (a?.username || '?').split(/\s+/).map((w) => w[0]).join('').slice(0, 2).toUpperCase()

// un tap ouvre ce dont parle la ligne : le spot, la personne visée, sinon l'auteur
const link = (e) => {
  if (e.target?.exists && e.target.type === 'location') return `/location/${e.target.id}`
  if (e.target?.exists && e.target.type === 'user') return `/profile/${e.target.id}`
  if (e.actor && !e.actor.deleted) return `/profile/${e.actor.id}`
  return null
}
const open = (e) => {
  // sécurité : un tap montre tout ce qui vient de la même adresse
  if (tab.value === 'security') {
    if (e.ip && e.ip !== ipFilter.value) ipFilter.value = e.ip
    return
  }
  const to = link(e)
  if (to) router.push(to)
}
const tappable = (e) => (tab.value === 'security' ? !!e.ip && e.ip !== ipFilter.value : !!link(e))
</script>

<template>
  <Title title="Activity" />
  <div class="ios-page admin-activity">
    <div class="ios-segmented" role="tablist">
      <button role="tab" :aria-selected="tab === 'activity'" :class="{ on: tab === 'activity' }" @click="tab = 'activity'">Activity</button>
      <button role="tab" :aria-selected="tab === 'security'" :class="{ on: tab === 'security' }" @click="tab = 'security'">Security</button>
    </div>

    <div class="ios-group">
      <label v-if="tab === 'activity'" class="ios-row" for="activity-group">
        <span class="ios-icon"><font-awesome-icon :icon="['fas', 'sliders']" /></span>
        <span class="ios-row__label">Show</span>
        <span class="ios-row__value">{{ groupLabel }}</span>
        <svg class="ios-chev" viewBox="0 0 8 13" aria-hidden="true"><path d="M1.4 0 0 1.4 5.1 6.5 0 11.6 1.4 13l6.5-6.5Z" /></svg>
        <select id="activity-group" v-model="group" class="ios-row__select" aria-label="Show">
          <option v-for="g in GROUPS" :key="g.key" :value="g.key">{{ g.label }}</option>
        </select>
      </label>
      <label class="ios-row" for="activity-user">
        <span class="ios-icon"><font-awesome-icon :icon="['fas', 'user']" /></span>
        <span class="ios-row__label">Person</span>
        <span class="ios-row__value">{{ filterName }}</span>
        <svg class="ios-chev" viewBox="0 0 8 13" aria-hidden="true"><path d="M1.4 0 0 1.4 5.1 6.5 0 11.6 1.4 13l6.5-6.5Z" /></svg>
        <select id="activity-user" v-model="userFilter" class="ios-row__select" aria-label="Person">
          <option value="">Everyone</option>
          <option v-for="u in people" :key="u.id" :value="u.id">{{ u.username }}</option>
        </select>
      </label>
      <div v-if="ipFilter" class="ios-row">
        <span class="ios-icon"><font-awesome-icon :icon="['fas', 'globe']" /></span>
        <span class="ios-row__label">Address</span>
        <span class="ios-row__value ld-mono">{{ ipFilter }}</span>
        <button class="ios-pill" @click="ipFilter = ''">Clear</button>
      </div>
    </div>
    <p v-if="tab === 'security' && !ipFilter" class="ios-footer">Refused access, requests without a session, rate limits and request bursts. Tap a row to see everything from that address.</p>

    <template v-if="days.length">
      <section v-for="day in days" :key="day.label" class="ios-section">
        <h3 class="ios-header">{{ day.label }}</h3>
        <div class="ios-group">
          <component :is="tappable(e) ? 'button' : 'div'" v-for="e in day.items" :key="e.id" class="ios-row feed-row" :class="{ 'is-static': !tappable(e) }" @click="open(e)">
            <span v-if="tab === 'security' && !e.actor" class="ios-avatar feed-row__shield" :class="{ 'is-alert': SECURITY_TAG[e.action] }"><font-awesome-icon :icon="['fas', SECURITY_TAG[e.action] ? 'triangle-exclamation' : 'shield-halved']" /></span>
            <img v-else-if="avatar(e.actor)" class="ios-avatar" :src="avatar(e.actor)" alt="" @error="broken[e.actor.id] = true" />
            <span v-else class="ios-avatar">{{ e.actor ? initials(e.actor) : '?' }}</span>
            <span class="feed-row__text">
              <span class="feed-row__line">
                <b v-if="e.actor">{{ e.actor.username || 'Deleted account' }}&nbsp;</b>
                <template v-for="(p, i) in sentence(e)" :key="i">
                  <b v-if="p.bold !== undefined">{{ p.bold }}</b>
                  <span v-else-if="p.status" class="feed-row__status">{{ p.status }}</span>
                  <template v-else>{{ p.text }}</template>
                </template>
              </span>
              <small><span v-if="FAILED.has(e.action)" class="feed-row__danger">Failed · </span><span v-else-if="SECURITY_TAG[e.action]" class="feed-row__danger">{{ SECURITY_TAG[e.action] }} · </span>{{ detail(e) }}</small>
            </span>
          </component>
        </div>
      </section>
      <div v-if="next" class="ios-group">
        <button ref="sentinel" class="ios-row ios-row--link feed-more" :disabled="loading" @click="load(true)">{{ loading ? 'Loading…' : 'Load more' }}</button>
      </div>
    </template>

    <div v-else-if="error" class="empty-state">
      <p>Couldn't load the activity log.</p>
      <button class="ios-pill" @click="load()">Try again</button>
    </div>
    <div v-else-if="loaded && !loading" class="empty-state">
      <font-awesome-icon :icon="['fas', tab === 'security' ? 'shield-halved' : 'list-ul']" class="empty-state__icon" />
      <p v-if="tab === 'security'">{{ ipFilter || userFilter ? 'Nothing from this address or person.' : 'No security event recorded. Refused access and unusual traffic will show up here.' }}</p>
      <p v-else>{{ group || userFilter || ipFilter ? 'Nothing matches these filters yet.' : 'No activity recorded yet.' }}</p>
    </div>
  </div>
</template>

<style lang="scss">
@use '@/assets/styles/base.scss' as *;
.admin-activity {
  .ios-segmented { margin: 0 0 4px; }
  .ios-group > .feed-row + .feed-row::before { left: 64px; }
  .feed-row.is-static { cursor: default; &:active { background: none; } }
  .feed-row__line b { font-weight: 600; overflow-wrap: anywhere; }
  .feed-row__text small { white-space: normal; overflow-wrap: anywhere; }
  .feed-row__shield { font-size: 15px; &.is-alert { color: $red; background: rgba($red, 0.14); } }
  .ios-row .ios-pill { flex: none; }
}
</style>
