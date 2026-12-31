<script setup>
import Title from '@/components/Title.vue'
import { ref, computed, onMounted, onUnmounted } from 'vue'
import { toast } from 'vue3-toastify'
import { request, streamUrl } from '@/services/api'

const BASE = '/admin/images'
const JOB_KEY = 'admin-images-job'
const TOAST = { position: toast.POSITION.TOP_CENTER, theme: 'dark' }

const stats = ref(null)
const statsError = ref(false)
const job = ref(null)
const starting = ref(false)
const confirming = ref(false)
const confirmingRun = ref(false)
const deleting = ref(false)

const running = computed(() => job.value?.state === 'running')
const pct = (part, whole) => (whole ? Math.min(100, Math.max(0, (part / whole) * 100)) : 0)
const progress = computed(() => pct(job.value?.processed, job.value?.total))
const imagesPct = computed(() => pct(stats.value?.images.bytes, stats.value?.disk.total))
const otherPct = computed(() => Math.max(0, pct(stats.value?.disk.used, stats.value?.disk.total) - imagesPct.value))

const formatSize = (b = 0) => {
  if (b >= 1024 ** 4) return `${(b / 1024 ** 4).toFixed(2)} TB`
  if (b >= 1024 ** 3) return `${(b / 1024 ** 3).toFixed(1)} GB`
  if (b >= 1024 ** 2) return `${(b / 1024 ** 2).toFixed(1)} MB`
  return `${Math.round(b / 1024)} KB`
}
const formatCount = (n = 0, word) => `${n.toLocaleString('en-GB')} ${word}${n === 1 ? '' : 's'}`

const jobTitle = computed(() => {
  const { state, dryRun } = job.value
  if (state === 'running') return dryRun ? 'Simulating…' : 'Optimizing…'
  if (state === 'done') return dryRun ? 'Simulation done' : 'Optimization done'
  if (state === 'stopped') return dryRun ? 'Simulation stopped' : 'Optimization stopped'
  return dryRun ? 'Simulation failed' : 'Optimization failed'
})

const loadStats = async () => {
  try {
    stats.value = await request('GET', `${BASE}/stats`, null, { quiet: true })
    statsError.value = false
  } catch {
    statsError.value = true
  }
}

let source = null
let retryTimer = null
let attempts = 0
// un ticket ou une relance arrivés après une fermeture n'ouvrent pas de flux
let seq = 0

const closeStream = () => {
  seq++
  source?.close()
  source = null
  clearTimeout(retryTimer)
}

const update = (s) => {
  job.value = s
  if (s.state !== 'running') {
    closeStream()
    loadStats()
  }
}

const connect = async (id) => {
  closeStream()
  const mine = seq
  try {
    const url = await streamUrl(`${BASE}/jobs/${id}/stream`)
    if (mine !== seq) return
    source = new EventSource(url)
    const onData = (e) => {
      attempts = 0
      update(JSON.parse(e.data))
    }
    source.onmessage = onData
    source.addEventListener('stats', onData)
    source.onerror = () => retry(id, mine)
  } catch {
    retry(id, mine)
  }
}

const retry = async (id, mine) => {
  if (mine !== seq) return
  source?.close()
  source = null
  try {
    const s = await request('GET', `${BASE}/jobs/${id}`, null, { quiet: true })
    if (mine !== seq || !s) return
    update(s)
    if (s.state !== 'running') return
  } catch (e) {
    if (mine !== seq) return
    if (e.status === 404) {
      job.value = { ...job.value, state: 'error', error: 'The job was lost, the API probably restarted.' }
      localStorage.removeItem(JOB_KEY)
      return
    }
  }
  retryTimer = setTimeout(() => connect(id), Math.min(1000 * 2 ** ++attempts, 10000))
}

const resume = async () => {
  const id = localStorage.getItem(JOB_KEY)
  if (!id) return
  try {
    const s = await request('GET', `${BASE}/jobs/${id}`, null, { quiet: true })
    if (!s) return
    job.value = s
    if (s.state === 'running') connect(id)
  } catch (e) {
    if (e.status === 404) localStorage.removeItem(JOB_KEY)
  }
}

const formatDate = (iso) => new Date(iso).toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })

const start = async (dryRun) => {
  confirmingRun.value = false
  if (starting.value || running.value) return
  starting.value = true
  try {
    const { id } = await request('POST', `${BASE}/optimize`, { dryRun })
    localStorage.setItem(JOB_KEY, id)
    job.value = { id, state: 'running', dryRun, total: 0, processed: 0, failed: 0, savedBytes: 0, error: null }
    connect(id)
  } catch {
  } finally {
    starting.value = false
  }
}

