import * as THREE from 'three';

/**
 * Génère une texture de bruit pour le grain (asphalte, béton)
 */
const createNoiseCanvas = (width, height, opacity = 0.2) => {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    
    const imgData = ctx.createImageData(width, height);
    const data = imgData.data;
    
    for (let i = 0; i < data.length; i += 4) {
        const val = Math.floor(Math.random() * 255);
        data[i] = val;
        data[i+1] = val;
        data[i+2] = val;
        data[i+3] = opacity * 255;
    }
    
    ctx.putImageData(imgData, 0, 0);
    return canvas;
};

/**
 * Génère une texture de bâtiment style soviétique/brutaliste
 */
export const generateBuildingTexture = (index) => {
    const width = 512;
    const height = 1024;
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');

    // 1. Fond (Béton/Brique)
    const baseHue = [0, 20, 200, 0][index % 4] || 0; // Gris, Brun, Bleu gris, Gris
    const baseSat = index % 2 === 0 ? 0 : 10;
    const baseLig = 30 + Math.random() * 20;
    
    ctx.fillStyle = `hsl(${baseHue}, ${baseSat}%, ${baseLig}%)`;
    ctx.fillRect(0, 0, width, height);

    // Ajout de bruit/saleté
    ctx.drawImage(createNoiseCanvas(width, height, 0.1), 0, 0);

    // 2. Structure des fenêtres
    const rows = 10 + Math.floor(Math.random() * 10);
    const cols = 4 + Math.floor(Math.random() * 4);
    
    const winW = (width / cols) * 0.6;
    const winH = (height / rows) * 0.6;
    const gapX = (width - (cols * winW)) / (cols + 1);
    const gapY = (height - (rows * winH)) / (rows + 1);

    for (let y = 0; y < rows; y++) {
        for (let x = 0; x < cols; x++) {
            const posX = gapX + x * (winW + gapX);
            const posY = gapY + y * (winH + gapY);

            // Cadre de fenêtre
            ctx.fillStyle = '#1a1a1a';
            ctx.fillRect(posX, posY, winW, winH);

            // Vitre (éteinte ou allumée)
            const isLit = Math.random() > 0.95; // Peu de lumières
            if (isLit) {
                ctx.fillStyle = '#ffaa00';
                ctx.fillRect(posX + 2, posY + 2, winW - 4, winH - 4);
            } else {
                ctx.fillStyle = '#050505';
                ctx.fillRect(posX + 2, posY + 2, winW - 4, winH - 4);
                
                // Reflet vitre
                ctx.fillStyle = 'rgba(255,255,255,0.05)';
                ctx.beginPath();
                ctx.moveTo(posX + 2, posY + winH - 2);
                ctx.lineTo(posX + winW - 2, posY + 2);
                ctx.lineTo(posX + winW - 2, posY + winH - 2);
                ctx.fill();
            }
        }
    }

    // 3. Coulures / Salissures verticales
    ctx.globalCompositeOperation = 'multiply';
    const gradient = ctx.createLinearGradient(0, 0, 0, height);
    gradient.addColorStop(0, 'rgba(0,0,0,0.2)');
    gradient.addColorStop(1, 'rgba(0,0,0,0.8)');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, width, height);

    const texture = new THREE.CanvasTexture(canvas);
    texture.wrapS = THREE.RepeatWrapping;
    texture.wrapT = THREE.RepeatWrapping;
    return texture;
};

/**
 * Génère une texture de bâtiment style "Plattenbau" (Panneaux de béton préfabriqués)
 */
