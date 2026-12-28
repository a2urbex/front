<template>
  <div class="home">
    <transition name="fade">
      <Loader v-if="isLoading" />
    </transition>
    <ThreeBackground ref="threeBackground" @ready="onSceneReady" />
    
    <div class="home-content" :class="{ 'fade-out-content': isTransitioning, 'hidden': isLoading }">
      
      <div :class="['hero', { 'is-auth-active': showAuth }]">
        <div class="hero__eyebrow">
          <span class="hero__dot"></span>
          Urban exploration · trusted network
        </div>

        <h1 class="hero__title">A2<span class="hero__title-accent">URBEX</span></h1>

        <p class="hero__tagline">The map of places left behind.</p>

        <p class="hero__meta" v-if="locationCount !== null">
          <span class="hero__count">{{ locationCount }}</span> spots mapped — shared only with trusted people.
        </p>

        <div class="hero__actions">
          <button
            v-if="!showAuth && !isLoggedIn"
            class="connect-btn"
            @click="handleConnectClick"
          >
            <span>Log in</span>
            <svg class="connect-arrow" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
              <line x1="4" y1="12" x2="19" y2="12"></line>
              <polyline points="12 5 19 12 12 19"></polyline>
            </svg>
          </button>

          <button v-if="!showAuth && !isLoggedIn" class="request-link" @click="requestAccess">Request access</button>
          <router-link v-if="!showAuth && !isLoggedIn" class="request-link" to="/demo">Try the demo</router-link>

          <a href="https://www.instagram.com/a2urbex" target="_blank" rel="noopener" class="insta-link">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <rect x="2" y="2" width="20" height="20" rx="5" ry="5"></rect>
              <path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z"></path>
              <line x1="17.5" y1="6.5" x2="17.51" y2="6.5"></line>
            </svg>
            @a2urbex
          </a>
        </div>
      </div>

      <!-- Ordinateur seulement : l'app est pensée pour le téléphone -->
      <div class="desktop-note" :class="{ 'is-hidden': showAuth }" role="note">
        <svg class="desktop-note__icon" viewBox="0 0 24 24" aria-hidden="true"><rect x="6.5" y="2.5" width="11" height="19" rx="2.5" /><path d="M10.5 18.5h3" /></svg>
        <p><b>Made for your phone.</b> a2urbex is built for the field, on mobile. On a computer some things look and work differently. Open it on your phone and add it to your home screen.</p>
      </div>

      <ol class="home-points" :class="{ 'is-hidden': showAuth }">
        <li><span>01</span><p><b class="mono">{{ locationCount !== null ? locationCount : '200k+' }}</b> spots, fed by users and scrapers day and night.</p></li>
        <li><span>02</span><p>Draw a zone, build the weekend list, go.</p></li>
        <li><span>03</span><p>Field mode: one tap to mark a spot alive, walled or gone.</p></li>
        <li><span>04</span><p>Invite only. Nothing here is public.</p></li>
      </ol>

      <transition name="auth">
        <div class="auth-overlay" v-if="showAuth && !isLoggedIn" @click.self="closeAuth" @keydown.esc="closeAuth">
          <section class="auth-sheet" role="dialog" aria-modal="true" aria-labelledby="auth-title">
            <span class="auth-sheet__grabber" aria-hidden="true"></span>
            <button type="button" class="auth-sheet__close" @click="closeAuth" aria-label="Close">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"><path d="M18 6 6 18M6 6l12 12" /></svg>
            </button>

            <header class="auth-sheet__head">
              <img class="auth-sheet__icon" src="/logox192.png" alt="" width="56" height="56" />
              <h2 id="auth-title">{{ authTitle }}</h2>
              <p>{{ authSubtitle }}</p>
            </header>

            <div v-if="activeTab !== 'forgot'" class="auth-seg" role="tablist">
              <button type="button" role="tab" :aria-selected="activeTab === 'login'" :class="{ on: activeTab === 'login' }" @click="activeTab = 'login'">Sign in</button>
              <button type="button" role="tab" :aria-selected="activeTab === 'register'" :class="{ on: activeTab === 'register' }" @click="activeTab = 'register'">Sign up</button>
            </div>

            <transition name="auth-swap" mode="out-in">
              <form v-if="activeTab === 'login'" key="login" class="auth-form" @submit.prevent="submit(handleLogin)">
                <div class="auth-fields">
                  <input id="login-email" v-model="loginData.email" type="email" autocomplete="username" inputmode="email" autocapitalize="off" spellcheck="false" required placeholder="Email" aria-label="Email" />
                  <div class="auth-fields__pw">
                    <input id="login-password" v-model="loginData.password" :type="showPassword ? 'text' : 'password'" autocomplete="current-password" required placeholder="Password" aria-label="Password" />
                    <button type="button" class="auth-eye" @click="showPassword = !showPassword" :aria-label="showPassword ? 'Hide password' : 'Show password'" :aria-pressed="showPassword">
                      <svg v-if="!showPassword" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z" /><circle cx="12" cy="12" r="3" /></svg>
                      <svg v-else width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M10.6 5.1A10.6 10.6 0 0 1 12 5c6.4 0 10 7 10 7a17 17 0 0 1-2.2 3.1M6.6 6.6C3.7 8.4 2 12 2 12s3.6 7 10 7a9.7 9.7 0 0 0 5.4-1.6M9.9 9.9a3 3 0 0 0 4.2 4.2M3 3l18 18" /></svg>
                    </button>
                  </div>
                </div>

                <label class="auth-keep">
                  <span>Stay signed in</span>
                  <input id="keep" v-model="loginData.keepMeLoggedIn" type="checkbox" role="switch" />
                  <i aria-hidden="true"></i>
                </label>

                <button type="submit" class="auth-submit" :disabled="pending">
                  <span v-if="pending" class="auth-spinner" aria-hidden="true"></span>
                  <span>{{ pending ? 'Signing in' : 'Sign in' }}</span>
                </button>
                <button type="button" class="auth-link" @click="activeTab = 'forgot'">Forgot password?</button>
              </form>

              <form v-else-if="activeTab === 'register'" key="register" class="auth-form" @submit.prevent="submit(handleRegister)">
                <div class="auth-fields">
                  <input id="register-username" v-model="registerData.username" type="text" autocomplete="nickname" autocapitalize="off" spellcheck="false" required placeholder="Username" aria-label="Username" />
                  <input id="register-email" v-model="registerData.email" type="email" autocomplete="email" inputmode="email" autocapitalize="off" spellcheck="false" required placeholder="Email" aria-label="Email" />
                  <div class="auth-fields__pw">
                    <input id="register-password" v-model="registerData.password" :type="showPassword ? 'text' : 'password'" autocomplete="new-password" required placeholder="Password" aria-label="Password" />
                    <button type="button" class="auth-eye" @click="showPassword = !showPassword" :aria-label="showPassword ? 'Hide password' : 'Show password'" :aria-pressed="showPassword">
                      <svg v-if="!showPassword" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z" /><circle cx="12" cy="12" r="3" /></svg>
                      <svg v-else width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M10.6 5.1A10.6 10.6 0 0 1 12 5c6.4 0 10 7 10 7a17 17 0 0 1-2.2 3.1M6.6 6.6C3.7 8.4 2 12 2 12s3.6 7 10 7a9.7 9.7 0 0 0 5.4-1.6M9.9 9.9a3 3 0 0 0 4.2 4.2M3 3l18 18" /></svg>
                    </button>
                  </div>
                </div>
                <p class="auth-note">You see your own spots and your friends' right away. The full map opens once an admin approves you.</p>

                <button type="submit" class="auth-submit" :disabled="pending">
                  <span v-if="pending" class="auth-spinner" aria-hidden="true"></span>
                  <span>{{ pending ? 'Sending' : 'Request access' }}</span>
                </button>
              </form>

              <form v-else key="forgot" class="auth-form" @submit.prevent="submit(handleForgotPassword)">
                <div class="auth-fields">
                  <input id="forgot-email" v-model="forgotEmail" type="email" autocomplete="email" inputmode="email" autocapitalize="off" spellcheck="false" required placeholder="Email" aria-label="Email" />
                </div>

                <button type="submit" class="auth-submit" :disabled="pending">
                  <span v-if="pending" class="auth-spinner" aria-hidden="true"></span>
                  <span>{{ pending ? 'Sending' : 'Send reset link' }}</span>
                </button>
                <button type="button" class="auth-link" @click="activeTab = 'login'">Back to sign in</button>
              </form>
            </transition>
          </section>
        </div>
      </transition>

      <!-- <div class="footer-link">
        <a href="https://github.com/a2urbex" target="_blank" class="github-link">
          <svg width="20" height="20" viewBox="0 0 16 16" fill="currentColor">
            <path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0016 8c0-4.42-3.58-8-8-8z"></path>
          </svg>
          GitHub
        </a>
      </div> -->

      <div class="copyright">
        © a2urbex 2026
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref, computed, onMounted, onBeforeUnmount } from 'vue';
import { useRouter, useRoute } from 'vue-router';
import { useAuthStore } from '@/stores/auth';
import { useUIStore } from '@/stores/ui';
import { request } from '@/services/api';
import { isDemo } from '@/demo/session';
import ThreeBackground from '@/components/ThreeBackground.vue';
import Loader from '@/components/Loader.vue';

