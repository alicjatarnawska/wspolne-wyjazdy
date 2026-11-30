<script setup>
import { ref, computed, watch } from 'vue'

//parametry przekazywane do komponentu wydatków
const props = defineProps({
  tripId: { type: [String, Number], required: true },
  currentUserId: { type: [String, Number], default: null }
})

//dane wydatków, salda uczestników i łączna kwota
const expenses = ref([])
const balances = ref([])
const total = ref(0)
const role = ref('')

//stany ładowania oraz komunikaty o błędach i powodzeniu operacji
const loading = ref(false)
const busy = ref(false)
const error = ref('')
const success = ref('')
const formError = ref('')

//stan formularza i rozwiniętych wydatków
const showForm = ref(false)
const editing = ref(null)
const deleting = ref(null)
const deleteError = ref('')
const expanded = ref([])

//dane formularza dodawania i edycji wydatku
const form = ref({ name: '', amount: '', payer: '', mode: 'equal', ids: [], amounts: {} })

//pobranie identyfikatora zalogowanego użytkownika z sesji lub tokenu
function storedUserId() {
  try {
    const user = JSON.parse(sessionStorage.getItem('user') || '{}')
    if (user.id) return user.id
    const part = sessionStorage.getItem('token')?.split('.')[1]
    if (!part) return ''
    const base = part.replace(/-/g, '+').replace(/_/g, '/')
    const payload = JSON.parse(atob(base.padEnd(Math.ceil(base.length / 4) * 4, '=')))
    return payload.id ?? payload.userId ?? payload.user_id ?? payload.sub ?? ''
  } catch { return '' }
}

//identyfikator użytkownika, jego saldo i lista uczestników
const me = computed(() => String(props.currentUserId ?? storedUserId()))
const mine = computed(() => balances.value.find(b => String(b.user_id) === me.value))
const members = computed(() => balances.value.map(b => ({ id: String(b.user_id), name: b.display_name || b.email })))

//formatowanie kwot i dat oraz sprawdzanie poprawności kwot
const money = value => new Intl.NumberFormat('pl-PL', { style: 'currency', currency: 'PLN' }).format(Number(value) || 0)
const cents = value => Math.round(Number(value) * 100)
const validAmount = value => /^\d+(\.\d{1,2})?$/.test(String(value)) && Number.isFinite(Number(value))
const date = value => value ? new Date(value).toLocaleDateString('pl-PL') : ''

//obliczenie sumy udziałów przy nierównym podziale kosztów
const customTotal = computed(() => form.value.ids.reduce((sum, id) => sum + (cents(form.value.amounts[id]) || 0), 0))

//aktualnie wybrany filtr rozliczeń
const debtFilter = ref('all')

//grupowanie nieopłaconych udziałów według osoby oddającej i otrzymującej pieniądze
const debts = computed(() => {
  const groups = new Map()
  for (const e of expenses.value) {
    if (e.paid_by_user_id == null) continue
    const to = String(e.paid_by_user_id)
    for (const share of e.shares || []) {
      const from = String(share.user_id)
      const amount = cents(share.share_amount)
      if (share.is_paid || from === to || amount <= 0) continue
      const key = `${from}:${to}`
      if (!groups.has(key)) groups.set(key, {
        key, from, to, amount: 0,
        fromName: share.display_name || share.email || `Uczestnik ${from}`,
        toName: e.paid_by_name || e.paid_by_email || `Uczestnik ${to}`,
        items: []
      })
      const group = groups.get(key)
      group.amount += amount
      group.items.push({ expense: e, share })
    }
  }
  return [...groups.values()].sort((a, b) => b.amount - a.amount)
})
//filtrowanie rozliczeń zalogowanego użytkownika
const visibleDebts = computed(() => debts.value.filter(d =>
  debtFilter.value === 'all' || (debtFilter.value === 'owed' ? d.from === me.value : d.to === me.value)
))

//ustawienia paginacji wydatków, rozliczeń i podsumowania
const pageSize = 5
const expensePage = ref(1)
const debtPage = ref(1)
const balancePage = ref(1)
const summaryOpen = ref(false)

