import { defineStore } from 'pinia';
import { stopDemo } from '@/demo/session';
import { request } from '@/services/api';
import { toast } from 'vue3-toastify';
import router from '../router';
import { keepClear } from '@/utilities/sessionKeep';

const PROFILE_KEY = 'a2-profile';
const savedProfile = () => {
    try { return JSON.parse(localStorage.getItem(PROFILE_KEY) || 'null'); } catch { return null; }
};

export const useAuthStore = defineStore('auth', {
    state: () => ({
        token: localStorage.getItem('authToken') || null,
        // profil gardé sur le téléphone : hors réseau, l'app sait encore qui est connecté (statuts terrain, etc.)
        userProfile: (localStorage.getItem('authToken') && savedProfile()) || {}
    }),
    actions: {
        async login(email, password, keepMeLoggedIn) {
            try {
                const data = await request('POST', `${import.meta.env.VITE_LOGIN_ENDPOINT}`, { email, password, keepMeLoggedIn });
                
                if (data.old) {
                    console.log('old');
                    toast.warning('Welcome to the brand-new a2urbex. You must reset your password to access the platform.', { 
                        position: toast.POSITION.TOP_CENTER, 
                        autoClose: 5000, 
                        pauseOnHover: true, 
                        theme: 'dark' 
                    });
                    setTimeout(() => {
                        router.push('/forgot-password');
                    }, 3000);
                    return;
                }else{
                    stopDemo();
                    this.token = data.token;
                    localStorage.setItem('authToken', data.token);
                    toast.success('Login successful!', { position: toast.POSITION.TOP_CENTER, autoClose: 1000, pauseOnHover: true, theme: 'dark' });
                    await this.fetchUserProfile();
                    // L'accueil gère sa propre transition puis la navigation ; une 2e redirection la coupait en plein vol
                    if (router.currentRoute.value.path !== '/') router.push('/locations');
                }
            } catch (error) {
                throw error;
            }
        },

        async register(email, password, username) {
            try {
                const data = await request('POST', `${import.meta.env.VITE_REGISTER_ENDPOINT}`, { email, password, username });
                this.token = data.token;
                localStorage.setItem('authToken', data.token);
                toast.success('Registration successful!', { position: toast.POSITION.TOP_CENTER, autoClose: 1000, pauseOnHover: true, theme: 'dark' });
            } catch (error) {
                throw error;
            }
        },

        async forgotPassword(email) {
            try {
                await request('POST', `${import.meta.env.VITE_PASSWORD_FORGOT}`, { email });
                toast.success('Password reset email sent!', { position: toast.POSITION.TOP_CENTER, autoClose: 1000, pauseOnHover: true, theme: 'dark' });
            } catch (error) {
                console.log(error);
                throw error;
            }
        },

        async resetPassword(token, password) {
            try {
                await request('POST', `${import.meta.env.VITE_PASSWORD_RESET}`, {token, password });
                toast.success('Password successfully updated!', { position: toast.POSITION.TOP_CENTER, autoClose: 1000, pauseOnHover: true, theme: 'dark' });
            } catch (error) {
                console.log(error);
                throw error;
            }
        },

        // Rechargement complet : aucune donnée de la session précédente (compte démo ou autre compte)
        // ne doit rester en mémoire (points, listes, profil, mode démo, exploration…)
        // expired : session expirée (401), pas un clic sur « Log out ». On garde alors l'exploration en cours et sa carte
        // hors ligne : sur le terrain, sans réseau, il faut pouvoir la rouvrir même si la session a expiré entre-temps.
        async logout({ expired = false } = {}) {
            stopDemo();
            this.token = null;
            this.userProfile = {};
            localStorage.removeItem('authToken');
            localStorage.removeItem(PROFILE_KEY);
            await keepClear();
            if (!expired) {
                localStorage.removeItem('a2-pending-visits');
                // réponses de l'API gardées hors-ligne (listes, fiches avec statuts perso) : effacées avec la session
                await window.caches?.delete('a2-lists').catch(() => {});
                localStorage.removeItem('a2-exploration');
                localStorage.removeItem('a2-offline-map');
                await window.caches?.delete('a2-offline-tiles').catch(() => {});
            }
            window.location.replace('/');
        },

        // 401 => request() déconnecte déjà. Une erreur réseau (hors-ligne, API lente) ne doit pas déconnecter.
        async validateToken() {
            try {
                await request('GET', `${import.meta.env.VITE_ACCOUNT_ENDPOINT}`);
            } catch (error) {
                // on garde la session
            }
            return !!this.token;
        },

        async fetchUserProfile() {
            try {
                const data = await request('GET', `${import.meta.env.VITE_ACCOUNT_ENDPOINT}`);
                if (!data) return;
                this.userProfile = data;
                try { localStorage.setItem(PROFILE_KEY, JSON.stringify(data)); } catch { /* stockage plein */ }
            } catch (error) {
                console.error('Failed to fetch user profile:', error);
                throw error;
            }
        },

        async getSelf() {
            return this.userProfile;
        }
    }
});
