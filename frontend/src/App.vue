<script setup>
//import funkcji Vue
import { ref, computed, onMounted, onUnmounted } from 'vue'

//import widoków poszczególnych stron aplikacji
import LoginView from './views/LoginView.vue'
import RegisterView from './views/RegisterView.vue'
import HomeView from './views/HomeView.vue'
import TripsView from './views/TripsView.vue'
import CreateTripView from './views/CreateTripView.vue'
import ProfileView from './views/ProfileView.vue'
import TripDetailsView from './views/TripDetailsView.vue'

//pobranie aktualnej ścieżki z adresu URL
const currentPath = ref(window.location.pathname)

//sprawdzenie, czy użytkownik jest zalogowany
function isLoggedIn() {
  return !!sessionStorage.getItem('token')
}

//aktualizacja ścieżki i sprawdzenie dostępu do strony
function updatePath() {
  const path = window.location.pathname

  if (!isLoggedIn() && path !== '/login' && path !== '/register') {
    window.history.replaceState(null, '', '/login')
    currentPath.value = '/login'
    return
  }

  currentPath.value = path
}

//sprawdzenie, czy użytkownik znajduje się
//na stronie szczegółów konkretnego wyjazdu
const isTripDetails = computed(() => {
  return /^\/trips\/\d+\/?$/.test(currentPath.value)
})

//pobranie ID wyjazdu z adresu URL
const tripId = computed(() => {
  if (!isTripDetails.value) return null

  return Number(currentPath.value.split('/')[2])
})

//sprawdzenie ścieżki przy uruchomieniu aplikacji
updatePath()

//nasłuchiwanie zmian historii przeglądarki
onMounted(() => {
  window.addEventListener('popstate', updatePath)
})

//usunięcie nasłuchiwania po odmontowaniu komponentu
onUnmounted(() => {
  window.removeEventListener('popstate', updatePath)
})
</script>

<template>
  <!-- rejestracja -->
  <RegisterView v-if="currentPath === '/register'" />

  <!-- logowanie -->
  <LoginView v-else-if="currentPath === '/login'" />

  <!-- strona główna -->
  <HomeView v-else-if="currentPath === '/'" />

  <!-- tworzenie nowego wyjazdu -->
  <CreateTripView v-else-if="currentPath === '/trips/create'" />

  <!-- szczegóły konkretnego wyjazdu -->
  <TripDetailsView
    v-else-if="isTripDetails"
    :key="tripId"
    :trip-id="tripId"
  />

  <!-- lista wyjazdów -->
  <TripsView v-else-if="currentPath === '/trips'" />

  <!-- profil użytkownika -->
  <ProfileView v-else-if="currentPath === '/profile'" />

  <!-- nieznane adresy -->
  <LoginView v-else />
</template>
