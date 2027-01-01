import L from 'leaflet';
import { icon as faIcon } from '@fortawesome/fontawesome-svg-core';

// Groupes et pastilles de la carte générale, dessinés sur un seul canvas : aucun élément HTML par groupe ni par spot,
// c'est ce qui faisait ramer les téléphones.
// Un spot = [lat, lon, n, quoi] ; quoi = le spot complet, l'icône de son type, ou rien. n > 1 : plusieurs spots au même endroit.

const MAX_PIXELS = 12e6; // au-delà, iOS peut refuser le canvas
const FONT = "-apple-system, BlinkMacSystemFont, 'SF Pro Text', 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif";

// La couleur dit combien il y a de spots, la taille varie peu pour laisser voir la carte
const HEAT = [[1000, '#ff375f'], [200, '#ff7a1a'], [20, '#ffb01f'], [0, '#2fb5c7']];
export const groupLook = (n) => ({
  color: HEAT.find(([min]) => n >= min)[1],
  size: Math.round(20 + Math.min(1, Math.log10(n) / 3.3) * 11),
  label: n >= 1000 ? `${(n / 1000).toFixed(n < 10000 ? 1 : 0)}k` : String(n),
});
// Vue large : beaucoup de petits groupes, juste assez espacés pour rester lisibles. De près : seulement ce qui se chevauche vraiment
export const groupRadius = (zoom) => (zoom <= 9 ? 22 : zoom <= 11 ? 16 : 10);

const canvasOf = (size) => Object.assign(document.createElement('canvas'), { width: size, height: size });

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

