import L from 'leaflet';
import { icon as faIcon } from '@fortawesome/fontawesome-svg-core';
import { desktopQuery } from '@/utilities/deskPanel';

// Tous les spots de la carte générale sur un seul canvas : lumières (ou petits points) et pastilles.
// Aucun objet Leaflet ni élément HTML par spot, c'est ce qui faisait ramer les téléphones.
// Un spot = [lat, lon, n, quoi] ; quoi = le spot complet, l'icône de son type, ou rien.

const TYPES_FROM = desktopQuery.matches ? 7 : 6; // l'icône des types connus, dès le premier zoom sur le pays
const PINS_FROM = 9; // puis l'épingle des autres spots
export const GROUPS_FROM = 16; // tout près, le groupe sert à séparer les spots posés au même endroit
const MAX_PIXELS = 12e6; // au-delà, iOS peut refuser le canvas

const canvasOf = (size) => Object.assign(document.createElement('canvas'), { width: size, height: size });

// Une image par taille, en pixels de l'écran : copiée telle quelle, bien plus vite que redimensionnée à chaque spot
const glows = new Map();
const glow = (size) => {
  if (glows.has(size)) return glows.get(size);
  const half = size / 2;
  const c = canvasOf(size);
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(half, half, 0, half, half, half);
  g.addColorStop(0, 'rgba(255, 214, 140, 1)');
  g.addColorStop(0.3, 'rgba(255, 176, 60, 1)');
  g.addColorStop(0.42, 'rgba(255, 140, 36, 0.35)');
  g.addColorStop(1, 'rgba(255, 110, 20, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  glows.set(size, c);
  return c;
};

const sprites = new Map();
const sprite = (key, size, paint) => {
  if (!sprites.has(key)) {
    const c = canvasOf(Math.ceil(size * 2));
    const ctx = c.getContext('2d');
    ctx.scale(2, 2);
    ctx.translate(size / 2, size / 2);
    paint(ctx);
    sprites.set(key, c);
  }
  return sprites.get(key);
};
const disc = (ctx, r, color) => { ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.fillStyle = color; ctx.fill(); };

const dotSprite = (r, color) => sprite(`dot:${r}:${color}`, r * 2 + 4, (ctx) => { disc(ctx, r + 0.5, 'rgba(20, 16, 10, 0.7)'); disc(ctx, r - 0.5, color); });

// Même dessin que .map-dot (map.scss)
const PIN = 44;
const pinSprite = ({ icon, color, ring, faded }) => sprite(`pin:${icon}:${color}:${ring}:${faded}`, PIN, (ctx) => {
  if (faded) ctx.globalAlpha = 0.4;
  if (ring) { ctx.save(); ctx.globalAlpha *= 0.45; disc(ctx, 16, ring); ctx.restore(); }
  ctx.save();
  ctx.shadowColor = 'rgba(0, 0, 0, 0.7)';
  ctx.shadowBlur = 8;
  ctx.shadowOffsetY = 2;
  disc(ctx, 13, '#000');
  ctx.restore();
  disc(ctx, 11, faded ? '#777' : color);
  const glyph = (name) => faIcon({ prefix: 'fas', iconName: name })?.icon;
  const [w, h, , , path] = glyph((icon || 'map-pin').replace(/^fa-/, '')) || glyph('map-pin');
  const k = 12 / Math.max(w, h);
  ctx.scale(k, k);
  ctx.translate(-w / 2, -h / 2);
  ctx.fillStyle = '#fff';
  ctx.fill(new Path2D([path].flat().join(' ')));
});

const dotRadius = (zoom) => Math.min(5.5, Math.max(2.3, zoom * 0.65 - 1.5));
const dotHeat = (n) => (n >= 30 ? '#ff375f' : n >= 6 ? '#ff7a1a' : '#ffb01f');
const iconOf = ([, , , what]) => (typeof what === 'string' ? what : what?.categoryIcon);

export const SpotCanvas = L.Renderer.extend({
  // look(quoi) : { icon, color, ring, faded, emoji } d'une pastille
  options: { pane: 'dotPane', padding: 0.3, look: null },

  _initContainer() {
    this._container = document.createElement('canvas');
    this._container.style.pointerEvents = 'none'; // les touches sont lues par la carte, voir hit()
    this._ctx = this._container.getContext('2d');
  },
  _destroyContainer() {
    this._container.remove();
    delete this._container;
    delete this._ctx;
  },
  getEvents() {
    return { ...L.Renderer.prototype.getEvents.call(this), move: this._onMove };
  },
  // un moveend suit toujours : dessiner ici ferait le travail deux fois
  _reset() {},

  setSpots(spots, { night = false, grouped = false, main = null } = {}) {
    // seule la vue large autour de l'écran a changé : ce qui est dessiné reste juste
    const same = main && main === this._main && night === this._night && grouped === this._grouped && this._level === Math.round(this._map?.getZoom()) && this._within(main.bbox);
    this._main = main;
    this._night = night;
    this._grouped = grouped;
    this._spots = spots;
    const n = spots.length;
    this._x = new Float64Array(n);
    this._y = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      const sin = Math.sin((Math.min(85.05, Math.max(-85.05, spots[i][0])) * Math.PI) / 180);
      this._x[i] = ((spots[i][1] + 180) / 360) * 256;
      this._y[i] = (0.5 - Math.log((1 + sin) / (1 - sin)) / (4 * Math.PI)) * 256;
    }
    this.restyle();
    if (this._map && !this._map._animatingZoom && !same) this._draw();
  },
  _within([s, w, n, e]) {
    if (!this._bounds) return false;
    const a = this._map.layerPointToLatLng(this._bounds.min), b = this._map.layerPointToLatLng(this._bounds.max);
    return b.lat >= s && a.lng >= w && a.lat <= n && b.lng <= e;
  },

  // Tailles et pastilles du zoom affiché ; le dessin suit au moveend
  restyle() {
    this._level = Math.round(this._map?.getZoom() ?? 6);
    this._styles = new Map();
    this._placePins();
  },

  _styleOf(n) {
    let s = this._styles.get(n);
    if (!s) {
      const zoom = this._level, log = Math.log10(n);
      if (this._night) {
        // vue de loin, tout le pays est couvert : la base baisse pour que seules les zones denses brillent
        const base = !this._grouped ? 0.95 : zoom < 7 ? 0.5 : zoom < 8 ? 0.65 : 0.85;
        s = { r: dotRadius(zoom) * 2.2 * (1 + Math.min(0.5, log * 0.25)), light: Math.min(1, base + log * 0.3) };
      } else s = { r: Math.round((dotRadius(zoom) + Math.min(1.2, log * 0.6)) * 2) / 2, color: dotHeat(n) };
      this._styles.set(n, s);
    }
    return s;
  },

  // Pastilles espacées à l'écran : les spots qui n'ont pas la place restent des lumières
  _placePins() {
    this._pins = [];
    const zoom = this._level;
    if (!this._night || !this._spots || zoom < TYPES_FROM || zoom >= GROUPS_FROM) return;
    const scale = 2 ** zoom;
    const near = zoom >= 12 ? 14 : zoom >= 9 ? 26 : zoom >= 8 ? 32 : 40;
    const far = zoom >= 12 ? 14 : 36;
    const cell = Math.max(near, far);
    const grid = new Map();
    const place = (i, gap) => {
      const x = this._x[i] * scale, y = this._y[i] * scale;
      const cx = Math.floor(x / cell), cy = Math.floor(y / cell);
      for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) {
        for (const o of grid.get((cx + dx) * 1e8 + cy + dy) || []) if (Math.max(Math.abs(o.x - x), Math.abs(o.y - y)) < gap) return;
      }
      const key = cx * 1e8 + cy;
      if (!grid.has(key)) grid.set(key, []);
      grid.get(key).push({ x, y });
      this._pins.push(i);
    };
    this._spots.forEach((s, i) => { if (iconOf(s)) place(i, near); });
    if (zoom >= PINS_FROM) this._spots.forEach((s, i) => { if (!iconOf(s) && s[2] === 1) place(i, far); });
  },

  // Glissement ou pincement : on redessine dès que le canvas ne couvre plus l'écran, sans attendre que le doigt se lève
  _onMove() {
    const map = this._map;
    if (!this._bounds || map._animatingZoom) return;
    const zoom = map.getZoom(), size = map.getSize();
    const off = map.project(this._center, zoom).subtract(map.project(map.getCenter(), zoom));
    const half = size.multiplyBy((0.5 + this.options.padding) * map.getZoomScale(zoom, this._zoom));
    if (Math.abs(off.x) + size.x / 2 > half.x + 1 || Math.abs(off.y) + size.y / 2 > half.y + 1) this._update();
  },

  _update() {
    if (this._map._animatingZoom && this._bounds) return;
    L.Renderer.prototype._update.call(this);
    this._origin = this._map.getPixelOrigin();
    const size = this._bounds.getSize(), c = this._container;
    this._scale = Math.min(window.devicePixelRatio || 1, 2, Math.sqrt(MAX_PIXELS / Math.max(1, size.x * size.y)));
    const w = Math.round(size.x * this._scale), h = Math.round(size.y * this._scale);
    if (c.width !== w || c.height !== h) {
      c.width = w;
      c.height = h;
      c.style.width = `${size.x}px`;
      c.style.height = `${size.y}px`;
    }
    L.DomUtil.setPosition(c, this._bounds.min);
    this._draw();
  },

  _draw() {
    const ctx = this._ctx;
    if (!ctx || !this._bounds) return;
    const { min, max } = this._bounds, m = this._scale;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, this._container.width, this._container.height);
    if (!this._spots?.length) return;
    ctx.setTransform(m, 0, 0, m, -min.x * m, -min.y * m);
    // repère du dernier _update : des spots peuvent arriver pendant que le doigt bouge la carte
    const scale = this._map.options.crs.scale(this._zoom) / 256;
    const origin = this._origin;
    const out = (x, y, r) => x < min.x - r || x > max.x + r || y < min.y - r || y > max.y + r;

    // doigts posés, en plein dézoom : les spots prévus pour un zoom plus proche s'empilent, un seul par petite case suffit
    const crowded = this._zoom < this._level - 0.3;
    const thin = (px) => {
      const cols = Math.ceil((max.x - min.x) / px) + 3, taken = new Uint8Array(cols * (Math.ceil((max.y - min.y) / px) + 3));
      return (x, y) => {
        const k = Math.max(0, Math.floor((y - min.y) / px) + 1) * cols + Math.max(0, Math.floor((x - min.x) / px) + 1);
        return taken[k] || !(taken[k] = 1);
      };
    };
    const spotTaken = crowded && thin(5), pinTaken = crowded && thin(20);

    // les halos s'additionnent : une zone dense vire au blanc, comme une ville vue de l'espace
    if (this._night) ctx.globalCompositeOperation = 'lighter';
    if (this._night) ctx.setTransform(1, 0, 0, 1, 0, 0);
    for (let i = 0; i < this._spots.length; i++) {
      const x = this._x[i] * scale - origin.x, y = this._y[i] * scale - origin.y;
      const s = this._styleOf(this._spots[i][2]);
      if (out(x, y, s.r) || (spotTaken && spotTaken(x, y))) continue;
      if (this._night) {
        ctx.globalAlpha = s.light;
        const size = Math.round(s.r * 2 * m);
        ctx.drawImage(glow(size), Math.round((x - min.x) * m - size / 2), Math.round((y - min.y) * m - size / 2));
      } else {
        const half = s.r + 2;
        ctx.drawImage(dotSprite(s.r, s.color), x - half, y - half, half * 2, half * 2);
      }
    }
    ctx.setTransform(m, 0, 0, m, -min.x * m, -min.y * m);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
    for (const i of this._pins) {
      const x = this._x[i] * scale - origin.x, y = this._y[i] * scale - origin.y;
      if (out(x, y, PIN / 2) || (pinTaken && pinTaken(x, y))) continue;
      const look = this.options.look(this._spots[i][3]);
      ctx.drawImage(pinSprite(look), x - PIN / 2, y - PIN / 2, PIN, PIN);
      if (look.emoji) { ctx.font = '12px sans-serif'; ctx.textAlign = 'center'; ctx.fillText(look.emoji, x + 14, y - 10); }
    }
  },

  // Spot le plus proche du doigt : une pastille d'abord, sinon une lumière
  hit(point) {
    if (!this._map || !this._spots?.length) return null;
    const p = this._map.containerPointToLayerPoint(point).add(this._map.getPixelOrigin());
    const scale = this._map.options.crs.scale(this._map.getZoom()) / 256;
    const gap = (i) => Math.hypot(this._x[i] * scale - p.x, this._y[i] * scale - p.y);
    let best = null, d = 17;
    for (const i of this._pins) { const g = gap(i); if (g < d) { d = g; best = i; } }
    if (best !== null) return { spot: this._spots[best], pin: true };
    d = Infinity;
    for (let i = 0; i < this._spots.length; i++) {
      const g = gap(i);
      if (g < d && g <= this._styleOf(this._spots[i][2]).r + (this._night ? 2 : 7)) { d = g; best = i; }
    }
    return best === null ? null : { spot: this._spots[best], pin: false };
  },
});
