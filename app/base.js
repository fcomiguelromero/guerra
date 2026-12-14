// Cimientos de las pantallas: conexión con el motor, memoria local, piezas comunes y pintado.
import { ICONOS as FAMILIA } from './dibujos.js?v=70';
import { API } from './config.js?v=70';

const mem = {
  leer(k, d) { try { const v = localStorage.getItem('gn.' + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
  poner(k, v) { try { localStorage.setItem('gn.' + k, JSON.stringify(v)); } catch (e) { /* sin almacenamiento: se sigue en memoria */ } }
};

export const S = {
  mando: mem.leer('mando', null),          // clave del alto mando, sólo en su dispositivo
  sesiones: mem.leer('sesiones', {}),      // guerra → enlace personal
  generales: mem.leer('generales', {}),    // guerra → enlace general
  llaves: mem.leer('llaves', {}),          // carta → llave personal del llamamiento
  guerra: mem.leer('actual', null),
  est: null, ruta: '/batallas', ui: {}, fotos: {}, desfase: 0, aviso: null, velo: ''
};
export function recordar() {
  mem.poner('mando', S.mando); mem.poner('sesiones', S.sesiones); mem.poner('generales', S.generales); mem.poner('llaves', S.llaves); mem.poner('actual', S.guerra);
}
export const preferencia = { leer: (k, d) => mem.leer('pref.' + k, d), poner: (k, v) => mem.poner('pref.' + k, v) };

// ---------------------------------------------------------------- conexión

// Un número al azar por navegador, para saber si dos cartas se usan desde el mismo móvil (no identifica a nadie).
function dispositivo() {
  let d = mem.leer('dispositivo', null);
  if (!d) { d = Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4); mem.poner('dispositivo', d); }
  return d;
}
function credenciales() {
  const c = { disp: dispositivo() };
  if (S.mando) c.mando = S.mando;
  const t = S.guerra && S.sesiones[S.guerra];
  if (t) c.token = t;
  else if (S.guerra && S.mando) c.guerra = S.guerra;
  else if (S.guerra && S.generales[S.guerra]) c.g = S.generales[S.guerra];
  return c;
}
const espera = (ms) => new Promise((r) => setTimeout(r, ms));

export async function llamar(accion, params = {}, reintentos = 0) {
  const cuerpo = JSON.stringify(Object.assign({ accion }, credenciales(), params));
  for (let i = 0; ; i++) {
    try {
      // Si el cuartel general no contesta en 40 segundos, se da por caída la línea (antes se esperaba para siempre).
      const corte = new AbortController(), plazo = setTimeout(() => corte.abort(), 40000);
      let j;
      try {
        const r = await fetch(API, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: cuerpo, signal: corte.signal });
        j = await r.json();
      } finally { clearTimeout(plazo); }
      if (j.ok) return j.datos;
      const err = new Error(j.error || 'Algo ha fallado.');
      err.codigo = j.codigo || 'interno';
      throw err;
    } catch (err) {
      if (err.codigo) throw err;
      if (i >= reintentos) { err.codigo = 'red'; err.message = 'No hay conexión con el cuartel general. Comprueba tu internet y vuelve a intentarlo.'; throw err; }
      await espera(900);
    }
  }
}

// Las órdenes que cambian votos van en fila india: así nunca se pisan entre sí.
let cadena = Promise.resolve(), enCola = 0;
export function encolar(fn) {
  enCola++;
  cadena = cadena.then(fn).catch(() => {}).finally(() => { enCola--; });
  return cadena;
}

export async function refrescar(forzar) {
  if (!S.guerra) return false;
  let d;
  try { d = await llamar('estado', forzar || !S.est ? {} : { rev: S.est.rev }, 1); }
  catch (err) {
    // Sin datos todavía: en vez de quedarse en «cargando» para siempre, la pantalla lo dice y deja reintentar.
    if (!S.est) S.ui.sinCuartel = err.message;
    throw err;
  }
  S.ui.sinCuartel = null;
  S.desfase = d.ahora - Date.now();
  if (d.igual) return false;
  S.est = d;
  pedirFotos(d.gente.map((g) => g.foto));
  return true;
}
export function ahoraServidor() { return Date.now() + S.desfase; }

export function pedirFotos(ids) {
  const faltan = [];
  ids.filter(Boolean).forEach((id) => {
    if (S.fotos[id]) return;
    const guardada = mem.leer('f.' + id, null);
    if (guardada) S.fotos[id] = guardada; else if (faltan.indexOf(id) < 0) faltan.push(id);
  });
  if (!faltan.length) return;
  llamar('fotos', { ids: faltan }, 1).then((mapa) => {
    Object.keys(mapa).forEach((id) => { S.fotos[id] = mapa[id]; mem.poner('f.' + id, mapa[id]); });
    pintar();
  }).catch(() => {});
}

let reloj = null;
export function latido() {
  clearTimeout(reloj);
  const fase = S.est && S.est.guerra.fase;
  const vivo = fase === 'desfile' || (S.est && S.est.duelo && !S.est.duelo.cerrado);
  const ms = vivo ? 2500 : fase === 'abierta' || fase === 'terminada' || S.ui.sinCuartel ? 10000 : 30000;
  reloj = setTimeout(async () => {
    const quieta = /^\/(plan|guerras|entrada|informe|armisticio|ensayo)/.test(S.ruta);
    if (!document.hidden && S.guerra && !enCola && !quieta) {
      try { if (await refrescar()) pintar(); } catch (e) { /* ya se reintentará */ }
    }
    latido();
  }, ms);
}

// ---------------------------------------------------------------- utilidades de texto

export function esc(s) {
  return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}
export const tituloGuerra = (g) => (g ? g.nombre + (g.campo ? ' · ' + g.campo : '') : '');
export function nombreRonda(r, total) {
  const f = total - r;
  return f === 0 ? 'Final' : f === 1 ? 'Semifinales' : f === 2 ? 'Cuartos de final' : f === 3 ? 'Octavos de final' : 'Ronda ' + r;
}
export const plural = (n, uno, varios) => n + ' ' + (n === 1 ? uno : varios);
export const signo = (n) => (n > 0 ? '+' : n < 0 ? '−' : '') + Math.abs(n);
export const ordinal = (n) => n + (n === 1 || n === 3 ? '.er' : '.º');
export function enumerar(lista) {
  if (lista.length < 2) return lista.join('');
  const ultimo = lista[lista.length - 1];
  return lista.slice(0, -1).join(', ') + (/^(i|hi)/i.test(ultimo) ? ' e ' : ' y ') + ultimo;
}
export const porId = (lista) => Object.fromEntries(lista.map((x) => [x.id, x]));
export function fecha(ts) { return new Date(ts).toLocaleDateString('es-ES', { day: 'numeric', month: 'long' }); }
export function diaHora(ts) { return new Date(ts).toLocaleString('es-ES', { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }); }
export function hace(ts) {
  const m = Math.max(0, Math.round((ahoraServidor() - ts) / 60000));
  if (m < 1) return 'Ahora mismo';
  if (m < 60) return 'Hace ' + m + ' min';
  if (m < 60 * 24) return 'Hace ' + Math.round(m / 60) + ' h';
  if (m < 60 * 48) return 'Ayer';
  return 'El ' + fecha(ts);
}
export function duracion(ms) {
  const h = ms / 3600000;
  if (h < 1) return plural(Math.max(1, Math.round(ms / 60000)), 'minuto', 'minutos');
  if (h < 36) return plural(Math.round(h), 'hora', 'horas');
  return plural(Math.round(h / 24), 'día', 'días');
}
// «tras un minuto», «tras una hora», «tras 3 días».
export const tras = (ms) => 'tras ' + duracion(ms).replace(/^1 (minuto|hora|día)$/, (m, u) => (u === 'hora' ? 'una ' : 'un ') + u);
export function poner(obj, ruta, valor) {
  const partes = ruta.split('.');
  let o = obj;
  partes.slice(0, -1).forEach((p) => { o = o[p]; });
  o[partes[partes.length - 1]] = valor;
}

// ---------------------------------------------------------------- piezas

const ICONOS = {
  izq: '<path d="M15 6l-6 6 6 6"/>', der: '<path d="M9 6l6 6-6 6"/>', arriba: '<path d="M6 15l6-6 6 6"/>', abajo: '<path d="M6 9l6 6 6-6"/>',
  sobre: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 7l9 6 9-6"/>',
  visto: '<path d="M5 12.5l4.5 4.5L19 7.5"/>', mas: '<path d="M12 5v14M5 12h14"/>', equis: '<path d="M6 6l12 12M18 6L6 18"/>',
  flecha: '<path d="M5 12h14M13 6l6 6-6 6"/>', sonido: '<path d="M4 9.5h4l5-4v13l-5-4H4z"/><path d="M16.5 9a4 4 0 0 1 0 6M19 6.5a7.5 7.5 0 0 1 0 11"/>',
  estrella: '<path d="M12 4.5l2 5.2 5.6.3-4.4 3.6 1.5 5.4-4.7-3.1-4.7 3.1 1.5-5.4-4.4-3.6 5.6-.3z"/>',
  wasap: '<path d="M20 11.5a8 8 0 0 1-11.8 7L4 20l1.4-4A8 8 0 1 1 20 11.5z"/>', copiar: '<path d="M9 9h10v11H9zM5 15V4h10"/>',
  micro: '<path d="M12 3a3 3 0 0 0-3 3v5a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3z"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/>',
  termo: '<path d="M10 14.5V5a2 2 0 0 1 4 0v9.5a4 4 0 1 1-4 0z"/><path d="M12 9v7"/>'
};
export function ico(nombre, tam = 18, extra = '') {
  return `<svg aria-hidden="true" width="${tam}" height="${tam}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" ${extra}>${ICONOS[nombre] || FAMILIA[nombre] || ''}</svg>`;
}

export const GRADOS = ['Recluta', 'Soldado', 'Cabo', 'Sargento', 'Alférez', 'Teniente', 'Capitán', 'Comandante', 'Coronel', 'General'];
const E1 = 'M12.0 4.5 14.0 9.7 19.6 10.0 15.2 13.6 16.7 19.0 12.0 15.9 7.3 19.0 8.8 13.6 4.4 10.0 10.0 9.7Z';
const E3 = 'M12.0 2.4 13.1 5.5 16.4 5.6 13.8 7.6 14.7 10.7 12.0 8.9 9.3 10.7 10.2 7.6 7.6 5.6 10.9 5.5ZM6.6 11.9 7.7 15.0 11.0 15.1 8.4 17.1 9.3 20.2 6.6 18.4 3.9 20.2 4.8 17.1 2.2 15.1 5.5 15.0ZM17.4 11.9 18.5 15.0 21.8 15.1 19.2 17.1 20.1 20.2 17.4 18.4 14.7 20.2 15.6 17.1 13.0 15.1 16.3 15.0Z';
const trazo = (d) => `<path d="${d}" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>`;
const INSIGNIAS = [
  '',
  trazo('M5 14l7-5 7 5'),
  trazo('M5 11l7-5 7 5M5 17l7-5 7 5'),
  trazo('M5 8.5l7-4.5 7 4.5M5 13.5l7-4.5 7 4.5M5 18.5l7-4.5 7 4.5'),
  `<path d="${E1}" fill="currentColor"/>`,
  '<path d="M6.8 7.5 8.0 10.8 11.6 11.0 8.8 13.1 9.7 16.5 6.8 14.6 3.9 16.5 4.8 13.1 2.0 11.0 5.6 10.8ZM17.2 7.5 18.4 10.8 22.0 11.0 19.2 13.1 20.1 16.5 17.2 14.6 14.3 16.5 15.2 13.1 12.4 11.0 16.0 10.8Z" fill="currentColor"/>',
  `<path d="${E3}" fill="currentColor"/>`,
  '<path d="M12.0 3.5 13.6 7.8 18.2 8.0 14.6 10.8 15.8 15.3 12.0 12.7 8.2 15.3 9.4 10.8 5.8 8.0 10.4 7.8Z" fill="currentColor"/>' + trazo('M5 20h14'),
  `<path d="${E3}" fill="currentColor" transform="translate(1.8 0) scale(0.85)"/>` + trazo('M5 21h14'),
  '<path d="M12.0 5.5 13.2 8.8 16.8 9.0 14.0 11.1 14.9 14.5 12.0 12.6 9.1 14.5 10.0 11.1 7.2 9.0 10.8 8.8Z" fill="currentColor"/>' + trazo('M5.5 7.5c-2 4 0 9.5 5 11.5M18.5 7.5c2 4 0 9.5-5 11.5')
];
export function insignia(grado, tam = 12) {
  return `<svg aria-hidden="true" width="${tam}" height="${tam}" viewBox="0 0 24 24">${INSIGNIAS[Math.min(grado, 9)]}</svg>`;
}
export function pildoraGrado(grado) {
  return grado ? `<span class="pildora">${insignia(grado)}${GRADOS[Math.min(grado, 9)]}</span>` : '';
}

const TINTES = [['#23204a', '#3d3880'], ['#3a1d3f', '#6b3572'], ['#1b3540', '#2f6170'], ['#3a301b', '#6b5a2f']];
export function tinte(id) { return TINTES[(Number(String(id).replace(/\D/g, '')) || 0) % 4]; }
export function silueta(id, estilo) {
  const c = tinte(id)[1];
  return `<svg aria-hidden="true" viewBox="0 0 100 100" style="${estilo}"><circle cx="50" cy="36" r="18" fill="${c}"/><path d="M14 100 C14 72 32 60 50 60 C68 60 86 72 86 100 Z" fill="${c}"/></svg>`;
}
export function nombreDe(g) { return S.est && S.est.yo && g.id === S.est.yo.id ? 'Tú' : g.nombre; }

// Carta holográfica de un contendiente. Opciones: clase, sello, selloClase, pie y figura (un dibujo en lugar de la silueta).
export function carta(g, o = {}) {
  const foto = g.foto && S.fotos[g.foto];
  const grado = g.grado ? `<span class="pildora grado">${insignia(g.grado)}${GRADOS[Math.min(g.grado, 9)]}</span>` : '';
  // o.votar: la carta entera es el botón de voto (data-v = lado «a» o «b»).
  // o.accion / o.valor / o.etiqueta: la misma carta-botón para otra cosa (p. ej., apostar en la batalla estrella).
  const voto = o.votar ? ` role="button" tabindex="0" data-a="${o.accion || 'votar'}" data-v="${esc(o.valor || o.votar)}" aria-label="${esc(o.etiqueta || 'Votar por ' + g.nombre)}"` : '';
  return `<div class="carta ${o.votar ? 'votable ' : ''}${o.clase || ''}"${voto}><div>
    <div class="foto" style="background:${tinte(g.id)[0]}">${foto ? `<img src="${foto}" alt="Foto de ${esc(g.nombre)}">${o.capa || ''}` : o.figura || silueta(g.id, 'height:82%')}${o.encima || ''}${grado}${o.sello ? `<span class="sello ${o.selloClase || ''}">${esc(o.sello)}</span>` : ''}</div>
    <div class="nombre">${esc(g.nombre)}</div><div class="raya" aria-hidden="true"></div>
    <p class="frase">${esc(g.frase || '')}</p>${o.pie || ''}
  </div></div>`;
}
export function avatar(g, clase = '', tu = false) {
  const foto = g.foto && S.fotos[g.foto];
  return `<span class="avatar ${clase}" aria-hidden="true"${foto ? ` data-nombre="${esc(g.nombre)}"` : ''}>${foto ? `<img src="${foto}" alt="">` : esc(String(tu ? nombreDe(g) : g.nombre).charAt(0).toUpperCase())}</span>`;
}

// Foto en grande: en la porra y en las crónicas, al pulsar la cara de alguien se ve ampliada sin salir de la pantalla.
const RUTAS_LUPA = /^\/(porra|cronicas)/;
function cerrarLupa() { const v = document.getElementById('lupa'); if (v) { v.remove(); if (cerrarLupa.antes) cerrarLupa.antes.focus && cerrarLupa.antes.focus(); } }
document.addEventListener('click', (ev) => {
  if (ev.target.closest && ev.target.closest('#lupa')) {
    // Un botón dentro (p. ej., «Ver tu medallero») cierra la lupa y sigue su camino; cualquier otro toque sólo la cierra.
    if (!ev.target.closest('[data-a]')) ev.preventDefault();
    cerrarLupa(); return;
  }
  const av = ev.target.closest && ev.target.closest('.avatar[data-nombre]');
  if (!av || !RUTAS_LUPA.test(S.ruta || '')) return;
  ev.preventDefault(); ev.stopPropagation();
  cerrarLupa.antes = document.activeElement;
  const img = av.querySelector('img'), nombre = av.dataset.nombre;
  const v = document.createElement('div');
  v.id = 'lupa'; v.className = 'lupa'; v.setAttribute('role', 'dialog'); v.setAttribute('aria-modal', 'true'); v.setAttribute('aria-label', 'Foto de ' + nombre);
  v.innerHTML = `<figure class="lupa-foto"><img src="${img.src}" alt="Foto de ${esc(nombre)}"><figcaption>${esc(nombre)}</figcaption></figure>
    <button class="cuadro lupa-cerrar" aria-label="Cerrar la foto">${ico('equis')}</button>`;
  document.body.appendChild(v);
  v.querySelector('.lupa-cerrar').focus();
}, true);
document.addEventListener('keydown', (ev) => { if (ev.key === 'Escape' && document.getElementById('lupa')) cerrarLupa(); });

// ---------------------------------------------------------------- armazón, rutas y pintado

const pantallas = {}, acciones = {};
let pestanas = () => [];
export function registrar(ruta, fn) { pantallas[ruta] = fn; }
export function accion(nombre, fn) { acciones[nombre] = fn; }
export function definirPestanas(fn) { pestanas = fn; }

export function marco(cuerpo, o = {}) {
  const lista = o.sinNav ? [] : pestanas();
  const nav = (corto) => lista.map((p) => `<button data-a="ir" data-v="${p.ruta}" ${S.ruta.indexOf(p.ruta) === 0 ? 'aria-current="page"' : ''}>${p.ic ? `<svg class="nav-ico" aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">${FAMILIA[p.ic] || ''}</svg>` : ''}<span>${corto && p.corto ? p.corto : p.texto}</span></button>`).join('');
  const marca = o.marca || (S.est ? S.est.guerra.nombre : '') || 'Guerra de la Normalidad';
  const yo = fichaPropia(o);
  return `<div class="marco fondo-${o.fondo || 'b'}"><div class="cielo cielo-${franjaDelDia()}" aria-hidden="true"><i class="estrellas-cielo"></i></div>
    <aside class="lateral"><div class="marca">${esc(marca)}</div><nav aria-label="Secciones">${nav(false)}</nav>${yo ? yo.lateral : ''}<div class="abajo">${o.lateral || ''}</div></aside>
    <div class="pantalla ${o.ancha ? 'ancha' : ''}">${yo ? yo.movil : ''}${cuerpo}</div>
    ${lista.length ? `<nav class="barra ${lista.length > 4 ? 'cinco' : ''}" aria-label="Secciones">${nav(true)}</nav>` : ''}
  </div>`;
}
// El cielo del fondo sigue la hora real: amanecer, día, atardecer o noche.
export function franjaDelDia(h = new Date().getHours()) {
  return h >= 7 && h < 10 ? 'amanecer' : h >= 10 && h < 18 ? 'dia' : h >= 18 && h < 21 ? 'atardecer' : 'noche';
}
// Tu propia ficha: foto, nombre y grado. En el ordenador, en el lateral bajo el menú; en el móvil, una franja arriba.
// Al tocarla se abre tu medallero.
function fichaPropia(o) {
  if (o.sinNav || o.sinFicha || !S.est || !S.est.yo) return null;
  const g = (S.est.gente || []).find((x) => x.id === S.est.yo.id);
  if (!g) return null;
  const c = S.ui.cronicas, deCronicas = c && S.est.yo.persona && c.grados ? c.grados[S.est.yo.persona] || 0 : 0;
  const foto = g.foto && S.fotos[g.foto], gr = Math.min(Math.max(S.est.yo.grado || 0, deCronicas), GRADOS.length - 1);
  const cara = (tam) => `<span class="yo-foto" style="width:${tam}px;height:${tam}px;background:${tinte(g.id)[0]}">${foto ? `<img src="${foto}" alt="">` : `<b style="font-size:${Math.round(tam * 0.45)}px">${esc(String(g.nombre).charAt(0).toUpperCase())}</b>`}</span>`;
  const grado = `<span class="yo-grado">${gr ? insignia(gr, 12) : ''}${GRADOS[gr]}</span>`;
  return {
    lateral: `<button class="yo-lateral" data-a="miMedallero" aria-label="Tu ficha: ${esc(g.nombre)}, ${GRADOS[gr]}. Abrir tu medallero">${cara(76)}
      <strong class="bc">${esc(g.nombre)}</strong>${grado}${g.frase ? `<em>«${esc(g.frase)}»</em>` : ''}<span class="peq teal">Tu medallero ›</span></button>`,
    movil: `<button class="yo-movil solo-movil" data-a="miCarta" aria-label="Tu carta: ${esc(g.nombre)}, ${GRADOS[gr]}. Ver cómo te ven los demás">${cara(56)}
      <span class="col" style="gap:2px;min-width:0;text-align:left"><strong class="bc">${esc(g.nombre)}</strong>${grado}</span><span class="peq teal" style="margin-left:auto">Tu carta ›</span></button>`
  };
}
export function cargando(texto = 'Cargando') {
  if (S.ui.sinCuartel && !S.est) {
    return `<div class="cargando col" role="alert" style="gap:14px;text-align:center;padding:0 18px">
      <span>Sin línea con el cuartel general</span>
      <p class="med t2" style="margin:0;text-transform:none;letter-spacing:0;font-family:inherit;max-width:440px">${esc(S.ui.sinCuartel)} Seguimos intentándolo solos cada pocos segundos.</p>
      <button class="btn medio" data-a="recargar">Reintentar ahora</button></div>`;
  }
  return `<div class="cargando" role="status">${esc(texto)}…</div>`;
}

export function pintar() {
  const raiz = document.getElementById('app');
  const activo = document.activeElement, idActivo = activo && activo.id;
  let ini = null, fin = null;
  try { ini = activo.selectionStart; fin = activo.selectionEnd; } catch (e) { /* no es un campo de texto */ }
  const y = window.scrollY, partes = S.ruta.split('/');
  const fn = pantallas['/' + partes[1]] || pantallas['/batallas'];
  let html;
  try { html = fn(partes.slice(2)); } catch (err) {
    console.error(err);
    html = marco(`<div class="caja rosa"><strong>Esta pantalla se ha torcido.</strong><span class="med t2">${esc(err.message)}</span><button class="btn linea medio" data-a="recargar">Recargar</button></div>`, { sinNav: true });
  }
  raiz.innerHTML = html + (S.aviso ? `<div class="aviso ${S.aviso.bien ? 'bien' : ''}" role="status">${esc(S.aviso.texto)}</div>` : '') + (S.velo || '');
  if (idActivo) {
    const el = document.getElementById(idActivo);
    if (el) { el.focus(); try { if (ini != null) el.setSelectionRange(ini, fin); } catch (e) { /* nada */ } }
  }
  window.scrollTo(0, y);
  despues.forEach((f) => { try { f(raiz); } catch (e) { console.error(e); } });
}
// Funciones que se ejecutan tras cada repintado (animaciones, contadores).
const despues = [];
export function alPintar(f) { despues.push(f); }

export function ir(ruta, reemplazar, sinTocarEnlace) {
  S.ruta = ruta;
  const destino = '#' + ruta;
  if (!sinTocarEnlace && location.hash !== destino) { if (reemplazar) history.replaceState(null, '', destino); else history.pushState(null, '', destino); }
  pintar();
  window.scrollTo(0, 0);
  const entrar = entradas['/' + ruta.split('/')[1]];
  if (entrar) Promise.resolve(entrar(ruta.split('/').slice(2))).catch(mostrarError);
}
const entradas = {};
export function alEntrar(ruta, fn) { entradas[ruta] = fn; }

let relojAviso = null;
export function aviso(texto, bien) {
  S.aviso = { texto, bien: !!bien };
  clearTimeout(relojAviso);
  relojAviso = setTimeout(() => { S.aviso = null; pintar(); }, bien ? 3000 : 6000);
  pintar();
}
export function mostrarError(err) { console.error(err); aviso(err && err.message ? err.message : 'Algo ha fallado.'); }

// «Así te ven en el frente»: tu carta de combate en grande, tal como la ven los demás en las batallas.
accion('miCarta', () => {
  const g = (S.est && S.est.gente || []).find((x) => x.id === S.est.yo.id);
  if (!g) return;
  cerrarLupa(); cerrarLupa.antes = document.activeElement;
  const v = document.createElement('div');
  v.id = 'lupa'; v.className = 'lupa'; v.setAttribute('role', 'dialog'); v.setAttribute('aria-modal', 'true'); v.setAttribute('aria-label', 'Tu carta de combate');
  v.innerHTML = `<div class="mi-carta col g12"><span class="sobre centro">Así te ven en el frente</span>
      <div class="mi-carta-marco">${carta(Object.assign({}, g, { grado: S.est.yo.grado || g.grado || 0 }))}</div>
      <span class="peq t2 centro">Es la carta que ven los demás cuando te toca combatir.</span>
      <button class="btn linea medio" data-a="miMedallero">Ver tu medallero ›</button></div>
    <button class="cuadro lupa-cerrar" aria-label="Cerrar tu carta">${ico('equis')}</button>`;
  document.body.appendChild(v);
  v.querySelector('.lupa-cerrar').focus();
});
accion('ir', (ruta) => ir(ruta));
accion('recargar', () => location.reload());
accion('cerrarVelo', () => { S.velo = ''; pintar(); });

// Lo que hace de botón sin serlo (como las cartas que se votan) responde también a Intro y espacio.
document.addEventListener('keydown', (ev) => {
  const el = ev.target;
  if ((ev.key === 'Enter' || ev.key === ' ') && el.getAttribute && el.getAttribute('role') === 'button' && el.dataset.a) { ev.preventDefault(); el.click(); }
});
document.addEventListener('click', (ev) => {
  const el = ev.target.closest('[data-a]');
  if (!el || el.disabled) return;
  ev.preventDefault();
  const fn = acciones[el.dataset.a];
  if (!fn) return;
  const res = fn(el.dataset.v, el, ev);
  if (res && res.then) {
    el.disabled = true;
    res.catch(mostrarError).finally(() => { el.disabled = false; });
  }
});
document.addEventListener('input', (ev) => {
  const el = ev.target.closest('[data-m]');
  if (!el) return;
  poner(S.ui, el.dataset.m, el.value);
  const cuenta = el.dataset.cuenta && document.getElementById(el.dataset.cuenta);
  if (cuenta) cuenta.textContent = el.value.length + '/' + el.maxLength;
});
document.addEventListener('change', (ev) => {
  const el = ev.target.closest('[data-c]');
  if (!el) return;
  const fn = acciones[el.dataset.c];
  if (fn) Promise.resolve(fn(el.dataset.v, el, ev)).catch(mostrarError);
});
window.addEventListener('popstate', () => { const h = location.hash.slice(1); if (h.charAt(0) === '/') { S.ruta = h; pintar(); } });
document.addEventListener('visibilitychange', () => {
  if (!document.hidden && S.guerra && S.est && !enCola) refrescar().then((c) => { if (c) pintar(); }).catch(() => {});
});
