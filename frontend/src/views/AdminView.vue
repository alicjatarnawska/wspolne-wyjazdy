<script setup>
import { ref, onMounted } from 'vue'
import Sidebar from '../components/Sidebar.vue'

const stats = ref(null)
const loading = ref(false)
const error = ref('')
const number = value => Number(value).toLocaleString('pl-PL')
const bytes = value => {
  const n = Number(value)
  return n >= 1048576 ? `${(n / 1048576).toLocaleString('pl-PL', { maximumFractionDigits: 2 })} MB` : `${(n / 1024).toLocaleString('pl-PL', { maximumFractionDigits: 2 })} KB`
}
const updatedAt = ref('')
const money = value => Number(value).toLocaleString('pl-PL', { style: 'currency', currency: 'PLN' })
const groups = [
  { title: 'Użytkownicy i wyjazdy', cards: [
    { key: 'users_count', label: 'Zarejestrowani użytkownicy', format: number, icon: 'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2 M22 21v-2a4 4 0 0 0-3-3.9 M16 3.1a4 4 0 0 1 0 7.8 M9 3a4 4 0 1 0 0 8 4 4 0 0 0 0-8' },
    { key: 'trips_count', label: 'Utworzone wyjazdy', format: number, icon: 'M3 7h18v14H3z M8 7V3h8v4 M3 12h18' }
  ] },
  { title: 'Finanse', cards: [
    { key: 'expenses_count', label: 'Zarejestrowane wydatki', format: number, icon: 'M20 8V5H4a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h16V8H4 M20 12h-6v5h6 M16 14.5h.01' },
    { key: 'expenses_total_amount', label: 'Łączna kwota wydatków', format: money, icon: 'M3 7a7 4 0 1 0 14 0 7 4 0 1 0-14 0 M3 7v5c0 3 8 5 14 0V7 M3 12v5c0 3 8 5 14 0v-5 M20 10c3 2 3 6 0 8' }
  ] },
  { title: 'Przestrzeń dyskowa', cards: [
    { key: 'files_count', label: 'Przesłane pliki', format: number, icon: 'M6 2h9l5 5v15H6z M14 2v6h6 M9 13h8 M9 17h8 M3 5v14' },
    { key: 'files_total_size_bytes', label: 'Łączny rozmiar plików', format: bytes, icon: 'M5 4h14l3 10v6H2v-6z M2 14h20 M6 17h.01 M10 17h.01' }
  ] }
]
//komunikacja z backendem
async function request(path, options = {}) {
  const response = await fetch(path, { ...options, headers: { Authorization: `Bearer ${sessionStorage.getItem('token') || ''}`, ...(options.body ? { 'Content-Type': 'application/json' } : {}) } })
  const data = await response.json().catch(() => ({}))
  if (!response.ok) throw new Error(data.error || `Błąd żądania (${response.status}).`)
  return data
}
async function loadStats() {
  loading.value = true; error.value = ''
  try {
    stats.value = await request('/api/admin/stats')
    updatedAt.value = new Date().toLocaleString('pl-PL', { dateStyle: 'short', timeStyle: 'short' })
  }
  catch (err) { error.value = err.message }
  finally { loading.value = false }
}
onMounted(loadStats)
</script>

<template>
  <div class="trip-details-page">
    <Sidebar />
    <main class="trip-details-main admin-dashboard">
      <section class="ad-banner">
        <div>
          <p class="ad-kicker">TRAVELTOGETHER</p>
          <h2>Statystyki systemu</h2>
          <p>Najważniejsze informacje o wykorzystaniu platformy dla administratora.</p>
        </div>
        <svg viewBox="0 0 100 80" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="M10 10v60h80 M24 58V42h12v16 M48 58V30h12v28 M72 58V16h12v42 M23 29l24-12 15 3L85 4" />
        </svg>
      </section>
      <p v-if="error" class="ad-error" role="alert">{{ error }}</p>
      <p v-if="loading && !stats" role="status">Ładowanie statystyk...</p>
      <div v-if="stats" class="ad-groups" :aria-busy="loading">
        <section v-for="group in groups" :key="group.title" class="ad-group">
          <h3>{{ group.title }}</h3>
          <div class="ad-grid">
            <article v-for="card in group.cards" :key="card.key" class="ad-card">
              <div class="ad-card-top">
                <span>{{ card.label }}</span>
                <div class="ad-icon">
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path :d="card.icon" /></svg>
                </div>
              </div>
              <strong>{{ card.format(stats[card.key]) }}</strong>
            </article>
          </div>
        </section>
      </div>
      <footer class="ad-footer">
        <span v-if="updatedAt">Ostatnia aktualizacja: {{ updatedAt }}</span>
        <button type="button" :disabled="loading" @click="loadStats">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 7v5h-5 M4 17v-5h5 M6 8a7 7 0 0 1 12-2l2 6 M4 12l2 6a7 7 0 0 0 12-2" /></svg>
          {{ loading ? 'Odświeżanie...' : 'Odśwież dane' }}
        </button>
      </footer>
    </main>
  </div>
</template>