const stop = () => request('POST', `${BASE}/jobs/${job.value.id}/stop`).catch(() => {})

const deleteOrphans = async () => {
  deleting.value = true
  try {
    const r = await request('POST', `${BASE}/orphans/delete`, { confirm: true })
    toast.success(`${formatCount(r.deleted, 'file')} deleted, ${formatSize(r.freedBytes)} freed`, { ...TOAST, autoClose: 3000 })
    confirming.value = false
    loadStats()
  } catch {
  } finally {
    deleting.value = false
  }
}

onMounted(() => {
  loadStats()
  resume()
})
onUnmounted(closeStream)
</script>

<template>
  <Title title="Images" />
  <div class="ios-page ios-page--cols admin-images">
    <section class="ios-section">
      <h3 class="ios-header">Server storage</h3>
      <div class="ios-group admin-images__disk">
        <template v-if="stats">
          <p class="admin-images__free"><b>{{ formatSize(stats.disk.free) }}</b> free of {{ formatSize(stats.disk.total) }}</p>
          <div class="admin-images__gauge" role="meter" aria-label="Disk used" :aria-valuenow="Math.round(imagesPct + otherPct)" aria-valuemin="0" aria-valuemax="100">
            <span class="is-images" :style="{ width: `${imagesPct}%` }" />
            <span class="is-other" :style="{ width: `${otherPct}%` }" />
          </div>
          <ul class="admin-images__legend">
            <li><i class="is-images" />Images</li>
            <li><i class="is-other" />Other</li>
            <li><i />Free</li>
          </ul>
        </template>
        <p v-else class="admin-images__free">{{ statsError ? "Couldn't read the server storage." : 'Loading…' }}</p>
      </div>
      <div class="ios-group">
        <div class="ios-row">
          <span class="ios-icon"><font-awesome-icon :icon="['fas', 'image']" /></span>
          <span class="ios-row__label">Images</span>
          <span class="ios-row__value">{{ stats ? `${formatSize(stats.images.bytes)} · ${formatCount(stats.images.count, 'file')}` : '—' }}</span>
        </div>
        <div class="ios-row">
          <span class="ios-icon"><font-awesome-icon :icon="['fas', 'ban']" /></span>
          <span class="ios-row__label">Orphans</span>
          <span class="ios-row__value">{{ stats ? `${formatSize(stats.orphans.bytes)} · ${formatCount(stats.orphans.count, 'file')}` : '—' }}</span>
        </div>
        <button class="ios-row ios-row--link" @click="loadStats">
          <span class="ios-icon"><font-awesome-icon :icon="['fas', 'rotate-right']" /></span>
          <span class="ios-row__label">Refresh</span>
        </button>
      </div>
      <p class="ios-footer">Orphans are image files that no spot or account uses anymore.</p>
    </section>

    <section class="ios-section">
      <h3 class="ios-header">Optimize</h3>
      <div v-if="stats" class="ios-group">
        <div class="ios-row ios-row--inset">
          <span class="ios-row__label">Last optimization</span>
          <span class="ios-row__value">{{ stats.last ? formatDate(stats.last.at) : 'Never' }}</span>
        </div>
        <template v-if="stats.last">
          <div class="ios-row ios-row--inset">
            <span class="ios-row__label">Space gained</span>
            <span class="ios-row__value is-green">{{ formatSize(stats.last.savedBytes) }}</span>
          </div>
          <div class="ios-row ios-row--inset">
            <span class="ios-row__label">Total gained</span>
            <span class="ios-row__value is-green">{{ formatSize(stats.last.totalSavedBytes) }}</span>
          </div>
        </template>
      </div>
      <div class="ios-group">
        <div v-if="job" class="admin-images__job" :data-state="job.state">
          <p class="admin-images__job-title">
            <b>{{ jobTitle }}</b>
            <span>{{ progress.toFixed(0) }}%</span>
          </p>
          <div class="admin-images__gauge" role="progressbar" :aria-valuenow="Math.round(progress)" aria-valuemin="0" aria-valuemax="100">
            <span class="is-images" :style="{ width: `${progress}%` }" />
          </div>
          <p v-if="job.error" class="admin-images__error">{{ job.error }}</p>
        </div>
        <template v-if="job">
          <div class="ios-row ios-row--inset">
            <span class="ios-row__label">Processed</span>
            <span class="ios-row__value">{{ job.processed.toLocaleString('en-GB') }} / {{ job.total.toLocaleString('en-GB') }}</span>
          </div>
          <div class="ios-row ios-row--inset">
            <span class="ios-row__label">Failed</span>
            <span class="ios-row__value" :class="{ 'is-red': job.failed }">{{ job.failed.toLocaleString('en-GB') }}</span>
          </div>
          <div class="ios-row ios-row--inset">
            <span class="ios-row__label">{{ job.dryRun ? 'Would save' : 'Saved' }}</span>
            <span class="ios-row__value" :class="{ 'is-green': job.savedBytes }">{{ formatSize(job.savedBytes) }}</span>
          </div>
        </template>
        <button v-if="running" class="ios-row ios-row--danger" @click="stop">Stop</button>
        <template v-else>
          <button class="ios-row" :disabled="starting" @click="start(true)">
            <span class="ios-icon"><font-awesome-icon :icon="['fas', 'eye']" /></span>
            <span class="ios-row__label">Simulate</span>
          </button>
          <button class="ios-row" :disabled="starting" @click="confirmingRun = true">
            <span class="ios-icon"><font-awesome-icon :icon="['fas', 'play']" /></span>
            <span class="ios-row__label">Optimize images</span>
          </button>
        </template>
      </div>
      <p class="ios-footer">Simulate first: it measures the space to gain without changing any file.</p>
    </section>

    <section class="ios-section">
      <h3 class="ios-header">Clean up</h3>
      <div class="ios-group">
        <button class="ios-row ios-row--danger" :disabled="!stats?.orphans.count || running" @click="confirming = true">Delete orphans</button>
      </div>
      <p class="ios-footer">{{ running ? 'Available once the current job ends.' : "Deleted files can't be recovered." }}</p>
    </section>
  </div>

  <div v-if="confirmingRun" class="ui-dialog-backdrop" @click.self="confirmingRun = false">
    <div class="ui-dialog" role="alertdialog" aria-labelledby="optimize-title">
      <h3 id="optimize-title">Optimize all images?</h3>
      <p>Each original is deleted once its lighter version is saved and linked. Originals can't be recovered: download the images from Backups first to keep a copy.</p>
      <div class="ui-dialog__actions">
        <button class="ui-dialog__btn" @click="confirmingRun = false">Cancel</button>
        <button class="ui-dialog__btn is-primary" @click="start(false)">Optimize</button>
      </div>
    </div>
  </div>

  <div v-if="confirming" class="ui-dialog-backdrop" @click.self="!deleting && (confirming = false)">
    <div class="ui-dialog" role="alertdialog" aria-labelledby="orphans-title">
      <h3 id="orphans-title">Delete {{ formatCount(stats.orphans.count, 'orphan') }}?</h3>
      <p>This frees {{ formatSize(stats.orphans.bytes) }} on the server. Deleted files can't be recovered.</p>
      <div class="ui-dialog__actions">
        <button class="ui-dialog__btn" :disabled="deleting" @click="confirming = false">Cancel</button>
        <button class="ui-dialog__btn is-danger" :disabled="deleting" @click="deleteOrphans">{{ deleting ? 'Deleting…' : 'Delete' }}</button>
      </div>
    </div>
  </div>
