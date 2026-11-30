<script setup>
import { ref, computed, watch, onBeforeUnmount } from 'vue'

const props = defineProps({ tripId: { type: [Number, String], required: true }, currentUserId: [Number, String] })
const photos = ref([])
const role = ref('')
const loading = ref(false)
const busy = ref(false)
const error = ref('')
const modalError = ref('')
const search = ref('')
const page = ref(1)
const pageSize = 16
const modal = ref('')
const target = ref(null)
const selected = ref([])
const name = ref('')
const previewUrl = ref('')
const thumbnails = ref({})
const thumbnailErrors = ref({})
let thumbnailRun = 0
let thumbnailController
function clearThumbnails() {
  thumbnailRun++
  thumbnailController?.abort()
  Object.values(thumbnails.value).forEach(url => URL.revokeObjectURL(url))
  thumbnails.value = {}
  thumbnailErrors.value = {}
}

const base = computed(() => `/api/trips/${props.tripId}/files`)

//pobranie identyfikatora zalogowanego użytkownika
const userId = computed(() => {
  if (props.currentUserId != null) return String(props.currentUserId)
  try {
    const user = JSON.parse(sessionStorage.getItem('user') || '{}')
    if (user.id != null) return String(user.id)
    const part = sessionStorage.getItem('token')?.split('.')[1]
    if (part) {
      const payload = JSON.parse(atob(part.replace(/-/g, '+').replace(/_/g, '/')))
      return String(payload.id ?? payload.userId ?? payload.user_id ?? payload.sub ?? '')
    }
  } catch {}
  return ''
})
const canEdit = file => role.value === 'ORGANIZER' || String(file.uploaded_by_user_id) === userId.value
const filtered = computed(() => {
  const query = search.value.trim().toLowerCase()
  return photos.value.filter(file =>
    [file.file_name, file.uploaded_by_name, file.uploaded_by_email]
      .some(value => String(value || '').toLowerCase().includes(query))
  )
})
const pages = computed(() => Math.max(1, Math.ceil(filtered.value.length / pageSize)))
const visible = computed(() => filtered.value.slice((page.value - 1) * pageSize, page.value * pageSize))
watch(visible, async files => {
  clearThumbnails()
  const run = thumbnailRun
  const controller = new AbortController()
  thumbnailController = controller
  const root = base.value
  await Promise.all(files.map(async file => {
    try {
      const blob = await request(`${root}/${file.id}/download?inline=true`, { signal: controller.signal }, true)
      if (run !== thumbnailRun) return
      thumbnails.value[file.id] = URL.createObjectURL(blob)
    } catch {
      if (run === thumbnailRun) thumbnailErrors.value[file.id] = true
    }
  }))
}, { immediate: true })
watch(search, () => { page.value = 1 })
watch(pages, value => { page.value = Math.min(page.value, value) })

//komunikacja z backendem
async function request(url, options = {}, binary = false) {
  const response = await fetch(url, {
    ...options,
    headers: { Authorization: `Bearer ${sessionStorage.getItem('token') || ''}`, ...options.headers }
  })
  if (!response.ok) {
    const data = await response.json().catch(() => ({}))
    throw new Error(data.error || `Błąd żądania (${response.status}).`)
  }
  return binary ? response.blob() : response.json()
}
async function load() {
  loading.value = true
  error.value = ''
  try {
    const data = await request(`${base.value}?category=PHOTO`)
    photos.value = data.photos || data.files || []
    role.value = data.my_role
  } catch (err) { error.value = err.message }
  finally { loading.value = false }
}
watch(() => props.tripId, () => { close(); page.value = 1; photos.value = []; load() }, { immediate: true })

