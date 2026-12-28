// « En ligne » / « vu il y a … » à partir de lastActiveAt (l'API l'écrit au plus une fois par minute)
const ONLINE_MS = 5 * 60 * 1000;

export const isOnline = (at) => !!at && Date.now() - new Date(at).getTime() < ONLINE_MS;

export const activityLabel = (at) => {
  if (!at) return '';
  if (isOnline(at)) return 'Online';
  const min = Math.floor((Date.now() - new Date(at).getTime()) / 60000);
  if (min < 60) return `Active ${min} min ago`;
  const h = Math.floor(min / 60);
  if (h < 24) return `Active ${h} h ago`;
  const d = Math.floor(h / 24);
  if (d === 1) return 'Active yesterday';
  if (d < 30) return `Active ${d} days ago`;
  return `Active on ${new Date(at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}`;
};

// Fil d'activité : « 5 min », « 3 h » aujourd'hui ; heure seule les jours précédents (le jour est en en-tête)
export const feedTime = (at) => {
  const t = new Date(at);
  const min = Math.floor((Date.now() - t.getTime()) / 60000);
  if (min < 1) return 'Now';
  if (min < 60) return `${min} min`;
  if (min < 24 * 60 && t.toDateString() === new Date().toDateString()) return `${Math.floor(min / 60)} h`;
  return t.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
};

// En-tête de jour : Today, Yesterday, puis la date
export const feedDay = (at) => {
  const d = new Date(at);
  const today = new Date();
  const y = new Date(today); y.setDate(today.getDate() - 1);
  if (d.toDateString() === today.toDateString()) return 'Today';
  if (d.toDateString() === y.toDateString()) return 'Yesterday';
  const sameYear = d.getFullYear() === today.getFullYear();
  return d.toLocaleDateString('en-GB', { weekday: sameYear ? 'long' : undefined, day: 'numeric', month: 'long', year: sameYear ? undefined : 'numeric' });
};
