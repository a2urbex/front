<script setup>
import Title from '@/components/Title.vue'
import { ref, computed, watch, onMounted } from 'vue'
import { request } from '@/services/api'

// Erreurs JavaScript remontées par l'app (utilities/errorReport.js), regroupées : une ligne par erreur distincte
const state = ref('open')
const list = ref([])
const loading = ref(true)
const openId = ref(null)

const load = async () => {
  loading.value = true
  try {
    list.value = (await request('GET', `/admin/client-errors?state=${state.value}`))?.list || []
  } catch {
    list.value = []
  } finally {
    loading.value = false
  }
}
watch(state, () => { openId.value = null; load() })
onMounted(load)

const ago = (at) => {
  const min = Math.floor((Date.now() - new Date(at).getTime()) / 60000)
  if (min < 1) return 'now'
  if (min < 60) return `${min} min ago`
  if (min < 48 * 60) return `${Math.floor(min / 60)} h ago`
  return new Date(at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })
}

// appareil lisible à partir du user-agent
const device = (ua = '', standalone) => {
  const os = /iPhone/.test(ua) ? 'iPhone' : /iPad/.test(ua) ? 'iPad' : /Android/.test(ua) ? 'Android' : /Mac OS X/.test(ua) ? 'Mac' : /Windows/.test(ua) ? 'Windows' : /Linux/.test(ua) ? 'Linux' : ''
  const browser = standalone ? 'app' : /Edg\//.test(ua) ? 'Edge' : /Firefox|FxiOS/.test(ua) ? 'Firefox' : /Chrome|CriOS/.test(ua) ? 'Chrome' : /Safari/.test(ua) ? 'Safari' : ''
  return [os, browser].filter(Boolean).join(' ') || 'Unknown device'
}

const KIND = { error: 'Error', rejection: 'Unhandled promise', vue: 'Component error', chunk: 'Outdated app files' }

const resolve = async (e) => {
  await request('POST', '/admin/client-errors/resolve', { id: e.id })
  list.value = list.value.filter((x) => x.id !== e.id)
}
const resolveAll = async () => {
  if (!confirm(`Mark the ${list.value.length} open errors as resolved? They reopen if they happen again.`)) return
  await request('POST', '/admin/client-errors/resolve', {})
  list.value = []
}
const clearResolved = async () => {
  if (!confirm('Delete all resolved errors?')) return
  await request('DELETE', '/admin/client-errors/resolved')
  list.value = []
}
const total = computed(() => list.value.reduce((n, e) => n + (e.count || 0), 0))
</script>

<template>
  <Title title="App errors" />
  <div class="ios-page admin-errors">
    <div class="ios-segmented" role="tablist">
      <button role="tab" :aria-selected="state === 'open'" :class="{ on: state === 'open' }" @click="state = 'open'">Open</button>
      <button role="tab" :aria-selected="state === 'resolved'" :class="{ on: state === 'resolved' }" @click="state = 'resolved'">Resolved</button>
    </div>

    <div v-if="!loading && !list.length" class="empty-state">
      <font-awesome-icon :icon="['fas', 'check']" class="empty-state__icon" />
      <p v-if="state === 'open'">No open error. Errors from people's phones and browsers show up here.</p>
      <p v-else>No resolved error.</p>
    </div>

    <template v-else-if="list.length">
      <div class="admin-errors__bar">
        <span>{{ list.length }} {{ list.length === 1 ? 'error' : 'errors' }} · {{ total }} {{ total === 1 ? 'time' : 'times' }}</span>
        <button v-if="state === 'open'" class="ios-pill" @click="resolveAll">Resolve all</button>
        <button v-else class="ios-pill" @click="clearResolved">Delete all</button>
      </div>

      <div class="ios-group">
        <div v-for="e in list" :key="e.id" class="err" :class="{ 'is-open': openId === e.id }">
          <button class="err__head" :aria-expanded="openId === e.id" @click="openId = openId === e.id ? null : e.id">
            <span class="err__count">{{ e.count > 999 ? '999+' : e.count }}</span>
            <span class="err__text">
              <b>{{ e.message }}</b>
              <small>{{ ago(e.lastSeen) }} · {{ device(e.lastUa, e.standalone) }}<template v-if="e.version"> · v{{ e.version }}</template></small>
            </span>
            <svg class="ios-chev err__chev" viewBox="0 0 8 13" aria-hidden="true"><path d="M1.4 0 0 1.4 5.1 6.5 0 11.6 1.4 13l6.5-6.5Z" /></svg>
          </button>
          <div v-if="openId === e.id" class="err__body">
            <dl>
              <dt>Type</dt><dd>{{ KIND[e.kind] || e.kind }}</dd>
              <dt>Page</dt><dd class="mono">{{ e.lastUrl || '—' }}</dd>
              <dt>Last person</dt><dd>{{ e.lastUsername || 'Not signed in' }}</dd>
              <dt>First seen</dt><dd>{{ new Date(e.firstSeen).toLocaleString('en-GB') }}</dd>
              <dt v-if="e.source">Where</dt><dd v-if="e.source" class="mono">{{ e.source }}</dd>
            </dl>
            <pre v-if="e.stack">{{ e.stack }}</pre>
            <button v-if="state === 'open'" class="ios-pill ios-pill--tint" @click="resolve(e)">Mark resolved</button>
          </div>
        </div>
      </div>
    </template>
  </div>
</template>

<style lang="scss" scoped>
@use '@/assets/styles/variables.scss' as *;

.admin-errors__bar { display: flex; align-items: center; justify-content: space-between; gap: 12px; margin: 0 4px 8px; color: $label-2; font: 400 13px $font-body; font-variant-numeric: tabular-nums; }
.err + .err { box-shadow: inset 0 0.5px 0 $separator; }
.err__head {
  display: grid; grid-template-columns: auto 1fr auto; align-items: center; gap: 12px; width: 100%; min-height: 56px; padding: 10px 16px;
  border: 0; background: none; color: inherit; text-align: left; cursor: pointer;
}
.err__count {
  min-width: 32px; height: 24px; padding: 0 8px; border-radius: 12px; background: $fill; color: $label;
  font: 600 13px/24px $font-body; text-align: center; font-variant-numeric: tabular-nums;
}
.err__text { display: grid; gap: 2px; min-width: 0; }
.err__text b { overflow: hidden; color: $label; font: 500 15px/20px $font-body; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow-wrap: anywhere; }
.err__text small { color: $label-2; font: 400 13px $font-body; }
.err__chev { transition: transform 0.2s ease; }
.is-open .err__chev { transform: rotate(90deg); }
.err__body { display: grid; gap: 12px; padding: 0 16px 16px 60px; }
.err__body dl { display: grid; grid-template-columns: auto 1fr; gap: 4px 12px; margin: 0; font: 400 13px/18px $font-body; }
.err__body dt { color: $label-2; }
.err__body dd { margin: 0; min-width: 0; color: $label; overflow-wrap: anywhere; }
.err__body .mono { font-family: $font-mono; }
.err__body pre {
  max-height: 240px; margin: 0; padding: 12px; overflow: auto; border-radius: 10px; background: $bg;
  color: $label-2; font: 400 12px/16px $font-mono; white-space: pre-wrap; overflow-wrap: anywhere;
}
.err__body .ios-pill { justify-self: start; }
@media (max-width: 600px) { .err__body { padding-left: 16px; } }
</style>