//formatowanie informacji o zdjęciu
function size(bytes) {
  const n = Number(bytes) || 0
  return n >= 1048576 ? `${(n / 1048576).toFixed(2).replace('.', ',')} MB` : `${Math.ceil(n / 1024)} KB`
}
function date(value) {
  return value ? new Date(value).toLocaleDateString('pl-PL') : '—'
}
function close() {
  if (previewUrl.value) URL.revokeObjectURL(previewUrl.value)
  previewUrl.value = ''
  modal.value = ''
  modalError.value = ''
  target.value = null
}
onBeforeUnmount(() => { clearThumbnails(); close() })
function openUpload() { close(); selected.value = []; modal.value = 'upload' }
function openEdit(file) { close(); target.value = file; name.value = file.file_name; modal.value = 'edit' }
function openDelete(file) { close(); target.value = file; modal.value = 'delete' }
function choose(event) {
  modalError.value = ''
  const files = Array.from(event.target.files || [])
  if (files.some(file => !/\.(jpe?g|png)$/i.test(file.name) || file.size <= 0 || file.size > 10 * 1024 * 1024)) {
    modalError.value = 'Wybierz pliki JPG lub PNG o rozmiarze od 1 B do 10 MB.'
    selected.value = []
    event.target.value = ''
    return
  }
  selected.value = files
}

