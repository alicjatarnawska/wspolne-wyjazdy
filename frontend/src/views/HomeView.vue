<script setup>
import { ref, computed, onMounted } from 'vue'
import Sidebar from '../components/Sidebar.vue'

//domyślna treść strony głównej
const defaults = {
  heroTitle: 'Podróże łatwiej planuje się razem.',
  heroText: 'Od pierwszego pomysłu po wspólny wyjazd - wszystkie ustalenia i plany w jednej aplikacji.',
  steps: [
    { number: '01', title: 'Utwórz wyjazd', text: 'Wybierz kierunek, termin i nadaj podróży nazwę.' },
    { number: '02', title: 'Zaproś znajomych', text: 'Dodaj osoby, z którymi chcesz podróżować.' },
    { number: '03', title: 'Działajcie razem', text: 'Wspólnie ustalajcie szczegóły w jednym miejscu.' }
  ],
  features: [
    { icon: 'calendar', title: 'Harmonogram', text: 'Rozpisz każdy dzień podróży.', tag: 'PLAN PODRÓŻY' },
    { icon: 'check', title: 'Zadania', text: 'Przypisuj zadania konkretnym osobom i oznaczaj je jako wykonane.', tag: 'ORGANIZACJA' },
    { icon: 'users', title: 'Uczestnicy', text: 'Dodawaj znajomych do wyjazdu.', tag: 'WSPÓŁPRACA' },
    { icon: 'wallet', title: 'Wydatki', text: 'Zapisuj koszty, żeby wspólny budżet był przejrzysty.', tag: 'FINANSE' },
    { icon: 'file', title: 'Dokumenty', text: 'Przechowuj bilety, potwierdzenia rezerwacji i ważne pliki wyjazdu.', tag: 'PLIKI' },
    { icon: 'image', title: 'Galeria wyjazdu', text: 'Dodawaj zdjęcia z podróży i zachowuj wspólne wspomnienia.', tag: 'WSPOMNIENIA' }
  ],
  tipLabel: 'WARTO PAMIĘTAĆ',
  tipText: 'Dobra organizacja to nie tylko planowanie, ale też elastyczność. Zostawcie trochę miejsca na spontaniczność.'
}
const icons = {
  calendar: 'M8 2v4m8-4v4M3 10h18M5 4h14a2 2 0 0 1 2 2v13a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2Z',
  check: 'M9 11l3 3L22 4M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11',
  users: 'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2m14-14a4 4 0 0 1 0 8m6 6v-2a4 4 0 0 0-3-3.87M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8Z',
  wallet: 'M20 7V5a2 2 0 0 0-2-2H5a3 3 0 0 0-3 3v12a3 3 0 0 0 3 3h15a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2H5a3 3 0 0 1-3-3m20 8h-6a2 2 0 0 0 0 4h6',
  file: 'M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8zM14 2v6h6M8 13h8M8 17h8',
  image: 'M3 3h18v18H3zM8.5 10a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3ZM3 17l5-5 4 4 3-3 6 6'
}
const clone = value => JSON.parse(JSON.stringify(value))
const content = ref(clone(defaults))
const draft = ref(null)
const editing = ref(false)
const loading = ref(true)
const loaded = ref(false)
const saving = ref(false)
const error = ref('')
const success = ref('')
const shown = computed(() => editing.value ? draft.value : content.value)

//sprawdzenie uprawnień administratora
const isAdmin = (() => {
  try {
    return !!sessionStorage.getItem('token') && JSON.parse(sessionStorage.getItem('user') || 'null')?.is_admin === true
  } catch {
    return false
  }
})()

//komunikacja z backendem
async function request(path, options = {}) {
  const response = await fetch(path, {
    ...options,
    headers: {
      Authorization: `Bearer ${sessionStorage.getItem('token') || ''}`,
      ...(options.body ? { 'Content-Type': 'application/json' } : {})
    }
  })
  const data = await response.json().catch(() => null)
  if (!response.ok || !data) throw new Error(data?.error || `Błąd żądania (${response.status}).`)
  return data
}

//pobranie zapisanej treści i uzupełnienie brakujących pól
async function loadContent() {
  loading.value = true
  loaded.value = false
  error.value = ''
  try {
    const data = await request('/api/admin/content/home')
    content.value = { ...clone(defaults), ...(data.content || {}) }
    loaded.value = true
  } catch (err) {
    error.value = err.message
  } finally {
    loading.value = false
  }
}

//rozpoczęcie i anulowanie edycji
function startEditing() {
  if (!isAdmin || !loaded.value) return
  draft.value = clone(content.value)
  error.value = ''
  success.value = ''
  editing.value = true
}
function cancelEditing() {
  if (saving.value) return
  editing.value = false
  draft.value = null
  error.value = ''
}

//zapis całej treści strony głównej
async function saveContent() {
  if (!isAdmin || !editing.value || saving.value) return
  saving.value = true
  error.value = ''
  try {
    const data = await request('/api/admin/content/home', {
      method: 'PUT',
      body: JSON.stringify({ content: draft.value })
    })
    content.value = { ...clone(defaults), ...data.content }
    editing.value = false
    draft.value = null
    success.value = 'Treść strony głównej została zapisana.'
  } catch (err) {
    error.value = err.message
  } finally {
    saving.value = false
  }
}
onMounted(loadContent)
</script>