const pageCount = list => Math.max(1, Math.ceil(list.length / pageSize))
const pageSlice = (list, page) => list.slice((page - 1) * pageSize, page * pageSize)

const expensePages = computed(() => pageCount(expenses.value))
const debtPages = computed(() => pageCount(visibleDebts.value))
const balancePages = computed(() => pageCount(balances.value))

const pagedExpenses = computed(() => pageSlice(expenses.value, expensePage.value))
const pagedDebts = computed(() => pageSlice(visibleDebts.value, debtPage.value))
const pagedBalances = computed(() => pageSlice(balances.value, balancePage.value))

//resetowanie i aktualizowanie numerów stron po zmianie danych
watch(debtFilter, () => { debtPage.value = 1 })
watch(expensePages, n => { expensePage.value = Math.min(expensePage.value, n) })
watch(debtPages, n => { debtPage.value = Math.min(debtPage.value, n) })
watch(balancePages, n => { balancePage.value = Math.min(balancePage.value, n) })

//liczba wydatków bez wskazanej osoby płacącej
const missingPayer = computed(() => expenses.value.filter(e => e.paid_by_user_id == null).length)

//pobranie pierwszej litery nazwy uczestnika
const initial = name => (name || '?').charAt(0).toUpperCase()

//sprawdzenie uprawnień do edycji wydatku i zmiany statusu spłaty
const canEdit = e => role.value === 'ORGANIZER' || String(e.paid_by_user_id) === me.value
const canSettle = (e, s) => canEdit(e) || String(s.user_id) === me.value

//wysyłanie żądań do backendu z tokenem autoryzacyjnym
async function request(suffix = '', options = {}) {
  const response = await fetch(`/api/trips/${props.tripId}/expenses${suffix}`, {
    ...options,
    headers: {
      Authorization: `Bearer ${sessionStorage.getItem('token')}`,
      ...(options.body ? { 'Content-Type': 'application/json' } : {})
    }
  })
  const data = await response.json().catch(() => ({}))
  if (!response.ok) throw new Error(data.error || `Błąd żądania (${response.status}).`)
  return data
}
//pobranie wydatków i rozliczeń wyjazdu
async function load() {
  loading.value = true
  error.value = ''
  try {
    const data = await request()
    expenses.value = data.expenses || []
    balances.value = data.balances || []
    total.value = data.total_amount || 0
    role.value = data.my_role
  } catch (err) { error.value = err.message }
  finally { loading.value = false }
}
//wyczyszczenie stanu i pobranie danych po zmianie wyjazdu
watch(() => props.tripId, () => {
  showForm.value = false
  deleting.value = null
  deleteError.value = ''
  expensePage.value = debtPage.value = balancePage.value = 1
  summaryOpen.value = false
  expenses.value = []
  balances.value = []
  expanded.value = []
  total.value = 0
  success.value = ''
  load()
}, { immediate: true })