export const generateSovietPanelTexture = () => {
    const width = 512;
    const height = 1024;
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');

    // Fond béton sale
    ctx.fillStyle = '#555555';
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(createNoiseCanvas(width, height, 0.15), 0, 0);

    // Grille de panneaux
    const rows = 16;
    const cols = 8;
    const panelW = width / cols;
    const panelH = height / rows;

    ctx.strokeStyle = '#333333';
    ctx.lineWidth = 2;

    for (let y = 0; y < rows; y++) {
        for (let x = 0; x < cols; x++) {
            const px = x * panelW;
            const py = y * panelH;

            // Jointure des panneaux
            ctx.strokeRect(px, py, panelW, panelH);

            // Fenêtre au centre du panneau
            const winW = panelW * 0.5;
            const winH = panelH * 0.6;
            const wx = px + (panelW - winW) / 2;
            const wy = py + (panelH - winH) / 2;

            ctx.fillStyle = '#111111';
            ctx.fillRect(wx, wy, winW, winH);

            // Détails fenêtre (cadre blanc sale)
            ctx.strokeStyle = '#888888';
            ctx.lineWidth = 1;
            ctx.strokeRect(wx, wy, winW, winH);
            
            // Barre centrale fenêtre
            ctx.beginPath();
            ctx.moveTo(wx + winW/2, wy);
            ctx.lineTo(wx + winW/2, wy + winH);
            ctx.stroke();

            // Quelques fenêtres cassées ou condamnées
            if (Math.random() > 0.9) {
                ctx.fillStyle = '#2a2a2a'; // Planche
                ctx.fillRect(wx, wy, winW, winH);
            }
        }
    }

    // Coulures de rouille/crasse sous les fenêtres
    ctx.globalCompositeOperation = 'multiply';
    for (let y = 0; y < rows; y++) {
        for (let x = 0; x < cols; x++) {
            if (Math.random() > 0.3) {
                const px = x * panelW + panelW/2;
                const py = y * panelH + panelH/2 + panelH*0.3;
                const grad = ctx.createLinearGradient(px, py, px, py + panelH);
                grad.addColorStop(0, 'rgba(50, 30, 20, 0.8)');
                grad.addColorStop(1, 'rgba(50, 30, 20, 0)');
                ctx.fillStyle = grad;
                ctx.fillRect(px - 10, py, 20, panelH);
            }
        }
    }

    const texture = new THREE.CanvasTexture(canvas);
    texture.wrapS = THREE.RepeatWrapping;
    texture.wrapT = THREE.RepeatWrapping;
    return texture;
};

/**
 * Génère une texture de bâtiment en briques sales
 */
export const generateSovietBrickTexture = () => {
    const width = 512;
    const height = 1024;
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');

    // Fond brique rouge/brun terne
    ctx.fillStyle = '#5a3a30';
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(createNoiseCanvas(width, height, 0.2), 0, 0);

    // Motif briques
    const brickH = 10;
    const brickW = 20;
    
    ctx.fillStyle = 'rgba(0,0,0,0.2)';
    for (let y = 0; y < height; y += brickH) {
        const offset = (y / brickH) % 2 === 0 ? 0 : brickW / 2;
        for (let x = -brickW; x < width; x += brickW) {
            if (Math.random() > 0.1) {
                ctx.fillRect(x + offset, y, brickW - 2, brickH - 2);
            }
        }
    }

    // Fenêtres étroites
    const rows = 12;
    const cols = 6;
    const winW = 40;
    const winH = 60;
    const gapX = (width - (cols * winW)) / (cols + 1);
    const gapY = (height - (rows * winH)) / (rows + 1);

    for (let y = 0; y < rows; y++) {
        for (let x = 0; x < cols; x++) {
            const wx = gapX + x * (winW + gapX);
            const wy = gapY + y * (winH + gapY);

            ctx.fillStyle = '#000000';
            ctx.fillRect(wx, wy, winW, winH);
            
            // Rebord fenêtre
            ctx.fillStyle = '#444444';
            ctx.fillRect(wx - 2, wy + winH, winW + 4, 5);
        }
    }

    // Salissures massives (bas des murs)
    const grad = ctx.createLinearGradient(0, height, 0, height - 300);
    grad.addColorStop(0, 'rgba(0,0,0,0.9)');
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);

    const texture = new THREE.CanvasTexture(canvas);
    texture.wrapS = THREE.RepeatWrapping;
    texture.wrapT = THREE.RepeatWrapping;
    return texture;
};

/**
 * Génère une texture de mousse pour le sol
 */
export const generateMossTexture = () => {
    const width = 256;
    const height = 256;
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');

    // Fond transparent
    ctx.clearRect(0, 0, width, height);

    // Taches de mousse
    for (let i = 0; i < 50; i++) {
        const x = Math.random() * width;
        const y = Math.random() * height;
        const r = 10 + Math.random() * 30;
        
        const grad = ctx.createRadialGradient(x, y, 0, x, y, r);
        grad.addColorStop(0, `rgba(${40 + Math.random()*40}, ${60 + Math.random()*40}, 30, 0.8)`);
        grad.addColorStop(0.5, `rgba(${30 + Math.random()*30}, ${50 + Math.random()*30}, 20, 0.4)`);
        grad.addColorStop(1, 'rgba(0,0,0,0)');
        
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fill();
    }
    
    // Bruit pour le détail
    ctx.globalCompositeOperation = 'source-atop';
    ctx.drawImage(createNoiseCanvas(width, height, 0.3), 0, 0);

    const texture = new THREE.CanvasTexture(canvas);
    texture.wrapS = THREE.RepeatWrapping;
    texture.wrapT = THREE.RepeatWrapping;
    return texture;
};

