import { useVersionStore } from '@/stores/version';

// Erreurs JavaScript de l'app envoyées à l'API (Admin › App errors) : on voit les bugs des utilisateurs,
// surtout ceux de l'iPhone en PWA, sans attendre une capture d'écran. Pas d'outil externe.
// Une même erreur n'est envoyée qu'une fois par ouverture de l'app, 10 erreurs au plus.
const sent = new Set();
const MAX_PER_SESSION = 10;

// bruit sans intérêt : réseau coupé, extensions du navigateur, boucle ResizeObserver (inoffensive)
const IGNORE = [
  /Failed to fetch|Load failed|NetworkError|network error|The network connection was lost|cancell?ed/i,
  /ResizeObserver loop/i,
  /^Script error\.?$/i,
  /AbortError|TimeoutError|The operation was aborted|signal timed out/i,
  /Session expired/i,
];

const standalone = () => window.matchMedia?.('(display-mode: standalone)').matches || window.navigator.standalone === true;

function send(kind, message, source, stack) {
  try {
    message = String(message || '').trim();
    if (!message || IGNORE.some((re) => re.test(message))) return;
    if (source && !source.startsWith(window.location.origin) && !source.startsWith('/')) return; // script d'une extension
    const key = `${kind}|${message}`;
    if (sent.has(key) || sent.size >= MAX_PER_SESSION) return;
    sent.add(key);
    if (localStorage.getItem('a2-demo') === '1' || navigator.onLine === false) return;
    let version = null;
    try { version = useVersionStore().code_version || null; } catch { /* store pas encore prêt */ }
    const token = localStorage.getItem('authToken');
    fetch(`${import.meta.env.VITE_API_BASE_URL}/client-error`, {
      method: 'POST',
      keepalive: true,
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: JSON.stringify({
        kind,
        message: message.slice(0, 500),
        source: source ? String(source).slice(0, 300) : null,
        stack: stack ? String(stack).slice(0, 4000) : null,
        url: (window.location.pathname + window.location.search).slice(0, 300),
        version,
        standalone: standalone(),
      }),
    }).catch(() => {});
  } catch {
    // le rapport d'erreur ne doit jamais en provoquer une autre
  }
}

const describe = (err) => {
  if (err instanceof Error) return { message: `${err.name}: ${err.message}`, stack: err.stack };
  if (typeof err === 'string') return { message: err, stack: null };
  try { return { message: JSON.stringify(err).slice(0, 500), stack: null }; } catch { return { message: String(err), stack: null }; }
};

export function installErrorReporting(app) {
  window.addEventListener('error', (e) => {
    if (!e.message && !e.error) return; // image ou script qui ne charge pas : pas une erreur de code
    const src = e.filename ? `${e.filename}:${e.lineno}:${e.colno}` : null;
    const { message, stack } = e.error ? describe(e.error) : { message: e.message, stack: null };
    send('error', message, src, stack);
  });
  window.addEventListener('unhandledrejection', (e) => {
    const { message, stack } = describe(e.reason);
    // nouvelle version déployée pendant que l'app était ouverte : morceau de code introuvable
    const chunk = /dynamically imported module|Importing a module script failed|error loading dynamically/i.test(message);
    send(chunk ? 'chunk' : 'rejection', message, null, stack);
  });
  if (app) {
    const previous = app.config.errorHandler;
    app.config.errorHandler = (err, instance, info) => {
      const { message, stack } = describe(err);
      const where = instance?.$options?.name || instance?.$options?.__name || '';
      send('vue', message, where ? `${where} (${info})` : info, stack);
      if (previous) previous(err, instance, info);
      else console.error(err);
    };
  }
}
