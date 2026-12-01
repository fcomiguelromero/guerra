// Fondo de los correos con aspecto de expediente: la mesa de mapas del Estado Mayor, de noche y con vida.
// Es un mosaico sin costuras (lo que sale por un borde entra por el contrario) para que llene pantallas anchas.
// node herramientas/fondo-expediente.mjs  → assets/fondo-expediente.svg y assets/correo-expediente.jpg
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { createRequire } from 'module';
import { figura } from '../app/monigotes.js';

const raiz = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const W = 1200, H = 1000;

// Azar con semilla: el dibujo sale igual cada vez.
let semilla = 7;
const azar = () => { semilla = (semilla * 16807) % 2147483647; return (semilla - 1) / 2147483646; };

// Pinta algo en (x, y) y, si asoma por un borde, también al otro lado: así el mosaico no tiene costuras.
const envolver = (x, y, svg, r = 140) => {
  let s = '';
  for (const dx of [0, -W, W]) for (const dy of [0, -H, H]) {
    const px = x + dx, py = y + dy;
    if (px < -r || px > W + r || py < -r || py > H + r) continue;
    s += `<g transform="translate(${px} ${py})">${svg}</g>`;
  }
  return s;
};
// Un monigote centrado en 0,0 con tamaño t.
const moni = (cual, t, o = {}, giro = 0, espejo = false) =>
  `<g transform="rotate(${giro}) scale(${(espejo ? -1 : 1) * t / 100} ${t / 100}) translate(-50 -55)">${figura(cual, o)}</g>`;

const NEON = { teal: '#5ef0d0', vio: '#8f7bff', rosa: '#ff6ad5', oro: '#ffd36a' };
const corazon = (c, k = 1) => `<path transform="scale(${k})" d="M0 -3c-2.6-3.2-7.4-1.4-6.2 2.4.9 2.7 6.2 6.1 6.2 6.1s5.3-3.4 6.2-6.1c1.2-3.8-3.6-5.6-6.2-2.4z" fill="${c}"/>`;

const capas = [];

// 1. Resplandores de color sobre la mesa.
const resplandor = (x, y, rx, ry, c, op) => envolver(x, y, `<ellipse rx="${rx}" ry="${ry}" fill="url(#halo-${c})" opacity="${op}"/>`, Math.max(rx, ry));
capas.push(resplandor(150, 250, 360, 260, 'vio', .55), resplandor(1000, 760, 380, 280, 'rosa', .32), resplandor(1060, 180, 260, 200, 'teal', .22),
  resplandor(260, 860, 300, 200, 'teal', .2), resplandor(620, 520, 340, 260, 'vio', .25));

// 2. Cuadrícula del mapa (cada 50 px, encaja con el mosaico).
let rejilla = '';
for (let x = 0; x <= W; x += 50) rejilla += `<path d="M${x} 0V${H}" />`;
for (let y = 0; y <= H; y += 50) rejilla += `<path d="M0 ${y}H${W}" />`;
capas.push(`<g stroke="#221d44" stroke-width="1" opacity=".7">${rejilla}</g>`);

// 3. Curvas de nivel, como en un mapa topográfico.
const nivel = (x, y, color, n, base, giro) => {
  let s = '';
  for (let i = 0; i < n; i++) {
    const r = base + i * 34, pts = [];
    for (let k = 0; k < 18; k++) { const a = k / 18 * Math.PI * 2, q = r * (1 + .09 * Math.sin(a * 3 + i) + .05 * Math.cos(a * 5 - i)); pts.push([Math.cos(a) * q * 1.25, Math.sin(a) * q]); }
    s += `<path d="M${pts.map((p) => p.map((v) => v.toFixed(1)).join(' ')).join(' L')} Z" fill="none" stroke="${color}" stroke-width="${i === n - 1 ? 2 : 1.4}" stroke-linejoin="round" opacity="${.25 + i * .07}"/>`;
  }
  return envolver(x, y, `<g transform="rotate(${giro})">${s}</g>`, base + n * 34 * 1.4);
};
capas.push(nivel(1090, 520, '#3f8f8a', 5, 30, 12), nivel(120, 620, '#7a4fa8', 4, 26, -20), nivel(640, 140, '#4b4c9c', 4, 22, 30));