/**
 * Génère une texture de route asphaltée avec détails
 */
export const generateRoadTexture = () => {
    const width = 512;
    const height = 1024;
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');

    // Asphalte de base
    ctx.fillStyle = '#222222';
    ctx.fillRect(0, 0, width, height);

    // Bruit fort pour le grain
    ctx.drawImage(createNoiseCanvas(width, height, 0.15), 0, 0);

    // Fissures (lignes aléatoires)
    ctx.strokeStyle = '#111111';
    ctx.lineWidth = 2;
    for(let i=0; i<5; i++) {
        ctx.beginPath();
        ctx.moveTo(Math.random() * width, Math.random() * height);
        ctx.lineTo(Math.random() * width, Math.random() * height);
        ctx.stroke();
    }

    const texture = new THREE.CanvasTexture(canvas);
    texture.wrapS = THREE.RepeatWrapping;
    texture.wrapT = THREE.RepeatWrapping;
    texture.repeat.set(1, 10); // Répétition le long de la route
    return texture;
};

const overlayNoise = (ctx, width, height, opacity = 0.08) => {
    ctx.save();
    ctx.globalAlpha = opacity;
    ctx.drawImage(createNoiseCanvas(width, height, 1), 0, 0);
    ctx.restore();
};

// Coulures : faisceaux de traînées fines, plus sombres en haut, qui ondulent un peu en descendant
const addDrips = (ctx, width, height, count = 20, color = 'rgba(10,8,6,') => {
    ctx.save();
    ctx.lineCap = 'round';
    for (let i = 0; i < count; i++) {
        const x0 = Math.random() * width;
        const startY = Math.random() * height * 0.35;
        const len = height * (0.25 + Math.random() * 0.65);
        const strands = 3 + Math.floor(Math.random() * 7);
        for (let k = 0; k < strands; k++) {
            let x = x0 + (Math.random() - 0.5) * 18;
            const l = len * (0.4 + Math.random() * 0.6);
            const grad = ctx.createLinearGradient(0, startY, 0, startY + l);
            grad.addColorStop(0, color + (0.18 + Math.random() * 0.22) + ')');
            grad.addColorStop(1, color + '0)');
            ctx.strokeStyle = grad;
            ctx.lineWidth = 0.8 + Math.random() * 2.6;
            ctx.beginPath(); ctx.moveTo(x, startY);
            for (let y = startY; y < startY + l; y += 12) { x += (Math.random() - 0.5) * 1.6; ctx.lineTo(x, y); }
            ctx.stroke();
        }
    }
    ctx.restore();
};

// Peinture écaillée : grappes de petits éclats (plâtre dessous, bord de peinture clair, ombre portée)
const addPeeling = (ctx, bctx, width, height, clusters = 6) => {
    for (let c = 0; c < clusters; c++) {
        const cx = Math.random() * width, cy = Math.random() * height;
        const spread = 18 + Math.random() * 50;
        const flakes = 14 + Math.floor(Math.random() * 30);
        for (let f = 0; f < flakes; f++) {
            const r = (Math.random() + Math.random()) / 2; // concentré au centre
            const ang = Math.random() * Math.PI * 2;
            const px = cx + Math.cos(ang) * r * spread, py = cy + Math.sin(ang) * r * spread * 0.8;
            const pr = 2 + Math.random() * (10 - r * 6);
            const pts = [];
            const n = 6 + Math.floor(Math.random() * 4);
            for (let a = 0; a < n; a++) {
                const t = (a / n) * Math.PI * 2;
                const rr = pr * (0.45 + Math.random() * 0.75);
                pts.push([px + Math.cos(t) * rr, py + Math.sin(t) * rr * (0.6 + Math.random() * 0.5)]);
            }
            const path = () => { ctx.beginPath(); pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.closePath(); };
            // plâtre clair sous la peinture, fine ombre sous le bord décollé
            ctx.save(); ctx.translate(0.6, 1); path(); ctx.fillStyle = 'rgba(30,24,18,0.22)'; ctx.fill(); ctx.restore();
            const v = 196 + Math.random() * 24;
            path(); ctx.fillStyle = `rgba(${v},${v - 6},${v - 18},0.9)`; ctx.fill();
            ctx.strokeStyle = 'rgba(60,50,38,0.25)'; ctx.lineWidth = 0.6; ctx.stroke();
            bctx.beginPath(); pts.forEach(([x, y], i) => (i ? bctx.lineTo(x, y) : bctx.moveTo(x, y))); bctx.closePath();
            bctx.fillStyle = '#5a5a5a'; bctx.fill();
        }
    }
};