//otwarcie formularza dodawania lub edycji wydatku
function openForm(expense = null) {
  editing.value = expense
  formError.value = ''
  form.value = expense ? {
    name: expense.name,
    amount: String(expense.amount),
    payer: String(expense.paid_by_user_id ?? ''),
    mode: 'custom',
    ids: expense.shares.map(s => String(s.user_id)),
    amounts: Object.fromEntries(expense.shares.map(s => [String(s.user_id), String(s.share_amount)]))
  } : {
    name: '', amount: '', payer: me.value, mode: 'equal',
    ids: members.value.map(m => m.id), amounts: {}
  }
  showForm.value = true
}
//zamknięcie formularza wydatku
function closeForm() {
  if (!busy.value) showForm.value = false
}
//sprawdzenie danych formularza i zapisanie wydatku
async function save() {
  const f = form.value
  formError.value = ''
  if (!f.name.trim() || !validAmount(f.amount) || cents(f.amount) <= 0 || !f.ids.length) {
    formError.value = 'Podaj nazwę, poprawną kwotę i wybierz uczestników.'
    return
  }
  if (f.mode === 'custom' && (f.ids.some(id => !validAmount(f.amounts[id])) || customTotal.value !== cents(f.amount))) {
    formError.value = 'Suma poprawnych kwot udziałów musi być równa kwocie wydatku.'
    return
  }
  const payload = { name: f.name.trim(), amount: f.amount, paid_by_user_id: f.payer ? Number(f.payer) : null }
  if (f.mode === 'equal') payload.participant_ids = f.ids.map(Number)
  else payload.shares = f.ids.map(id => ({ user_id: Number(id), share_amount: f.amounts[id] }))
  busy.value = true
  success.value = ''
  try {
    const data = await request(editing.value ? `/${editing.value.id}` : '', {
      method: editing.value ? 'PATCH' : 'POST', body: JSON.stringify(payload)
    })
    showForm.value = false
    success.value = data.message
    await load()
  } catch (err) { formError.value = err.message }
  finally { busy.value = false }
}
//wykonanie operacji na wydatku i odświeżenie danych
async function mutate(suffix, method, body) {
  busy.value = true
  error.value = ''
  success.value = ''
  try {
    const data = await request(suffix, { method, ...(body ? { body: JSON.stringify(body) } : {}) })
    success.value = data.message
    await load()
  } catch (err) { error.value = err.message }
  finally { busy.value = false }
}
//otwarcie okna potwierdzenia usunięcia wydatku
function remove(e) {
  deleting.value = e
  deleteError.value = ''
}
//zamknięcie okna potwierdzenia
function closeDelete() {
  if (!busy.value) deleting.value = null
}
//usunięcie wydatku po potwierdzeniu
async function confirmDelete() {
  if (!deleting.value || busy.value) return
  busy.value = true
  deleteError.value = ''
  success.value = ''
  try {
    const data = await request(`/${deleting.value.id}`, { method: 'DELETE' })
    deleting.value = null
    success.value = data.message
    await load()
  } catch (err) { deleteError.value = err.message }
  finally { busy.value = false }
}
//zmiana statusu spłaty udziału uczestnika
function settle(e, s) {
  mutate(`/${e.id}/shares/${s.user_id}`, 'PATCH', { is_paid: !s.is_paid })
}
//rozwijanie i zwijanie szczegółów wydatku
function toggle(id) {
  expanded.value = expanded.value.includes(id) ? expanded.value.filter(x => x !== id) : [...expanded.value, id]
}
</script>