// 4. Líneas del frente: discontinuas y onduladas, de borde a borde (empiezan y acaban a la misma altura).
const frente = (y0, amp, color, fase, ancho = 3) => {
  let d = `M-20 ${y0 + amp * Math.sin(fase)}`;
  for (let x = 0; x <= W + 20; x += 20) d += ` L${x} ${(y0 + amp * Math.sin(x / W * Math.PI * 4 + fase)).toFixed(1)}`;
  return `<path d="${d}" fill="none" stroke="${color}" stroke-width="${ancho}" stroke-dasharray="14 10" stroke-linecap="round" opacity=".55"/>`;
};
capas.push(frente(455, 26, NEON.rosa, .4), frente(965, 18, NEON.teal, 2.1, 2.5));

// 5. Reflectores cruzados en el cielo de la izquierda y de la derecha.
const haz = (x, y, giro, largo, c) => `<g transform="translate(${x} ${y}) rotate(${giro})"><path d="M-6 0 L-70 ${-largo} L70 ${-largo} L6 0 Z" fill="url(#haz-${c})"/></g>`;
// Salen de la trinchera del prusiano (abajo a la derecha) y cruzan el cielo hacia arriba.
capas.push(envolver(1010, 850, haz(0, 0, -28, 520, 'teal'), 600), envolver(1150, 850, haz(0, 0, 18, 520, 'rosa'), 600));

// 6. Flechas de avance, gruesas y translúcidas.
const flecha = (d, punta, c) => `<path d="${d}" fill="none" stroke="${c}" stroke-width="16" stroke-linecap="round" opacity=".28"/><path d="${punta}" fill="${c}" opacity=".4"/>`;
capas.push(flecha('M470 330 Q560 230 700 250', 'M692 228 L732 254 L688 272 Z', NEON.teal));
capas.push(flecha('M560 700 Q660 600 800 620', 'M792 598 L832 624 L788 642 Z', NEON.rosa));

// 7. Estrellas (por encima del mapa, como en una noche de guardia).
let estrellas = '';
for (let i = 0; i < 120; i++) {
  const x = azar() * W, y = azar() * H, r = azar() < .1 ? 1.9 : .6 + azar() * 1.1, c = azar() < .25 ? NEON.oro : '#e9e5ff';
  estrellas += envolver(x, y, `<circle r="${r.toFixed(2)}" fill="${c}" opacity="${(.3 + azar() * .6).toFixed(2)}"/>`, 4);
}
for (const [x, y, c] of [[240, 70, NEON.oro], [1010, 420, '#e9e5ff'], [560, 860, NEON.teal], [930, 70, '#e9e5ff'], [40, 300, NEON.rosa]]) {
  estrellas += envolver(x, y, `<path d="M0 -9 L2 -2 L9 0 L2 2 L0 9 L-2 2 L-9 0 L-2 -2 Z" fill="${c}" opacity=".85"/>`, 12);
}
capas.push(estrellas);

// 8. Chinchetas unidas con hilo rojo: el mapa de operaciones.
const chinchetas = [[60, 140], [250, 200], [205, 360], [960, 600], [1130, 700], [1010, 880]];
capas.push(`<g stroke="#ff4d6d" stroke-width="1.6" fill="none" opacity=".65"><path d="M60 140 L250 200 L205 360"/><path d="M960 600 L1130 700 L1010 880 Z"/></g>`);
capas.push(chinchetas.map(([x, y], i) => envolver(x, y, `<circle r="7" fill="${[NEON.rosa, NEON.oro, NEON.teal][i % 3]}"/><circle cx="-2" cy="-2" r="2.2" fill="#fff" opacity=".7"/>`, 10)).join(''));