// Moisissure : semis de points sombres verdâtres, en bas de mur surtout
const addMould = (ctx, width, top, bottom, patches = 4) => {
    ctx.save();
    ctx.globalCompositeOperation = 'multiply';
    for (let p = 0; p < patches; p++) {
        const cx = Math.random() * width, cy = top + Math.random() * (bottom - top);
        const rad = 25 + Math.random() * 60;
        for (let i = 0; i < 260; i++) {
            const r = Math.pow(Math.random(), 1.8) * rad, a = Math.random() * Math.PI * 2;
            ctx.fillStyle = `rgba(${40 + Math.random() * 20},${48 + Math.random() * 20},${30 + Math.random() * 10},${0.15 + Math.random() * 0.3})`;
            const s = 0.8 + Math.random() * 2.4;
            ctx.beginPath(); ctx.arc(cx + Math.cos(a) * r, cy + Math.sin(a) * r * 0.7, s, 0, Math.PI * 2); ctx.fill();
        }
    }
    ctx.restore();
};

export const generateHospitalWallTexture = (size = 512) => {
    const w = size, h = size;
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const ctx = c.getContext('2d');
    const bc = document.createElement('canvas'); bc.width = w; bc.height = h;
    const bctx = bc.getContext('2d');

    const uppers = ['#cdccc0', '#c6cec4', '#c8cccd', '#d0cabf'];
    const dados = ['#6f847c', '#6d7b84', '#7c8a72', '#7f8f96'];
    const stripes = ['#9c3b44', '#3a6ea5', '#c8952a', '#4a8a6a'];
    const upper = uppers[Math.floor(Math.random() * uppers.length)];
    const dado = dados[Math.floor(Math.random() * dados.length)];
    const dadoTop = Math.floor(h * 0.62);

    bctx.fillStyle = '#808080'; bctx.fillRect(0, 0, w, h);

    ctx.fillStyle = upper; ctx.fillRect(0, 0, w, dadoTop);
    ctx.fillStyle = dado; ctx.fillRect(0, dadoTop, w, h - dadoTop);

    ctx.fillStyle = stripes[Math.floor(Math.random() * stripes.length)];
    ctx.fillRect(0, dadoTop - 6, w, 6);
    ctx.fillStyle = 'rgba(0,0,0,0.25)';
    ctx.fillRect(0, dadoTop, w, 2);

    let g = ctx.createLinearGradient(0, h, 0, h - 130);
    g.addColorStop(0, 'rgba(18,16,12,0.6)'); g.addColorStop(1, 'rgba(18,16,12,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
    g = ctx.createLinearGradient(0, 0, 0, 90);
    g.addColorStop(0, 'rgba(25,22,16,0.4)'); g.addColorStop(1, 'rgba(25,22,16,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);

    addDrips(ctx, w, dadoTop, 7, 'rgba(60,45,25,');

    addPeeling(ctx, bctx, w, dadoTop, 5 + Math.floor(Math.random() * 3));
    addMould(ctx, w, dadoTop - h * 0.1, h, 3);

    ctx.strokeStyle = 'rgba(20,20,20,0.22)';
    for (let i = 0; i < 14; i++) {
        ctx.lineWidth = 2 + Math.random() * 4;
        const yy = dadoTop + Math.random() * (h - dadoTop);
        const xx = Math.random() * w, len = 20 + Math.random() * 70;
        ctx.beginPath(); ctx.moveTo(xx, yy);
        ctx.lineTo(xx + len, yy + (Math.random() - 0.5) * 6); ctx.stroke();
    }

    ctx.globalCompositeOperation = 'multiply';
    for (let i = 0; i < 6; i++) {
        const x = Math.random() * w, y = Math.random() * dadoTop, r = 30 + Math.random() * 70;
        const gg = ctx.createRadialGradient(x, y, 0, x, y, r);
        gg.addColorStop(0, 'rgba(70,60,35,0.45)'); gg.addColorStop(1, 'rgba(70,60,35,0)');
        ctx.fillStyle = gg; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
    }
    ctx.globalCompositeOperation = 'source-over';
    overlayNoise(ctx, w, h, 0.04);
    overlayNoise(bctx, w, h, 0.08);

    const map = new THREE.CanvasTexture(c);
    const bump = new THREE.CanvasTexture(bc);
    [map, bump].forEach(t => { t.wrapS = t.wrapT = THREE.RepeatWrapping; });
    return { map, bump };
};

export const generateLinoleumTexture = () => {
    const w = 512, h = 512;
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const ctx = c.getContext('2d');
    // rugosité (canal vert) : linoléum mat, flaques et traces humides presque lisses -> reflets de la lampe
    const rc = document.createElement('canvas'); rc.width = w; rc.height = h;
    const rctx = rc.getContext('2d');
    rctx.fillStyle = 'rgb(200,200,200)'; rctx.fillRect(0, 0, w, h);
    const bc = document.createElement('canvas'); bc.width = w; bc.height = h;
    const bctx = bc.getContext('2d');

    ctx.fillStyle = '#a9a89c'; ctx.fillRect(0, 0, w, h);
    bctx.fillStyle = '#888'; bctx.fillRect(0, 0, w, h);

    for (let i = 0; i < 9000; i++) {
        const x = Math.random() * w, y = Math.random() * h;
        const s = 0.6 + Math.random() * 1.6;
        const v = Math.random();
        ctx.fillStyle = v < 0.4 ? 'rgba(120,118,108,0.5)'
            : v < 0.7 ? 'rgba(150,148,138,0.5)'
            : v < 0.9 ? 'rgba(90,88,80,0.5)'
            : 'rgba(70,80,75,0.4)';
        ctx.fillRect(x, y, s, s);
    }

    const tile = 128;
    ctx.strokeStyle = 'rgba(40,40,38,0.5)'; ctx.lineWidth = 2;
    bctx.strokeStyle = '#3a3a3a'; bctx.lineWidth = 2;
    for (let x = 0; x <= w; x += tile) {
        ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, h); ctx.stroke();
        bctx.beginPath(); bctx.moveTo(x, 0); bctx.lineTo(x, h); bctx.stroke();
    }
    for (let y = 0; y <= h; y += tile) {
        ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke();
        bctx.beginPath(); bctx.moveTo(0, y); bctx.lineTo(w, y); bctx.stroke();
    }

    ctx.globalCompositeOperation = 'multiply';
    for (let i = 0; i < 11; i++) {
        const x = Math.random() * w, y = Math.random() * h, r = 25 + Math.random() * 80;
        const g = ctx.createRadialGradient(x, y, 0, x, y, r);
        const wet = Math.random() > 0.5;
        g.addColorStop(0, wet ? 'rgba(25,25,22,0.3)' : 'rgba(60,55,45,0.22)');
        g.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
        if (wet) {
            const rg = rctx.createRadialGradient(x, y, 0, x, y, r * 0.9);
            rg.addColorStop(0, 'rgba(40,40,40,0.95)'); rg.addColorStop(0.7, 'rgba(70,70,70,0.6)'); rg.addColorStop(1, 'rgba(200,200,200,0)');
            rctx.fillStyle = rg; rctx.beginPath(); rctx.arc(x, y, r, 0, Math.PI * 2); rctx.fill();
        }
    }
    ctx.strokeStyle = 'rgba(20,20,18,0.3)';
    for (let i = 0; i < 10; i++) {
        ctx.lineWidth = 1 + Math.random() * 3;
        const x = Math.random() * w, y = Math.random() * h, r = 20 + Math.random() * 60, a0 = Math.random() * 6;
        ctx.beginPath(); ctx.arc(x, y, r, a0, a0 + 1 + Math.random() * 2); ctx.stroke();
    }
    ctx.globalCompositeOperation = 'source-over';
    overlayNoise(ctx, w, h, 0.05);
    overlayNoise(rctx, w, h, 0.12);

    const map = new THREE.CanvasTexture(c);
    const bump = new THREE.CanvasTexture(bc);
    const rough = new THREE.CanvasTexture(rc);
    [map, bump, rough].forEach(t => { t.wrapS = t.wrapT = THREE.RepeatWrapping; });
    return { map, bump, rough };
};

// Sol d'une travée entière (pas de répétition à l'intérieur) : dalles vinyle de 30 cm aux teintes qui varient,
// chemin usé au centre, crasse le long des murs, dalles arrachées, flaques (rugosité basse = reflets de la lampe).
// widthM x lengthM = taille réelle couverte ; pxPerM = finesse.
export const generateCorridorFloorTexture = (widthM, lengthM, pxPerM = 160) => {
    const w = Math.round(widthM * pxPerM), h = Math.round(lengthM * pxPerM);
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const ctx = c.getContext('2d');
    const rc = document.createElement('canvas'); rc.width = w; rc.height = h;
    const rctx = rc.getContext('2d');
    const tile = 0.3 * pxPerM;
    const palettes = [
        ['#a7a395', '#9c998c', '#b1ad9f'],
        ['#9aa29c', '#8f9791', '#a6ada6'],
        ['#a99f8e', '#9e9584', '#b3aa98'],
    ];
    const pal = palettes[Math.floor(Math.random() * palettes.length)];
    const accent = Math.random() > 0.5 ? '#6f6a5f' : '#5d6660';

    // dalles
    rctx.fillStyle = 'rgb(205,205,205)'; rctx.fillRect(0, 0, w, h);
    const cols = Math.ceil(w / tile), rows = Math.ceil(h / tile);
    for (let ty = 0; ty < rows; ty++) {
        for (let tx = 0; tx < cols; tx++) {
            const x = tx * tile, y = ty * tile;
            const missing = Math.random() > 0.985;
            if (missing) {
                // dalle arrachée : chape de béton, colle noircie sur les bords
                ctx.fillStyle = '#4b4943'; ctx.fillRect(x, y, tile, tile);
                ctx.strokeStyle = 'rgba(20,18,14,0.6)'; ctx.lineWidth = 3; ctx.strokeRect(x + 2, y + 2, tile - 4, tile - 4);
                rctx.fillStyle = 'rgb(235,235,235)'; rctx.fillRect(x, y, tile, tile);
                continue;
            }
            ctx.fillStyle = (tx + ty) % 7 === 0 && Math.random() > 0.4 ? accent : pal[Math.floor(Math.random() * pal.length)];
            ctx.fillRect(x, y, tile, tile);
            const j = (Math.random() - 0.5) * 0.12; // nuance propre à chaque dalle
            ctx.fillStyle = j > 0 ? `rgba(255,250,235,${j})` : `rgba(15,12,8,${-j})`;
            ctx.fillRect(x, y, tile, tile);
            // coin décollé ou fissuré de temps en temps
            if (Math.random() > 0.93) {
                ctx.strokeStyle = 'rgba(25,22,18,0.45)'; ctx.lineWidth = 1.2;
                ctx.beginPath();
                const sx = x + Math.random() * tile, sy = y;
                ctx.moveTo(sx, sy);
                let cx = sx, cy = sy;
                for (let k = 0; k < 5; k++) { cx += (Math.random() - 0.5) * tile * 0.4; cy += tile / 5; ctx.lineTo(cx, cy); }
                ctx.stroke();
            }
        }
    }
    // mouchetures du vinyle
    const speck = Math.round(w * h * 0.018);
    for (let i = 0; i < speck; i++) {
        const v = Math.random();
        ctx.fillStyle = v < 0.5 ? 'rgba(70,66,58,0.35)' : v < 0.85 ? 'rgba(200,196,184,0.3)' : 'rgba(40,46,44,0.35)';
        ctx.fillRect(Math.random() * w, Math.random() * h, 1 + Math.random() * 1.5, 1 + Math.random() * 1.5);
    }
    // joints
    ctx.strokeStyle = 'rgba(35,33,28,0.45)'; ctx.lineWidth = 1.5;
    for (let x = 0; x <= w; x += tile) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, h); ctx.stroke(); }
    for (let y = 0; y <= h; y += tile) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke(); }

    // chemin usé au centre (plus clair et plus mat), crasse accumulée le long des murs
    let g = ctx.createLinearGradient(0, 0, w, 0);
    g.addColorStop(0, 'rgba(22,19,14,0.55)'); g.addColorStop(0.18, 'rgba(22,19,14,0.12)');
    g.addColorStop(0.5, 'rgba(255,250,235,0.06)');
    g.addColorStop(0.82, 'rgba(22,19,14,0.12)'); g.addColorStop(1, 'rgba(22,19,14,0.55)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
    // débris et poussière au pied des murs
    for (let i = 0; i < Math.round(h * 1.2); i++) {
        const side = Math.random() > 0.5 ? 1 : 0;
        const d = Math.pow(Math.random(), 2.5) * w * 0.2;
        const x = side ? w - d : d;
        ctx.fillStyle = `rgba(${40 + Math.random() * 60},${36 + Math.random() * 50},${30 + Math.random() * 40},${0.25 + Math.random() * 0.4})`;
        const sz = 1 + Math.random() * 3.5;
        ctx.fillRect(x, Math.random() * h, sz, sz * (0.5 + Math.random()));
    }
    // taches et flaques, de formes irrégulières (plusieurs disques fondus)
    const blot = (target, x, y, r, color, n = 6) => {
        for (let k = 0; k < n; k++) {
            const ox = x + (Math.random() - 0.5) * r, oy = y + (Math.random() - 0.5) * r * 1.6;
            const rr = r * (0.35 + Math.random() * 0.55);
            const gg = target.createRadialGradient(ox, oy, 0, ox, oy, rr);
            gg.addColorStop(0, color(1)); gg.addColorStop(0.6, color(0.6)); gg.addColorStop(1, color(0));
            target.fillStyle = gg; target.beginPath(); target.arc(ox, oy, rr, 0, Math.PI * 2); target.fill();
        }
    };
    const puddles = 2 + Math.floor(Math.random() * 3);
    for (let i = 0; i < puddles; i++) {
        const x = w * (0.15 + Math.random() * 0.7), y = Math.random() * h, r = pxPerM * (0.25 + Math.random() * 0.45);
        blot(ctx, x, y, r, (a) => `rgba(28,26,20,${0.35 * a})`);
        blot(rctx, x, y, r * 0.9, (a) => `rgba(25,25,25,${0.95 * a})`);
    }
    const stains = 4 + Math.floor(Math.random() * 5);
    for (let i = 0; i < stains; i++) {
        const x = Math.random() * w, y = Math.random() * h, r = pxPerM * (0.1 + Math.random() * 0.3);
        blot(ctx, x, y, r, (a) => `rgba(${70 + Math.random() * 30},55,30,${0.22 * a})`, 4);
    }
    overlayNoise(ctx, w, h, 0.04);
    overlayNoise(rctx, w, h, 0.1);

    const map = new THREE.CanvasTexture(c);
    map.colorSpace = THREE.SRGBColorSpace;
    const rough = new THREE.CanvasTexture(rc);
    return { map, rough };
};

