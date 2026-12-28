import { toast } from 'vue3-toastify';

// PWA installée sur iPhone / iPad : un lien https vers Maps ou Waze (window.open, target="_blank") passe par une fenêtre
// web interne avant d'ouvrir l'app. Au retour, cette fenêtre vide peut rester par-dessus la PWA et la bloquer (iOS 26).
// On ouvre donc l'app directement par son schéma, sans fenêtre. Partout ailleurs, le lien https reste le bon choix.
export const isIosPwa = () => navigator.standalone === true && navigator.maxTouchPoints > 0;

export const appUrl = (url) => {
  if (/^https:\/\/www\.google\.com\/maps/.test(url)) return url.replace('https://', 'comgooglemapsurl://');
  if (url.startsWith('https://waze.com/ul?')) return url.replace('https://waze.com/ul?', 'waze://?');
  return null;
};

const openWeb = (url) => window.open(url, '_blank', 'noopener');

// event : clic sur un lien <a> ; hors PWA iOS, le navigateur suit le lien normalement
export function openMapApp(url, event = null) {
  const direct = isIosPwa() ? appUrl(url) : null;
  if (!direct) {
    if (!event) openWeb(url);
    return;
  }
  event?.preventDefault();

  // App absente : iOS ne prévient pas la page. Si on est toujours au premier plan, on propose le site.
  let notice = null;
  const timer = setTimeout(() => {
    notice = toast.info("App didn't open? Tap here to use the website", {
      position: toast.POSITION.TOP_CENTER, autoClose: 6000, theme: 'dark', onClick: () => openWeb(url),
    });
  }, 2500);
  const onHidden = () => {
    if (!document.hidden) return;
    clearTimeout(timer);
    if (notice) toast.remove(notice);
    document.removeEventListener('visibilitychange', onHidden);
  };
  document.addEventListener('visibilitychange', onHidden);
  setTimeout(() => document.removeEventListener('visibilitychange', onHidden), 10000);

  window.location.href = direct;
}