// 9. Rosa de los vientos.
capas.push(envolver(1120, 70, `<g opacity=".75"><circle r="34" fill="none" stroke="${NEON.oro}" stroke-width="1.5" opacity=".6"/><circle r="26" fill="none" stroke="${NEON.oro}" stroke-width="1" stroke-dasharray="3 4" opacity=".6"/>
  <path d="M0 -44 L7 0 L0 44 L-7 0 Z" fill="${NEON.oro}"/><path d="M-44 0 L0 -7 L44 0 L0 7 Z" fill="${NEON.oro}" opacity=".6"/>
  <text y="-50" text-anchor="middle" font-family="Courier New, monospace" font-weight="bold" font-size="14" fill="${NEON.oro}">N</text></g>`, 60));

// 10. Sellos de tinta sueltos sobre la mesa.
const sello = (x, y, giro, txt, c) => envolver(x, y, `<g transform="rotate(${giro})" opacity=".42"><rect x="${-txt.length * 7 - 12}" y="-17" width="${txt.length * 14 + 24}" height="34" rx="6" fill="none" stroke="${c}" stroke-width="3"/>
  <rect x="${-txt.length * 7 - 7}" y="-12" width="${txt.length * 14 + 14}" height="24" rx="3" fill="none" stroke="${c}" stroke-width="1.2"/>
  <text y="6" text-anchor="middle" font-family="Courier New, monospace" font-weight="bold" font-size="17" letter-spacing="3" fill="${c}">${txt}</text></g>`, 160);
capas.push(sello(1040, 980, -12, 'ULTRASECRETO', '#ff4d6d'), sello(160, 520, 9, 'CLASIFICADO', NEON.teal));

// 11. Escenas con los monigotes.
// El americano baja en paracaídas.
capas.push(envolver(170, 120, `<g>
  <path d="M-70 -40 Q0 -120 70 -40 Z" fill="${NEON.vio}"/><path d="M-70 -40 Q-35 -70 -20 -40 Z M20 -40 Q35 -70 70 -40 Z" fill="#6b5bd6"/><path d="M-20 -40 Q0 -78 20 -40 Z" fill="${NEON.teal}"/>
  <g stroke="#b9b2e6" stroke-width="1.2"><path d="M-70 -40 L-14 16 M-20 -40 L-6 16 M20 -40 L6 16 M70 -40 L14 16"/></g>
  <g transform="translate(0 40)">${moni('usa', 70, { sinFusil: true, mira: .6 }, -6)}</g></g>`, 130));
// Un avión con la pancarta del juego.
capas.push(envolver(1255, 330, `<g transform="rotate(-6)">
  <path d="M-150 0 Q-152 -2 -150 -4" stroke="#d9d4ff" stroke-width="1" fill="none"/>
  <path d="M-12 -3 L-150 -26 L-150 26 L-12 3 Z" fill="none" stroke="#b9b2e6" stroke-width="1" opacity=".0"/>
  <rect x="-380" y="-22" width="350" height="38" rx="3" fill="#f4eedd" opacity=".92"/><path d="M-380 -22 l-18 19 l18 19 Z" fill="#f4eedd" opacity=".92"/>
  <text x="-205" y="4" text-anchor="middle" font-family="Barlow Condensed, Arial Narrow, Arial, sans-serif" font-weight="800" font-size="21" letter-spacing="1.5" fill="#2a2418">¡SÓLO PUEDE QUEDAR UNO!</text>
  <path d="M-30 -2 L0 0" stroke="#b9b2e6" stroke-width="1.4"/>
  <g><ellipse cx="34" cy="0" rx="36" ry="11" fill="${NEON.rosa}"/><path d="M14 -4 L28 -36 L44 -36 L40 -4 Z" fill="#c94aa6"/><path d="M14 4 L28 32 L40 32 L40 4 Z" fill="#c94aa6"/>
  <path d="M0 -2 L-10 -16 L-2 -16 L8 -4 Z" fill="#c94aa6"/><circle cx="48" cy="-3" r="5" fill="#2a2648"/><path d="M70 -12 V12" stroke="#e9e5ff" stroke-width="2.4" stroke-linecap="round"/>
  <circle cx="70" cy="0" r="3" fill="${NEON.oro}"/></g>
  <g fill="#e9e5ff" opacity=".35"><circle cx="-404" cy="14" r="5"/><circle cx="-424" cy="20" r="7"/><circle cx="-448" cy="24" r="9"/></g></g>`, 420));