// Relief des joints de dalles seul (grille régulière, donc invisible quand il se répète) : 4 x 4 dalles
export const generateTileGrooveBump = () => {
    const s = 256, n = 4, t = s / n;
    const c = document.createElement('canvas'); c.width = c.height = s;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#9a9a9a'; ctx.fillRect(0, 0, s, s);
    ctx.strokeStyle = '#3a3a3a'; ctx.lineWidth = 3;
    for (let i = 0; i <= n; i++) {
        ctx.beginPath(); ctx.moveTo(i * t, 0); ctx.lineTo(i * t, s); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(0, i * t); ctx.lineTo(s, i * t); ctx.stroke();
    }
    overlayNoise(ctx, s, s, 0.06);
    const bump = new THREE.CanvasTexture(c);
    bump.wrapS = bump.wrapT = THREE.RepeatWrapping;
    return bump;
};

// Porte d'hôpital : peinture usée, saleté autour de la poignée et en bas, plaque de protection métallique
export const generateDoorTexture = () => {
    const w = 256, h = 512;
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const ctx = c.getContext('2d');
    const paints = ['#b9b4a2', '#9faea2', '#a7b2b8', '#c2b79c'];
    ctx.fillStyle = paints[Math.floor(Math.random() * paints.length)]; ctx.fillRect(0, 0, w, h);
    // panneau légèrement en creux
    ctx.strokeStyle = 'rgba(0,0,0,0.18)'; ctx.lineWidth = 3; ctx.strokeRect(28, 30, w - 56, h * 0.42);
    ctx.strokeStyle = 'rgba(255,255,255,0.12)'; ctx.lineWidth = 1.5; ctx.strokeRect(31, 33, w - 62, h * 0.42 - 6);
    // crasse en bas et autour de la poignée
    let g = ctx.createLinearGradient(0, h, 0, h * 0.55);
    g.addColorStop(0, 'rgba(30,25,18,0.55)'); g.addColorStop(1, 'rgba(30,25,18,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
    g = ctx.createRadialGradient(w * 0.85, h * 0.52, 0, w * 0.85, h * 0.52, 70);
    g.addColorStop(0, 'rgba(40,32,22,0.45)'); g.addColorStop(1, 'rgba(40,32,22,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
    // plaque de protection
    ctx.fillStyle = '#7d8184'; ctx.fillRect(0, h * 0.84, w, h * 0.16);
    ctx.fillStyle = 'rgba(255,255,255,0.15)'; ctx.fillRect(0, h * 0.84, w, 2);
    ctx.strokeStyle = 'rgba(20,20,20,0.35)';
    for (let i = 0; i < 40; i++) {
        ctx.lineWidth = 0.5 + Math.random();
        const x = Math.random() * w, y = h * 0.84 + Math.random() * h * 0.16;
        ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + (Math.random() - 0.5) * 50, y + (Math.random() - 0.5) * 6); ctx.stroke();
    }
    // éraflures et éclats
    for (let i = 0; i < 60; i++) {
        ctx.strokeStyle = `rgba(${Math.random() > 0.5 ? '60,50,40' : '230,226,214'},${0.15 + Math.random() * 0.25})`;
        ctx.lineWidth = 0.5 + Math.random() * 1.2;
        const x = Math.random() * w, y = Math.random() * h * 0.84;
        ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + (Math.random() - 0.5) * 30, y + (Math.random() - 0.5) * 12); ctx.stroke();
    }
    addDrips(ctx, w, h * 0.8, 3, 'rgba(50,40,25,');
    overlayNoise(ctx, w, h, 0.05);
    const map = new THREE.CanvasTexture(c);
    map.colorSpace = THREE.SRGBColorSpace;
    return map;
};

