// Pruebas del motor: guerras completas simuladas en memoria. Ejecutar con: node pruebas/motor.test.js
'use strict';
const fs = require('fs');
const path = require('path');
const assert = require('assert');
const M = (0, eval)(fs.readFileSync(path.join(__dirname, '..', 'motor', 'motor.js'), 'utf8'));

function semilla(n) { return function () { n |= 0; n = n + 0x6D2B79F5 | 0; let t = Math.imul(n ^ n >>> 15, 1 | n); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

function mundo(seed) {
  const docs = new Map(), fotos = new Map(), azar = semilla(seed || 1);
  const w = { t: Date.UTC(2026, 10, 12, 17, 0, 0), correos: [], copias: [], registro: [], hora: 12, n: 0, quedaMs: Infinity, cupo: null, vueltas: [] };
  const env = {
    ahora: () => w.t, azar, hora: () => w.hora, inicioDia: (ts) => ts - ts % 86400000,
    id: (n) => { let s = ''; while (s.length < n) s += Math.floor(azar() * 36).toString(36); return s; },
    leer: (k) => docs.has(k) ? JSON.parse(docs.get(k)) : null,
    escribir: (k, o) => docs.set(k, JSON.stringify(o)),
    borrar: (k) => docs.delete(k),
    leerFoto: (id) => fotos.get(id) || null, escribirFoto: (id, d) => fotos.set(id, d),
    registrar: (f) => w.registro.push(f),
    candado: (fn) => fn(),
    correo: (m) => { if (/falla/.test(m.para)) throw new Error('buzón inexistente'); if (w.cupo != null) { if (w.cupo <= 0) throw new Error('Service invoked too many times for one day: email.'); w.cupo--; } (/^Copia de seguridad/.test(m.asunto) ? w.copias : w.correos).push(m); },
    quedaMs: () => w.quedaMs, cupo: () => (w.cupo == null ? 100 : w.cupo), reprogramar: (min) => { w.vueltas.push(min); },
    ajuste: (k) => ({ CLAVE_MANDO: 'clave-mando', URL_APP: 'https://ejemplo.test/guerra/' })[k]
  };
  w.motor = M.crear(env);
  w.docs = docs;
  w.do = (accion, p) => w.motor.atender(Object.assign({ accion }, p));
  w.mando = (accion, p) => w.do(accion, Object.assign({ mando: 'clave-mando' }, p));
  w.falla = (codigo, fn) => { try { fn(); } catch (e) { assert.ok(e.fallo, 'error inesperado: ' + e.stack); assert.strictEqual(e.codigo, codigo); return; } assert.fail('debía fallar con ' + codigo); };
  w.doc = (id) => JSON.parse(docs.get('guerra:' + id));
  w.guardar = (doc) => docs.set('guerra:' + doc.id, JSON.stringify(doc));
  w.pasa = (ms) => { w.t += ms; };
  return w;
}

const NOMBRES = ['María', 'Andrés', 'Carmen', 'Fran', 'Javier', 'Elena', 'Rafa', 'Lola', 'Nuria', 'Paco'];

function crearGuerra(w, opciones) {
  const o = Object.assign({ nombres: NOMBRES, plan: {} }, opciones);
  const plan = Object.assign({
    nombre: 'Guerra de la Normalidad', pregunta: '¿Quién es más normal?', premio: 'Una cena', botin: '2 € por cabeza',
    gente: o.nombres.map((n, i) => ({ nombre: n, correo: n.toLowerCase().normalize('NFD').replace(/[^a-z]/g, '') + '@ejemplo.test', frase: 'Frase de ' + n, mando: i === 3 }))
  }, o.plan);
  const { id } = w.mando('crearGuerra', { plan });
  return id;
}
function declarar(w, id) {
  const r = w.mando('declarar', { guerra: id });
  const doc = w.doc(id), tok = {};
  doc.gente.forEach((g) => { tok[g.nombre] = g.token; });
  return { r, doc, tok, id: Object.fromEntries(doc.gente.map((g) => [g.nombre, g.id])), nombre: Object.fromEntries(doc.gente.map((g) => [g.id, g.nombre])) };
}
// Cada votante elige según una «fuerza» fija: gana el de menor índice, salvo que la función diga otra cosa.
function votarTodo(w, g, quien, elegir, cuantas) {
  const est = w.do('estado', { token: g.tok[quien] });
  let n = 0;
  est.batallas.filter((b) => b.mia && !b.voto && !(est.guerra.cuadro && b.of < est.guerra.cuadro.actual)).forEach((b) => {
    if (cuantas != null && n >= cuantas) return;
    const fa = g.doc.gente.findIndex((x) => x.id === b.a), fb = g.doc.gente.findIndex((x) => x.id === b.b);
    const elegido = elegir ? elegir(b, g.nombre[b.a], g.nombre[b.b]) : (fa < fb ? b.a : b.b);
    w.do('votar', { token: g.tok[quien], batalla: b.id, elegido });
    w.pasa(1000); n++;
  });
  return n;
}

let pruebas = 0;
function prueba(nombre, fn) { fn(); pruebas++; console.log('  ✓ ' + nombre); }

// ---------------------------------------------------------------------------------------------
prueba('calendario: todos contra todos, una vez, sin repetir en la misma ofensiva', () => {
  [3, 4, 5, 9, 10, 11].forEach((n) => {
    const ids = Array.from({ length: n }, (_, i) => 'c' + (i + 1));
    const bat = M.reglas.calendario(ids, semilla(n));
    assert.strictEqual(bat.length, n * (n - 1) / 2);
    const pares = new Set(bat.map((b) => [b.a, b.b].sort().join('-')));
    assert.strictEqual(pares.size, bat.length);
    const of = Math.max(...bat.map((b) => b.of));
    assert.strictEqual(of, n % 2 ? n : n - 1);
    for (let r = 1; r <= of; r++) {
      const enLiza = bat.filter((b) => b.of === r).flatMap((b) => [b.a, b.b]);
      assert.strictEqual(new Set(enLiza).size, enLiza.length);
      assert.strictEqual(enLiza.length, n % 2 ? n - 1 : n);
    }
  });
});

prueba('permisos: sin clave de mando no se crea ni se lee nada reservado', () => {
  const w = mundo(2);
  w.falla('mando', () => w.do('crearGuerra', { plan: {} }));
  w.falla('mando', () => w.do('crearGuerra', { mando: 'otra', plan: {} }));
  const id = crearGuerra(w);
  w.falla('mando', () => w.do('plan', { guerra: id }));
  w.falla('mando', () => w.do('informe', { guerra: id }));
  w.falla('enlace', () => w.do('estado', { token: id + '.inventado' }));
  w.falla('enlace', () => w.do('convocatoria', { g: id + '.inventada' }));
});

prueba('llamamiento: alistados, objetor, voluntario y declaración sólo con los alistados', () => {
  const w = mundo(3);
  const id = crearGuerra(w, { nombres: NOMBRES.concat(['Sergio-no']) });
  const { general } = w.mando('abrirLlamamiento', { guerra: id });
  let conv = w.do('convocatoria', { g: general });
  assert.strictEqual(conv.gente.length, 11);
  assert.strictEqual(conv.batallasSiTodos, 55);
  assert.strictEqual(conv.gente.filter((g) => g.alistado === true).length, 1, 'el alto mando entra alistado');
  assert.ok(!JSON.stringify(conv).includes('@'), 'el llamamiento no enseña correos');
  const idDe = Object.fromEntries(conv.gente.map((g) => [g.nombre, g.id]));
  NOMBRES.filter((n) => n !== 'Fran' && n !== 'Paco').forEach((n) => w.do('alistar', { g: general, id: idDe[n], si: true }));
  w.do('alistar', { g: general, id: idDe['Sergio-no'], si: false });
  w.do('voluntario', { g: general, nombre: 'Sergio' });
  const plan = w.mando('plan', { guerra: id });
  assert.strictEqual(plan.mando.voluntarios.length, 1);
  w.mando('reclutar', { guerra: id, id: plan.mando.voluntarios[0].id });
  const g = declarar(w, id);
  assert.strictEqual(g.doc.gente.length, 10, '9 alistados de la lista + el voluntario');
  assert.ok(!g.id['Paco'] && !g.id['Sergio-no'] && g.id['Sergio']);
  assert.deepStrictEqual(g.doc.fuera.map((f) => f.nombre + (f.objetor ? '*' : '')).sort(), ['Paco', 'Sergio-no*']);
  assert.strictEqual(g.r.batallas, 45);
  assert.strictEqual(g.r.enviados, 9);
  assert.strictEqual(g.r.sinCorreo, 1, 'el voluntario no tiene correo');
  w.falla('fase', () => w.do('alistar', { g: general, id: idDe['María'], si: false }));
  // El voluntario entra por el enlace general tocando su carta; la segunda vez ya está ocupada.
  const { token } = w.do('reclamar', { g: general, id: g.id['Sergio'] });
  assert.strictEqual(token, g.tok['Sergio']);
  w.falla('ocupada', () => w.do('reclamar', { g: general, id: g.id['Sergio'] }));
});

prueba('llamamiento por correo: explica el juego, lleva a la carta y no repite', () => {
  const w = mundo(15);
  const id = crearGuerra(w, { nombres: NOMBRES.slice(0, 5), plan: { llamamiento: { cierre: 'Viernes, 20:00', nota: 'Atención, reclutas.' } } });
  w.falla('fase', () => w.mando('enviarLlamamiento', { guerra: id }));
  const { general } = w.mando('abrirLlamamiento', { guerra: id });
  const conv = w.do('convocatoria', { g: general });
  assert.ok(conv.explicacion.length >= 4 && conv.explicacion.some((p) => /10 batallas/.test(p.x)));
  const idDe = Object.fromEntries(conv.gente.map((g) => [g.nombre, g.id]));
  w.do('alistar', { g: general, id: idDe['María'], si: true });
  let r = w.mando('enviarLlamamiento', { guerra: id });
  assert.strictEqual(r.enviados, 3, 'ni al alto mando ni a quien ya respondió');
  const c = w.correos.find((m) => m.para === 'andres@ejemplo.test');
  assert.ok(/Se avecina la Guerra de la Normalidad/.test(c.asunto));
  const llaveAndres = new RegExp('#g=' + general.replace('.', '\\.') + '&amp;r=' + idDe['Andrés'] + '~(\\w+)').exec(c.html)[1];
  assert.ok(llaveAndres && c.html.includes('Atención, reclutas.') && c.html.includes('Viernes, 20:00') && c.html.includes('Así es esta guerra'));
  // Por el enlace general nadie cambia una respuesta ya dada; con la llave del correo, sí.
  w.do('alistar', { g: general, id: idDe['Andrés'], si: false });
  w.falla('respondida', () => w.do('alistar', { g: general, id: idDe['Andrés'], si: true }));
  w.falla('respondida', () => w.do('alistar', { g: general, id: idDe['Andrés'], si: true, llave: 'inventada' }));
  w.do('alistar', { g: general, id: idDe['Andrés'], si: true, llave: llaveAndres });
  w.falla('nadie', () => w.mando('enviarLlamamiento', { guerra: id }));
  assert.strictEqual(w.mando('enviarLlamamiento', { guerra: id, todos: true }).enviados, 2, 'Andrés ya ha contestado');
  assert.ok(w.mando('plan', { guerra: id }).plan.gente.find((g) => g.nombre === 'Andrés').llamada);
  assert.ok(w.registro.some((f) => f[3] === 'correo' && /Llamamiento a Andrés/.test(f[4])));
  // Con llamamiento, la orden de movilización ya no repite la explicación.
  w.do('alistar', { g: general, id: idDe['Carmen'], si: false });
  w.do('alistar', { g: general, id: idDe['Javier'], si: true });
  const g = declarar(w, id);
  assert.ok(!w.correos.find((m) => m.asunto.indexOf('Comienza') >= 0).html.includes('Así es esta guerra'));
  assert.deepStrictEqual(g.doc.gente.map((x) => x.nombre).sort(), ['Andrés', 'Fran', 'Javier', 'María'], 'sólo entran los alistados');
});

prueba('vista previa: los dos correos se componen sin enviar nada, antes de declarar', () => {
  const w = mundo(16);
  const id = crearGuerra(w, { plan: { correo: { asunto: '¡A las armas!', apertura: 'Ha llegado la hora.', remate: '' } } });
  let v = w.mando('previaCorreo', { guerra: id });
  assert.strictEqual(v.asunto, '¡A las armas!');
  assert.strictEqual(v.de, 'Fran');
  assert.ok(/^María </.test(v.para), 'se previsualiza para un combatiente que no es el alto mando');
  assert.ok(/>9<\/div>[^]*ofensivas/.test(v.html) && />36<\/div>[^]*batallas por votar/.test(v.html) && v.html.includes('Ha llegado la hora.') && v.html.includes('Así es esta guerra'));
  w.mando('abrirLlamamiento', { guerra: id });
  v = w.mando('previaCorreo', { guerra: id, tipo: 'llamamiento' });
  assert.ok(/Se avecina/.test(v.asunto) && v.html.includes('Responder al llamamiento'));
  assert.ok(!v.html.includes('~'), 'la vista previa no lleva la llave de nadie');
  assert.strictEqual(w.correos.length, 0);
  w.falla('mando', () => w.do('previaCorreo', { guerra: id }));
});

prueba('cara a cara: suma las batallas de dos combatientes en todas las ediciones', () => {
  const w = mundo(23);
  const jugar = (id) => {
    const g = declarar(w, id);
    NOMBRES.slice(0, 4).forEach((n) => votarTodo(w, g, n));
    w.pasa(60000);
    w.do('estado', { token: g.tok['María'] });
    w.mando('publicar', { guerra: id });
    return g;
  };
  const id = crearGuerra(w, { nombres: NOMBRES.slice(0, 4), plan: { extras: { desfile: false } } });
  const g1 = jugar(id);
  const { id: id2 } = w.mando('contraofensiva', { guerra: id });
  const g2 = jugar(id2);
  const cr = w.do('cronicas', { token: g2.tok['María'] });
  const s = cr.series[0];
  assert.strictEqual(s.ediciones, 2);
  assert.strictEqual(s.caras.length, 6, 'cuatro combatientes: seis parejas');
  assert.ok(s.caras.every((p) => p.n === 2 && p.gx + p.e + p.gy === 2 && p.x < p.y));
  // Cuadra con las batallas de cada edición.
  const total = [g1, g2].reduce((t, g) => t + w.do('estado', { token: g.tok['María'] }).resultado.batallas.reduce((u, b) => u + b.va + b.vb, 0), 0);
  assert.strictEqual(s.caras.reduce((t, p) => t + p.vx + p.vy, 0), total);
  const claves = new Set(s.filas.map((f) => f.clave));
  assert.ok(s.caras.every((p) => claves.has(p.x) && claves.has(p.y)), 'cada pareja se cruza con su fila del escalafón');
  // Una crónica antigua, sin batallas guardadas, se completa con el resultado.
  const viejo = w.doc(id); delete viejo.cronica.batallas; w.docs.set('guerra:' + id, JSON.stringify(viejo));
  assert.ok(!w.doc(id).cronica.batallas);
  assert.deepStrictEqual(w.do('cronicas', { token: g2.tok['María'] }).series[0].caras, s.caras);
});

prueba('termómetro: sale al cerrarse la retirada y dice si vas con la mayoría, sin cifras', () => {
  const w = mundo(29);
  const id = crearGuerra(w, { nombres: NOMBRES.slice(0, 5) });
  const g = declarar(w, id);
  const b = w.do('estado', { token: g.tok['María'] }).batallas.find((x) => x.mia && !x.delDia && x.a !== g.id['Andrés'] && x.b !== g.id['Andrés']);
  w.do('votar', { token: g.tok['María'], batalla: b.id, elegido: b.a });
  const fila = () => w.do('estado', { token: g.tok['María'] }).batallas.find((x) => x.id === b.id);
  assert.strictEqual(fila().termo, undefined, 'durante la retirada no hay termómetro');
  w.pasa(15000);
  assert.strictEqual(fila().termo, 'solo');
  w.do('votar', { token: g.tok['Andrés'], batalla: b.id, elegido: b.b });
  assert.strictEqual(fila().termo, 'empate');
  const otros = NOMBRES.slice(2, 5).filter((n) => g.id[n] !== b.a && g.id[n] !== b.b);
  w.do('votar', { token: g.tok[otros[0]], batalla: b.id, elegido: b.b });
  assert.strictEqual(fila().termo, 'contra');
  assert.ok(!JSON.stringify(fila()).match(/"va"|"vb"/), 'sin cifras');
  const andres = w.do('estado', { token: g.tok['Andrés'] }).batallas.find((x) => x.id === b.id);
  assert.strictEqual(andres.termo, undefined, 'el de Andrés aún está en su retirada');
  w.pasa(15000);
  assert.strictEqual(w.do('estado', { token: g.tok['Andrés'] }).batallas.find((x) => x.id === b.id).termo, 'con');
});

prueba('batalla del día: se puede apostar después de votarla; el termómetro espera a la apuesta', () => {
  const w = mundo(33);
  const id = crearGuerra(w, { nombres: NOMBRES.slice(0, 5), plan: { ritmo: 'diaria' } });
  const g = declarar(w, id);
  const est = w.do('estado', { token: g.tok['María'] });
  const hoy = est.batallas.find((b) => b.delDia && b.of === 1);
  const n = NOMBRES.slice(0, 5).find((x) => g.id[x] !== hoy.a && g.id[x] !== hoy.b);
  NOMBRES.slice(0, 5).filter((x) => g.id[x] !== hoy.a && g.id[x] !== hoy.b).forEach((x) => w.do('votar', { token: g.tok[x], batalla: hoy.id, elegido: hoy.a }));
  w.pasa(60000);
  let fila = w.do('estado', { token: g.tok[n] }).batallas.find((b) => b.id === hoy.id);
  assert.ok(!fila.termo && fila.termoEspera, 'sin apostar, el termómetro de la batalla del día no se ve');
  w.do('apostar', { token: g.tok[n], batalla: hoy.id, elegido: hoy.b });
  fila = w.do('estado', { token: g.tok[n] }).batallas.find((b) => b.id === hoy.id);
  assert.ok(fila.termo && fila.apuesta === hoy.b, 'tras apostar, aparece');
  w.falla('apostada', () => w.do('apostar', { token: g.tok[n], batalla: hoy.id, elegido: hoy.a }));
});

prueba('batalla del día: apuesta privada, y el adivino sale en el desfile', () => {
  const w = mundo(31);
  const id = crearGuerra(w, { nombres: NOMBRES.slice(0, 5), plan: { ritmo: 'diaria' } });
  const g = declarar(w, id);
  let est = w.do('estado', { token: g.tok['María'] });
  const delDia = est.batallas.filter((b) => b.delDia);
  assert.strictEqual(delDia.length, est.guerra.ofensivas, 'una por ofensiva');
  assert.ok(est.guerra.ordenanzas.some((r) => r.t === 'La batalla del día') && est.guerra.ordenanzas.some((r) => r.t === 'El termómetro'));
  const hoy = delDia.find((b) => b.of === 1), manana = delDia.find((b) => b.of === 2);
  w.falla('cerrada', () => w.do('apostar', { token: g.tok['María'], batalla: manana.id, elegido: manana.a }));
  const otra = est.batallas.find((b) => b.of === 1 && !b.delDia);
  w.falla('noexiste', () => w.do('apostar', { token: g.tok['María'], batalla: otra.id, elegido: otra.a }));
  // Todos apuestan por el mismo de hoy, también los que combaten en ella; María cambia de idea antes de votar.
  NOMBRES.slice(0, 5).forEach((n) => w.do('apostar', { token: g.tok[n], batalla: hoy.id, elegido: hoy.b }));
  w.do('apostar', { token: g.tok['María'], batalla: hoy.id, elegido: hoy.a });
  est = w.do('estado', { token: g.tok['María'] });
  assert.strictEqual(est.batallas.find((b) => b.id === hoy.id).apuesta, hoy.a);
  assert.strictEqual(w.do('estado', { token: g.tok['Andrés'] }).batallas.find((b) => b.id === hoy.id).apuesta, hoy.b, 'cada uno ve sólo la suya');
  assert.ok(!JSON.stringify(w.do('estado', { token: g.tok['Andrés'] })).includes(g.id['María'] + '":{'), 'nadie ve las apuestas de los demás');
  const votante = NOMBRES.slice(0, 5).find((n) => g.id[n] !== hoy.a && g.id[n] !== hoy.b && n !== 'María');
  w.do('votar', { token: g.tok[votante], batalla: hoy.id, elegido: hoy.b });
  w.falla('apostada', () => w.do('apostar', { token: g.tok[votante], batalla: hoy.id, elegido: hoy.a }), 'votada y apostada, no se cambia');
  // Se juega la guerra entera: todos votan siempre al de la izquierda del reparto.
  for (let d = 0; d < 6; d++) { w.pasa(24 * 3600000); w.motor.reloj(); }
  NOMBRES.slice(0, 5).forEach((n) => votarTodo(w, g, n));
  w.pasa(60000);
  w.do('estado', { token: g.tok['María'] });
  const inf = w.mando('informe', { guerra: id });
  const r = inf.resultado, gana = r.batallas.find((b) => b.id === hoy.id);
  const ganador = gana.va > gana.vb ? gana.a : gana.vb > gana.va ? gana.b : null;
  assert.ok(r.apuestas.length === 5 && r.apuestas.every((a) => a.de === 1));
  assert.strictEqual(r.apuestas.find((a) => a.id === g.id['María']).n, ganador === hoy.a ? 1 : 0);
  assert.ok(ganador, "la batalla del día tiene ganador");
  if (ganador) {
    assert.ok(r.premios.adivino && r.premios.adivino.n === 1);
    w.mando('desfile', { guerra: id, orden: 'empezar' });
    const pasos = w.doc(id).desfile.pasos.map((p) => p.t + (p.cual || ''));
    assert.ok(pasos.includes('condecoracionadivino'), 'el adivino se revela en el desfile');
  }
});

prueba('calendario: fecha del desfile en la vista y archivo .ics en el correo de alto el fuego', () => {
  const w = mundo(37);
  const ts = Date.UTC(2026, 10, 21, 20, 0, 0);
  const id = crearGuerra(w, { nombres: NOMBRES.slice(0, 4), plan: { desfileInfo: 'En el bar de siempre', desfileTs: ts, desfileFecha: 'sábado, 21 de noviembre a las 21:00' } });
  assert.strictEqual(w.mando('plan', { guerra: id }).plan.desfileTs, ts);
  const g = declarar(w, id);
  const est = w.do('estado', { token: g.tok['María'] });
  assert.strictEqual(est.guerra.desfileTs, ts);
  assert.strictEqual(est.guerra.desfileInfo, 'Sábado, 21 de noviembre a las 21:00, en el bar de siempre');
  NOMBRES.slice(0, 4).forEach((n) => votarTodo(w, g, n));
  w.pasa(60000);
  const n0 = w.correos.length;
  w.motor.reloj();
  const fin = w.correos.slice(n0).filter((c) => /alto el fuego/.test(c.asunto));
  assert.strictEqual(fin.length, 4);
  const ics = fin[0].adjuntos[0];
  assert.strictEqual(ics.nombre, 'desfile.ics');
  assert.ok(fin[0].html.includes('Sábado, 21 de noviembre a las 21:00, en el bar de siempre'), 'fecha y lugar en el correo');
  assert.ok(ics.texto.includes('DTSTART:20261121T200000Z') && ics.texto.includes('DTEND:20261121T220000Z') && ics.texto.includes('SUMMARY:Desfile de la victoria: '));
  assert.ok(ics.texto.includes('#t=') && /\r\n/.test(ics.texto), 'lleva su enlace personal y saltos de línea de calendario');
  assert.ok(fin[0].html.includes('calendar.google.com/calendar/render?action=TEMPLATE') && fin[0].html.includes('20261121T200000Z%2F') === false);
  // Sin fecha, ni adjunto ni enlace.
  w.mando('guardarPlan', { guerra: id, plan: { desfileTs: null } });
  assert.strictEqual(w.mando('plan', { guerra: id }).plan.desfileTs, null);
});

prueba('varias preguntas: se turnan por ofensiva y cada una tiene su campeón', () => {
  const w = mundo(41);
  const id = crearGuerra(w, { nombres: NOMBRES.slice(0, 5), plan: { otras: ['¿Quién sobreviviría a un apocalipsis zombi?', '¿Quién llega tarde siempre?'] } });
  assert.deepStrictEqual(w.mando('plan', { guerra: id }).plan.otras.length, 2);
  const g = declarar(w, id);
  const est = w.do('estado', { token: g.tok['María'] });
  assert.strictEqual(est.guerra.preguntas.length, 3);
  assert.ok(est.guerra.ordenanzas.some((r) => r.t === 'Varias preguntas' && r.x.includes('apocalipsis zombi')));
  assert.ok(w.correos[0].html.includes('apocalipsis zombi'), 'la orden de movilización lleva todas las preguntas');
  NOMBRES.slice(0, 5).forEach((n) => votarTodo(w, g, n));
  w.pasa(60000);
  w.do('estado', { token: g.tok['María'] });
  const r = w.mando('informe', { guerra: id }).resultado;
  assert.strictEqual(r.preguntas.length, 3);
  assert.strictEqual(r.preguntas.reduce((t, q) => t + q.batallas, 0), r.batallas.length, 'cada batalla cuenta en una sola pregunta');
  const ofs = Math.max(...r.batallas.map((b) => b.of));
  r.preguntas.forEach((q) => assert.strictEqual(q.batallas, r.batallas.filter((b) => (b.of - 1) % 3 === q.k - 1).length));
  w.mando('desfile', { guerra: id, orden: 'empezar' });
  const pasos = w.doc(id).desfile.pasos.map((p) => p.t);
  const iPreg = pasos.indexOf('pregunta'), iFinal = pasos.indexOf(r.empate ? 'duelo' : 'finalistas');
  assert.ok(iPreg > 0 && pasos.filter((t) => t === 'pregunta').length === 3 && iPreg < iFinal, 'campeones por pregunta antes de la gran final');
  while (w.doc(id).desfile.pasos[w.doc(id).desfile.paso].t !== 'pregunta') w.mando('desfile', { guerra: id, orden: 'siguiente' });
  const vista = w.do('estado', { token: g.tok['María'] }).desfile;
  assert.strictEqual(vista.actual.texto, est.guerra.preguntas[0]);
  assert.ok(vista.actual.id && vista.actual.de === 3);
  const { id: id2 } = w.mando('contraofensiva', { guerra: id });
  assert.strictEqual(w.mando('plan', { guerra: id2 }).plan.otras.length, 2, 'la contraofensiva hereda las preguntas');
  assert.ok(ofs >= 3);
});

prueba('plato fuerte: en la segunda edición la batalla del día tiene su motivo', () => {
  const w = mundo(43);
  const id = crearGuerra(w, { nombres: NOMBRES.slice(0, 5), plan: { extras: { desfile: false } } });
  const g1 = declarar(w, id);
  assert.strictEqual(w.doc(id).platos, null, 'primera edición: al azar');
  NOMBRES.slice(0, 5).forEach((n) => votarTodo(w, g1, n));
  w.pasa(60000);
  w.do('estado', { token: g1.tok['María'] });
  w.mando('publicar', { guerra: id });
  const { id: id2 } = w.mando('contraofensiva', { guerra: id });
  const g2 = declarar(w, id2);
  const platos = w.doc(id2).platos;
  const total = Math.max(...w.doc(id2).batallas.map((b) => b.of));
  assert.strictEqual(Object.keys(platos).length, total, 'un plato fuerte por ofensiva');
  const est = w.do('estado', { token: g2.tok['María'] });
  const delDia = est.batallas.filter((b) => b.delDia);
  assert.strictEqual(delDia.length, total);
  assert.ok(delDia.every((b) => /^(Revancha|La gran rivalidad|Duelo en el escalafón)/.test(b.motivo)), delDia.map((b) => b.motivo).join(' / '));
  delDia.forEach((b) => assert.strictEqual(b.id, platos[b.of].id));
});

prueba('narrador del desfile: una frase distinta para cada puesto, la misma para todos', () => {
  const w = mundo(47);
  const id = crearGuerra(w, { nombres: NOMBRES.slice(0, 6) });
  const g = declarar(w, id);
  NOMBRES.slice(0, 6).forEach((n) => votarTodo(w, g, n));
  w.pasa(60000);
  w.do('estado', { token: g.tok['María'] });
  w.mando('desfile', { guerra: id, orden: 'empezar' });
  const frases = {};
  for (let k = 0; k < 40; k++) {
    const d = w.do('estado', { token: g.tok['María'] }).desfile, a = d.actual;
    if (a.t === 'puesto' || a.t === 'campeon') {
      const fila = a.fila;
      assert.ok(a.frase && !/[{}]/.test(a.frase), 'frase completa: ' + a.frase);
      assert.ok(a.frase.includes(w.doc(id).gente.find((x) => x.id === fila.id).nombre), 'lleva el nombre');
      assert.strictEqual(w.do('estado', { token: g.tok['Andrés'] }).desfile.actual.frase, a.frase, 'la misma para todos');
      frases[fila.id] = a.frase;
      if (a.t === 'campeon' && a.segundo) { assert.ok(a.fraseSegundo); frases[a.segundo.id] = a.fraseSegundo; }
    }
    if (d.ultimo || a.t === 'duelo') break;
    w.mando('desfile', { guerra: id, orden: 'siguiente' });
  }
  const lista = Object.values(frases);
  assert.ok(lista.length >= 5);
  assert.strictEqual(new Set(lista).size, lista.length, 'sin frases repetidas');
  assert.ok(!/ 1 victorias| 1 puntos| 1 derrotas/.test(lista.join(' ')), 'singulares bien puestos');
});

prueba('frases propias del narrador: se guardan para todas las guerras y van primero', () => {
  const w = mundo(53);
  w.falla('frase', () => w.mando('guardarFrase', { cat: 'campeon', texto: 'Sin nombre no vale.' }));
  w.mando('guardarFrase', { cat: 'campeon', texto: '¡{n} es la normalidad! {puntos} y a casa.' });
  w.mando('guardarFrase', { cat: 'ultimo', texto: '{n}, última, como el autobús de las tres.' });
  const rep = w.mando('guardarFrase', { cat: 'mitad', texto: '{n} acaba {pos}: lo normal.' });
  assert.strictEqual(rep.frases.length, 3);
  w.falla('mando', () => w.do('narrador', {}));
  const id = crearGuerra(w, { nombres: NOMBRES.slice(0, 6) });
  const g = declarar(w, id);
  NOMBRES.slice(0, 6).forEach((n) => votarTodo(w, g, n));
  w.pasa(60000);
  w.do('estado', { token: g.tok['María'] });
  w.mando('desfile', { guerra: id, orden: 'empezar' });
  const vistas = [];
  for (let k = 0; k < 40; k++) {
    const d = w.do('estado', { token: g.tok['María'] }).desfile;
    vistas.push(d.actual);
    if (d.ultimo || d.actual.t === 'duelo') break;
    w.mando('desfile', { guerra: id, orden: 'siguiente' });
  }
  const puestos = vistas.filter((a) => a.t === 'puesto');
  assert.ok(/como el autobús de las tres/.test(puestos[0].frase), 'el último lleva la frase propia');
  assert.strictEqual(puestos.filter((a) => /: lo normal\.$/.test(a.frase)).length, 1, 'la propia de mitad de tabla, una sola vez');
  const campeon = vistas.find((a) => a.t === 'campeon');
  if (campeon) assert.ok(/es la normalidad! \d+ puntos? y a casa/.test(campeon.frase), campeon.frase);
  const borrar = rep.frases[0].id;
  assert.strictEqual(w.mando('guardarFrase', { borrar }).frases.length, 2);
  assert.strictEqual(w.mando('narrador', {}).frases.length, 2);
});

prueba('torneo por eliminatorias: cuadro con exentos, rondas, 3.er puesto y desfile', () => {
  const w = mundo(59);
  const id = crearGuerra(w, { nombres: NOMBRES.slice(0, 6), plan: { formato: 'torneo', ritmo: 'diaria' } });
  assert.strictEqual(w.mando('plan', { guerra: id }).plan.formato, 'torneo');
  const g = declarar(w, id);
  let est = w.do('estado', { token: g.tok['María'] });
  const c = est.guerra.cuadro;
  assert.strictEqual(est.guerra.formato, 'torneo');
  assert.strictEqual(est.guerra.ofensivas, 3, '6 combatientes: 3 rondas');
  assert.strictEqual(c.rondas[0].length, 4);
  assert.strictEqual(c.rondas[0].filter((nd) => !nd.b).length, 2, 'dos exentos');
  assert.ok(c.rondas[0].filter((nd) => !nd.b).every((nd) => nd.pasa === nd.a), 'los exentos ya pasan');
  assert.strictEqual(w.doc(id).batallas.length, 2, 'sólo los cruces de la primera ronda');
  assert.ok(est.guerra.ordenanzas.some((r) => r.t === 'Torneo por eliminatorias') && !est.guerra.ordenanzas.some((r) => r.t === 'Los puntos'));
  w.falla('torneo', () => w.mando('armisticio', { guerra: id, decisiones: {} }));
  // Primera ronda: votan todos y se cierra sola.
  NOMBRES.slice(0, 6).forEach((n) => votarTodo(w, g, n));
  const n0 = w.correos.length;
  w.pasa(20000);
  est = w.do('estado', { token: g.tok['María'] });
  assert.strictEqual(est.guerra.cuadro.actual, 2);
  assert.ok(est.guerra.cuadro.rondas[0].every((nd) => nd.pasa), 'se sabe quién pasa');
  assert.ok(!JSON.stringify(est.guerra.cuadro).includes('"va"'), 'sin votos');
  assert.strictEqual(est.guerra.cuadro.rondas[1].length, 2);
  assert.ok(w.correos.slice(n0).some((m) => /se abren las semifinales/.test(m.asunto) && /Pasan de ronda/.test(m.html)), 'correo de nueva ronda');
  // Semifinales: el alto mando cierra la ronda sin esperar a todos.
  votarTodo(w, g, 'María');
  const r = w.mando('cerrarRonda', { guerra: id });
  assert.strictEqual(r.cerrada, 2);
  est = w.do('estado', { token: g.tok['María'] });
  assert.strictEqual(est.guerra.cuadro.actual, 3);
  assert.ok(est.guerra.cuadro.tercero && est.batallas.some((b) => b.tercero), 'se juega el 3.er puesto');
  NOMBRES.slice(0, 6).forEach((n) => votarTodo(w, g, n));
  w.pasa(20000);
  est = w.do('estado', { token: g.tok['María'] });
  assert.strictEqual(est.guerra.fase, 'terminada');
  assert.strictEqual(est.guerra.cuadro.rondas[2][0].pasa, null, 'la final no se sabe hasta el desfile');
  const doc = w.doc(id), fin = doc.cuadro.rondas[2][0], ter = doc.cuadro.tercero;
  const tabla = doc.resultado.tabla;
  assert.strictEqual(tabla[0].id, fin.pasa);
  assert.strictEqual(tabla[1].id, fin.pasa === fin.a ? fin.b : fin.a);
  assert.strictEqual(tabla[2].id, ter.pasa);
  assert.strictEqual(tabla.length, 6);
  assert.strictEqual(doc.resultado.empate, null);
  w.mando('desfile', { guerra: id, orden: 'empezar' });
  const pasos = w.doc(id).desfile.pasos.map((p) => p.t);
  assert.ok(pasos.includes('finalistas') && pasos[pasos.length - 1] === 'campeon' && !pasos.includes('duelo'));
});

prueba('torneo: un cruce empatado lo gana el mejor del escalafón', () => {
  const w = mundo(61);
  const id = crearGuerra(w, { nombres: NOMBRES.slice(0, 4), plan: { extras: { desfile: false } } });
  const g1 = declarar(w, id);
  NOMBRES.slice(0, 4).forEach((n) => votarTodo(w, g1, n));
  w.pasa(60000); w.do('estado', { token: g1.tok['María'] });
  w.mando('publicar', { guerra: id });
  const { id: id2 } = w.mando('contraofensiva', { guerra: id });
  w.mando('guardarPlan', { guerra: id2, plan: { formato: 'torneo' } });
  const g2 = declarar(w, id2);
  const rangos = w.doc(id2).rangos;
  assert.strictEqual(Object.keys(rangos).length, 4, 'rangos sacados del escalafón');
  // Empate en el primer cruce: cada votante elige de forma que queden igualados.
  const doc = w.doc(id2), nd = doc.cuadro.rondas[0][0];
  const votan = NOMBRES.slice(0, 4).filter((n) => g2.id[n] !== nd.a && g2.id[n] !== nd.b);
  w.do('votar', { token: g2.tok[votan[0]], batalla: nd.bid, elegido: nd.a });
  w.do('votar', { token: g2.tok[votan[1]], batalla: nd.bid, elegido: nd.b });
  w.pasa(20000);
  w.mando('cerrarRonda', { guerra: id2 });
  const pasa = w.doc(id2).cuadro.rondas[0][0].pasa;
  assert.strictEqual(pasa, rangos[nd.a] < rangos[nd.b] ? nd.a : nd.b);
});

prueba('borrar una guerra publicada: desaparece de crónicas, escalafón y grados', () => {
  const w = mundo(17);
  const id = crearGuerra(w, { nombres: NOMBRES.slice(0, 4), plan: { extras: { desfile: false } } });
  const g = declarar(w, id);
  NOMBRES.slice(0, 4).forEach((n) => votarTodo(w, g, n));
  w.pasa(60000);
  w.do('estado', { token: g.tok['María'] });
  w.mando('publicar', { guerra: id });
  assert.strictEqual(w.do('cronicas', { token: g.tok['María'] }).guerras.length, 1);
  const { id: id2 } = w.mando('contraofensiva', { guerra: id });
  w.mando('borrarGuerra', { guerra: id });
  assert.deepStrictEqual(w.mando('cuartel', {}).guerras.map((x) => x.id), [id2]);
  w.falla('noexiste', () => w.do('estado', { token: g.tok['María'] }));
  const g2 = declarar(w, id2);
  assert.ok(g2.doc.gente.every((x) => x.grado === 0), 'la guerra borrada ya no asciende a nadie');
  assert.strictEqual(w.do('cronicas', { token: g2.tok['María'] }).guerras.length, 0);
  assert.ok(w.registro.some((f) => f[3] === 'borrar'));
});

prueba('orden de movilización: un correo por combatiente con su enlace personal', () => {
  const w = mundo(4);
  const id = crearGuerra(w, { plan: { correo: { asunto: '¡A las armas!', apertura: 'Ha llegado la hora.', remate: 'Suerte.' } } });
  const g = declarar(w, id);
  assert.strictEqual(w.correos.length, 10);
  const c = w.correos.find((m) => m.para === 'maria@ejemplo.test');
  assert.strictEqual(c.asunto, '¡A las armas!');
  assert.strictEqual(c.nombre, 'Fran');
  assert.ok(c.html.includes('https://ejemplo.test/guerra/#t=' + g.tok['María']));
  assert.ok(/>9<\/div>[^]*ofensivas/.test(c.html) && />36<\/div>[^]*batallas por votar/.test(c.html));
  assert.ok(c.html.includes('Ha llegado la hora.') && c.html.includes('Suerte.') && c.html.includes('María, la patria te reclama.'));
  assert.strictEqual(new Set(Object.values(g.tok)).size, 10);
  assert.ok(c.html.includes('Así es esta guerra'), 'sin llamamiento, la orden explica el juego');
});

prueba('parejas: se marcan en los dos sentidos, duelo doméstico de estrella, porra cruzada, sincronía, lealtad y guiños', () => {
  const w = mundo(77);
  const nombres = NOMBRES.slice(0, 6);
  const gente = nombres.map((n, i) => ({ nombre: n, correo: n.toLowerCase().normalize('NFD').replace(/[^a-z]/g, '') + '@ejemplo.test', mando: i === 3 }));
  gente[0].parejaK = 1;               // María y Andrés
  gente[4].parejaK = 5;               // Javier y Elena
  gente[2].parejaK = 0;               // Carmen intenta ser pareja de María: ya está cogida, no cuenta
  const id = crearGuerra(w, { nombres, plan: { ritmo: 'diaria', gente, extras: { lealtad: true } } });
  const g = declarar(w, id), P = Object.fromEntries(g.doc.gente.map((x) => [x.nombre, x.pareja ? g.nombre[x.pareja] : null]));
  assert.deepStrictEqual(P, { 'María': 'Andrés', 'Andrés': 'María', Carmen: null, Fran: null, Javier: 'Elena', Elena: 'Javier' });
  // Duelo doméstico: en la ofensiva en que se cruzan María y Andrés, ésa es la batalla del día, marcada.
  const casa = g.doc.batallas.find((b) => [b.a, b.b].sort().join() === [g.id['María'], g.id['Andrés']].sort().join());
  w.pasa((casa.of - 1) * 86400000 + 3600000);
  const fila = w.do('estado', { token: g.tok['Carmen'] }).batallas.find((b) => b.id === casa.id);
  assert.ok(fila.casa && fila.delDia, 'la batalla de la pareja es la del día y va marcada');
  w.pasa(10 * 86400000);
  // Todos votan; María vota siempre a Andrés cuando él combate con otro, y Andrés a nadie en especial.
  nombres.forEach((n) => votarTodo(w, g, n, n === 'María' ? (b) => (b.a === g.id['Andrés'] || b.b === g.id['Andrés'] ? g.id['Andrés'] : b.a) : null));
  const est = w.do('estado', { token: g.tok['María'] });
  assert.strictEqual(est.porra.pareja, g.id['Andrés'], 'la porra pide el puesto de su pareja');
  w.do('porra', { token: g.tok['María'], orden: est.gente.filter((x) => x.combate !== false).map((x) => x.id), pareja: 2 });
  w.falla('porra', () => w.do('porra', { token: g.tok['Javier'], orden: est.gente.map((x) => x.id), pareja: 99 }));
  w.pasa(60000); w.do('estado', { token: g.tok['María'] });
  const r = w.mando('informe', { guerra: id }).resultado;
  assert.strictEqual(r.parejas.lista.length, 2);
  const ma = r.parejas.lista.find((x) => [x.a, x.b].includes(g.id['María']));
  assert.ok(ma.duelo && ma.sinc.de > 0 && ma.sinc.pct >= 0, 'duelo y sincronía');
  assert.strictEqual(ma.leal[g.id['María']].n, ma.leal[g.id['María']].de, 'María, leal en todos los combates de Andrés');
  assert.strictEqual(ma.cruzada[g.id['María']].dijo, 2);
  assert.ok(r.parejas.premios.almas, 'medalla de almas gemelas');
  w.mando('desfile', { guerra: id, orden: 'empezar' });
  const pasos = w.doc(id).desfile.pasos.map((x) => x.t);
  assert.ok(pasos.includes('parejas') && pasos.indexOf('parejas') < pasos.indexOf('finalistas'), 'paso de parejas antes de la final');
  let guinos = 0;
  while (w.doc(id).desfile.paso < pasos.length - 1) {
    const a = w.do('estado', { token: g.tok['Carmen'] }).desfile.actual;
    if (a.t === 'puesto' && a.guino) guinos++;
    if (a.t === 'parejas') assert.strictEqual(a.parejas.lista.length, 2);
    w.mando('desfile', { guerra: id, orden: 'siguiente' });
  }
  const tabla = r.tabla, pos = Object.fromEntries(tabla.map((f) => [f.id, f.pos]));
  const esperado = [['María', 'Andrés'], ['Javier', 'Elena']].filter(([x, y]) => Math.min(pos[g.id[x]], pos[g.id[y]]) > 2).length;
  assert.ok(guinos >= esperado, 'el narrador hace guiños de pareja');
});

prueba('orden de movilización: la tropa dibujada va dentro del correo', () => {
  const w = mundo(41);
  const id = crearGuerra(w, {});
  const tropa = 'data:image/jpeg;base64,' + 'A'.repeat(4000);
  w.mando('declarar', { guerra: id, tropa });
  const c = w.correos.find((m) => /Comienza/.test(m.asunto));
  assert.ok(c.html.includes('cid:tropa') && c.imagenes.length === 1 && c.imagenes[0].datos === tropa);
  const w2 = mundo(42), id2 = crearGuerra(w2, {});
  w2.mando('declarar', { guerra: id2, tropa: 'javascript:alert(1)' });
  assert.ok(!w2.correos[0].html.includes('cid:tropa'), 'sin una imagen válida, el correo sale sin ella');
});

prueba('votar: no en combates propios, sin repetir, con retirada sólo en los 10 segundos', () => {
  const w = mundo(5);
  const g = declarar(w, crearGuerra(w));
  const est = w.do('estado', { token: g.tok['Javier'] });
  assert.strictEqual(est.batallas.length, 45);
  assert.strictEqual(est.batallas.filter((b) => b.mia).length, 36);
  assert.strictEqual(est.progreso.total, 360);
  assert.strictEqual(est.guerra.ofensivas, 9);
  assert.ok(!est.mando && !JSON.stringify(est).includes('@'), 'un combatiente no ve correos ni datos del mando');
  const propia = est.batallas.find((b) => !b.mia), ajena = est.batallas.filter((b) => b.mia);
  w.falla('propia', () => w.do('votar', { token: g.tok['Javier'], batalla: propia.id, elegido: propia.a }));
  w.falla('voto', () => w.do('votar', { token: g.tok['Javier'], batalla: ajena[0].id, elegido: g.id['Javier'] }));
  w.do('votar', { token: g.tok['Javier'], batalla: ajena[0].id, elegido: ajena[0].a, proclama: '  Porque sí.  ' });
  w.do('votar', { token: g.tok['Javier'], batalla: ajena[0].id, elegido: ajena[0].a });          // reintento idéntico: inocuo
  w.falla('repetido', () => w.do('votar', { token: g.tok['Javier'], batalla: ajena[0].id, elegido: ajena[0].b }));
  w.pasa(8000);
  assert.strictEqual(w.do('retirar', { token: g.tok['Javier'], batalla: ajena[0].id }).faltan, 36);
  w.do('votar', { token: g.tok['Javier'], batalla: ajena[0].id, elegido: ajena[0].b });
  w.pasa(15000);
  w.falla('tarde', () => w.do('retirar', { token: g.tok['Javier'], batalla: ajena[0].id }));
  const est2 = w.do('estado', { token: g.tok['Javier'] });
  assert.strictEqual(est2.batallas.find((b) => b.id === ajena[0].id).voto, ajena[0].b);
  assert.strictEqual(est2.progreso.emitidos, 1);
  assert.strictEqual(est2.progreso.rezagados.find((r) => r.id === g.id['Javier']).faltan, 35);
  // El voto de Javier no aparece en el estado de otro combatiente.
  const otro = JSON.stringify(w.do('estado', { token: g.tok['María'] }));
  assert.ok(!otro.includes('Porque sí'));
  // Sondeo barato: con la misma revisión no se reenvía nada.
  const rev = w.do('estado', { token: g.tok['Javier'] }).rev;
  assert.strictEqual(w.do('estado', { token: g.tok['Javier'], rev }).igual, true);
});

prueba('guerra completa: porra, parte, armisticio con expulsión e indulto, informe, espía, desfile y crónicas', () => {
  const w = mundo(6);
  const id = crearGuerra(w);
  const g = declarar(w, id);
  // La porra no se abre hasta terminar los votos.
  w.falla('porra', () => w.do('porra', { token: g.tok['María'], orden: g.doc.gente.map((x) => x.id) }));
  // Votan todos menos Paco (nada) y Lola (se deja 4). Javier lleva la contraria a menudo.
  const rebelde = (b, a, bb) => { const fa = NOMBRES.indexOf(a), fb = NOMBRES.indexOf(bb); return (b.id % 3 === 0) === (fa < fb) ? b.b : b.a; };
  NOMBRES.filter((n) => n !== 'Paco' && n !== 'Lola').forEach((n) => { votarTodo(w, g, n, n === 'Javier' ? rebelde : null); w.pasa(3600000); });
  assert.ok(w.doc(id).parte, 'el parte de mitad de contienda está listo');
  votarTodo(w, g, 'Lola', null, 32);
  let est = w.do('estado', { token: g.tok['Fran'], mando: 'clave-mando' });
  assert.deepStrictEqual(est.progreso.rezagados.map((r) => g.nombre[r.id] + ':' + r.faltan), ['Paco:36', 'Lola:4']);
  assert.strictEqual(est.progreso.emitidos, 8 * 36 + 32);
  assert.ok(est.mando && est.mando.general, 'el alto mando recibe su panel');
  assert.strictEqual(est.guerra.fase, 'abierta');
  // Porras: orden real esperado para María; al revés para Rafa.
  const orden = NOMBRES.map((n) => g.id[n]);
  w.do('porra', { token: g.tok['María'], orden });
  w.do('porra', { token: g.tok['Rafa'], orden: orden.slice().reverse() });
  w.falla('porra', () => w.do('porra', { token: g.tok['Lola'], orden }));
  w.falla('porra', () => w.do('porra', { token: g.tok['Elena'], orden: orden.slice(1) }));
  // El alto mando ve quién falta por hacer la porra, y si ya puede (ha votado todo) o aún está votando.
  const pend = w.do('estado', { token: g.tok['Fran'], mando: 'clave-mando' }).mando.porraPendiente;
  const pn = pend.map((x) => g.nombre[x.id]);
  assert.ok(!pn.includes('María') && !pn.includes('Rafa') && pn.includes('Elena'), 'faltan los que no la han hecho');
  assert.strictEqual(pend.find((x) => g.nombre[x.id] === 'Lola').puede, false, 'Lola aún vota');
  assert.ok(!JSON.stringify(w.do('estado', { token: g.tok['Rafa'] })).includes('porraPendiente'), 'los combatientes no lo ven');
  // Radio Macuto: la pulla espera en censura y sólo el alto mando ve de quién es.
  w.do('pulla', { token: g.tok['Rafa'], texto: 'Que alguien despierte a Paco.' });
  assert.strictEqual(w.do('estado', { token: g.tok['Rafa'] }).radio.enCensura, 1);
  const avisoPulla = w.correos[w.correos.length - 1];
  assert.ok(avisoPulla.para === 'fran@ejemplo.test' && /pulla de Rafa/.test(avisoPulla.asunto) && avisoPulla.html.includes('despierte a Paco'));
  assert.strictEqual(w.do('estado', { token: g.tok['María'] }).radio.antena.length, 0);
  est = w.do('estado', { token: g.tok['Fran'], mando: 'clave-mando' });
  assert.strictEqual(est.mando.pullas[0].de, g.id['Rafa']);
  w.mando('moderar', { guerra: id, id: est.mando.pullas[0].id, emitir: true });
  const antena = w.do('estado', { token: g.tok['María'] }).radio.antena;
  assert.strictEqual(antena.length, 1);
  assert.ok(!('de' in antena[0]), 'en antena no sale el autor');
  // Toque de diana manual: a los dos rezagados.
  const antes = w.correos.length;
  w.mando('guardarPlan', { guerra: id, plan: { firma: 'Francisco M. Romero' } });
  assert.strictEqual(w.mando('tocarDiana', { guerra: id }).enviados, 2);
  const toque = w.correos.slice(antes).find((m) => m.para === 'paco@ejemplo.test');
  assert.ok(/toque de diana, te quedan 36 batallas/.test(toque.asunto) && toque.html.includes('Lola (4)') && toque.html.includes('Paco, el enemigo sigue esperando: te quedan 36 batallas.') && toque.nombre === 'Francisco M. Romero');
  // Armisticio: hay que decidir sobre todos los rezagados.
  w.falla('mando', () => w.do('armisticio', { token: g.tok['María'], decisiones: {} }));
  w.falla('decision', () => w.mando('armisticio', { guerra: id, decisiones: { [g.id['Paco']]: { accion: 'expulsar' } } }));
  w.falla('fase', () => w.mando('informe', { guerra: id }));
  const arm = w.mando('armisticio', { guerra: id, decisiones: {
    [g.id['Paco']]: { accion: 'expulsar', sentencia: 'Condenado a pelar patatas.' }, [g.id['Lola']]: { accion: 'indultar' } } });
  assert.deepStrictEqual(arm, { contendientes: 9, batallas: 36 });
  w.falla('fase', () => w.do('votar', { token: g.tok['Lola'], batalla: 1, elegido: g.id['María'] }));

  // Informe clasificado.
  const inf = w.mando('informe', { guerra: id });
  const t = inf.resultado.tabla;
  assert.strictEqual(t.length, 9);
  assert.deepStrictEqual(t.map((f) => f.pos), [1, 2, 3, 4, 5, 6, 7, 8, 9]);
  assert.strictEqual(g.nombre[t[0].id], 'María');
  assert.strictEqual(g.nombre[t[8].id], 'Nuria');
  t.forEach((f) => { assert.strictEqual(f.g + f.e + f.p, 8); assert.strictEqual(f.pts, 3 * f.g + f.e); assert.strictEqual(f.dif, f.vf - f.vc); });
  assert.strictEqual(t.reduce((s, f) => s + f.g, 0), t.reduce((s, f) => s + f.p, 0));
  assert.strictEqual(t.reduce((s, f) => s + f.dif, 0), 0);
  for (let i = 1; i < t.length; i++) assert.ok(t[i - 1].pts > t[i].pts || (t[i - 1].pts === t[i].pts && t[i - 1].dif >= t[i].dif));
  assert.strictEqual(inf.resultado.batallas.length, 36);
  const votosTotales = inf.resultado.batallas.reduce((s, b) => s + b.va + b.vb, 0);
  assert.strictEqual(votosTotales, 8 * 28 + (28 - inf.resultado.indultados[0].faltaban), 'cada batalla sólo cuenta votos de quienes siguen en la guerra');
  assert.strictEqual(g.nombre[inf.resultado.desertores[0].id], 'Paco');
  assert.strictEqual(inf.resultado.desertores[0].sentencia, 'Condenado a pelar patatas.');
  assert.ok(!inf.resultado.batallas.some((b) => b.a === g.id['Paco'] || b.b === g.id['Paco']));
  assert.ok(inf.votos.every((v) => !v.a.includes(g.id['Paco']) && !v.b.includes(g.id['Paco'])));
  assert.strictEqual(g.nombre[inf.resultado.premios.rebelde.id], 'Javier');
  assert.strictEqual(g.nombre[inf.resultado.premios.tardon.id], 'Lola');
  assert.strictEqual(inf.resultado.premios.tardon.motivo, 'indulto');
  assert.ok(inf.resultado.premios.borrego && inf.resultado.premios.borrego.id !== inf.resultado.premios.rebelde.id);
  assert.strictEqual(g.nombre[inf.resultado.porra.gana[0]], 'María');
  assert.ok(inf.resultado.porra.lista[0].suma < inf.resultado.porra.lista[1].suma);
  const af = inf.resultado.afinidad[g.id['María']];
  assert.ok(af && af.companero.de === 21 && af.enemigo.n <= af.companero.n);
  assert.strictEqual(g.nombre[af.enemigo.id], 'Javier');

  // Alto el fuego: nadie ve resultados; cada uno tiene un espía.
  est = w.do('estado', { token: g.tok['Elena'] });
  assert.strictEqual(est.guerra.fase, 'terminada');
  assert.ok(!est.resultado && !est.desfile);
  assert.ok(!JSON.stringify(est).includes('"va"'), 'antes del desfile no viajan recuentos');
  const una = est.batallas[0];
  const esp = w.do('espiar', { token: g.tok['Elena'], batalla: una.id });
  assert.ok([una.a, una.b, 'empate'].includes(esp.gana));
  w.falla('gastado', () => w.do('espiar', { token: g.tok['Elena'], batalla: est.batallas[1].id }));
  assert.strictEqual(w.do('estado', { token: g.tok['Elena'] }).espia.usado.gana, esp.gana);
  // Quien no hizo la porra aún puede hacerla una vez, salvo que ya haya espiado.
  w.falla('porra', () => w.do('porra', { token: g.tok['Elena'], orden: orden.filter((x) => x !== g.id['Paco']) }));
  w.do('porra', { token: g.tok['Carmen'], orden: orden.filter((x) => x !== g.id['Paco']) });
  w.falla('porra', () => w.do('porra', { token: g.tok['Carmen'], orden: orden.filter((x) => x !== g.id['Paco']) }));

  // Proclamas con estrella para el desfile.
  const b0 = w.doc(id).batallas.find((b) => b.a !== g.id['Paco'] && b.b !== g.id['Paco'] && b.a !== g.id['Elena'] && b.b !== g.id['Elena']);
  w.falla('noexiste', () => w.mando('estrella', { guerra: id, batalla: b0.id, de: g.id['Elena'], si: true }));

  // Desfile.
  w.falla('mando', () => w.do('desfile', { token: g.tok['María'], orden: 'empezar' }));
  w.mando('desfile', { guerra: id, orden: 'empezar' });
  const tipos = [];
  let v;
  for (;;) {
    v = w.do('estado', { token: g.tok['Rafa'] }).desfile;
    tipos.push(v.actual.t + (v.actual.pos || v.actual.cual || ''));
    if (v.ultimo) break;
    // En cada paso, el público sólo conoce los puestos ya revelados.
    const reveladosIds = v.revelados.map((r) => r.id);
    if (v.actual.t === 'finalistas') { assert.strictEqual(v.actual.entre.length, 2); assert.ok(!reveladosIds.includes(t[1].id), 'el 2.º puesto no se desvela antes que el campeón'); }
    assert.ok(!reveladosIds.includes(t[0].id), 'el campeón no se filtra antes de tiempo');
    w.mando('desfile', { guerra: id, orden: 'siguiente' });
  }
  assert.deepStrictEqual(tipos, ['consejo', 'puesto9', 'puesto8', 'puesto7', 'puesto6', 'puesto5', 'puesto4',
    'condecoracionrebelde', 'condecoracionborrego', 'condecoraciontardon', 'puesto3', 'finalistas', 'campeon']);
  assert.strictEqual(v.revelados.length, 9);
  assert.strictEqual(v.actual.fila.id, t[0].id);
  // La carrera de posiciones llega con el campeón y acaba en la tabla final.
  assert.ok(v.actual.evolucion.length >= 2, 'evolución por ofensivas');
  assert.deepStrictEqual(v.actual.evolucion[v.actual.evolucion.length - 1].filas.map((f) => f.id), t.map((f) => f.id));
  assert.strictEqual(g.nombre[v.actual.porra.gana[0]], 'María');
  assert.strictEqual(v.porra[0].suma, inf.resultado.porra.lista[0].suma, 'la porra en directo acaba igual que la final');
  w.falla('fin', () => w.mando('desfile', { guerra: id, orden: 'siguiente' }));
  w.mando('desfile', { guerra: id, orden: 'terminar' });

  // Publicada: todos ven el parte, pero no quién votó a quién.
  est = w.do('estado', { token: g.tok['Rafa'] });
  assert.strictEqual(est.guerra.fase, 'publicada');
  assert.strictEqual(est.resultado.tabla.length, 9);
  assert.ok(est.resultado.evolucion && est.resultado.evolucion.length >= 2, 'el parte final lleva la evolución');
  assert.ok(est.mia.afinidad.companero);
  assert.ok(!JSON.stringify(est).includes('"votos":[{'), 'el detalle de votos no llega a los combatientes');

  // Crónicas y grados: todos ascienden menos el desertor.
  const cr = w.do('cronicas', { token: g.tok['Rafa'] });
  assert.strictEqual(cr.guerras.length, 1);
  assert.strictEqual(cr.guerras[0].campeon, t[0].id);
  const personaPaco = cr.guerras[0].gente.find((x) => x.nombre === 'Paco');
  assert.ok(personaPaco.desertor && !cr.grados[personaPaco.persona]);
  assert.strictEqual(cr.grados[cr.persona], 1);
  assert.strictEqual(cr.series[0].ediciones, 1);
  assert.strictEqual(cr.series[0].filas[0].nombre, 'María');
  assert.strictEqual(cr.series[0].filas.find((f) => f.nombre === 'Paco').des, 1);

  // Contraofensiva: misma gente, y los grados se ven en la nueva guerra.
  const { id: id2 } = w.mando('contraofensiva', { guerra: id });
  const g2 = declarar(w, id2);
  assert.strictEqual(g2.doc.gente.length, 10);
  assert.strictEqual(g2.doc.gente.find((x) => x.nombre === 'María').grado, 1);
  assert.strictEqual(g2.doc.gente.find((x) => x.nombre === 'Paco').grado, 0);
  assert.strictEqual(w.mando('cuartel', {}).guerras.length, 2);
});

prueba('fin automático: la guerra acaba sola pasada la cortesía del último voto, y el último aún puede hacer la porra', () => {
  const w = mundo(7);
  const id = crearGuerra(w, { nombres: NOMBRES.slice(0, 5) });
  const g = declarar(w, id);
  NOMBRES.slice(0, 5).forEach((n) => votarTodo(w, g, n));
  w.t -= 1000;   // el último voto es de «ahora mismo»
  assert.strictEqual(w.do('estado', { token: g.tok['María'] }).guerra.fase, 'abierta', 'durante la cortesía sigue abierta');
  w.pasa(20000);
  const est = w.do('estado', { token: g.tok['Javier'] });
  assert.strictEqual(est.guerra.fase, 'terminada');
  assert.strictEqual(est.porra.abierta, true);
  w.do('porra', { token: g.tok['Javier'], orden: g.doc.gente.map((x) => x.id) });
  assert.strictEqual(w.do('estado', { token: g.tok['Javier'] }).porra.abierta, false);
});

prueba('empate a puntos en cabeza: duelo final en directo durante el desfile', () => {
  const w = mundo(8);
  const id = crearGuerra(w, { nombres: NOMBRES.slice(0, 5), plan: { extras: { condecoraciones: false } } });
  const g = declarar(w, id);
  // María y Andrés ganan a todos los demás y empatan su combate directo (votan 3: Carmen, Fran, Javier → forzamos 1-1 con abstención imposible, así que usamos 4 jugadores votando 2-... )
  // Con 5 jugadores cada batalla tiene 3 votos: no hay empates de batalla. Hacemos que María gane a Andrés pero pierda con Carmen, y Andrés gane a Carmen.
  const elegir = (b, a, bb) => {
    const par = [a, bb].sort().join('-');
    if (par === 'Andrés-María') return a === 'María' ? b.a : b.b;
    if (par === 'Carmen-María') return a === 'Carmen' ? b.a : b.b;
    if (par === 'Andrés-Carmen') return a === 'Andrés' ? b.a : b.b;
    return NOMBRES.indexOf(a) < NOMBRES.indexOf(bb) ? b.a : b.b;
  };
  NOMBRES.slice(0, 5).forEach((n) => votarTodo(w, g, n, elegir));
  w.pasa(60000);
  w.do('estado', { token: g.tok['Fran'] });
  const inf = w.mando('informe', { guerra: id });
  assert.deepStrictEqual(inf.resultado.empate.map((x) => g.nombre[x]).sort(), ['Andrés', 'Carmen', 'María']);
  assert.ok(inf.resultado.tabla.slice(0, 3).every((f) => f.pts === 9));
  w.mando('desfile', { guerra: id, orden: 'empezar' });
  const tipos = [];
  let v = w.do('estado', { token: g.tok['Fran'] }).desfile;
  while (v.actual.t !== 'duelo') { tipos.push(v.actual.t + (v.actual.pos || '')); w.mando('desfile', { guerra: id, orden: 'siguiente' }); v = w.do('estado', { token: g.tok['Fran'] }).desfile; }
  assert.deepStrictEqual(tipos, ['puesto5', 'puesto4']);
  assert.strictEqual(v.actual.duelo.deben, 2);
  assert.strictEqual(v.actual.duelo.puedo, true);
  assert.strictEqual(v.revelados.length, 2, 'los empatados no se revelan antes del duelo');
  w.falla('voto', () => w.do('votarDuelo', { token: g.tok['María'], elegido: g.id['María'] }));
  w.do('votarDuelo', { token: g.tok['Fran'], elegido: g.id['Carmen'] });
  w.falla('repetido', () => w.do('votarDuelo', { token: g.tok['Fran'], elegido: g.id['María'] }));
  w.do('votarDuelo', { token: g.tok['Javier'], elegido: g.id['Carmen'] });
  v = w.do('estado', { token: g.tok['Fran'] }).desfile;
  assert.strictEqual(v.actual.duelo.ganador, null, 'el ganador no se canta en la pantalla del duelo');
  const resto = [];
  for (;;) { w.mando('desfile', { guerra: id, orden: 'siguiente' }); v = w.do('estado', { token: g.tok['Fran'] }).desfile; resto.push(v.actual.t + (v.actual.pos || '')); if (v.ultimo) break; }
  assert.deepStrictEqual(resto, ['puesto3', 'finalistas', 'campeon']);
  assert.strictEqual(g.nombre[v.actual.fila.id], 'Carmen');
  w.mando('desfile', { guerra: id, orden: 'terminar' });
  const cr = w.do('cronicas', { token: g.tok['Fran'] });
  assert.strictEqual(g.nombre[cr.guerras[0].campeon], 'Carmen');
});

prueba('duelo con reloj: si nadie avanza, se cierra solo al agotarse el minuto', () => {
  const w = mundo(9);
  const id = crearGuerra(w, { nombres: NOMBRES.slice(0, 4), plan: { extras: { condecoraciones: false } } });
  const g = declarar(w, id);
  // Con 4 jugadores cada batalla tiene 2 votos. Empate total: todas las batallas 1-1.
  let alterna = 0;
  NOMBRES.slice(0, 4).forEach((n) => votarTodo(w, g, n, (b) => (alterna++ % 2 ? b.a : b.b)));
  w.pasa(60000);
  w.do('estado', { token: g.tok['María'] });
  w.mando('desfile', { guerra: id, orden: 'empezar' });
  let v = w.do('estado', { token: g.tok['María'] }).desfile;
  assert.ok(v.actual.t === 'duelo' || v.actual.t === 'puesto');
  while (v.actual.t !== 'duelo') { w.mando('desfile', { guerra: id, orden: 'siguiente' }); v = w.do('estado', { token: g.tok['María'] }).desfile; }
  assert.ok(v.actual.duelo.cierra > w.t);
  w.pasa(61000);
  v = w.do('estado', { token: g.tok['María'] }).desfile;
  assert.ok(v.actual.duelo.cerrado, 'el reloj cierra el duelo');
  assert.strictEqual(v.pasos, w.doc(id).desfile.pasos.length);
  assert.strictEqual(w.doc(id).desfile.pasos[w.doc(id).desfile.pasos.length - 1].t, 'campeon');
});

prueba('sin desfile: se publica de golpe y el duelo final se vota después, sin reloj', () => {
  const w = mundo(10);
  const id = crearGuerra(w, { nombres: NOMBRES.slice(0, 5), plan: { extras: { desfile: false } } });
  const g = declarar(w, id);
  const elegir = (b, a, bb) => {
    const par = [a, bb].sort().join('-');
    if (par === 'Andrés-María') return a === 'María' ? b.a : b.b;
    if (par === 'Carmen-María') return a === 'Carmen' ? b.a : b.b;
    if (par === 'Andrés-Carmen') return a === 'Andrés' ? b.a : b.b;
    return NOMBRES.indexOf(a) < NOMBRES.indexOf(bb) ? b.a : b.b;
  };
  NOMBRES.slice(0, 5).forEach((n) => votarTodo(w, g, n, elegir));
  w.pasa(60000);
  w.do('estado', { token: g.tok['Fran'] });
  w.falla('extra', () => w.mando('desfile', { guerra: id, orden: 'empezar' }));
  w.mando('publicar', { guerra: id });
  let est = w.do('estado', { token: g.tok['Fran'] });
  assert.strictEqual(est.guerra.fase, 'publicada');
  assert.ok(est.duelo && !est.duelo.cerrado && est.duelo.cierra === null && est.duelo.puedo);
  assert.strictEqual(w.do('cronicas', { token: g.tok['Fran'] }).guerras[0].campeon, null);
  w.do('votarDuelo', { token: g.tok['Fran'], elegido: g.id['Andrés'] });
  w.do('votarDuelo', { token: g.tok['Javier'], elegido: g.id['Andrés'] });
  est = w.do('estado', { token: g.tok['María'] });
  assert.ok(est.duelo.cerrado);
  assert.strictEqual(g.nombre[est.resultado.tabla[0].id], 'Andrés');
  assert.strictEqual(g.nombre[w.do('cronicas', { token: g.tok['Fran'] }).guerras[0].campeon], 'Andrés');
});

prueba('puntuación por votos: 3 puntos por voto recibido', () => {
  const w = mundo(11);
  const id = crearGuerra(w, { nombres: NOMBRES.slice(0, 6), plan: { puntuacion: 'votos' } });
  const g = declarar(w, id);
  NOMBRES.slice(0, 6).forEach((n) => votarTodo(w, g, n));
  w.pasa(60000);
  w.do('estado', { token: g.tok['Fran'] });
  const t = w.mando('informe', { guerra: id }).resultado.tabla;
  t.forEach((f) => { assert.strictEqual(f.pts, 3 * f.vf); assert.strictEqual(f.liga, 3 * f.g + f.e); });
  assert.strictEqual(g.nombre[t[0].id], 'María');
});

prueba('guerra de «otra cosa»: los votantes no compiten y votan todas las batallas', () => {
  const w = mundo(12);
  const cosas = ['Boda de Ana', 'Boda de Luis', 'Boda de Eva', 'Boda de Pepe'].map((n) => ({ nombre: n, combate: true }));
  const votan = NOMBRES.slice(0, 3).map((n, i) => ({ nombre: n, correo: 'v' + i + '@ejemplo.test', mando: i === 0 }));
  const id = crearGuerra(w, { plan: { nombre: 'Guerra de la mejor boda', pregunta: '¿Qué boda fue mejor?', modo: 'cosas', gente: cosas.concat(votan) } });
  const g = declarar(w, id);
  assert.strictEqual(g.r.batallas, 6);
  assert.strictEqual(w.correos.length, 3);
  const est = w.do('estado', { token: g.tok['María'] });
  assert.strictEqual(est.batallas.filter((b) => b.mia).length, 6);
  assert.strictEqual(est.progreso.total, 18);
  assert.ok(est.guerra.ordenanzas.every((o) => !/propios combates/.test(o.x)));
  NOMBRES.slice(0, 3).forEach((n) => votarTodo(w, g, n));
  w.pasa(60000);
  w.do('estado', { token: g.tok['María'] });
  const r = w.mando('informe', { guerra: id }).resultado;
  assert.strictEqual(r.tabla.length, 4);
  assert.strictEqual(g.nombre[r.tabla[0].id], 'Boda de Ana');
});

prueba('toque de diana automático: sólo de día y cuando toca', () => {
  const w = mundo(13);
  const id = crearGuerra(w, { nombres: NOMBRES.slice(0, 4), plan: { diana: { activa: true, cadaDias: 2, frases: ['{nombre}: quedan {faltan}.'] } } });
  declarar(w, id);
  const n0 = w.correos.length;
  w.pasa(86400000); w.motor.reloj();
  assert.strictEqual(w.correos.length, n0, 'al día siguiente aún no toca');
  w.pasa(86400000); w.hora = 3; w.motor.reloj();
  assert.strictEqual(w.correos.length, n0, 'de madrugada no se toca diana');
  w.hora = 11; w.motor.reloj();
  assert.strictEqual(w.correos.length, n0 + 4);
  assert.ok(w.correos[w.correos.length - 1].html.includes(': quedan 3.'));
  w.motor.reloj();
  assert.strictEqual(w.correos.length, n0 + 4, 'no repite hasta dentro de dos días');
});

prueba('una ofensiva al día: se abren a las 9:00, con aviso diario, y al final llega el alto el fuego', () => {
  const w = mundo(18);     // el mundo arranca a las 17:00
  const id = crearGuerra(w, { nombres: NOMBRES.slice(0, 4), plan: { ritmo: 'diaria', campo: 'Compañeros de trabajo', desfileInfo: 'Sábado a las 21:00', diana: { activa: false } } });
  const g = declarar(w, id);
  assert.ok(w.correos[0].html.includes('cada mañana a las 9:00 se abre otra') && w.correos[0].html.includes('Compañeros de trabajo'));
  let est = w.do('estado', { token: g.tok['María'] });
  assert.strictEqual(est.guerra.abiertas, 1);
  assert.strictEqual(est.guerra.ofensivas, 3);
  assert.ok(/Una ofensiva al día/.test(est.guerra.ordenanzas[1].t));
  assert.strictEqual(est.guerra.proxima - w.t, 16 * 3600000, 'la siguiente, mañana a las 9:00');
  const de = (of) => est.batallas.filter((b) => b.mia && b.of === of);
  w.falla('cerrada', () => w.do('votar', { token: g.tok['María'], batalla: de(2)[0].id, elegido: de(2)[0].a }));
  w.do('votar', { token: g.tok['María'], batalla: de(1)[0].id, elegido: de(1)[0].a });
  est = w.do('estado', { token: g.tok['María'] });
  assert.ok(!est.progreso.rezagados.some((r) => r.id === g.id['María']), 'quien ha votado lo abierto no es rezagado');
  assert.strictEqual(est.progreso.rezagados.length, 3);
  const n0 = w.correos.length;
  w.pasa(15 * 3600000); w.motor.reloj();
  assert.strictEqual(w.correos.length, n0, 'a las 8:00 aún no hay ofensiva nueva');
  w.pasa(2 * 3600000); w.motor.reloj(); w.motor.reloj();
  const avisos = w.correos.slice(n0);
  assert.strictEqual(avisos.length, 4, 'un aviso por combatiente, una sola vez');
  assert.ok(/se abre la ofensiva 2 de 3/.test(avisos[0].asunto) && avisos[0].html.includes('hay batallas nuevas'));
  assert.strictEqual(w.do('estado', { token: g.tok['María'] }).guerra.abiertas, 2);
  w.pasa(24 * 3600000); w.motor.reloj();
  NOMBRES.slice(0, 4).forEach((n) => votarTodo(w, g, n));
  w.pasa(60000);
  const n1 = w.correos.length;
  w.motor.reloj(); w.motor.reloj();
  const fin = w.correos.slice(n1);
  assert.strictEqual(fin.length, 4);
  assert.ok(/alto el fuego/.test(fin[0].asunto) && fin[0].html.includes('Sábado a las 21:00'));
  // Ensayo privado del desfile: no cambia nada.
  const ens = w.mando('ensayo', { guerra: id });
  assert.ok(ens.vistas.length >= 3 && ['campeon', 'duelo'].includes(ens.vistas[ens.vistas.length - 1].actual.t));
  assert.strictEqual(w.doc(id).fase, 'terminada');
  w.falla('mando', () => w.do('ensayo', { token: g.tok['María'] }));
});

prueba('presentación: enlace propio, sólo explicativo, sin nombres ni acceso a nada más', () => {
  const w = mundo(21);
  const id = crearGuerra(w, { nombres: NOMBRES.slice(0, 4), plan: { campo: 'Compañeros de trabajo', pitch: 'Ha llegado la hora.' } });
  const enlace = w.mando('plan', { guerra: id }).plan.presenta;
  assert.ok(enlace && enlace.indexOf(id + '.') === 0 && enlace !== id + '.' + w.doc(id).clave, 'clave distinta de la del enlace general');
  const d = w.do('presentacion', { p: enlace });
  assert.strictEqual(d.campo, 'Compañeros de trabajo');
  assert.strictEqual(d.pitch, 'Ha llegado la hora.');
  assert.strictEqual(d.enMarcha, false);
  assert.ok(!/María|Andrés|ejemplo\.test/.test(JSON.stringify(d).replace(d.firma, '')), 'sin nombres ni correos');
  w.falla('enlace', () => w.do('presentacion', { p: id + '.mala' }));
  w.falla('enlace', () => w.do('presentacion', { g: id + '.' + w.doc(id).clave }));
  w.falla('enlace', () => w.do('convocatoria', { p: enlace }));
  w.falla('mando', () => w.do('plan', { p: enlace, mando: 'clave-mando', guerra: id }));
  declarar(w, id);
  assert.strictEqual(w.do('presentacion', { p: enlace }).enMarcha, true);
});

prueba('Radio Macuto: emitir avisando a los combatientes, sin autor', () => {
  const w = mundo(19);
  const id = crearGuerra(w, { nombres: NOMBRES.slice(0, 4) });
  const g = declarar(w, id);
  w.do('pulla', { token: g.tok['María'], texto: 'Andrés vota con los ojos cerrados.' });
  const pl = w.do('estado', { token: g.tok['Fran'], mando: 'clave-mando' }).mando.pullas[0];
  const n0 = w.correos.length;
  assert.strictEqual(w.mando('moderar', { guerra: id, id: pl.id, emitir: true, avisar: true }).avisados, 3);
  const c = w.correos.slice(n0);
  assert.ok(c.every((m) => m.html.includes('ojos cerrados') && !/María/.test(m.html.replace(/María, alguien/, '')) && m.html.includes('&amp;ir=radio')));
  assert.ok(!c.some((m) => m.para === 'fran@ejemplo.test'));
  assert.strictEqual(w.mando('moderar', { guerra: id, id: pl.id, emitir: true, avisar: true }).avisados, 0, 'no se avisa dos veces');
});

prueba('enlaces: reenviar, liberar una carta y correos que fallan', () => {
  const w = mundo(14);
  const plan = { gente: NOMBRES.slice(0, 4).map((n, i) => ({ nombre: n, correo: (i === 1 ? 'falla' : 'ok' + i) + '@ejemplo.test', mando: i === 0 })) };
  const id = crearGuerra(w, { plan });
  const g = declarar(w, id);
  assert.strictEqual(g.r.enviados, 3);
  const panel = w.mando('plan', { guerra: id }).mando.correos;
  assert.ok(panel.find((c) => c.id === g.id['Andrés']).error);
  w.mando('reenviarOrden', { guerra: id, id: g.id['Andrés'], correo: 'andres@ejemplo.test' });
  assert.ok(w.correos.some((m) => m.para === 'andres@ejemplo.test'));
  w.do('estado', { token: g.tok['Carmen'] });
  w.mando('liberarCarta', { guerra: id, id: g.id['Carmen'] });
  w.falla('enlace', () => w.do('estado', { token: g.tok['Carmen'] }));
});

prueba('carta cambiada: se ve desde qué móvil y se libera borrando sus votos', () => {
  const w = mundo(15);
  const plan = { gente: NOMBRES.slice(0, 4).map((n, i) => ({ nombre: n, correo: 'c' + i + '@ejemplo.test', mando: i === 0 })) };
  const id = crearGuerra(w, { plan });
  const g = declarar(w, id);
  const [, luis, alberto] = NOMBRES;
  const general = w.mando('plan', { guerra: id }).mando.general;
  // Luis toca por error la carta de Alberto en el enlace general y vota con ella; luego entra con la suya desde el mismo móvil.
  const r = w.do('reclamar', { g: general, id: g.id[alberto], disp: 'movil-de-luis' });
  const deAlberto = w.do('estado', { token: r.token }).batallas.filter((b) => b.mia);
  deAlberto.forEach((b) => w.do('votar', { token: r.token, batalla: b.id, elegido: b.a, disp: 'movil-de-luis' }));
  const suya = w.do('estado', { token: g.tok[luis] }).batallas.filter((b) => b.mia)[0];
  w.do('votar', { token: g.tok[luis], batalla: suya.id, elegido: suya.a, disp: 'movil-de-luis' });
  const panel = w.mando('plan', { guerra: id }).mando.correos, cA = panel.find((c) => c.id === g.id[alberto]);
  assert.deepStrictEqual(cA.movilesCon, [g.id[luis]], 'la carta de Alberto comparte móvil con Luis');
  assert.strictEqual(cA.entrada.via, 'general');
  assert.strictEqual(panel.find((c) => c.id === g.id[luis]).entrada.via, 'correo');
  // El alto mando libera la carta de Alberto y borra sus votos: el enlace viejo deja de valer y Alberto empieza de cero.
  const res = w.mando('liberarCarta', { guerra: id, id: g.id[alberto], borrarVotos: true });
  assert.strictEqual(res.borrados, deAlberto.length);
  w.falla('enlace', () => w.do('estado', { token: r.token }));
  const nuevo = w.mando('cuartel', {}).guerras.find((x) => x.id === id);
  const enlaces = w.mando('plan', { guerra: id }).mando.correos.find((c) => c.id === g.id[alberto]);
  assert.deepStrictEqual(enlaces.movilesCon, [], 'tras liberarla, ya no comparte móvil');
  assert.ok(nuevo, 'la guerra sigue ahí');
  // Los votos de Luis con su propia carta siguen intactos.
  assert.ok(w.do('estado', { token: g.tok[luis] }).batallas.find((b) => b.id === suya.id).voto);
});

prueba('refuerzos: alguien se incorpora con la guerra empezada, combate contra todos y la guerra acaba bien', () => {
  const w = mundo(16);
  const plan = { gente: NOMBRES.slice(0, 5).map((n, i) => ({ nombre: n, correo: 'c' + i + '@ejemplo.test', mando: i === 0 })) };
  const id = crearGuerra(w, { plan });
  const g = declarar(w, id);
  const antes = w.doc(id).batallas.length, ofs = Math.max(...w.doc(id).batallas.map((b) => b.of));
  votarTodo(w, g, NOMBRES[1]);
  w.falla('gente', () => w.mando('incorporar', { guerra: id, nombre: NOMBRES[2] }));
  const r = w.mando('incorporar', { guerra: id, nombre: 'Zoe', correo: 'zoe@ejemplo.test', sexo: 'm' });
  const doc = w.doc(id), zoe = doc.gente.find((x) => x.nombre === 'Zoe');
  assert.strictEqual(r.batallas, 5, 'una batalla contra cada uno de los 5');
  assert.strictEqual(doc.batallas.length, antes + 5);
  assert.ok(doc.batallas.every((b) => b.of >= 1 && b.of <= ofs), 'no se inventan ofensivas');
  // Con 5 combatientes cada uno descansa una ofensiva: Zoe combate contra cada uno justo en su descanso.
  const porOf = {}; doc.batallas.forEach((b) => { [b.a, b.b].forEach((x) => { porOf[x + ':' + b.of] = (porOf[x + ':' + b.of] || 0) + 1; }); });
  assert.ok(Object.values(porOf).every((n) => n === 1), 'nadie combate dos veces en la misma ofensiva');
  assert.ok(w.correos.some((m) => m.para === 'zoe@ejemplo.test'), 'Zoe recibe su orden de movilización');
  const avisos = w.correos.filter((m) => /Llegan refuerzos/.test(m.asunto || ''));
  assert.strictEqual(r.avisados, 5, 'se avisa a los otros cinco');
  assert.strictEqual(avisos.length, 5);
  assert.ok(avisos.every((m) => m.para !== 'zoe@ejemplo.test' && /Qué cabe esperar de ella/.test(m.html) && /La combatiente Zoe/.test(m.html)), 'el aviso habla de ella');
  const est = w.do('estado', { token: zoe.token });
  assert.strictEqual(est.batallas.filter((b) => b.mia).length, antes, 'Zoe vota todas las batallas en las que no está');
  // Quien ya había votado todo tiene ahora las nuevas pendientes; al votar todos, la guerra termina.
  const g2 = Object.assign({}, g, { tok: Object.assign({}, g.tok, { Zoe: zoe.token }) });
  ['Zoe'].concat(NOMBRES.slice(0, 5)).forEach((n) => votarTodo(w, g2, n));
  w.pasa(60000);
  assert.strictEqual(w.do('estado', { token: zoe.token }).guerra.fase, 'terminada');
});

prueba('refuerzos sin duelos dobles: con 20 y a diario, la guerra se alarga y nadie combate dos veces el mismo día', () => {
  const w = mundo(23);
  const veinte = Array.from({ length: 20 }, (_, i) => 'Soldado ' + (i + 1));
  const id = crearGuerra(w, { nombres: veinte, plan: { ritmo: 'diaria' } });
  declarar(w, id);
  assert.strictEqual(Math.max(...w.doc(id).batallas.map((b) => b.of)), 19);
  w.pasa(3 * 24 * 3600000);  // ofensiva 4 abierta
  const sinTocar = w.doc(id).batallas.filter((b) => b.of <= 4).map((b) => b.id + ':' + b.of).sort().join();
  const r = w.mando('incorporar', { guerra: id, nombre: 'Ricardo', correo: 'r@ejemplo.test', avisar: false });
  const doc = w.doc(id);
  assert.strictEqual(r.batallas, 20);
  assert.ok(r.alargada > 0 && r.ofensivas === 19 + r.alargada, 'se alarga: ' + r.ofensivas);
  assert.ok(r.ofensivas <= 25, 'con el menor número razonable de ofensivas: ' + r.ofensivas);
  const veces = {};
  doc.batallas.forEach((b) => [b.a, b.b].forEach((x) => { const k = x + ':' + b.of; veces[k] = (veces[k] || 0) + 1; }));
  assert.ok(Object.values(veces).every((n) => n === 1), 'nadie combate dos veces en la misma ofensiva');
  assert.strictEqual(doc.batallas.filter((b) => b.of <= 4 && !b.a.startsWith('x')).filter((b) => sinTocar.includes(b.id + ':' + b.of)).length, 40, 'las ofensivas ya abiertas no se tocan');
  assert.strictEqual(doc.batallas.length, 190 + 20);
  // Una guerra con dobles ya hechos (como con el reparto antiguo): el alto mando los quita de las ofensivas por abrir.
  const d2 = w.doc(id), rico = d2.gente.find((g) => g.nombre === 'Ricardo').id;
  d2.batallas.filter((b) => b.a === rico || b.b === rico).forEach((b, i) => { b.of = 1 + (i % 19); });
  w.guardar(d2);
  const vista = w.mando('plan', { guerra: id }).mando.dobles;
  assert.ok(vista && vista.n > 0, 'el cuartel ve los dobles');
  const q = w.mando('quitarDobles', { guerra: id });
  assert.strictEqual(q.ofensivas, vista.ofensivas);
  const d3 = w.doc(id), v3 = {};
  d3.batallas.filter((b) => b.of > 4).forEach((b) => [b.a, b.b].forEach((x) => { const k = x + ':' + b.of; v3[k] = (v3[k] || 0) + 1; }));
  assert.ok(Object.values(v3).every((n) => n === 1), 'sin dobles en las ofensivas por abrir');
  w.falla('dobles', () => w.mando('quitarDobles', { guerra: id }));
});

prueba('bomba H: el alto mando adelanta ofensivas, avisa por correo y el calendario se corre', () => {
  const w = mundo(41);
  const id = crearGuerra(w, { nombres: NOMBRES.slice(0, 7), plan: { ritmo: 'diaria' } });
  const g = declarar(w, id);
  const cal = () => w.mando('plan', { guerra: id }).mando.calendario;
  const c0 = cal();
  assert.strictEqual(c0.total, 7); assert.strictEqual(c0.abiertas, 1);
  w.falla('n', () => w.mando('adelantar', { guerra: id, n: 0 }));
  const n0 = w.correos.length;
  const r = w.mando('adelantar', { guerra: id, n: 2 });
  assert.strictEqual(r.abiertas, 3);
  assert.strictEqual(w.do('estado', { token: g.tok['María'] }).guerra.abiertas, 3);
  assert.strictEqual(cal().ultima, c0.ultima - 2 * 24 * 3600000, 'la última ofensiva llega dos días antes');
  const bombas = w.correos.slice(n0);
  assert.ok(bombas.length >= 6 && bombas.every((m) => /bomba H/i.test(m.asunto) && /las ofensivas 2 a 3/.test(m.html)), 'aviso de bomba H');
  // Al día siguiente, a las 9:00, se abre la 4.ª (no se repiten las adelantadas).
  w.pasa(24 * 3600000); w.motor.reloj();
  assert.strictEqual(w.do('estado', { token: g.tok['María'] }).guerra.abiertas, 4);
  assert.ok(w.correos.slice(n0 + bombas.length).every((m) => /ofensiva 4 de 7/.test(m.asunto)));
  const t = w.mando('adelantar', { guerra: id, n: 'todas' });
  assert.strictEqual(t.abiertas, 7); assert.strictEqual(t.ultima, null);
  w.falla('quedan', () => w.mando('adelantar', { guerra: id, n: 1 }));
});

prueba('extras con la guerra en marcha: proclamas y radio se pueden encender; el resto queda fijo', () => {
  const w = mundo(52);
  const id = crearGuerra(w, { nombres: NOMBRES.slice(0, 4) });
  w.mando('guardarPlan', { guerra: id, plan: { extras: { proclamas: false, radio: false, porra: false } } });
  const g = declarar(w, id);
  w.mando('guardarPlan', { guerra: id, plan: { extras: { proclamas: true, radio: true, porra: true } } });
  const ex = w.doc(id).extras;
  assert.strictEqual(ex.proclamas, true); assert.strictEqual(ex.radio, true);
  assert.strictEqual(ex.porra, false, 'la porra queda como se declaró');
  const b = w.do('estado', { token: g.tok['María'] }).batallas.find((x) => x.mia);
  w.do('votar', { token: g.tok['María'], batalla: b.id, elegido: b.a, proclama: 'Ahora sí se puede.' });
  assert.ok(Object.values(w.doc(id).votos).some((v) => JSON.stringify(v).includes('Ahora sí se puede.')), 'la proclama se guarda');
});

prueba('raros extremos: marca anónima, alerta en Radio Macuto, desfile y aviso al encenderlo en marcha', () => {
  const w = mundo(61);
  const id = crearGuerra(w, { nombres: NOMBRES.slice(0, 5) });
  w.mando('guardarPlan', { guerra: id, plan: { extras: { raros: false } } });
  const g = declarar(w, id);
  const b = w.do('estado', { token: g.tok['María'] }).batallas.find((x) => x.mia);
  w.falla('extra', () => w.do('raros', { token: g.tok['María'], batalla: b.id }));
  const n0 = w.correos.length;
  w.mando('guardarPlan', { guerra: id, plan: { extras: { raros: true } } });
  const avisos = w.correos.slice(n0);
  assert.ok(avisos.length >= 4 && avisos.every((m) => /raros extremos/.test(m.asunto)), 'aviso a la tropa al encenderlo');
  w.mando('guardarPlan', { guerra: id, plan: { extras: { raros: false } } });
  w.mando('guardarPlan', { guerra: id, plan: { extras: { raros: true } } });
  assert.strictEqual(w.correos.length, n0 + avisos.length, 'el aviso no se repite');
  // Dos votantes la marcan: alerta en la radio (sin nombres de quién marcó).
  const quienes = NOMBRES.slice(0, 5).filter((n) => g.id[n] !== b.a && g.id[n] !== b.b);
  let r = w.do('raros', { token: g.tok[quienes[0]], batalla: b.id });
  assert.strictEqual(r.n, null, 'sin votar no ve cuántos más');
  w.do('raros', { token: g.tok[quienes[1]], batalla: b.id });
  const antena = w.do('estado', { token: g.tok[quienes[2]] }).radio.antena;
  assert.ok(antena.some((p) => p.texto.includes(g.nombre[b.a]) && p.texto.includes(g.nombre[b.b])), 'Radio Macuto da la alerta');
  assert.ok(!antena.some((p) => p.texto.includes(quienes[0]) || p.texto.includes(quienes[1])), 'sin delatar a nadie');
  w.do('votar', { token: g.tok[quienes[0]], batalla: b.id, elegido: b.a });
  const fila = w.do('estado', { token: g.tok[quienes[0]] }).batallas.find((x) => x.id === b.id);
  assert.ok(fila.raros && fila.nRaros === 2);
  w.do('raros', { token: g.tok[quienes[2]], batalla: b.id });
  w.do('raros', { token: g.tok[quienes[2]], batalla: b.id, si: false });
  assert.strictEqual(Object.keys(w.doc(id).raros[b.id]).length, 2, 'se puede desmarcar');
  assert.strictEqual(w.doc(id).pullas.filter((p) => p.auto === 'raros').length, 1, 'una sola alerta por batalla');
  // Al final, la batalla sale entre las imposibles del desfile.
  NOMBRES.slice(0, 5).forEach((n) => votarTodo(w, g, n));
  w.pasa(60000);
  const est = w.do('estado', { token: g.tok['María'] });
  assert.strictEqual(est.guerra.fase, 'terminada');
  const doc = w.doc(id);
  assert.ok(doc.resultado.raros.length === 1 && doc.resultado.raros[0].batalla === b.id && doc.resultado.raros[0].n === 2);
  assert.ok(M.reglas.pasosDesfile(doc).some((p) => p.t === 'raros'), 'paso del desfile');
});

prueba('género: el motor y la app adivinan igual, y las frases cambian con él o ella', () => {
  const fuente = fs.readFileSync(path.join(__dirname, '..', 'app', 'genero.js'), 'utf8').replace(/^export /gm, '');
  const app = new Function(fuente + '; return { adivinarSexo, sexoDe, tituloPremio, medallaPremio };')();
  ['Cristina', 'Jorge Roberto', 'Mónica', 'Carmen', 'Isabel', 'Jacobo', 'Escobar', 'Fran', 'Candela', 'Andrea', 'Luca', 'Rocío', 'Noa', 'Íñigo', 'Belén', 'Raúl', 'Javi', 'Rafa', 'Pili', ''].forEach((n) => {
    assert.deepStrictEqual(M.adivinarSexo(n), app.adivinarSexo(n), 'distinto para ' + n);
  });
  assert.strictEqual(M.adivinarSexo('Cristina').s, 'm'); assert.strictEqual(M.adivinarSexo('Carmen').s, 'm'); assert.strictEqual(M.adivinarSexo('Jacobo').s, 'h');
  assert.ok(M.adivinarSexo('Escobar').dudoso); assert.strictEqual(M.adivinarSexo('Rafa').s, 'h'); assert.ok(!M.adivinarSexo('Javi').dudoso); assert.ok(M.adivinarSexo('Fran').dudoso);
  assert.strictEqual(M.generar('Llega {{el último|la última}}', { nombre: 'Cristina' }), 'Llega la última');
  assert.strictEqual(M.generar('Llega {{el último|la última}}', { nombre: 'Cristina', sexo: 'h' }), 'Llega el último');
  assert.strictEqual(app.tituloPremio('borrego', { nombre: 'Cristina' }), 'La más borrega');
  assert.strictEqual(app.medallaPremio('adivino', { nombre: 'Jacobo' }), 'Medalla al adivino');
  assert.strictEqual(app.medallaPremio('rebelde', { nombre: 'Mónica' }), 'Medalla a la más rebelde');
});

prueba('despacho de guerra: comunicado personalizado a los elegidos, prueba al alto mando y registro sólo en el cuartel', () => {
  const w = mundo(7), gid = crearGuerra(w);
  w.falla('fase', () => w.mando('despacho', { guerra: gid, ids: [], asunto: 'x', texto: 'y' }));
  const g = declarar(w, gid);
  const [maria, andres, carmen] = [g.id['María'], g.id['Andrés'], g.id['Carmen']];
  w.falla('nadie', () => w.mando('despacho', { guerra: gid, ids: [], asunto: 'Aviso', texto: 'Hola' }));
  w.falla('nadie', () => w.mando('despacho', { guerra: gid, ids: [g.id['Fran']], asunto: 'Aviso', texto: 'Hola' }));   // el alto mando no se lo manda a sí mismo
  w.falla('texto', () => w.mando('despacho', { guerra: gid, ids: [maria], asunto: 'Aviso', texto: '  ' }));
  w.falla('mando', () => w.do('despacho', { token: g.tok['María'], ids: [andres], asunto: 'Aviso', texto: 'Hola' }));
  // Prueba: sólo le llega al alto mando, personalizada como el primero, y no queda en el registro.
  let n0 = w.correos.length;
  const pr = w.mando('despacho', { guerra: gid, ids: [maria, andres], asunto: 'Recordatorio', texto: 'Hola, {nombre}. Siga así, {soldado}.', sello: 'Aviso', prueba: true });
  assert.strictEqual(pr.como, 'María');
  assert.strictEqual(w.correos.length, n0 + 1);
  assert.strictEqual(w.correos[n0].para, 'fran@ejemplo.test');
  assert.ok(/^\[Prueba\] Despacho de guerra/.test(w.correos[n0].asunto));
  assert.ok(w.correos[n0].html.includes('Siga así, soldada.'));
  assert.ok(!(w.doc(gid).despachos || []).length);
  // Envío de verdad: cada uno con su nombre y su género, su enlace personal y los sellos.
  n0 = w.correos.length;
  const r = w.mando('despacho', { guerra: gid, ids: [maria, andres, carmen, maria], asunto: 'Ordenanzas de {nombre}', texto: 'Se le recuerda la ordenanza 3.\nConfiamos en {el}, {soldado} {nombre}.', sello: 'Recordatorio', boton: true });
  assert.strictEqual(r.enviados, 3);
  const nuevos = w.correos.slice(n0), deAndres = nuevos.find((c) => c.para === 'andres@ejemplo.test'), deMaria = nuevos.find((c) => c.para === 'maria@ejemplo.test');
  assert.strictEqual(deAndres.asunto, 'Despacho de guerra: Ordenanzas de Andrés');
  assert.ok(deAndres.html.includes('Combatiente Andrés:') && deAndres.html.includes('Confiamos en él, soldado Andrés.'));
  assert.ok(deMaria.html.includes('Confiamos en ella, soldada María.'));
  assert.ok(deMaria.html.includes(g.tok['María']) && !deMaria.html.includes(g.tok['Andrés']), 'cada uno, su enlace');
  assert.ok(deMaria.html.includes('Sólo para sus ojos') && deMaria.html.includes('Recordatorio') && deMaria.html.includes('Despacho de guerra'));
  // Sin botón y con un sello que no existe: no hay enlace ni segundo sello.
  n0 = w.correos.length;
  w.mando('despacho', { guerra: gid, ids: [carmen], asunto: 'Bien hecho', texto: 'Enhorabuena.', sello: 'Inventado', boton: false });
  assert.ok(!w.correos[n0].html.includes(g.tok['Carmen']));
  // Registro: el alto mando lo ve en el cuartel; los combatientes, no.
  const est = w.mando('estado', { guerra: gid });
  assert.strictEqual(est.mando.despacho.registro.length, 2);
  assert.strictEqual(est.mando.despacho.registro[1].enviados, 3);
  assert.ok(!est.mando.despacho.gente.some((x) => x.id === g.id['Fran']));
  const suyo = w.do('estado', { token: g.tok['María'] });
  assert.ok(!suyo.mando && !JSON.stringify(suyo).includes('Bien hecho'));
});

prueba('correos en tandas: sin tiempo, los avisos se aplazan y salen en la vuelta siguiente, sin repetir', () => {
  const w = mundo(18);
  const id = crearGuerra(w, { nombres: NOMBRES.slice(0, 6), plan: { ritmo: 'diaria', diana: { activa: false } } });
  declarar(w, id);
  const n0 = w.correos.length;
  w.pasa(17 * 3600000);                         // al día siguiente, 10:00: se abre la ofensiva 2
  w.quedaMs = 0;                                  // al reloj se le ha acabado el tiempo
  w.motor.reloj();
  assert.strictEqual(w.correos.length, n0, 'sin tiempo no sale nada');
  let doc = w.doc(id);
  assert.strictEqual(doc.avisadas, 2, 'la ofensiva queda anotada como avisada');
  assert.strictEqual(doc.pendientes.length, 1);
  const esperados = doc.pendientes[0].ids.length;
  assert.ok(esperados >= 4, 'quedan los avisos pendientes');
  assert.strictEqual(w.vueltas[w.vueltas.length - 1], 2, 'el reloj pide volver en dos minutos');
  w.quedaMs = Infinity; w.pasa(120000); w.motor.reloj(); w.motor.reloj();
  const avisos = w.correos.slice(n0);
  assert.strictEqual(avisos.length, esperados, 'salen los aplazados, una sola vez');
  assert.strictEqual(new Set(avisos.map((m) => m.para)).size, esperados);
  assert.ok(avisos.every((m) => /se abre la ofensiva 2/.test(m.asunto)));
  assert.strictEqual(w.doc(id).pendientes.length, 0);
  assert.strictEqual(w.vueltas[w.vueltas.length - 1], 0, 'sin pendientes, se borra la vuelta extra');
  assert.ok(w.registro.some((f) => /correos aplazados/.test(f[4])), 'queda anotado en el registro');
});

prueba('correos en tandas: si se acaba el cupo de Gmail, los que faltan esperan y el cuartel lo ve', () => {
  const w = mundo(19);
  const id = crearGuerra(w, { nombres: NOMBRES.slice(0, 6), plan: { ritmo: 'diaria', diana: { activa: false } } });
  declarar(w, id);
  const n0 = w.correos.length;
  w.cupo = 2;
  w.pasa(17 * 3600000); w.motor.reloj();
  assert.strictEqual(w.correos.length, n0 + 2, 'salen los que caben en el cupo');
  const doc = w.doc(id), resto = doc.pendientes[0].ids.length;
  assert.ok(resto >= 2);
  assert.strictEqual(w.vueltas[w.vueltas.length - 1], 60, 'sin cupo, vuelve a probar dentro de una hora');
  const vista = w.mando('estado', { guerra: id });
  assert.strictEqual(vista.mando.cupo.quedan, 0);
  assert.strictEqual(vista.mando.cupo.aplazados, resto);
  assert.ok(vista.mando.cupo.tropa >= 5);
  w.cupo = 100; w.pasa(3600000); w.motor.reloj();
  assert.strictEqual(w.correos.length, n0 + 2 + resto, 'con cupo nuevo salen los demás');
  assert.ok(!doc.gente.some((g) => g.correoError), 'nadie queda marcado con error');
});

prueba('copia de seguridad: de madrugada, al alto mando, sólo si algo ha cambiado', () => {
  const w = mundo(20);
  const id = crearGuerra(w, { nombres: NOMBRES.slice(0, 4) });
  declarar(w, id);
  w.hora = 3; w.motor.reloj();
  assert.strictEqual(w.copias.length, 1, 'llega la copia');
  const c = w.copias[0], mando = w.doc(id).gente.find((g) => g.mando);
  assert.strictEqual(c.para, mando.correo);
  const datos = JSON.parse(c.adjuntos[0].texto);
  assert.ok(datos.guerras[id] && datos.guerras[id].votos, 'lleva la guerra entera');
  w.pasa(86400000); w.motor.reloj();
  assert.strictEqual(w.copias.length, 1, 'sin cambios no se repite');
  w.hora = 12;
  const g = { tok: {} }; w.doc(id).gente.forEach((x) => { g.tok[x.nombre] = x.token; });
  const est = w.do('estado', { token: g.tok['María'] }), b = est.batallas.find((x) => x.mia && !x.voto);
  w.do('votar', { token: g.tok['María'], batalla: b.id, elegido: b.a });
  w.pasa(86400000); w.hora = 3; w.motor.reloj();
  assert.strictEqual(w.copias.length, 2, 'con cambios, copia nueva');
  assert.ok(w.mando('estado', { guerra: id }).mando.copia.ts, 'el cuartel sabe cuándo fue la última');
});

prueba('sello: motor/version.txt coincide con la huella del motor', () => {
  const huella = require('crypto').createHash('sha256').update(fs.readFileSync(path.join(__dirname, '..', 'motor', 'motor.js'))).digest('hex');
  assert.strictEqual(fs.readFileSync(path.join(__dirname, '..', 'motor', 'version.txt'), 'utf8').trim(), huella, 'ejecuta: node herramientas/sellar.js');
});

console.log('\n' + pruebas + ' pruebas superadas.');