// El prusiano asoma por la trinchera con la bandera.
capas.push(envolver(1080, 860, `<g>
  <g transform="translate(-10 -26)">${moni('prusia', 92, { mira: -1 }, 6)}</g>
  <path d="M-110 30 Q-70 4 -24 16 Q20 0 64 14 Q100 4 130 26 V70 H-110 Z" fill="#2a2452"/>
  <g fill="#3a3166" stroke="#1d1938" stroke-width="1.2">${[-104, -64, -24, 16, 56, 96].map((x) => `<rect x="${x}" y="${20 + (x % 3)}" width="36" height="14" rx="7"/>`).join('')}</g>
  <path d="M58 22 V-58" stroke="#b3aecf" stroke-width="3" stroke-linecap="round"/><path d="M58 -56 h40 l-9 11 9 11 h-40z" fill="${NEON.teal}"/></g>`, 160));
// Los dos, besándose en un agujero de obús, con corazones.
capas.push(envolver(150, 870, `<g>
  <g transform="translate(-28 -18)">${moni('usa', 70, { dormido: true, sinFusil: true, sinChicle: true, morritos: true }, 22)}</g>
  <g transform="translate(28 -18)">${moni('prusia', 70, { dormido: true, sinFusil: true, morritos: true }, -22)}</g>
  <path d="M-90 26 Q-50 6 0 14 Q50 4 90 24 V60 H-90 Z" fill="#2a2452"/>
  <g transform="translate(0 -70)">${corazon(NEON.rosa, 1.3)}</g><g transform="translate(-22 -92)">${corazon('#ffa3e6', .9)}</g><g transform="translate(20 -104)">${corazon(NEON.rosa, .7)}</g></g>`, 130));
// Un tanque de juguete avanzando.
capas.push(envolver(620, 960, `<g opacity=".9"><rect x="-46" y="-4" width="92" height="22" rx="11" fill="#2f6170"/>
  <g fill="#1b3540">${[-32, -16, 0, 16, 32].map((x) => `<circle cx="${x}" cy="7" r="6"/>`).join('')}</g>
  <path d="M-34 -4 Q-30 -22 0 -22 Q30 -22 34 -4 Z" fill="#4d93a6"/><rect x="0" y="-18" width="56" height="7" rx="3" fill="#4d93a6"/>
  <circle cx="-4" cy="-24" r="8" fill="#4d93a6"/><path d="M-4 -32 V-50" stroke="#b3aecf" stroke-width="2"/><path d="M-4 -50 h18 l-5 5 5 5 h-18z" fill="${NEON.oro}"/></g>`, 80));
