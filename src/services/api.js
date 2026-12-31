import { toast } from 'vue3-toastify';
import { useAuthStore } from '@/stores/auth';
import { isDemo, DemoBlocked } from '@/demo/session';

const TOAST = { position: toast.POSITION.TOP_CENTER, pauseOnHover: true, theme: 'dark' };

// Démo : aucune requête réseau, réponses du backend simulé (chargé à la demande)
const demoCall = async (method, route, body) => {
    const { demoRequest } = await import('@/demo/api');
    try {
        return await demoRequest(method, route, body);
    } catch (e) {
        if (e instanceof DemoBlocked) toast.info(e.message, { ...TOAST, autoClose: 2500 });
        else toast.error(e.message, { ...TOAST, autoClose: 2000 });
        throw e;
    }
};

// opts.fresh : réponse du serveur obligatoire, jamais la copie hors ligne du service worker.
// opts.quiet : pas de toast d'erreur (l'appelant gère) ; opts.signal : annulation par l'appelant ; opts.timeout : abandon après n ms (réseau faible sur le terrain)
let offlineToastAt = 0;
export function request(method, route, body, opts = {}) {
    // Connexion / inscription depuis l'accueil pendant une démo : vraie API (le login quitte la démo)
    if (isDemo() && !route.startsWith('/auth')) return demoCall(method, route, body);
    const auth = useAuthStore();

    const headers = {
        'Accept': 'application/json',
    };
    
    if (auth?.token) headers['Authorization'] = `Bearer ${auth.token}`;
    
    const isFormData = body instanceof FormData;

    if (!isFormData) {
        headers['Content-Type'] = 'application/json';
    }

    const hasBody = body !== undefined && body !== null && method !== 'GET' && method !== 'HEAD';

    const params = {
        method: method,
        headers: isFormData ? headers : { ...headers, 'Content-Type': 'application/json' },
    };

    if (hasBody) {
        params.body = isFormData ? body : JSON.stringify(body);
    }

    if (opts.fresh) params.cache = 'reload';
    if (opts.signal) params.signal = opts.signal;
    else if (opts.timeout) params.signal = AbortSignal.timeout(opts.timeout);

    return fetch(`${import.meta.env.VITE_API_BASE_URL}${route}`, params)
        .then((res) => {
            if (res.status === 401) {
                // sans session (visiteur), rien à déconnecter : pas de rechargement de la page
                if (auth.token) auth.logout({ expired: true });
                throw Object.assign(new Error('Session expired'), { status: 401 });
            }
            if (!res.ok) {
                return res.text().then((text) => {
                    throw Object.assign(new Error(text || 'Server error'), { status: res.status });
                });
            }
            return res.json();
        })
        .catch((e) => {
            if (opts.quiet || e.status === 401) throw e;
            // hors réseau : un seul message clair, pas « Failed to fetch » à chaque requête
            const network = e instanceof TypeError || e?.name === 'AbortError' || e?.name === 'TimeoutError';
            if (network) {
                if (Date.now() - offlineToastAt > 15000) {
                    offlineToastAt = Date.now();
                    toast.info(navigator.onLine === false ? "You're offline" : 'No connection to the server', { position: toast.POSITION.TOP_CENTER, autoClose: 2000, theme: 'dark' });
                }
            } else {
                toast.error(e.message, { position: toast.POSITION.TOP_CENTER, autoClose: 1000, pauseOnHover: true, theme: 'dark' });
            }
            throw e;
        });
}

// URL d'un flux SSE : EventSource ne peut pas envoyer d'en-tête, on demande un ticket à usage unique (60 s)
export async function streamUrl(route) {
    const { ticket } = await request('POST', '/admin/stream-ticket');
    return `${import.meta.env.VITE_API_BASE_URL}${route}?ticket=${encodeURIComponent(ticket)}`;
}

// Téléchargement authentifié (en-tête Authorization, jamais de jeton dans l'URL) : la réponse devient un fichier local
export async function downloadFile(route, body, filename) {
    const auth = useAuthStore();
    const res = await fetch(`${import.meta.env.VITE_API_BASE_URL}${route}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(auth?.token ? { Authorization: `Bearer ${auth.token}` } : {}) },
        body: JSON.stringify(body),
    });
    if (res.status === 401) {
        if (auth.token) auth.logout({ expired: true });
        throw Object.assign(new Error('Session expired'), { status: 401 });
    }
    if (!res.ok) throw Object.assign(new Error((await res.text().catch(() => '')) || 'Server error'), { status: res.status });
    const url = URL.createObjectURL(await res.blob());
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
}