const locationCount = ref(null);

const threeBackground = ref(null);
const isLoading = ref(true);

const onSceneReady = () => {
  // Petit délai pour être sûr que la première frame est rendue
  setTimeout(() => {
    isLoading.value = false;
  }, 500);
};

const router = useRouter();
const route = useRoute();
const authStore = useAuthStore();
// Vraie session uniquement : le token fictif de la démo garde les boutons de l'accueil
const isLoggedIn = computed(() => !!authStore.token && !isDemo());
const uiStore = useUIStore();
const activeTab = ref('login');
const showAuth = ref(false);

const handleConnectClick = () => {
  showAuth.value = true;
  if (threeBackground.value) {
    threeBackground.value.setBoost(true);
  }
};

const requestAccess = () => {
  activeTab.value = 'register';
  handleConnectClick();
};

const closeAuth = () => {
  showAuth.value = false;
  if (threeBackground.value) {
    threeBackground.value.setBoost(false);
  }
};

const loginData = ref({
  email: '',
  password: '',
  keepMeLoggedIn: false
});

const registerData = ref({
  username: '',
  email: '',
  password: ''
});

const isTransitioning = ref(isLoggedIn.value);

const performTransition = async () => {
  isTransitioning.value = true;
  uiStore.setTransitioning(true); // Hide header and remove margin
  showAuth.value = false; // Hide auth modal if open

  try {
    if (threeBackground.value) {
      const scene = threeBackground.value;
      const animation = (async () => {
        const fallPromise = scene.fall();
        await new Promise(resolve => setTimeout(resolve, 600));
        await scene.fadeOut();
        await fallPromise;
      })();
      // Garde-fou : si l'animation ne se termine pas (onglet en arrière-plan, démontage), on continue quand même
      await Promise.race([animation, new Promise(resolve => setTimeout(resolve, 4000))]);
    }
    await router.push('/locations');
  } finally {
    // Toujours rendre la main à l'UI, sinon nav cachée + scroll cassé jusqu'au redémarrage
    uiStore.setTransitioning(false);
  }
};