// Explosiones de cómic.
const bum = (x, y, k, txt, giro) => {
  const pts = [];
  for (let i = 0; i < 24; i++) { const a = i / 24 * Math.PI * 2, r = (i % 2 ? 30 : 52) * (1 + (i % 4 === 0 ? .15 : 0)); pts.push(`${(Math.cos(a) * r).toFixed(1)} ${(Math.sin(a) * r).toFixed(1)}`); }
  return envolver(x, y, `<g transform="rotate(${giro}) scale(${k})"><path d="M${pts.join(' L')} Z" fill="${NEON.oro}" stroke="#ff6a3d" stroke-width="4" stroke-linejoin="round"/>
    <text y="8" text-anchor="middle" font-family="Barlow Condensed, Arial Narrow, Arial, sans-serif" font-weight="800" font-size="26" fill="#b3261e">${txt}</text></g>`, 80);
};
capas.push(bum(1130, 470, .9, '¡BUM!', -12), bum(70, 760, .62, '¡ZAS!', 10), bum(870, 40, .55, '¡PUM!', 8));
// Cartas de papel volando, con su estela.
const carta = (x, y, giro, estela) => envolver(x, y, `<g transform="rotate(${giro})"><path d="${estela}" fill="none" stroke="#e9e5ff" stroke-width="1.6" stroke-dasharray="4 6" opacity=".45"/>
  <rect x="-16" y="-11" width="32" height="22" rx="2" fill="#f4eedd"/><path d="M-16 -11 L0 3 L16 -11" fill="none" stroke="#b9ad8f" stroke-width="1.6"/><circle cx="0" cy="6" r="3.5" fill="#b3261e"/></g>`, 200);
capas.push(carta(330, 650, -14, 'M-20 0 Q-90 -30 -150 10 T-280 0'), carta(880, 700, 18, 'M-20 0 Q-80 40 -140 0'), carta(1150, 1000, 0, 'M-20 0 Q-70 -20 -120 0'));
// Un globo de observación.
capas.push(envolver(960, 150, `<g opacity=".9"><ellipse rx="24" ry="30" fill="${NEON.teal}"/><path d="M-24 0 Q0 10 24 0" stroke="#2f6170" stroke-width="2" fill="none"/>
  <path d="M-12 26 L-7 52 M12 26 L7 52" stroke="#b3aecf" stroke-width="1.2"/><rect x="-9" y="52" width="18" height="12" rx="2" fill="#c9a86a"/></g>`, 70));
// Alambrada a lo largo del frente.
let alambre = '';
for (let x = 380; x < 820; x += 60) alambre += `<path d="M${x} 430 V458" stroke="#4a4080" stroke-width="3"/>`;
alambre += `<path d="M380 438 ${Array.from({ length: 22 }, (_, i) => `L${390 + i * 20} ${i % 2 ? 446 : 434}`).join(' ')}" fill="none" stroke="#6d66a8" stroke-width="1.4"/>`;
capas.push(`<g opacity=".8">${alambre}</g>`);

const defs = `<defs>
  ${Object.entries(NEON).map(([k, c]) => `<radialGradient id="halo-${k}"><stop offset="0" stop-color="${c}" stop-opacity=".55"/><stop offset="1" stop-color="${c}" stop-opacity="0"/></radialGradient>
  <linearGradient id="haz-${k}" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stop-color="${c}" stop-opacity=".42"/><stop offset="1" stop-color="${c}" stop-opacity="0"/></linearGradient>`).join('')}
</defs>`;
const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}"><rect width="${W}" height="${H}" fill="#0d0b1a"/>${defs}${capas.join('\n')}</svg>`;
fs.writeFileSync(path.join(raiz, 'assets', 'fondo-expediente.svg'), svg);

// A JPG (Gmail no muestra SVG), a doble densidad para pantallas nítidas.
const { chromium } = require('/opt/npm-tools/node_modules/playwright');
const nav = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const p = await (await nav.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 2 })).newPage();
await p.setContent(`<body style="margin:0">${svg}</body>`);
await p.waitForTimeout(300);
const salida = path.join(raiz, 'assets', 'correo-expediente.jpg');
await p.screenshot({ path: salida, type: 'jpeg', quality: 70, clip: { x: 0, y: 0, width: W, height: H } });
console.log('correo-expediente.jpg', fs.statSync(salida).size, 'bytes');
await nav.close();