<template>
  <div class="home-page">
    <Sidebar />
    <main class="home-main">
      <form class="home-content" :class="{ 'home-editing': editing }" @submit.prevent="saveContent">
        <div v-if="error" class="home-edit-error" role="alert">
          {{ error }}
          <button v-if="!loaded && !loading" type="button" class="home-edit-button" @click="loadContent">Spróbuj ponownie</button>
        </div>
        <p v-if="success" class="home-edit-success" role="status">{{ success }}</p>
        <header class="home-hero">
          <div class="home-hero-text">
            <template v-if="editing">
              <textarea v-model="draft.heroTitle" class="home-edit-field home-edit-title" rows="2" maxlength="200" required :disabled="saving" aria-label="Nagłówek główny" />
              <textarea v-model="draft.heroText" class="home-edit-field" rows="3" maxlength="1000" required :disabled="saving" aria-label="Opis główny" />
            </template>
            <template v-else>
              <h1>{{ shown.heroTitle }}</h1>
              <p>{{ shown.heroText }}</p>
            </template>
          </div>
          <div v-if="isAdmin" class="home-edit-toolbar home-edit-top">
            <span v-if="editing" class="home-edit-hint">Tryb edycji strony głównej</span>
            <button v-if="!editing" type="button" class="home-edit-button" :disabled="loading || !loaded" @click="startEditing">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m15 5 4 4M4 20l4-1L20 7l-4-4L4 15z" /></svg>
              Edytuj stronę
            </button>
            <template v-else>
              <button type="button" class="home-edit-button" :disabled="saving" @click="cancelEditing">Anuluj</button>
              <button type="submit" class="home-edit-button home-edit-primary" :disabled="saving">{{ saving ? 'Zapisywanie...' : 'Zapisz zmiany' }}</button>
            </template>
          </div>
        </header>
        <section class="how-section" aria-labelledby="how-title">
          <div class="section-heading"><div><span class="eyebrow">PIERWSZE KROKI</span><h2 id="how-title">Od pomysłu do wyjazdu</h2></div></div>
          <div class="step-line">
            <div v-for="(step, index) in shown.steps" :key="index" class="step-item">
              <div class="step-top">
                <span class="step-number">{{ step.number }}</span>
                <span v-if="index < shown.steps.length - 1" class="step-connector" aria-hidden="true"></span>
              </div>
              <template v-if="editing">
                <input v-model="step.title" class="home-edit-field home-edit-subtitle" maxlength="100" required :disabled="saving" :aria-label="`Tytuł kroku ${index + 1}`" />
                <textarea v-model="step.text" class="home-edit-field" rows="3" maxlength="300" required :disabled="saving" :aria-label="`Opis kroku ${index + 1}`" />
              </template>
              <template v-else><h3>{{ step.title }}</h3><p>{{ step.text }}</p></template>
            </div>
          </div>
        </section>
        <section class="features-section" aria-labelledby="features-title">
          <div class="section-heading"><div><span class="eyebrow">NARZĘDZIA</span><h2 id="features-title">Co znajdziesz w TravelTogether?</h2></div></div>
          <div class="feature-layout">
            <article v-for="(feature, index) in shown.features" :key="index" class="feature-item">
              <div class="feature-icon" aria-hidden="true">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path :d="icons[feature.icon] || icons.calendar" /></svg>
              </div>
              <div class="feature-copy">
                <template v-if="editing">
                  <input v-model="feature.tag" class="home-edit-field home-edit-tag" maxlength="50" required :disabled="saving" :aria-label="`Etykieta kafelka ${index + 1}`" />
                  <input v-model="feature.title" class="home-edit-field home-edit-subtitle" maxlength="100" required :disabled="saving" :aria-label="`Tytuł kafelka ${index + 1}`" />
                  <textarea v-model="feature.text" class="home-edit-field" rows="3" maxlength="500" required :disabled="saving" :aria-label="`Opis kafelka ${index + 1}`" />
                </template>
                <template v-else><span class="feature-tag">{{ feature.tag }}</span><h3>{{ feature.title }}</h3><p>{{ feature.text }}</p></template>
              </div>
            </article>
          </div>
        </section>
        <aside class="travel-tip" aria-label="Wskazówka przed podróżą">
          <template v-if="editing">
            <input v-model="draft.tipLabel" class="home-edit-field home-edit-tag" maxlength="100" required :disabled="saving" aria-label="Etykieta wskazówki" />
            <textarea v-model="draft.tipText" class="home-edit-field" rows="3" maxlength="1000" required :disabled="saving" aria-label="Treść wskazówki" />
          </template>
          <template v-else><div class="tip-label"><span class="tip-dot" aria-hidden="true"></span> {{ shown.tipLabel }}</div><p>{{ shown.tipText }}</p></template>
        </aside>
        <div v-if="editing" class="home-edit-toolbar home-edit-bottom">
          <button type="button" class="home-edit-button" :disabled="saving" @click="cancelEditing">Anuluj</button>
          <button type="submit" class="home-edit-button home-edit-primary" :disabled="saving">{{ saving ? 'Zapisywanie...' : 'Zapisz zmiany' }}</button>
        </div>
      </form>
    </main>
  </div>
</template>
