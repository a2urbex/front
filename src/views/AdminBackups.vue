<script setup>
import Title from '@/components/Title.vue'
import { ref, nextTick, onMounted } from 'vue'
import { toast } from 'vue3-toastify'
import { request, downloadFile } from '@/services/api'

const TOAST = { position: toast.POSITION.TOP_CENTER, theme: 'dark' }

const backups = ref([])
const loaded = ref(false)
// Téléchargement en attente de mot de passe : { route, filename, label }
const pending = ref(null)
const password = ref('')
const busy = ref(false)
const input = ref(null)

const load = async () => {
  backups.value = (await request('GET', '/admin/backups').catch(() => [])) || []
  loaded.value = true
}
onMounted(load)

const pad = (n) => String(n).padStart(2, '0')
const stamp = () => {
  const d = new Date()
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}`
}

const formatSize = (b) => {
  if (b >= 1024 ** 3) return `${(b / 1024 ** 3).toFixed(1)} GB`
  if (b >= 1024 ** 2) return `${(b / 1024 ** 2).toFixed(1)} MB`
  return `${Math.max(1, Math.round(b / 1024))} KB`
}
const formatDate = (iso) => new Date(iso).toLocaleString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })

const ask = async (route, filename, label) => {
  pending.value = { route, filename, label }
  password.value = ''
  await nextTick()
  input.value?.focus()
}
const askDatabase = () => ask('/admin/backups/database', `a2urbex-${stamp()}.sql.gz`, 'the database')
const askImages = () => ask('/admin/backups/images', `a2urbex-img-${stamp()}.tar.gz`, 'all images')
const askStored = (b) => ask(`/admin/backups/file/${encodeURIComponent(b.name)}`, b.name, formatDate(b.date))

const close = () => {
  if (busy.value) return
  pending.value = null
  password.value = ''
}

const confirm = async () => {
  if (!password.value || busy.value) return
  busy.value = true
  try {
    await downloadFile(pending.value.route, { password: password.value }, pending.value.filename)
    busy.value = false
    close()
  } catch (e) {
    busy.value = false
    if (e.status === 403) {
      toast.error('Wrong password', { ...TOAST, autoClose: 2500 })
      password.value = ''
      input.value?.focus()
    } else if (e.status === 429) {
      toast.error('Download limit reached (3 per hour). Try again later.', { ...TOAST, autoClose: 5000 })
      close()
    } else if (e.status === 401) {
      close()
    } else {
      toast.error(e.status === 404 ? 'Not found on the server' : 'Download failed. Check the server logs.', { ...TOAST, autoClose: 4000 })
    }
  }
}
</script>

<template>
  <Title title="Backups" />
  <div class="ios-page ios-page--cols">
    <section class="ios-section">
      <h3 class="ios-header">Download now</h3>
      <div class="ios-group">
        <button class="ios-row" @click="askDatabase">
          <span class="ios-icon"><font-awesome-icon :icon="['fas', 'database']" /></span>
          <span class="ios-row__label">Database</span>
          <span class="ios-row__value">.sql.gz</span>
          <font-awesome-icon class="backups__dl" :icon="['fas', 'download']" />
        </button>
        <button class="ios-row" @click="askImages">
          <span class="ios-icon"><font-awesome-icon :icon="['fas', 'image']" /></span>
          <span class="ios-row__label">Images</span>
          <span class="ios-row__value">.tar.gz</span>
          <font-awesome-icon class="backups__dl" :icon="['fas', 'download']" />
        </button>
      </div>
      <p class="ios-footer">Each download asks for your password. 3 downloads per hour.</p>
    </section>

    <section class="ios-section">
      <h3 class="ios-header">Nightly</h3>
      <div class="ios-group" v-if="backups.length">
        <button v-for="b in backups" :key="b.name" class="ios-row ios-row--inset" @click="askStored(b)">
          <span class="ios-row__label">{{ b.images ? 'Images' : 'Database' }} · {{ formatDate(b.date) }}</span>
          <span class="ios-row__value">{{ formatSize(b.size) }}</span>
          <font-awesome-icon class="backups__dl" :icon="['fas', 'download']" />
        </button>
      </div>
      <p class="ios-footer" v-else-if="loaded">No nightly backup yet. The first one runs tonight.</p>
    </section>
  </div>

  <Transition name="sheet">
  <div v-if="pending" class="ui-dialog-backdrop" @click.self="close">
    <form class="ui-dialog backups__dialog" role="dialog" aria-labelledby="backup-title" @submit.prevent="confirm">
      <h3 id="backup-title">Download {{ pending.label }}</h3>
      <p>Enter your password to continue.</p>
      <input ref="input" v-model="password" type="password" autocomplete="current-password" placeholder="Password" aria-label="Password" />
      <div class="ui-dialog__actions">
        <button type="button" class="ui-dialog__btn" :disabled="busy" @click="close">Cancel</button>
        <button type="submit" class="ui-dialog__btn is-primary" :disabled="busy || !password">{{ busy ? 'Downloading…' : 'Download' }}</button>
      </div>
    </form>
  </div>
  </Transition>
</template>

<style lang="scss">
@use '@/assets/styles/base.scss' as *;
.backups__dl { flex: none; margin-left: 10px; color: $link; font-size: 15px; }
.backups__dialog input {
  height: 44px !important; margin: 0 0 8px !important; padding: 0 12px !important; border: 0 !important; border-radius: 10px !important;
  background: $fill !important; color: $label !important; font: 400 17px $font-body !important; box-shadow: none !important; outline: none;
  &:focus-visible { box-shadow: 0 0 0 1px color-mix(in srgb, var(--tint) 45%, transparent) !important; }
}
</style>
