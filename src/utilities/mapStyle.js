import { ref } from 'vue';

// Affichage de la carte choisi dans Profil > Appearance (par appareil, comme la couleur d'accent)
export const MAP_STYLES = [
  { key: 'night', label: 'City lights', hint: 'No numbers, busy areas glow (default)' },
  { key: 'groups', label: 'Groups', hint: 'Numbers show how many spots are nearby' },
];
const KEY = 'a2-map-style';
const read = () => { try { return localStorage.getItem(KEY); } catch { return null; } };
export const mapStyle = ref(MAP_STYLES.some((s) => s.key === read()) ? read() : 'night');
export const setMapStyle = (key) => {
  mapStyle.value = key;
  try { localStorage.setItem(KEY, key); } catch {}
};