// Même dessin que .map-cluster (map.scss), sans le nombre
const groupSprite = (size, color) => sprite(`group:${size}:${color}`, size + 20, (ctx) => {
  const r = size / 2;
  ctx.save();
  ctx.shadowColor = 'rgba(0, 0, 0, 0.45)';
  ctx.shadowBlur = 12;
  ctx.shadowOffsetY = 4;
  disc(ctx, r, '#fff');
  ctx.restore();
  disc(ctx, r - 1.5, color);
  const light = ctx.createLinearGradient(0, -r, 0, r);
  light.addColorStop(0, 'rgba(255, 255, 255, 0.14)');
  light.addColorStop(1, 'rgba(255, 255, 255, 0)');
  disc(ctx, r - 1.5, light);
});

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

  // main : cadre du serveur qui couvre l'écran (voir stores/map.js)
  setSpots(spots, { main = null } = {}) {
    // seule la vue large autour de l'écran a changé : ce qui est dessiné reste juste
    const same = main && main === this._main && this._level === Math.round(this._map?.getZoom()) && this._within(main.bbox);
    this._main = main;
    this._spots = spots;
    const n = spots.length;
    this._x = new Float64Array(n);
    this._y = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      const sin = Math.sin((Math.min(85.05, Math.max(-85.05, spots[i][0])) * Math.PI) / 180);
      this._x[i] = ((spots[i][1] + 180) / 360) * 256;
      this._y[i] = (0.5 - Math.log((1 + sin) / (1 - sin)) / (4 * Math.PI)) * 256;
    }
    // le plus dense d'abord ; à égalité, toujours le même ordre : les groupes ne sautent pas quand d'autres spots arrivent
    this._order = Array.from({ length: n }, (_, i) => i).sort((a, b) => spots[b][2] - spots[a][2] || this._x[a] - this._x[b] || this._y[a] - this._y[b]);
    this._group();
    if (this._map && !this._map._animatingZoom && !same) this._draw();
  },
  // Regroupe de proche en proche, chaque groupe posé sur un vrai spot : aucun spot n'est perdu
  _group() {
    this._level = Math.round(this._map?.getZoom() ?? 6);
    this._groups = [];
    this._spread = null;
    if (!this._spots) return;
    const k = 2 ** this._level / groupRadius(this._level);
    const grid = new Map();
    for (const i of this._order) {
      const x = this._x[i] * k, y = this._y[i] * k, cx = Math.floor(x), cy = Math.floor(y);
      let into = null, best = 1;
      for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) {
        for (const g of grid.get((cx + dx) * 1e8 + cy + dy) || []) {
          const d = Math.hypot(g.x - x, g.y - y);
          if (d < best) { best = d; into = g; }
        }
      }
      if (into) { into.n += this._spots[i][2]; into.all.push(i); continue; }
      const g = { x, y, i, n: this._spots[i][2], all: [i] };
      const key = cx * 1e8 + cy;
      if (!grid.has(key)) grid.set(key, []);
      grid.get(key).push(g);
      this._groups.push(g);
    }
  },
  // Spots posés au même endroit, trop près pour qu'un zoom les sépare : étalés en cercle autour du groupe
  spread(group) {
    const r = Math.max(34, (group.all.length * 30) / (2 * Math.PI));
    this._spread = { group, at: group.all.map((i, k) => { const a = (k / group.all.length) * 2 * Math.PI - Math.PI / 2; return { i, dx: Math.cos(a) * r, dy: Math.sin(a) * r }; }) };
    this._draw();
  },
  _within([s, w, n, e]) {
    if (!this._bounds) return false;
    const a = this._map.layerPointToLatLng(this._bounds.min), b = this._map.layerPointToLatLng(this._bounds.max);
    return b.lat >= s && a.lng >= w && a.lat <= n && b.lng <= e;
  },

  // Glissement ou pincement : on redessine dès que le canvas ne couvre plus l'écran, sans attendre que le doigt se lève
  _onMove() {
    const map = this._map;
    if (!this._bounds || map._animatingZoom) return;
    const zoom = map.getZoom(), size = map.getSize();
    const off = map.project(this._center, zoom).subtract(map.project(map.getCenter(), zoom));
    const half = size.multiplyBy((0.5 + this.options.padding) * map.getZoomScale(zoom, this._zoom));
    if (Math.round(zoom) !== this._level || Math.abs(off.x) + size.x / 2 > half.x + 1 || Math.abs(off.y) + size.y / 2 > half.y + 1) this._update();
  },

  _update() {
    if (this._map._animatingZoom && this._bounds) return;
    L.Renderer.prototype._update.call(this);
    if (Math.round(this._zoom) !== this._level) this._group();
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
    const pin = (i, x, y) => {
      const look = this.options.look(this._spots[i][3]);
      ctx.drawImage(pinSprite(look), x - PIN / 2, y - PIN / 2, PIN, PIN);
      if (look.emoji) { ctx.font = '12px sans-serif'; ctx.fillText(look.emoji, x + 14, y - 10); }
    };
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    // du plus petit au plus gros : les gros groupes restent lisibles
    for (let j = this._groups.length - 1; j >= 0; j--) {
      const g = this._groups[j];
      const x = this._x[g.i] * scale - origin.x, y = this._y[g.i] * scale - origin.y;
      if (out(x, y, PIN / 2)) continue;
      if (g.n === 1) { pin(g.i, x, y); continue; }
      const { size, color, label } = groupLook(g.n);
      const side = size + 20;
      ctx.drawImage(groupSprite(size, color), x - side / 2, y - side / 2, side, side);
      ctx.font = `700 10px ${FONT}`;
      ctx.fillStyle = '#14100a';
      ctx.fillText(label, x, y + 0.5);
    }
    if (!this._spread) return;
    const { group, at } = this._spread;
    const x = this._x[group.i] * scale - origin.x, y = this._y[group.i] * scale - origin.y;
    ctx.beginPath();
    for (const { dx, dy } of at) { ctx.moveTo(x, y); ctx.lineTo(x + dx, y + dy); }
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.6)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    for (const { i, dx, dy } of at) pin(i, x + dx, y + dy);
  },

  // Sous le doigt : { spot } pour une pastille, { group } pour un groupe, null sinon
  hit(point) {
    if (!this._map || !this._groups?.length) return null;
    const p = this._map.containerPointToLayerPoint(point).add(this._map.getPixelOrigin());
    const scale = this._map.options.crs.scale(this._map.getZoom()) / 256;
    const gap = (i, dx = 0, dy = 0) => Math.hypot(this._x[i] * scale + dx - p.x, this._y[i] * scale + dy - p.y);
    for (const { i, dx, dy } of this._spread?.at || []) if (gap(this._spread.group.i, dx, dy) < 17) return { spot: this._spots[i] };
    let best = null, d = 20;
    for (const g of this._groups) { const v = gap(g.i); if (v < d) { d = v; best = g; } }
    if (!best) return null;
    return best.n === 1 ? { spot: this._spots[best.i] } : { group: best, spots: best.all.map((i) => this._spots[i]) };
  },
});