export const generateCeilingTileTexture = () => {
    const w = 512, h = 512;
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const ctx = c.getContext('2d');
    const bc = document.createElement('canvas'); bc.width = w; bc.height = h;
    const bctx = bc.getContext('2d');

    const tiles = 4, ts = w / tiles;
    ctx.fillStyle = '#3a3a38'; ctx.fillRect(0, 0, w, h);
    bctx.fillStyle = '#555'; bctx.fillRect(0, 0, w, h);

    for (let ty = 0; ty < tiles; ty++) {
        for (let tx = 0; tx < tiles; tx++) {
            const x = tx * ts, y = ty * ts, inset = 3;
            const base = 205 + Math.random() * 22;
            ctx.fillStyle = `rgb(${base},${base - 4},${base - 14})`;
            ctx.fillRect(x + inset, y + inset, ts - inset * 2, ts - inset * 2);

            ctx.fillStyle = 'rgba(0,0,0,0.12)';
            for (let p = 0; p < 55; p++) {
                ctx.fillRect(x + inset + Math.random() * (ts - 6), y + inset + Math.random() * (ts - 6), 1, 1);
            }
            if (Math.random() > 0.7) {
                const sx = x + ts * (0.3 + Math.random() * 0.4), sy = y + ts * (0.3 + Math.random() * 0.4);
                const r = ts * (0.2 + Math.random() * 0.3);
                const g = ctx.createRadialGradient(sx, sy, 0, sx, sy, r);
                g.addColorStop(0, 'rgba(110,80,40,0.55)');
                g.addColorStop(0.7, 'rgba(130,95,50,0.25)');
                g.addColorStop(1, 'rgba(130,95,50,0)');
                ctx.fillStyle = g; ctx.beginPath(); ctx.arc(sx, sy, r, 0, Math.PI * 2); ctx.fill();
            }
            if (Math.random() > 0.85) {
                ctx.fillStyle = 'rgba(20,18,12,0.4)';
                ctx.fillRect(x + inset, y + inset, ts - inset * 2, ts - inset * 2);
            }
            bctx.fillStyle = '#c0c0c0';
            bctx.fillRect(x + inset, y + inset, ts - inset * 2, ts - inset * 2);
        }
    }
    overlayNoise(ctx, w, h, 0.03);

    const map = new THREE.CanvasTexture(c);
    const bump = new THREE.CanvasTexture(bc);
    [map, bump].forEach(t => { t.wrapS = t.wrapT = THREE.RepeatWrapping; });
    return { map, bump };
};

/**
 * Génère une texture de trottoir (dalles béton)
 */
export const generateSidewalkTexture = () => {
    const width = 256;
    const height = 256;
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');

    // Béton base
    ctx.fillStyle = '#333333';
    ctx.fillRect(0, 0, width, height);
    
    // Bruit
    ctx.drawImage(createNoiseCanvas(width, height, 0.1), 0, 0);

    // Dalles
    ctx.strokeStyle = '#111111';
    ctx.lineWidth = 2;
    const tileSize = 64;
    
    for (let x = 0; x < width; x += tileSize) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, height);
        ctx.stroke();
    }
    
    for (let y = 0; y < height; y += tileSize) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(width, y);
        ctx.stroke();
    }

    const texture = new THREE.CanvasTexture(canvas);
    texture.wrapS = THREE.RepeatWrapping;
    texture.wrapT = THREE.RepeatWrapping;
    texture.repeat.set(1, 20);
    return texture;
};