//dodawanie, edycja i usuwanie zdjęć
async function save() {
  if (busy.value) return
  modalError.value = ''
  busy.value = true
  try {
    if (modal.value === 'upload') {
      if (!selected.value.length) throw new Error('Wybierz co najmniej jedno zdjęcie.')
      const body = new FormData()
      body.append('category', 'PHOTO')
      selected.value.forEach(file => body.append('files', file))
      await request(base.value, { method: 'POST', body })
    } else if (modal.value === 'edit') {
      if (!name.value.trim()) throw new Error('Podaj nazwę zdjęcia.')
      const body = { file_name: name.value.trim() }
      await request(`${base.value}/${target.value.id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
    } else if (modal.value === 'delete') {
      await request(`${base.value}/${target.value.id}`, { method: 'DELETE' })
    }
    close()
    await load()
  } catch (err) { modalError.value = err.message }
  finally { busy.value = false }
}

//pobieranie pliku z autoryzacją i podgląd zdjęcia
async function download(file, preview = false) {
  if (busy.value) return
  busy.value = true
  error.value = ''
  try {
    const blob = await request(`${base.value}/${file.id}/download${preview ? '?inline=true' : ''}`, {}, true)
    const url = URL.createObjectURL(blob)
    if (preview) { close(); target.value = file; previewUrl.value = url; modal.value = 'preview' }
    else {
      const link = document.createElement('a')
      link.href = url
      link.download = file.file_name
      document.body.appendChild(link)
      link.click()
      link.remove()
      setTimeout(() => URL.revokeObjectURL(url), 1000)
    }
  } catch (err) { error.value = err.message }
  finally { busy.value = false }
}
</script>

<template>
  <div class="td-documents tg-gallery">
    <div class="td-header">
      <div class="trip-section-heading td-heading">
        <div>
          <p class="trip-kicker">WSPÓLNE WSPOMNIENIA</p>
          <h2>Galeria</h2>
          <p>Zachowaj i udostępniaj wspomnienia ze wspólnej podróży.</p>
        </div>
      </div>
      <div class="td-toolbar">
        <input v-model="search" type="search" placeholder="Szukaj zdjęcia lub autora..." aria-label="Szukaj zdjęcia lub autora" />
      </div>
    </div>
    <p v-if="error" class="td-error" role="alert">{{ error }} <button class="td-link" @click="load">Odśwież</button></p>
    <div v-if="loading" class="td-empty">Ładowanie zdjęć...</div>
    <div v-else-if="!visible.length" class="td-empty"><strong>{{ search ? 'Nie znaleziono zdjęć' : 'Nie dodano jeszcze zdjęć' }}</strong><p>{{ search ? 'Zmień nazwę zdjęcia lub autora.' : 'Dodaj pierwsze zdjęcia ze wspólnej podróży.' }}</p></div>
    <div v-else class="tg-grid">
      <article v-for="file in visible" :key="file.id" class="tg-card">
        <button type="button" class="tg-image-button" :disabled="busy" @click="download(file, true)" :aria-label="`Podgląd: ${file.file_name}`">
          <img v-if="thumbnails[file.id]" :src="thumbnails[file.id]" :alt="file.file_name" />
          <span v-else class="tg-placeholder">{{ thumbnailErrors[file.id] ? 'Nie udało się wczytać zdjęcia' : 'Ładowanie zdjęcia…' }}</span>
        </button>
        <div class="td-info"><h4>{{ file.file_name }}</h4><p>{{ size(file.size_bytes) }} · Dodano: {{ date(file.uploaded_at) }}</p><p>Autor: {{ file.uploaded_by_name || file.uploaded_by_email || 'Nieznany' }}</p></div>
        <div class="td-actions"><button :disabled="busy" @click="download(file, true)" type="button" title="Podgląd" aria-label="Podgląd"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/></svg></button><button :disabled="busy" @click="download(file)" type="button" title="Pobierz" aria-label="Pobierz"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4"/></svg></button><button v-if="canEdit(file)" :disabled="busy" @click="openEdit(file)" type="button" title="Edytuj" aria-label="Edytuj"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m15 5 4 4M4 20l4-1 12-12a2.8 2.8 0 0 0-4-4L4 15l-1 5Z"/></svg></button><button v-if="canEdit(file)" class="td-danger-link" :disabled="busy" @click="openDelete(file)" type="button" title="Usuń" aria-label="Usuń"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7m4-7v7"/></svg></button></div>
      </article>
    </div>
    <div class="td-bottom">
      <span v-if="!loading" class="td-count">Liczba zdjęć: {{ photos.length }}</span>
      <nav v-if="!loading && filtered.length" class="td-pagination" aria-label="Strony galerii">
        <button type="button" aria-label="Poprzednia strona" :disabled="page === 1" @click="page--">‹</button>
        <span>Strona {{ page }} z {{ pages }}</span>
        <button type="button" aria-label="Następna strona" :disabled="page === pages" @click="page++">›</button>
      </nav>
      <button class="td-primary" :disabled="busy" @click="openUpload">+ Dodaj zdjęcia</button>
    </div>
    <Teleport to="body">
      <div v-if="modal" class="td-overlay" @click.self="!busy && close()" @keydown.esc="!busy && close()">
        <section class="td-dialog tg-dialog" :class="{ 'td-preview': modal === 'preview' }" role="dialog" aria-modal="true" aria-labelledby="td-dialog-title">
          <button class="td-close" aria-label="Zamknij" :disabled="busy" @click="close">×</button>
          <h2 id="td-dialog-title">{{ { upload: 'Dodaj zdjęcia', edit: 'Edytuj zdjęcie', delete: 'Usuń zdjęcie', preview: target?.file_name }[modal] }}</h2>
          <template v-if="modal === 'preview'"><img class="tg-preview-image" :src="previewUrl" :alt="target?.file_name" /><p v-if="error" class="td-error" role="alert">{{ error }}</p><div class="td-dialog-actions"><button class="td-primary" :disabled="busy" @click="download(target)">Pobierz zdjęcie</button></div></template>
          <form v-else @submit.prevent="save">
            <template v-if="modal === 'upload'"><p>Dozwolone formaty: JPG, JPEG i PNG. Maksymalnie 10 MB na plik.</p><label class="td-picker"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M12 16V3 M7 8l5-5 5 5 M4 16v5h16v-5"/></svg><strong>Wybierz zdjęcia</strong><input type="file" accept=".jpg,.jpeg,.png,image/jpeg,image/png" multiple @change="choose" /></label><div v-for="(file, index) in selected" :key="index" class="td-selected">{{ file.name }} <small>{{ size(file.size) }}</small></div></template>
            <template v-if="modal === 'edit'"><label class="td-field">Nazwa zdjęcia<input v-model="name" required maxlength="255" /></label></template>
            <template v-if="modal === 'delete'"><p>Czy na pewno chcesz usunąć to zdjęcie?</p><div class="td-delete-summary"><strong>{{ target.file_name }}</strong><span>{{ size(target.size_bytes) }}</span></div><p>Zdjęcie zostanie usunięte dla wszystkich uczestników. Tej operacji nie można cofnąć.</p></template>
            <p v-if="modalError" class="td-error" role="alert">{{ modalError }}</p>
            <div class="td-dialog-actions"><button type="button" :disabled="busy" @click="close">Anuluj</button><button type="submit" :disabled="busy" :class="modal === 'delete' ? 'td-danger' : 'td-primary'">{{ busy ? 'Zapisywanie...' : modal === 'delete' ? 'Usuń zdjęcie' : modal === 'upload' ? 'Dodaj zdjęcia' : 'Zapisz zmiany' }}</button></div>
          </form>
        </section>
      </div>
    </Teleport>
  </div>
</template>

