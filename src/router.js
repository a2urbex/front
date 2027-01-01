import { createRouter, createWebHistory } from 'vue-router'
import { startPageNav } from '@/utilities/pageNav'

// AUTH
import LoginForm from '@/components/LoginForm.vue'
import RegisterForm from '@/components/RegisterForm.vue'
import ResetPassword from '@/components/ResetForm.vue'
import NewPassword from '@/components/NewPassword.vue'
import Auth from '@/views/Auth.vue'

// EDIT PROFILE
import EditProfile from '@/views/EditProfile.vue'

// FAVORITES
import FavoritesListView from '@/views/FavoritesList.vue'
import FavoritesDetailView from '@/views/FavoritesListLocations.vue'

// LOCATIONS
import LocationView from '@/views/LocationView.vue'
import LocationList from '@/views/LocationList.vue'
import LocationAdd from '@/components/LocationAdd.vue'

// USER
import FriendsList from '@/components/FriendsList.vue'
import Profile from '@/components/ProfileVue.vue'

// NAVIGATION
import HomeView from '@/views/Home.vue'

// APP SETTINGS
import AppSettingsView from '@/views/AppSettings.vue'

// ADMIN
import AdminView from '@/views/Admin.vue'
import AdminUsersView from '@/views/AdminUsers.vue'
import AdminImportsView from '@/views/AdminImports.vue'
import AdminDedupView from '@/views/AdminDedup.vue'
import AdminSourcesView from '@/views/AdminSources.vue'
import AdminPinterestView from '@/views/AdminPinterest.vue'
import AdminNotifyView from '@/views/AdminNotify.vue'
import AdminImportersView from '@/views/AdminImporters.vue'
import AdminBackupsView from '@/views/AdminBackups.vue'
import AdminImagesView from '@/views/AdminImages.vue'
import AdminActivityView from '@/views/AdminActivity.vue'
import AdminErrorsView from '@/views/AdminErrors.vue'
import MeView from '@/views/Me.vue'
import MeAppearanceView from '@/views/MeAppearance.vue'
import MeNotificationsView from '@/views/MeNotifications.vue'


const router = createRouter({
  history: createWebHistory(),
  routes: [
    {
      path: '/',
      component: HomeView
    },
    {
      // Démo publique : session 100 % navigateur, données fictives, aucun appel à l'API
      path: '/demo',
      component: HomeView,
      // Rechargement complet : bannière, noindex, mur PWA… sont décidés au démarrage de l'app
      beforeEnter: async () => {
        const { startDemo } = await import('@/demo/session')
        startDemo()
        window.location.replace('/locations')
        return false
      },
    },
    {
      path: '/location/add',
      component : LocationAdd,
      meta: { requiresAuth: true }
    },
    {
      path: '/locations',
      component: LocationList,
      meta: { requiresAuth: true }
    },
    {
      path: '/location/:id',
      component: LocationView
    },
    {
      path: '/favorites',
      component: FavoritesListView,
      meta: { requiresAuth: true }
    },
    {
      path: '/favorites/:id',
      component: FavoritesDetailView,
      // public : un visiteur peut ouvrir une liste partagée par lien (l'API refuse les listes privées)
    },
    {
      path: '/friends',
      component: FriendsList,
      meta: { requiresAuth: true }
    },
    {
      path: '/profile/:id',
      component: Profile,
      meta: { requiresAuth: true }
    },
    {
      // Réglages déplacés dans l'onglet Profil
      path: '/app-settings',
      redirect: '/me',
    },
    { path: '/admin', component: AdminView, meta: { requiresAuth: true, requiresAdmin: true } },
    { path: '/admin/users', component: AdminUsersView, meta: { requiresAuth: true, requiresAdmin: true } },
    { path: '/admin/importers/kml', component: AdminImportsView, meta: { requiresAuth: true, requiresAdmin: true } },
    { path: '/admin/dedup', component: AdminDedupView, meta: { requiresAuth: true, requiresAdmin: true } },
    { path: '/admin/remove', component: () => import('@/views/AdminWordRemover.vue'), meta: { requiresAuth: true, requiresAdmin: true } },
    { path: '/admin/sources', component: AdminSourcesView, meta: { requiresAuth: true, requiresAdmin: true } },
    { path: '/admin/importers/pinterest', component: AdminPinterestView, meta: { requiresAuth: true, requiresAdmin: true } },
    { path: '/admin/notify', component: AdminNotifyView, meta: { requiresAuth: true, requiresAdmin: true } },
    { path: '/admin/importers/:key(commons|wikidata|flickr)', component: AdminImportersView, meta: { requiresAuth: true, requiresAdmin: true } },
    { path: '/admin/importers', redirect: '/admin/importers/pinterest' },
    { path: '/admin/pinterest', redirect: '/admin/importers/pinterest' },
    { path: '/admin/imports', redirect: '/admin/importers/kml' },
    { path: '/admin/backups', component: AdminBackupsView, meta: { requiresAuth: true, requiresAdmin: true } },
    { path: '/admin/images', component: AdminImagesView, meta: { requiresAuth: true, requiresAdmin: true } },
    { path: '/admin/activity', component: AdminActivityView, meta: { requiresAuth: true, requiresAdmin: true } },
    { path: '/admin/errors', component: AdminErrorsView, meta: { requiresAuth: true, requiresAdmin: true } },
    { path: '/me', component: MeView, meta: { requiresAuth: true } },
    { path: '/me/notifications', component: MeNotificationsView, meta: { requiresAuth: true } },
    { path: '/me/appearance', component: MeAppearanceView, meta: { requiresAuth: true } },
    {
      path: '/edit-profile',
      component: EditProfile,
      meta: { requiresAuth: true }
    },
    {
      path: '/',
      component: Auth,
      children: [
        {
          path: 'login',
          redirect: { path: '/', query: { auth: 'login' } }
        },
        {
          path: 'register',
          redirect: { path: '/', query: { auth: 'register' } }
        },
        {
          path: 'forgot-password',
          redirect: { path: '/', query: { auth: 'forgot' } }
        },
        { path: 'reset-password/:id',
          component: NewPassword,
          props: route => ({ id: route.params.id })
        }
      ]
    }
  ],
})

