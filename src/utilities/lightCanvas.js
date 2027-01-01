import L from 'leaflet';

const SIZE = 64;
let sprite = null;
const glow = () => {
  if (sprite) return sprite;
  sprite = Object.assign(document.createElement('canvas'), { width: SIZE, height: SIZE });
  const ctx = sprite.getContext('2d');
  const g = ctx.createRadialGradient(SIZE / 2, SIZE / 2, 0, SIZE / 2, SIZE / 2, SIZE / 2);
  g.addColorStop(0, 'rgba(255, 214, 140, 1)');
  g.addColorStop(0.3, 'rgba(255, 176, 60, 1)');
  g.addColorStop(0.42, 'rgba(255, 140, 36, 0.35)');
  g.addColorStop(1, 'rgba(255, 110, 20, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, SIZE, SIZE);
  return sprite;
};

// Chaque point est un halo, et les halos s'additionnent : une zone dense vire au blanc, comme une ville vue de l'espace
export const LightCanvas = L.Canvas.extend({
  _updateCircle(layer) {
    if (!this._drawing || layer._empty()) return;
    const ctx = this._ctx;
    const r = layer._radius;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = layer.options.light;
    ctx.drawImage(glow(), layer._point.x - r, layer._point.y - r, r * 2, r * 2);
    ctx.restore();
  },
});