</template>

<style lang="scss">
@use '@/assets/styles/base.scss' as *;
.admin-images {
  .ios-row:disabled { opacity: 0.4; }
  .is-green { color: $green; }
  .is-red { color: $red; }
}
.admin-images__disk, .admin-images__job { display: grid; gap: 10px; padding: 14px 16px; }
.admin-images__free, .admin-images__job-title { display: flex; justify-content: space-between; margin: 0; color: $label-2; font-size: 15px; b { color: $label; font-size: 17px; font-weight: 600; } }
.admin-images__free { justify-content: flex-start; gap: 6px; align-items: baseline; }
.admin-images__job-title span { font-variant-numeric: tabular-nums; }
.admin-images__gauge {
  display: flex; height: 8px; border-radius: 4px; overflow: hidden; background: $fill;
  span { transition: width 0.3s ease; }
}
.admin-images .is-images { background: var(--tint); }
.admin-images .is-other { background: $label-3; }
.admin-images__legend {
  display: flex; gap: 16px; margin: 0; padding: 0; list-style: none; color: $label-2; font-size: 13px;
  li { display: flex; align-items: center; gap: 6px; }
  i { width: 8px; height: 8px; border-radius: 50%; background: $fill; }
}
.admin-images__job[data-state='error'] .is-images, .admin-images__job[data-state='stopped'] .is-images { background: $label-3; }
.admin-images__error { margin: 0; color: $red; font-size: 13px; }
</style>
