import { isIOS } from './pwa';

// Android : vibration courte. iOS (Safari 18+) n'a pas d'API : basculer un <input switch> produit le retour haptique
// natif de l'interrupteur. Les deux ne marchent que pendant un geste (tap, fin de glissé).
export const haptic = () => {
  try {
    if (navigator.vibrate) {
      navigator.vibrate(10);
      return;
    }
    if (!isIOS()) return;
    const label = document.createElement('label');
    label.ariaHidden = 'true';
    label.style.display = 'none';
    const input = document.createElement('input');
    input.type = 'checkbox';
    input.setAttribute('switch', '');
    label.appendChild(input);
    document.head.appendChild(label);
    label.click();
    label.remove();
  } catch {}
};

const TICK = '.bottom-nav__tab, .ios-segmented > :is(button, a), .view-toggle, .map-ctrl-btn';
export const startTapHaptics = () => {
  document.addEventListener('click', (e) => {
    // clic simulé par haptic() lui-même sur iOS
    if (!e.isTrusted) return;
    const el = e.target.closest?.('button, a, label');
    if (el && !el.disabled && (el.matches(TICK) || el.querySelector('.ios-switch'))) haptic();
  });
};