import { useAuthStore } from '@/stores/auth'

const offlineExploration = () => {
  if (navigator.onLine !== false) return null
  try {
    return JSON.parse(localStorage.getItem('a2-exploration') || 'null')?.favoriteId || null
  } catch {
    return null
  }
}

router.beforeEach(async (to, from, next) => {
  const authStore = useAuthStore()

  // Hors réseau, sans session (expirée) mais avec une exploration en cours enregistrée : pas d'écran de connexion
  // (impossible de se connecter sans réseau), on ouvre directement la liste explorée et sa carte hors ligne.
  if (!authStore.token && (to.path === '/' || to.meta.requiresAuth)) {
    const saved = offlineExploration()
    if (saved && to.path !== `/favorites/${saved}`) return next({ path: `/favorites/${saved}` })
  }

  if (to.meta.requiresAuth && !authStore.token) {
    return next({ path: '/', query: { auth: 'login' } })
  }

  if (to.meta.requiresAdmin) {
    if (authStore.token && (!authStore.userProfile || authStore.userProfile.isAdmin === undefined)) {
      try { await authStore.fetchUserProfile() } catch (_) {}
    }
    if (!authStore.userProfile?.isAdmin) return next({ path: '/' })
  }

  // Démo : aucune page de formulaire de compte (avatar, bannière, mot de passe)
  if (to.path === '/edit-profile') {
    const { isDemo } = await import('@/demo/session')
    if (isDemo()) {
      const { toast } = await import('vue3-toastify')
      toast.info('Profile editing is off in the demo. Create an account to set your own.', { position: toast.POSITION.TOP_CENTER, autoClose: 3000, theme: 'dark' })
      // on reste sur la page d'où vient le tap (Me), sinon la carte
      return from.matched.length ? next(false) : next({ path: '/locations' })
    }
  }

  // Connecté : jamais l'accueil (login + animation). Un token expiré est déconnecté au 1er 401 de l'API.
  // La démo (token fictif) garde l'accueil, comme un visiteur.
  if (to.path === '/' && authStore.token) {
    const { isDemo } = await import('@/demo/session')
    if (!isDemo()) return next({ path: '/locations' })
  }

  // Mobile : en exploration, l'onglet Carte ouvre la liste explorée. Sur ordinateur, Locations reste accessible
  // (sinon la croix du panneau ne pouvait plus fermer une liste en exploration).
  if (to.path === '/locations' && authStore.token && !window.matchMedia('(min-width: 990px)').matches) {
    const { useExplorationStore } = await import('@/stores/exploration')
    const active = useExplorationStore().active
    if (active?.favoriteId) return next({ path: `/favorites/${active.favoriteId}` })
  }

  next()
})

// Indexation : uniquement la page d'accueil. Toutes les autres routes (privées, démo) sont en noindex,
// en plus du robots.txt (Google exécute le JS et lit cette balise).
router.afterEach((to) => {
  let meta = document.querySelector('meta[name="robots"]')
  if (!meta) {
    meta = document.createElement('meta')
    meta.name = 'robots'
    document.head.appendChild(meta)
  }
  meta.content = to.path === '/' ? 'index, follow' : 'noindex, nofollow'
})

// Transitions de pages, défilement (haut de page à l'aller, retrouvé au retour), carte ou liste au retour
startPageNav(router)

export default router