const handleLogin = async () => {
  try {
    await authStore.login(
      loginData.value.email, 
      loginData.value.password, 
      loginData.value.keepMeLoggedIn
    );
    await performTransition();
  } catch (error) {
    console.error('Login failed:', error);
  }
};

const handleRegister = async () => {
  try {
    await authStore.register(
      registerData.value.email,
      registerData.value.password,
      registerData.value.username
    );
    await performTransition();
    await performTransition();
  } catch (error) {
    console.error('Registration failed:', error);
  }
};

const forgotEmail = ref('');

// Formulaire de connexion : titre selon l'onglet, mot de passe visible à la demande, bouton occupé pendant l'envoi
const AUTH_COPY = {
  login: ['a2urbex', 'The map of places left behind'],
  register: ['a2urbex', 'Access is approved by hand'],
  forgot: ['Reset password', "We'll email you a link to choose a new one"],
};
const authTitle = computed(() => (AUTH_COPY[activeTab.value] || AUTH_COPY.login)[0]);
const authSubtitle = computed(() => (AUTH_COPY[activeTab.value] || AUTH_COPY.login)[1]);
const showPassword = ref(false);
const pending = ref(false);
const submit = async (fn) => {
  if (pending.value) return;
  pending.value = true;
  try {
    await fn();
  } finally {
    pending.value = false;
  }
};

const handleForgotPassword = async () => {
  try {
    await authStore.forgotPassword(forgotEmail.value);
    activeTab.value = 'login';
  } catch (error) {
    console.error('Forgot password failed:', error);
  }
};

const fetchLocationCount = async () => {
  try {
    const res = await request('GET', `${import.meta.env.VITE_LOCATIONS_ENDPOINT}/count`);
    if (res && typeof res.total === 'number') {
      locationCount.value = res.total;
    }
  } catch (error) {
    console.error('Failed to fetch location count:', error);
  }
};

onMounted(() => document.body.classList.add('on-home'));
onBeforeUnmount(() => document.body.classList.remove('on-home'));

onMounted(async () => {
  fetchLocationCount();
  // Check if user is already authenticated (the demo's fake token stays on the home page)
  if (authStore.token && !isDemo()) {
    const isValid = await authStore.validateToken();
    if (isValid) {
      // If already logged in, do the transition immediately but faster
      if (threeBackground.value) {
         uiStore.setTransitioning(true);
         // Wait for mount
         await new Promise(resolve => setTimeout(resolve, 100));
         await performTransition();
      } else {
         router.push('/locations');
      }
      return;
    } else {
      // Token invalid, show UI
      isTransitioning.value = false;
      uiStore.setTransitioning(false);
    }
  } else {
    // No token, ensure UI is visible
    isTransitioning.value = false;
    uiStore.setTransitioning(false);
  }
  
  // Check if we should auto-open auth form from query params
  if (route.query.auth) {
    showAuth.value = true;
    if (route.query.auth === 'register') {
      activeTab.value = 'register';
    } else if (route.query.auth === 'forgot') {
      activeTab.value = 'forgot';
    } else {
      activeTab.value = 'login';
    }
    // Clean up URL by removing query param
    router.replace({ path: '/', query: {} });
  }
});
</script>

<style lang="scss" scoped>
@use '@/assets/styles/base.scss' as *;
@use '@/assets/styles/components/home.scss' as *;

.fade-out-content {
  opacity: 0;
  transition: opacity 0.5s ease-in-out;
  pointer-events: none;
}

.hidden {
  opacity: 0;
  pointer-events: none;
}

</style>