<template>
  <section class="expenses-view">
    <header class="expenses-header">
      <div>
        <p class="trip-kicker">WSPÓLNY BUDŻET</p>
        <h2>Wydatki i rozliczenia</h2>
        <p>Kontroluj wspólny budżet i rozliczenia uczestników.</p>
      </div>
    </header>
    <p v-if="error" class="notice error" role="alert">{{ error }} <button type="button" @click="load">Odśwież</button></p>
    <p v-if="success" class="notice success" role="status">{{ success }}</p>
    <p v-if="loading" class="muted">Wczytywanie wydatków…</p>
    <!--podsumowanie wydatków zalogowanego użytkownika-->
    <div class="summary-grid">
      <article class="summary-card primary"><span class="summary-symbol" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><ellipse cx="9" cy="6" rx="6" ry="3"/><path d="M3 6v4c0 1.7 2.7 3 6 3m-6-3v4c0 1.7 2.7 3 6 3"/><ellipse cx="16" cy="14" rx="5" ry="3"/><path d="M11 14v4c0 1.7 2.2 3 5 3s5-1.3 5-3v-4"/></svg></span><span>Łączne wydatki</span><strong>{{ money(total) }}</strong></article>
      <article class="summary-card"><span class="summary-symbol outgoing" aria-hidden="true">↗</span><span>Masz do oddania</span><strong class="negative">{{ mine ? money(mine.unpaid_owed) : '—' }}</strong></article>
      <article class="summary-card"><span class="summary-symbol incoming" aria-hidden="true">↙</span><span>Masz do otrzymania</span><strong class="positive">{{ mine ? money(mine.unpaid_to_receive) : '—' }}</strong></article>
    </div>
    <!--lista rozliczeń pomiędzy uczestnikami-->
    <section class="debt-panel" aria-labelledby="debt-heading">
      <div class="debt-heading">
        <div><p class="eyebrow">WSPÓLNE ROZLICZENIA</p><h3 id="debt-heading">Kto komu jest winien?</h3><p>Sprawdź, kto powinien zwrócić pieniądze i w jakiej kwocie.</p></div>
        <span class="debt-count">Liczba rozliczeń: {{ debts.length }}</span>
      </div>
      <!--filtrowanie rozliczeń-->
      <div class="debt-filters" aria-label="Filtr rozliczeń">
        <button v-for="filter in [{ id: 'all', label: 'Wszystkie' }, { id: 'owed', label: 'Mam do oddania' }, { id: 'receive', label: 'Mam do otrzymania' }]" :key="filter.id" type="button" :class="{ active: debtFilter === filter.id }" :aria-pressed="debtFilter === filter.id" @click="debtFilter = filter.id">{{ filter.label }}</button>
      </div>
      <p v-if="missingPayer" class="notice error">Liczba wydatków bez wskazanej osoby płacącej: {{ missingPayer }}. Nie można przypisać ich do konkretnego odbiorcy zwrotu.</p>
      <div v-if="!loading && !visibleDebts.length" class="empty debt-empty">{{ debts.length ? 'Brak rozliczeń w tej kategorii.' : missingPayer ? 'Brak rozliczeń z ustalonym odbiorcą.' : 'Brak zaległych zwrotów.' }}</div>
      <article v-for="d in pagedDebts" :key="d.key" class="debt-card">
        <div class="debt-route">
          <div class="debt-person"><span class="debt-avatar debtor">{{ initial(d.fromName) }}</span><div><small>Oddaje</small><strong>{{ d.fromName }}{{ d.from === me ? ' (Ty)' : '' }}</strong></div></div>
          <span class="debt-arrow" aria-hidden="true">→</span>
          <div class="debt-person"><span class="debt-avatar creditor">{{ initial(d.toName) }}</span><div><small>Otrzymuje</small><strong>{{ d.toName }}{{ d.to === me ? ' (Ty)' : '' }}</strong></div></div>
          <strong class="debt-amount">{{ money(d.amount / 100) }}</strong>
        </div>
        <p class="debt-sentence"></p>
        <details class="debt-details"><summary>Za co? · Liczba wydatków: {{ d.items.length }}</summary>
          <div v-for="item in d.items" :key="item.expense.id" class="debt-item"><span>{{ item.expense.name }}</span><strong>{{ money(item.share.share_amount) }}</strong><button v-if="canSettle(item.expense, item.share)" type="button" class="text-button" :disabled="busy" @click="settle(item.expense, item.share)">Potwierdź spłatę</button></div>
        </details>
      </article>
      <!--paginacja rozliczeń-->
      <nav v-if="debtPages > 1" class="pagination" aria-label="Strony rozliczeń">
      <button type="button" :disabled="debtPage === 1" @click="debtPage--" aria-label="Poprzednia strona">‹</button>
      <span>Strona {{ debtPage }} z {{ debtPages }}</span>
      <button type="button" :disabled="debtPage === debtPages" @click="debtPage++" aria-label="Następna strona">›</button>
    </nav>
    </section>
    <!--lista wszystkich wydatków-->
    <div class="section-title"><h3>Wszystkie wydatki</h3></div>
    <div v-if="!loading && !expenses.length" class="empty">Nie dodano jeszcze żadnych wydatków.</div>
    <article v-for="e in pagedExpenses" :key="e.id" class="expense-card">
      <div class="expense-row">
        <button class="expense-name" type="button" :aria-expanded="expanded.includes(e.id)" @click="toggle(e.id)">
          <span class="expense-icon"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><ellipse cx="9" cy="6" rx="6" ry="3"/><path d="M3 6v4c0 1.7 2.7 3 6 3m-6-3v4c0 1.7 2.7 3 6 3"/><ellipse cx="16" cy="14" rx="5" ry="3"/><path d="M11 14v4c0 1.7 2.2 3 5 3s5-1.3 5-3v-4"/></svg></span>
          <span><strong>{{ e.name }}</strong><small>Osoba płacąca: {{ e.paid_by_name || e.paid_by_email || 'Brak osoby płacącej' }} · {{ date(e.created_at) }}</small></span>
        </button>
        <strong class="amount">{{ money(e.amount) }}</strong>
        <div class="actions">
          <button v-if="canEdit(e)" class="text-button" :disabled="busy" @click="openForm(e)">Edytuj</button>
          <button v-if="canEdit(e)" class="text-button negative" :disabled="busy" @click="remove(e)">Usuń</button>
          <button class="text-button" :aria-expanded="expanded.includes(e.id)" @click="toggle(e.id)">{{ expanded.includes(e.id) ? 'Zwiń' : 'Rozwiń' }}</button>
        </div>
      </div>
      <!--szczegóły podziału kosztów i statusy spłat-->
      <div v-if="expanded.includes(e.id)" class="shares">
        <h4>Podział kosztów</h4>
        <div v-for="s in e.shares" :key="s.user_id" class="share-row">
          <span>{{ s.display_name || s.email }}</span><strong>{{ money(s.share_amount) }}</strong>
          <span class="status" :class="s.is_paid ? 'paid' : 'unpaid'">{{ s.is_paid ? 'Opłacone' : 'Nieopłacone' }}</span>
          <button v-if="canSettle(e, s)" class="text-button" :disabled="busy" @click="settle(e, s)">{{ s.is_paid ? 'Anuluj spłatę' : 'Potwierdź spłatę' }}</button>
        </div>
      </div>
    </article>
    <!--paginacja wydatków-->
    <nav v-if="expensePages > 1" class="pagination" aria-label="Strony wydatków">
      <button type="button" :disabled="expensePage === 1" @click="expensePage--" aria-label="Poprzednia strona">‹</button>
      <span>Strona {{ expensePage }} z {{ expensePages }}</span>
      <button type="button" :disabled="expensePage === expensePages" @click="expensePage++" aria-label="Następna strona">›</button>
    </nav>
    <button class="primary-button add-button" :disabled="loading || busy || !members.length" @click="openForm()">+ Dodaj wydatek</button>
    <!--rozwijane podsumowanie uczestników-->
    <section class="balance-panel">
      <button type="button" class="balance-toggle" :aria-expanded="summaryOpen" aria-controls="expense-balances" @click="summaryOpen = !summaryOpen">
        <span><strong>Podsumowanie uczestników</strong><small>Liczba uczestników: {{ balances.length }} · szczegółowe salda</small></span>
        <svg :class="{ rotated: summaryOpen }" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>
      </button>
      <div v-show="summaryOpen" id="expense-balances" class="balance-content">
    <div class="table-wrap">
      <table><thead><tr><th>Uczestnik</th><th>Zapłacono</th><th>Udział w kosztach</th><th>Do oddania</th><th>Do otrzymania</th><th>Saldo</th></tr></thead>
      <tbody><tr v-for="b in pagedBalances" :key="b.user_id"><td>{{ b.display_name || b.email }}</td><td>{{ money(b.total_paid) }}</td><td>{{ money(b.total_share) }}</td><td>{{ money(b.unpaid_owed) }}</td><td>{{ money(b.unpaid_to_receive) }}</td><td :class="b.net_balance < 0 ? 'negative' : b.net_balance > 0 ? 'positive' : ''">{{ money(b.net_balance) }}</td></tr></tbody></table>
    </div>
      <!--paginacja podsumowania uczestników-->
      <nav v-if="balancePages > 1" class="pagination" aria-label="Strony podsumowania uczestników">
      <button type="button" :disabled="balancePage === 1" @click="balancePage--" aria-label="Poprzednia strona">‹</button>
      <span>Strona {{ balancePage }} z {{ balancePages }}</span>
      <button type="button" :disabled="balancePage === balancePages" @click="balancePage++" aria-label="Następna strona">›</button>
    </nav>
      </div>
    </section>
    <!--okno dodawania i edycji wydatku-->
    <div v-if="showForm" class="modal-backdrop" @click.self="closeForm">
      <form class="expense-modal" role="dialog" aria-modal="true" aria-labelledby="expense-form-title" @submit.prevent="save" @keydown.esc="closeForm">
        <div class="modal-header"><h3 id="expense-form-title">{{ editing ? 'Edytuj wydatek' : 'Dodaj wydatek' }}</h3><button type="button" class="text-button" aria-label="Zamknij" @click="closeForm">✕</button></div>
        <p v-if="formError" class="notice error" role="alert">{{ formError }}</p>
        <label>Nazwa wydatku<input v-model="form.name" required maxlength="150" placeholder="np. Nocleg" /></label>
        <label>Kwota (PLN)<input v-model="form.amount" type="number" min="0.01" step="0.01" required placeholder="0,00" /></label>
        <label>Kto zapłacił?<select v-model="form.payer"><option value="">Nie określono</option><option v-for="m in members" :key="m.id" :value="m.id">{{ m.name }}</option></select></label>
        <fieldset><legend>Podział kosztów</legend><div class="mode-buttons"><button type="button" :class="{ selected: form.mode === 'equal' }" @click="form.mode = 'equal'">Po równo</button><button type="button" :class="{ selected: form.mode === 'custom' }" @click="form.mode = 'custom'">Własne kwoty</button></div>
          <div v-for="m in members" :key="m.id" class="participant-row"><label><input v-model="form.ids" type="checkbox" :value="m.id" />{{ m.name }}</label><input v-if="form.mode === 'custom' && form.ids.includes(m.id)" v-model="form.amounts[m.id]" type="number" min="0" step="0.01" required :aria-label="`Udział: ${m.name}`" /></div>
          <p v-if="form.mode === 'custom'" class="muted">Suma udziałów: {{ money(customTotal / 100) }} / {{ money(form.amount) }}</p>
          <p v-else class="muted">Rozdzielenie kwoty po równo, z uwzględnieniem zaokrągleń do groszy.</p>
        </fieldset>
        <div class="modal-actions"><button type="button" class="secondary-button" :disabled="busy" @click="closeForm">Anuluj</button><button class="primary-button" :disabled="busy" type="submit">{{ busy ? 'Zapisywanie…' : 'Zapisz wydatek' }}</button></div>
      </form>
    </div>
    <!--okno potwierdzenia usunięcia wydatku-->
    <div v-if="deleting" class="expense-delete-backdrop" @click.self="closeDelete" @keydown.esc="closeDelete">
      <section class="expense-delete-modal" role="alertdialog" aria-modal="true" aria-labelledby="delete-expense-title" aria-describedby="delete-expense-description">
        <div class="expense-delete-top">
          <span class="expense-delete-icon" aria-hidden="true">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18M8 6V4h8v2M5 6l1 14h12l1-14M10 10v6m4-6v6"/></svg>
          </span>
          <button type="button" class="expense-delete-close" aria-label="Zamknij" :disabled="busy" @click="closeDelete">✕</button>
        </div>
        <h3 id="delete-expense-title">Usuń wydatek</h3>
        <p id="delete-expense-description">Czy na pewno chcesz usunąć ten wydatek?</p>
        <div class="expense-delete-preview">
          <div><strong>{{ deleting.name }}</strong><small>Usuwany wydatek</small></div>
          <strong>{{ money(deleting.amount) }}</strong>
        </div>
        <p class="expense-delete-warning">Wydatek oraz powiązane z nim rozliczenia zostaną usunięte. Tej operacji nie można cofnąć.</p>
        <p v-if="deleteError" class="notice error" role="alert">{{ deleteError }}</p>
        <div class="expense-delete-actions">
          <button type="button" class="expense-delete-cancel" :disabled="busy" @click="closeDelete">Anuluj</button>
          <button type="button" class="expense-delete-confirm" :disabled="busy" @click="confirmDelete">{{ busy ? 'Usuwanie…' : 'Usuń wydatek' }}</button>
        </div>
      </section>
    </div>
  </section>
</template>

