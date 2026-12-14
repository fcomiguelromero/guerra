(function () {
'use strict';
/*
 * Motor de la Guerra de la Normalidad.
 * Un único archivo: reglas puras + acciones + adaptador de Google Apps Script.
 * El cascarón instalado en Google lo descarga y lo evalúa; las pruebas de Node lo cargan igual.
 */

var VERSION = '0.1.0';
var GRACIA = 10000;          // 10 segundos de cortesía para retirar un voto
var MARGEN = 4000;           // holgura por la latencia de la red
var DIA = 86400000;
var DUELO_SEG = 60;
var HORA_OFENSIVA = 9;     // con una ofensiva al día, la nueva se abre a las 9:00
var EXTRAS = ['porra', 'espia', 'desfile', 'proclamas', 'condecoraciones', 'radio', 'raros', 'parte', 'corneta', 'termometro', 'apuestas', 'narrador',
  'duelo', 'sincronia', 'lealtad', 'porraPareja', 'guinos'];
// Extras de parejas: sólo cuentan si hay parejas marcadas, y se pueden cambiar hasta el desfile.
var EXTRAS_PAREJA = ['duelo', 'sincronia', 'lealtad', 'porraPareja', 'guinos'];
// Extras que se pueden encender o apagar con la guerra ya en marcha (hasta el desfile): cuentan desde ese momento.
var EXTRAS_EN_MARCHA = ['proclamas', 'radio', 'raros', 'condecoraciones', 'termometro', 'narrador'];
var GRADOS = ['Recluta', 'Soldado', 'Cabo', 'Sargento', 'Alférez', 'Teniente', 'Capitán', 'Comandante', 'Coronel', 'General'];

// ---------------------------------------------------------------- utilidades

function Fallo(codigo, mensaje) {
  var e = new Error(mensaje);
  e.codigo = codigo;
  e.fallo = true;
  return e;
}
function exigir(cond, codigo, mensaje) { if (!cond) throw Fallo(codigo, mensaje); }
function txt(v, max) { return String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, max || 200); }
function parrafo(v, max) { return String(v == null ? '' : v).replace(/\r/g, '').trim().slice(0, max || 2000); }
function norm(s) { return txt(s, 200).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, ''); }
// Género gramatical de cada combatiente: «h» (él) o «m» (ella). Copia de app/genero.js: si se cambia allí, hay que cambiarlo aquí.
function conjunto(t) { var m = {}; t.split(' ').forEach(function (x) { if (x) m[x] = true; }); return m; }
var NOMBRES_ELLA = conjunto('carmen isabel raquel pilar rocio consuelo mercedes dolores beatriz ines irene nicole michelle jacqueline desiree ivonne yvonne aimee chantal adele belen ruth nieves sol luz miriam ester esther abigail ' +
  'montserrat flor amparo encarnacion asuncion concepcion itziar noemi mabel maribel lourdes iris judith elisabet elizabeth salud paz angeles remedios ' +
  'milagros trinidad soledad piedad caridad leire uxue aitziber maite jone lis cloe chloe zoe cande mari isa lu marisol rosario guadalupe reyes ' +
  'raquel macarena ingrid carmen yaiza naiara arancha begonya nur noor rut edurne amaia ainhoa miren itsaso iratxe idoia aranzazu arantzazu ' +
  'covadonga montse gemma yasmin jazmin carol karen helen ellen anabel cristel liz beth ruth estrella pili susi conchi loli mamen rosi encarni paqui puri yoli geni nuri vane bego cari');
var NOMBRES_EL = conjunto('borja luca josema nicola jota garcia sasha misha kostia ilia elias jonas andreas tomas lucas matias nicolas ' +
  'jose juan luis pablo jorge carlos javier jacobo diego david daniel miguel manuel rafael alvaro sergio adrian ivan ruben oscar raul ' +
  'victor hector fernando alberto antonio francisco ignacio enrique eduardo ramon roberto gonzalo joaquin jaime marcos mario alfonso ' +
  'guillermo angel agustin cesar felix samuel ismael gabriel abel isaac aaron noel saul bruno hugo leo marc pau pol oriol jordi xavi ' +
  'iker unai aitor asier gorka ander mikel jon julen ibai eneko paco pepe pepito curro quique nacho chema manolo lolo santi rodrigo ' +
  'emilio julio cristian christian kevin jesus martin german esteban sebastian tobias gaspar baltasar melchor benito andres mateo simon ' +
  'javi rafa edu migue juanma josemi manu guille rober luisma tito tono fede kike isra lalo pancho ximo');
var NOMBRES_DUDOSOS = conjunto('fran alex cris dani sam toni juli chus pat eli ariel noa mar trini nico andrea dominique charlie jesse robin');
function adivinarSexo(nombre) {
  var n = String(nombre || '').trim().split(/[\s-]+/)[0].toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-zñ]/g, '');
  if (!n) return { s: 'h', dudoso: true };
  if (NOMBRES_DUDOSOS[n]) return { s: ['noa', 'mar', 'trini', 'eli', 'andrea'].indexOf(n) >= 0 ? 'm' : 'h', dudoso: true };
  if (NOMBRES_ELLA[n]) return { s: 'm', dudoso: false };
  if (NOMBRES_EL[n]) return { s: 'h', dudoso: false };
  if (/a$/.test(n)) return { s: 'm', dudoso: false };
  if (/(o|os|el|on|an|in|er|or|ez|is|us)$/.test(n)) return { s: 'h', dudoso: false };
  return { s: 'h', dudoso: true };
}
function sexoDe(g) { return g && (g.sexo === 'h' || g.sexo === 'm') ? g.sexo : adivinarSexo(g && g.nombre).s; }
// «{{ganador|ganadora}}» en un texto: la forma que toca para esa persona.
function generar(texto, g) { return String(texto).replace(/\{\{([^|{}]*)\|([^{}]*)\}\}/g, function (m, el, ella) { return sexoDe(g) === 'm' ? ella : el; }); }
function porId(lista) { var m = {}; lista.forEach(function (x) { m[x.id] = x; }); return m; }
function esc(s) {
  return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}
function plural(n, uno, varios) { return n + ' ' + (n === 1 ? uno : varios); }
function enumerar(nombres) {
  if (nombres.length < 2) return nombres.join('');
  var ultimo = nombres[nombres.length - 1];
  return nombres.slice(0, -1).join(', ') + (/^(i|hi)/i.test(ultimo) ? ' e ' : ' y ') + ultimo;
}
function barajar(lista, azar) {
  var a = lista.slice();
  for (var i = a.length - 1; i > 0; i--) {
    var j = Math.floor(azar() * (i + 1));
    var t = a[i]; a[i] = a[j]; a[j] = t;
  }
  return a;
}

// ---------------------------------------------------------------- reglas puras

// Todos contra todos por el método del círculo. Con número impar, uno descansa en cada ofensiva.
function calendario(ids, azar) {
  var eq = barajar(ids, azar);
  if (eq.length % 2) eq.push(null);
  var n = eq.length, batallas = [], id = 1;
  for (var r = 0; r < n - 1; r++) {
    var pares = [];
    for (var i = 0; i < n / 2; i++) {
      var x = eq[i], y = eq[n - 1 - i];
      if (x !== null && y !== null) pares.push(azar() < 0.5 ? [x, y] : [y, x]);
    }
    barajar(pares, azar).forEach(function (p) { batallas.push({ id: id++, of: r + 1, a: p[0], b: p[1] }); });
    eq.splice(1, 0, eq.pop());
  }
  return batallas;
}

function contendientes(doc) { return doc.gente.filter(function (g) { return g.combate && g.estado !== 'expulsado'; }); }
function votantes(doc) { return doc.gente.filter(function (g) { return g.vota && g.estado !== 'expulsado'; }); }
function batallasVivas(doc) {
  var vivo = porId(contendientes(doc));
  return (doc.batallas || []).filter(function (b) { return vivo[b.a] && vivo[b.b]; });
}
function puedeVotar(v, b) { return v.vota && b.a !== v.id && b.b !== v.id; }
function batallasDe(doc, v) { return batallasVivas(doc).filter(function (b) { return puedeVotar(v, b); }); }
// ------------------------------------------------------------ torneo por eliminatorias
// Cuadro de 2^R plazas: si no hay combatientes para llenarlo, algunos pasan la primera ronda sin combatir (por sorteo).
// Cada ronda es una «ofensiva»: sus batallas se crean cuando se cierra la anterior. Si hay dos semifinales de verdad,
// en la última ronda se juega también el 3.er puesto.
function esTorneo(doc) { return doc.formato === 'torneo'; }
function nombreRonda(r, total) {
  var faltan = total - r;
  return faltan === 0 ? 'Final' : faltan === 1 ? 'Semifinales' : faltan === 2 ? 'Cuartos de final' : faltan === 3 ? 'Octavos de final' : 'Ronda ' + r;
}
function rondasDe(n) { var r = 1; while (Math.pow(2, r) < n) r++; return r; }
function montarCuadro(ids, azar) {
  var n = ids.length, R = rondasDe(n), S = Math.pow(2, R), libres = S - n, eq = barajar(ids, azar), pares = [];
  for (var k = 0; k < libres; k++) pares.push([eq[k], null]);
  for (var j = libres; j < n; j += 2) pares.push([eq[j], eq[j + 1]]);
  pares = barajar(pares, azar);
  return { R: R, actual: 1, rondas: [pares.map(function (p) { return { a: p[0], b: p[1], bid: null, pasa: p[1] ? null : p[0] }; })], tercero: null };
}
// Quién pasa un cruce: más votos; si empatan, el mejor del escalafón; si no, el orden del sorteo.
function ganaCruce(doc, a, b, va, vb) {
  if (va !== vb) return va > vb ? a : b;
  var ra = (doc.rangos || {})[a], rb = (doc.rangos || {})[b];
  if (ra && rb && ra !== rb) return ra < rb ? a : b;
  if (ra && !rb) return a;
  if (rb && !ra) return b;
  var orden = doc.orden || [];
  return orden.indexOf(a) <= orden.indexOf(b) ? a : b;
}
// Clasificación del torneo: final, 3.er puesto y, por debajo, por la ronda en que cayó cada uno.
// Entre los que cayeron en la misma ronda, mejor quien cayó por menos votos y, luego, quien más votos sumó.
function clasificarTorneo(doc, rec) {
  var c = doc.cuadro, filas = rec.filas, porB = porId(rec.batallas), orden = doc.orden || [];
  var caida = {}, margen = {};
  c.rondas.forEach(function (nodos, i) {
    nodos.forEach(function (nd) {
      if (!nd.b || !nd.pasa) return;
      var pierde = nd.pasa === nd.a ? nd.b : nd.a, bt = porB[nd.bid];
      caida[pierde] = i + 1;
      margen[pierde] = bt ? (pierde === bt.a ? bt.va - bt.vb : bt.vb - bt.va) : 0;
    });
  });
  var final = c.rondas[c.R - 1] && c.rondas[c.R - 1][0], ter = c.tercero;
  var arriba = [];
  if (final && final.pasa) { arriba.push(final.pasa); arriba.push(final.pasa === final.a ? final.b : final.a); }
  if (ter && ter.pasa) { arriba.push(ter.pasa); arriba.push(ter.pasa === ter.a ? ter.b : ter.a); }
  var resto = Object.keys(filas).filter(function (id) { return arriba.indexOf(id) < 0; }).sort(function (x, y) {
    return (caida[y] || 0) - (caida[x] || 0) || (margen[y] || 0) - (margen[x] || 0) || filas[y].vf - filas[x].vf || orden.indexOf(x) - orden.indexOf(y);
  });
  var tabla = arriba.concat(resto).map(function (id, i) { var f = filas[id]; f.pos = i + 1; f.ronda = caida[id] || c.R; return f; });
  return { tabla: tabla, empate: null };
}

// Varias preguntas: la principal y hasta cuatro más, que se turnan por ofensiva.
function preguntas(doc) { return [doc.pregunta || ''].concat(doc.otras || []).filter(Boolean); }
function preguntaDe(doc, of) { var l = preguntas(doc); return l.length ? l[(of - 1) % l.length] : ''; }
// Campeón de cada pregunta: la clasificación de sus ofensivas, con los mismos desempates.
function porPregunta(doc, rec) {
  var l = preguntas(doc);
  if (l.length < 2) return [];
  return l.map(function (texto, i) {
    var bs = rec.batallas.filter(function (b) { return (b.of - 1) % l.length === i; });
    if (!bs.length) return null;
    var filas = {};
    Object.keys(rec.filas).forEach(function (id) { filas[id] = { id: id, g: 0, e: 0, p: 0, vf: 0, vc: 0 }; });
    bs.forEach(function (b) {
      var fa = filas[b.a], fb = filas[b.b];
      fa.vf += b.va; fa.vc += b.vb; fb.vf += b.vb; fb.vc += b.va;
      if (b.va > b.vb) { fa.g++; fb.p++; } else if (b.vb > b.va) { fb.g++; fa.p++; } else { fa.e++; fb.e++; }
    });
    Object.keys(filas).forEach(function (id) { var f = filas[id]; f.dif = f.vf - f.vc; f.liga = 3 * f.g + f.e; f.pts = doc.puntuacion === 'votos' ? 3 * f.vf : f.liga; });
    var t = clasificar(doc, { filas: filas, batallas: bs }).tabla;
    return { k: i + 1, texto: texto, id: t[0].id, pts: t[0].pts, g: t[0].g, e: t[0].e, p: t[0].p, batallas: bs.length };
  }).filter(Boolean);
}
// Parejas: cada persona puede tener marcada a otra como pareja (siempre en los dos sentidos).
function parejaDe(doc, id) { var g = porId(doc.gente)[id]; return g && g.pareja ? g.pareja : null; }
function hayParejas(doc) { return doc.gente.some(function (g) { return g.pareja; }); }
function esDeParejas(doc, b) { return !!b && parejaDe(doc, b.a) === b.b; }
function listaParejas(doc) {
  var vistas = {}, l = [];
  doc.gente.forEach(function (g) { if (g.pareja && !vistas[g.id] && porId(doc.gente)[g.pareja]) { vistas[g.id] = vistas[g.pareja] = true; l.push([g.id, g.pareja]); } });
  return l;
}
// Batalla del día: una por ofensiva, la misma para todos. Desde la segunda edición, el plato fuerte;
// en la primera, una al azar pero siempre la misma.
function batallaDelDia(doc, of) {
  // Duelo doméstico: si en la ofensiva se enfrenta una pareja, ésa es la batalla del día (desde que se marcaron las parejas).
  if (doc.extras && doc.extras.duelo && of > (doc.parejasDesde || 0)) {
    var casa = (doc.batallas || []).filter(function (b) { return b.of === of && esDeParejas(doc, b); })[0];
    if (casa) return casa.id;
  }
  if (doc.platos && doc.platos[of]) return doc.platos[of].id;
  var lista = (doc.batallas || []).filter(function (b) { return b.of === of; });
  if (!lista.length) return null;
  var semilla = String(doc.clave || doc.id) + ':' + of, h = 7;
  for (var i = 0; i < semilla.length; i++) h = (h * 31 + semilla.charCodeAt(i)) % 1000003;
  return lista[h % lista.length].id;
}
function esDelDia(doc, b) { return !!(doc.extras && doc.extras.apuestas) && batallaDelDia(doc, b.of) === b.id; }
// Termómetro: ¿va el voto con la mayoría de esa batalla en este momento? Sin cifras.
function termometro(doc, b, vid) {
  var vs = doc.votos[b.id] || {}, vota = porId(votantes(doc)), mio = vs[vid] && vs[vid][0], con = 0, contra = 0;
  if (!mio) return null;
  Object.keys(vs).forEach(function (k) { if (!vota[k]) return; if (vs[k][0] === mio) con++; else contra++; });
  return con + contra === 1 ? 'solo' : con > contra ? 'con' : con < contra ? 'contra' : 'empate';
}
// El adivino: quien más acierta en las apuestas de la batalla del día. A igualdad, quien menos falló.
function adivinar(doc, rec) {
  var gana = {};
  rec.batallas.forEach(function (b) { gana[b.id] = b.va > b.vb ? b.a : b.vb > b.va ? b.b : null; });
  var lista = votantes(doc).map(function (v) {
    var mias = (doc.apuestas || {})[v.id] || {}, n = 0, de = 0;
    Object.keys(mias).forEach(function (bid) { if (!(bid in gana)) return; de++; if (gana[bid] === mias[bid]) n++; });
    return { id: v.id, n: n, de: de };
  }).filter(function (f) { return f.de > 0; }).sort(function (x, y) { return y.n - x.n || x.de - y.de; });
  return lista;
}
function votoDe(doc, b, vid) { var vs = doc.votos[b.id]; return vs && vs[vid] ? vs[vid] : null; }
// En un torneo, las rondas ya cerradas no se deben: sus votos pendientes se perdieron.
function cerradaYa(doc, b) { return doc.formato === 'torneo' && doc.cuadro && b.of < doc.cuadro.actual; }
function faltan(doc, v) {
  return batallasDe(doc, v).filter(function (b) { return !votoDe(doc, b, v.id) && !cerradaYa(doc, b); }).length;
}
// Con «limite» (ofensivas ya abiertas), sólo es rezagado quien debe batallas que ya puede votar.
function progreso(doc, limite) {
  var total = 0, emitidos = 0, rezagados = [];
  votantes(doc).forEach(function (v) {
    var suyas = batallasDe(doc, v), f = faltan(doc, v);
    total += suyas.length; emitidos += suyas.length - f;
    var abiertas = limite ? suyas.filter(function (b) { return b.of <= limite; }) : suyas;
    var debe = abiertas.filter(function (b) { return !votoDe(doc, b, v.id) && !cerradaYa(doc, b); }).length;
    if (debe > 0 && v.estado === 'activo') rezagados.push({ id: v.id, faltan: debe, de: abiertas.length });
  });
  rezagados.sort(function (x, y) { return y.faltan - x.faltan; });
  return { total: total, emitidos: emitidos, rezagados: rezagados };
}

// Recuento de cada batalla viva y fila de cada contendiente.
function recuento(doc) {
  var vota = porId(votantes(doc)), filas = {};
  contendientes(doc).forEach(function (c) { filas[c.id] = { id: c.id, g: 0, e: 0, p: 0, vf: 0, vc: 0 }; });
  var batallas = batallasVivas(doc).map(function (b) {
    var va = 0, vb = 0, vs = doc.votos[b.id] || {};
    Object.keys(vs).forEach(function (vid) {
      if (!vota[vid]) return;
      if (vs[vid][0] === b.a) va++; else vb++;
    });
    var fa = filas[b.a], fb = filas[b.b];
    fa.vf += va; fa.vc += vb; fb.vf += vb; fb.vc += va;
    if (va > vb) { fa.g++; fb.p++; } else if (vb > va) { fb.g++; fa.p++; } else { fa.e++; fb.e++; }
    return { id: b.id, of: b.of, a: b.a, b: b.b, va: va, vb: vb };
  });
  Object.keys(filas).forEach(function (id) {
    var f = filas[id];
    f.dif = f.vf - f.vc;
    f.liga = 3 * f.g + f.e;
    f.pts = doc.puntuacion === 'votos' ? 3 * f.vf : f.liga;
  });
  return { filas: filas, batallas: batallas };
}

// Puntos del enfrentamiento directo dentro de un grupo de empatados.
function directo(grupo, batallas) {
  var dentro = porId(grupo), pts = {};
  grupo.forEach(function (f) { pts[f.id] = 0; });
  batallas.forEach(function (b) {
    if (!dentro[b.a] || !dentro[b.b]) return;
    if (b.va > b.vb) pts[b.a] += 3; else if (b.vb > b.va) pts[b.b] += 3; else { pts[b.a]++; pts[b.b]++; }
  });
  return pts;
}

// Clasificación: puntos, diferencia de votos, enfrentamiento directo, votos a favor y, al final, el sorteo.
function clasificar(doc, rec) {
  var sorteo = {};
  (doc.orden || doc.gente.map(function (g) { return g.id; })).forEach(function (id, i) { sorteo[id] = -i; });
  var criterios = [
    function (grupo) { var m = {}; grupo.forEach(function (f) { m[f.id] = f.pts; }); return m; },
    function (grupo) { var m = {}; grupo.forEach(function (f) { m[f.id] = f.dif; }); return m; },
    function (grupo) { return directo(grupo, rec.batallas); },
    function (grupo) { var m = {}; grupo.forEach(function (f) { m[f.id] = f.vf; }); return m; },
    function (grupo) { var m = {}; grupo.forEach(function (f) { m[f.id] = sorteo[f.id] || 0; }); return m; }
  ];
  function ordenar(grupo, nivel) {
    if (grupo.length < 2 || nivel >= criterios.length) return grupo;
    var val = criterios[nivel](grupo);
    var orden = grupo.slice().sort(function (x, y) { return val[y.id] - val[x.id]; });
    var res = [], i = 0;
    while (i < orden.length) {
      var j = i;
      while (j < orden.length && val[orden[j].id] === val[orden[i].id]) j++;
      res = res.concat(ordenar(orden.slice(i, j), nivel + 1));
      i = j;
    }
    return res;
  }
  var tabla = ordenar(Object.keys(rec.filas).map(function (id) { return rec.filas[id]; }), 0);
  tabla.forEach(function (f, i) { f.pos = i + 1; });
  // Empate en el primer puesto: basta con igualar a puntos (regla por defecto) o, si se desactiva,
  // sólo cuando persiste tras la diferencia de votos y el enfrentamiento directo.
  var empate = null;
  if (tabla.length > 1) {
    var grupo = tabla.filter(function (f) { return f.pts === tabla[0].pts; });
    if (doc.dueloPorPuntos === false) {
      grupo = grupo.filter(function (f) { return f.dif === tabla[0].dif; });
      var d = directo(grupo, rec.batallas);
      grupo = grupo.filter(function (f) { return d[f.id] === d[tabla[0].id]; });
    }
    if (grupo.length > 1) empate = grupo.map(function (f) { return f.id; });
  }
  return { tabla: tabla, empate: empate };
}

// Evolución de la clasificación, ofensiva a ofensiva (para la carrera del desfile y el gráfico de posiciones).
// Sólo en liga. El último fotograma es la tabla final (ya con el duelo, si lo hubo).
function evolucion(doc, tabla) {
  if (esTorneo(doc) || !doc.batallas || !doc.batallas.length) return null;
  var ofs = [];
  doc.batallas.forEach(function (b) { if (ofs.indexOf(b.of) < 0) ofs.push(b.of); });
  ofs.sort(function (x, y) { return x - y; });
  var cuadros = ofs.map(function (k) {
    var parcial = Object.create(doc);
    parcial.batallas = doc.batallas.filter(function (b) { return b.of <= k; });
    var cl = clasificar(parcial, recuento(parcial));
    return { of: k, filas: cl.tabla.map(function (f) { return { id: f.id, pos: f.pos, pts: f.pts }; }) };
  });
  if (tabla && cuadros.length) cuadros[cuadros.length - 1].filas = tabla.map(function (f) { return { id: f.id, pos: f.pos, pts: f.pts }; });
  return cuadros;
}

// Parejas: duelo doméstico, sincronía (cuánto votaron igual), lealtad (cuántas veces votó cada uno a su pareja
// cuando ésta combatía con otro) y porra cruzada (qué puesto le dio cada uno a su pareja). Sólo lo de los extras activos.
function parejasDe(doc, rec, tabla) {
  var x = doc.extras || {};
  if (!hayParejas(doc) || !(x.duelo || x.sincronia || x.lealtad || x.porraPareja)) return null;
  var vota = porId(votantes(doc)), pos = {}, porB = porId(rec.batallas);
  tabla.forEach(function (f) { pos[f.id] = f.pos; });
  var votoDe = function (bid, vid) { var v = (doc.votos[bid] || {})[vid]; return vota[vid] && v ? v[0] : null; };
  var lista = listaParejas(doc).map(function (par) {
    var a = par[0], b = par[1], r = { a: a, b: b };
    if (x.duelo) {
      var bc = rec.batallas.filter(function (bt) { return (bt.a === a && bt.b === b) || (bt.a === b && bt.b === a); })[0];
      if (bc) r.duelo = { a: bc.a, b: bc.b, va: bc.va, vb: bc.vb };
    }
    if (x.sincronia) {
      var igual = 0, de = 0;
      batallasVivas(doc).forEach(function (bt) { var va = votoDe(bt.id, a), vb = votoDe(bt.id, b); if (va && vb) { de++; if (va === vb) igual++; } });
      r.sinc = { igual: igual, de: de, pct: de ? Math.round(100 * igual / de) : null };
    }
    if (x.lealtad) {
      r.leal = {};
      [[a, b], [b, a]].forEach(function (q) {
        var n = 0, de = 0;
        batallasVivas(doc).forEach(function (bt) {
          if ((bt.a !== q[1] && bt.b !== q[1]) || bt.a === q[0] || bt.b === q[0]) return;
          var v = votoDe(bt.id, q[0]); if (!v) return; de++; if (v === q[1]) n++;
        });
        r.leal[q[0]] = { n: n, de: de };
      });
    }
    if (x.porraPareja) {
      r.cruzada = {};
      [[a, b], [b, a]].forEach(function (q) {
        var po = (doc.porras || {})[q[0]];
        if (po && po.pareja && pos[q[1]]) r.cruzada[q[0]] = { dijo: po.pareja, real: pos[q[1]] };
      });
    }
    return r;
  });
  var conSinc = lista.filter(function (r) { return r.sinc && r.sinc.de > 0; });
  var premios = {};
  if (conSinc.length >= 1) {
    var orden = conSinc.slice().sort(function (p, q) { return q.sinc.pct - p.sinc.pct; });
    premios.almas = { a: orden[0].a, b: orden[0].b, pct: orden[0].sinc.pct };
    if (orden.length >= 2 && orden[orden.length - 1].sinc.pct < orden[0].sinc.pct) premios.fria = { a: orden[orden.length - 1].a, b: orden[orden.length - 1].b, pct: orden[orden.length - 1].sinc.pct };
  }
  return { lista: lista, premios: premios };
}

function puntuarPorras(doc, tabla) {
  var pos = {}, vota = porId(votantes(doc));
  tabla.forEach(function (f) { pos[f.id] = f.pos; });
  var lista = Object.keys(doc.porras || {}).filter(function (vid) { return vota[vid]; }).map(function (vid) {
    var orden = doc.porras[vid].orden.filter(function (id) { return pos[id]; }), suma = 0;
    orden.forEach(function (id, i) { suma += Math.abs(i + 1 - pos[id]); });
    return { id: vid, suma: suma, ts: doc.porras[vid].ts };
  });
  lista.sort(function (x, y) { return x.suma - y.suma || x.ts - y.ts; });
  lista.forEach(function (p, i) { p.pos = i + 1; });
  var gana = lista.length ? lista.filter(function (p) { return p.suma === lista[0].suma; }).map(function (p) { return p.id; }) : [];
  return { lista: lista, gana: gana };
}

// Suma provisional de una porra con sólo los puestos ya revelados en el desfile.
function porraParcial(doc, revelados) {
  var pos = {}, vota = porId(votantes(doc));
  revelados.forEach(function (r) { pos[r.id] = r.pos; });
  var vivos = porId(contendientes(doc));
  var lista = Object.keys(doc.porras || {}).filter(function (vid) { return vota[vid]; }).map(function (vid) {
    var orden = doc.porras[vid].orden.filter(function (id) { return vivos[id]; }), suma = 0;
    orden.forEach(function (id, i) { if (pos[id]) suma += Math.abs(i + 1 - pos[id]); });
    return { id: vid, suma: suma };
  });
  lista.sort(function (x, y) { return x.suma - y.suma; });
  return lista;
}

function condecorar(doc, rec) {
  var gana = {};
  rec.batallas.forEach(function (b) { gana[b.id] = b.va > b.vb ? b.a : b.vb > b.va ? b.b : null; });
  var fichas = votantes(doc).map(function (v) {
    var con = 0, contra = 0, de = 0;
    rec.batallas.forEach(function (b) {
      var voto = votoDe(doc, b, v.id);
      if (!voto) return;
      de++;
      if (gana[b.id] === null) return;
      if (voto[0] === gana[b.id]) con++; else contra++;
    });
    return { id: v.id, con: con, contra: contra, de: de, fin: v.fin, estado: v.estado, faltaban: v.faltaban || 0 };
  }).filter(function (f) { return f.de > 0; });
  if (fichas.length < 3) return {};
  var premios = {};
  var rebelde = fichas.slice().sort(function (x, y) { return y.contra / y.de - x.contra / x.de || y.contra - x.contra; })[0];
  if (rebelde.contra > 0) premios.rebelde = { id: rebelde.id, n: rebelde.contra, de: rebelde.de };
  var borrego = fichas.filter(function (f) { return f.id !== rebelde.id; })
    .sort(function (x, y) { return y.con / y.de - x.con / x.de || y.con - x.con; })[0];
  if (borrego && borrego.con > 0) premios.borrego = { id: borrego.id, n: borrego.con, de: borrego.de };
  var indultados = fichas.filter(function (f) { return f.estado === 'indultado'; })
    .sort(function (x, y) { return y.faltaban - x.faltaban; });
  if (indultados.length) {
    premios.tardon = { id: indultados[0].id, motivo: 'indulto', n: indultados[0].faltaban };
  } else {
    var ultimo = fichas.filter(function (f) { return f.fin; }).sort(function (x, y) { return y.fin - x.fin; })[0];
    if (ultimo) premios.tardon = { id: ultimo.id, motivo: 'ultimo', n: ultimo.fin - (doc.declarada || 0) };
  }
  return premios;
}

// Con quién coincide más y menos cada votante.
function afinidades(doc, rec) {
  var vs = votantes(doc), res = {};
  vs.forEach(function (u) {
    var mejor = null, peor = null;
    vs.forEach(function (w) {
      if (w.id === u.id) return;
      var comun = 0, igual = 0;
      rec.batallas.forEach(function (b) {
        var x = votoDe(doc, b, u.id), y = votoDe(doc, b, w.id);
        if (!x || !y) return;
        comun++;
        if (x[0] === y[0]) igual++;
      });
      if (!comun) return;
      var par = { id: w.id, n: igual, de: comun, r: igual / comun };
      if (!mejor || par.r > mejor.r || (par.r === mejor.r && par.de > mejor.de)) mejor = par;
      if (!peor || par.r < peor.r || (par.r === peor.r && par.de > peor.de)) peor = par;
    });
    if (mejor && peor && mejor.id !== peor.id) {
      res[u.id] = { companero: { id: mejor.id, n: mejor.n, de: mejor.de }, enemigo: { id: peor.id, n: peor.n, de: peor.de } };
    }
  });
  return res;
}

function curiosidades(doc, rec) {
  var c = {};
  var conVotos = rec.batallas.filter(function (b) { return b.va + b.vb > 0; });
  if (conVotos.length) {
    var dif = function (b) { return Math.abs(b.va - b.vb); };
    var min = Math.min.apply(null, conVotos.map(dif)), max = Math.max.apply(null, conVotos.map(dif));
    var renidas = conVotos.filter(function (b) { return dif(b) === min; });
    c.renida = { batalla: renidas[0].id, otras: renidas.length - 1, margen: min };
    c.paliza = { batalla: conVotos.filter(function (b) { return dif(b) === max; })[0].id };
  }
  var fines = votantes(doc).filter(function (v) { return v.fin; }).sort(function (x, y) { return x.fin - y.fin; });
  if (fines.length) {
    c.primero = { id: fines[0].id, ms: fines[0].fin - (doc.declarada || 0) };
    c.ultimo = { id: fines[fines.length - 1].id, ms: fines[fines.length - 1].fin - (doc.declarada || 0) };
  }
  var veces = {};
  Object.keys(doc.espias || {}).forEach(function (vid) { var b = doc.espias[vid]; veces[b] = (veces[b] || 0) + 1; });
  var espiadas = Object.keys(veces).sort(function (x, y) { return veces[y] - veces[x]; });
  if (espiadas.length) c.espiada = { batalla: Number(espiadas[0]), n: veces[espiadas[0]] };
  return c;
}

function calcular(doc) {
  var rec = recuento(doc), cl = esTorneo(doc) && doc.cuadro ? clasificarTorneo(doc, rec) : clasificar(doc, rec);
  var res = {
    tabla: cl.tabla,
    empate: cl.empate,
    batallas: rec.batallas,
    desertores: doc.gente.filter(function (g) { return g.estado === 'expulsado'; })
      .map(function (g) { return { id: g.id, sentencia: g.sentencia || '', faltaban: g.faltaban || 0 }; }),
    indultados: doc.gente.filter(function (g) { return g.estado === 'indultado'; })
      .map(function (g) { return { id: g.id, faltaban: g.faltaban || 0 }; }),
    porra: puntuarPorras(doc, cl.tabla),
    premios: doc.extras.condecoraciones ? condecorar(doc, rec) : {},
    apuestas: doc.extras.apuestas ? adivinar(doc, rec) : [],
    afinidad: afinidades(doc, rec),
    curiosidades: curiosidades(doc, rec),
    preguntas: porPregunta(doc, rec),
    parejas: parejasDe(doc, rec, cl.tabla),
    raros: doc.extras.raros ? rarosDe(doc) : []
  };
  if (res.apuestas.length && res.apuestas[0].n > 0) res.premios.adivino = { id: res.apuestas[0].id, n: res.apuestas[0].n, de: res.apuestas[0].de };
  if (doc.duelo && doc.duelo.cerrado) aplicarDuelo(doc, res);
  res.evolucion = evolucion(doc, res.tabla);
  return res;
}

// Reordena a los empatados en cabeza según los votos del duelo final.
function aplicarDuelo(doc, res) {
  var d = doc.duelo, votos = {};
  d.entre.forEach(function (id) { votos[id] = 0; });
  Object.keys(d.votos).forEach(function (vid) { if (votos[d.votos[vid]] != null) votos[d.votos[vid]]++; });
  var previa = {};
  res.tabla.forEach(function (f) { previa[f.id] = f.pos; });
  var grupo = res.tabla.filter(function (f) { return votos[f.id] != null; });
  grupo.sort(function (x, y) { return votos[y.id] - votos[x.id] || previa[x.id] - previa[y.id]; });
  var resto = res.tabla.filter(function (f) { return votos[f.id] == null; });
  res.tabla = grupo.concat(resto);
  res.tabla.forEach(function (f, i) { f.pos = i + 1; });
  res.duelo = { entre: d.entre.slice(), votos: votos, ganador: grupo[0].id };
  res.empate = null;
  res.porra = puntuarPorras(doc, res.tabla);
}

// ------------------------------------------------------------ narrador del desfile
// Una frase con retranca para cada puesto, según cómo le fue a cada uno. Sin adjetivos con género,
// para que valgan para cualquiera, o con «{{él|ella}}» para las palabras que cambian. La misma frase para todos.
var FRASES = {
  pleno: ['{n} no ha perdido ni una: {victorias} de {batallas}. Esto ya no es normalidad, es una apisonadora.',
    'Pleno de victorias para {n}. Que alguien revise las urnas, por si acaso.'],
  imbatible: ['{n} se lleva la guerra sin conocer la derrota. {empates} para disimular.',
    'Ni una batalla perdida: {n} gana la guerra con la tranquilidad de quien ha hecho los deberes.'],
  duelo: ['Empate a puntos y duelo a vida o muerte: {n} se lleva la gloria en la prórroga.',
    'Hizo falta un duelo final para decidirlo, y {n} no tembló.'],
  ajustado: ['Por la mínima: {n} gana con el corazón en un puño y {segundo} pisándole los talones.',
    '{n} gana la guerra con el aliento de {segundo} en la nuca. Ha estado cerca, muy cerca.'],
  campeon: ['La patria tiene quien la represente: {n}, con {puntos}.',
    '{n} se alza con la victoria. {puntos} y la medalla bien colgada.',
    '{n} gana la guerra. Que vayan preparando el monumento en la plaza del pueblo.'],
  casi: ['{n} se queda a las puertas, a {dpts} de la gloria. Tan cerca y tan lejos.',
    'Plata con sabor amargo para {n}: le faltó un pelo. Bueno, {dpts}.'],
  segundo: ['Plata para {n}: {{el primero|la primera}} de los que no han ganado, que no es poco.',
    '{n}, 2.º puesto. Nadie se acuerda {{del segundo|de la segunda}}… salvo en este desfile.'],
  tercero: ['Bronce para {n}: podio y ninguna responsabilidad.',
    '{n} sube al podio por la escalera de servicio, pero sube.'],
  blanco: ['{n} cierra la tabla sin una sola victoria. La retaguardia también es un puesto de honor.',
    'Cero victorias para {n}. Hay quien nace para la paz.'],
  ultimo: ['Farolillo rojo para {n}. Alguien tenía que sujetar la tabla por abajo.',
    '{n} cierra la tabla con la dignidad de quien llega {{el último|la última}} a la cena.'],
  penultimo: ['{n}, penúltimo puesto: sólo hubo alguien por detrás, y ya sabemos quién.',
    '{pos} para {n}. Por poco no le toca cerrar la tabla.'],
  racha: ['{n} llegó a encadenar {racha} victorias seguidas. Luego se le acabó la gasolina.',
    '{racha} victorias seguidas de {n} en plena contienda. Lástima que la guerra fuese más larga.'],
  empates: ['{n} firmó {empates}: diplomacia de primer nivel en plena guerra.',
    'Con {empates}, {n} demostró que también se puede no mojarse.',
    '{empates} de {n}. En tiempos de guerra, alguien tiene que repartir abrazos.'],
  injusto: ['Con una diferencia de {dif} votos a favor, {n} merecía más. La guerra es así de injusta.',
    '{n} recibió más votos de los que le dieron en contra y aun así acaba {pos}. Que lo revise el VAR.'],
  paliza: ['{n} recibió {contra} votos en contra. Más que un penalti en el último minuto.',
    'La tropa no tuvo piedad con {n}: {contra} votos en contra.'],
  equilibrio: ['{victorias} y {derrotas}: {n}, el equilibrio hecho persona.',
    '{n} ganó tantas como perdió. Si eso no es normalidad, que venga alguien y lo vea.'],
  tropa: ['{n}, {pos} puesto. Ni gloria ni deshonra: tropa de la buena.',
    '{pos} para {n}. Sirvió a la patria sin hacer ruido.',
    '{n} termina {pos}. Ni medalla ni consejo de guerra: la normalidad en persona.',
    '{pos} puesto para {n}, con {puntos}. Correcto, como un informe sin faltas de ortografía.'],
  comodin: ['{n}, {pos} puesto. La historia {{lo|la}} recordará, probablemente en una nota a pie de página.',
    '{pos} para {n}: ni en la foto del podio ni en el consejo de guerra. Zona templada.',
    '{n} acaba {pos} con {puntos}. Hay guerras que se ganan y guerras que se cuentan en la cena.',
    '{n}, {pos}. Se esperaba más, se esperaba menos; ha salido esto.',
    '{pos} puesto para {n}. Volverá, y esta vez con estrategia.']
};
// Frases propias del alto mando, guardadas para todas sus guerras. Cada una vale para un tipo de puesto
// y va antes que las de serie de ese tipo.
var GRUPO_FRASES = { pleno: 'campeon', imbatible: 'campeon', duelo: 'campeon', ajustado: 'campeon', campeon: 'campeon', casi: 'segundo', segundo: 'segundo',
  tercero: 'tercero', blanco: 'ultimo', ultimo: 'ultimo' };
function narrar(doc, r, propias) {
  if (doc.extras && doc.extras.narrador === false) return {};
  var t = r.tabla, n = t.length, usadas = {}, res = {}, nombres = porId(doc.gente);
  var semilla = function (s) { var h = 7; for (var i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) % 1000003; return h; };
  var racha = function (id) {
    var mejor = 0, va = 0;
    r.batallas.filter(function (b) { return b.a === id || b.b === id; }).sort(function (x, y) { return x.of - y.of; }).forEach(function (b) {
      var gana = (b.a === id && b.va > b.vb) || (b.b === id && b.vb > b.va);
      va = gana ? va + 1 : 0; if (va > mejor) mejor = va;
    });
    return mejor;
  };
  t.forEach(function (f) {
    var uno = t[0], dos = t[1], rc = racha(f.id), cat;
    if (f.pos === 1) cat = f.p === 0 && f.e === 0 ? 'pleno' : r.empate || r.duelo ? 'duelo' : f.p === 0 ? 'imbatible' : dos && f.pts - dos.pts <= 1 && f.pts !== dos.pts ? 'ajustado' : 'campeon';
    else if (f.pos === 2) cat = uno.pts - f.pts <= 1 ? 'casi' : 'segundo';
    else if (f.pos === 3 && n > 3) cat = 'tercero';
    else if (f.pos === n) cat = f.g === 0 ? 'blanco' : 'ultimo';
    else if (f.pos === n - 1 && n >= 5) cat = 'penultimo';
    else if (rc >= 3) cat = 'racha';
    else if (f.e >= 2) cat = 'empates';
    else if (f.dif >= 3) cat = 'injusto';
    else if (f.dif <= -5) cat = 'paliza';
    else if (f.g === f.p && f.g > 0) cat = 'equilibrio';
    else cat = 'tropa';
    // Si ya se usaron todas las de su tipo, se tira de las generales: ninguna frase se repite.
    var grupo = GRUPO_FRASES[cat] || 'mitad', mias = (propias || []).filter(function (p) { return p.cat === grupo; }).map(function (p) { return p.texto; });
    var cadena = (mias.length ? ['propias'] : []).concat([cat]).concat(f.pos > 3 && f.pos < n ? ['tropa', 'comodin'] : []), frase = null;
    cadena.forEach(function (c) {
      if (frase) return;
      var lista = c === 'propias' ? mias : FRASES[c], k = semilla(String(doc.id) + f.id) % lista.length;
      for (var i = 0; i < lista.length; i++) { var cand = lista[(k + i) % lista.length]; if (!usadas[cand]) { frase = cand; return; } }
    });
    if (!frase) frase = FRASES[cat][0];
    usadas[frase] = true;
    var vars = {
      n: nombres[f.id] ? nombres[f.id].nombre : '', pos: f.pos + (f.pos === 1 || f.pos === 3 ? '.er' : '.º'), puntos: plural(f.pts, 'punto', 'puntos'),
      victorias: plural(f.g, 'victoria', 'victorias'), derrotas: plural(f.p, 'derrota', 'derrotas'), empates: plural(f.e, 'empate', 'empates'),
      batallas: String(f.g + f.e + f.p), racha: String(rc), dif: String(f.dif), contra: String(f.vc),
      dpts: plural(Math.max(0, (uno ? uno.pts : 0) - f.pts), 'punto', 'puntos'), segundo: dos && nombres[dos.id] ? nombres[dos.id].nombre : ''
    };
    res[f.id] = generar(frase, nombres[f.id]).replace(/\{(\w+)\}/g, function (m, v) { return vars[v] != null ? vars[v] : m; });
    res[f.id] = res[f.id].charAt(0).toUpperCase() + res[f.id].slice(1);
  });
  return res;
}

// Orden del desfile: consejo de guerra, puestos de abajo arriba con proclamas intercaladas,
// condecoraciones antes del podio, duelo final si hay empate y campeón.
// Las batallas imposibles: las que más votantes marcaron como «combate entre raros extremos» (al menos dos marcas).
function rarosDe(doc) {
  var m = doc.raros || {};
  return doc.batallas.map(function (b) {
    var n = Object.keys(m[b.id] || {}).length, de = Object.keys(doc.votos[b.id] || {}).length;
    return { batalla: b.id, a: b.a, b: b.b, n: n, de: de };
  }).filter(function (x) { return x.n >= 2; }).sort(function (x, y) { return (y.n - x.n) || (y.n / (y.de || 1) - x.n / (x.de || 1)) || (x.batalla - y.batalla); }).slice(0, 3);
}
function pasosDesfile(doc) {
  var r = doc.resultado, pasos = [];
  r.desertores.forEach(function (d) { pasos.push({ t: 'consejo', id: d.id }); });
  var n = r.tabla.length, cabeza = r.empate ? r.empate.length : 1;
  var proclamas = doc.extras.proclamas ? (doc.estrellas || []).slice() : [];
  var premios = ['rebelde', 'borrego', 'tardon', 'adivino'].filter(function (k) { return r.premios[k]; });
  var bajos = [], podio = [];
  for (var pos = n; pos > (r.empate ? cabeza : 2); pos--) (pos > 3 ? bajos : podio).push(pos);
  if (!bajos.length) proclamas.forEach(function (p) { pasos.push({ t: 'proclama', ref: p }); });
  bajos.forEach(function (pos, i) {
    pasos.push({ t: 'puesto', pos: pos });
    if (i < bajos.length - 1) { if (proclamas.length) pasos.push({ t: 'proclama', ref: proclamas.shift() }); }
    else while (proclamas.length) pasos.push({ t: 'proclama', ref: proclamas.shift() });
  });
  premios.forEach(function (k) { pasos.push({ t: 'condecoracion', cual: k }); });
  if (r.raros && r.raros.length) pasos.push({ t: 'raros' });
  if (r.parejas && r.parejas.lista.length) pasos.push({ t: 'parejas' });
  (r.preguntas || []).forEach(function (q) { pasos.push({ t: 'pregunta', k: q.k }); });
  podio.forEach(function (pos) { pasos.push({ t: 'puesto', pos: pos }); });
  if (r.empate) pasos.push({ t: 'duelo' });
  else { if (n > 1) pasos.push({ t: 'finalistas' }); pasos.push({ t: 'campeon' }); }
  var np = 0, total = pasos.filter(function (p) { return p.t === 'proclama'; }).length;
  pasos.forEach(function (p) { if (p.t === 'proclama') { p.n = ++np; p.de = total; } });
  return pasos;
}

function ordenanzasAuto(doc) {
  var x = doc.extras, cosas = doc.modo === 'cosas';
  var nc = doc.batallas && doc.batallas.length ? Math.max.apply(null, doc.batallas.map(function (b) { return b.of; }))
    : (function () { var n = doc.gente.filter(function (g) { return g.combate; }).length; return n < 2 ? 0 : n % 2 ? n : n - 1; })();
  var lista = [];
  lista.push({ t: 'El combate', x: 'Cada batalla enfrenta a dos ' + (cosas ? 'contendientes' : 'combatientes') +
    ' y tú eliges a uno según la pregunta de la guerra: «' + (doc.pregunta || '') + '». Hay que mojarse: no vale votar empate.' +
    (cosas ? '' : ' En tus propios combates no votas.') });
  var lp = preguntas(doc);
  if (lp.length > 1) {
    lista[0].x = 'Cada batalla enfrenta a dos ' + (cosas ? 'contendientes' : 'combatientes') + ' y tú eliges a uno según la pregunta de su ofensiva. Hay que mojarse: no vale votar empate.' + (cosas ? '' : ' En tus propios combates no votas.');
    lista.push({ t: 'Varias preguntas', x: 'Esta guerra tiene ' + lp.length + ' preguntas, que se turnan por ofensiva: ' + lp.map(function (q, i) { return (i + 1) + ') «' + q + '»'; }).join('; ') + '.' +
      ' Cada pregunta tiene su campeón, el que más puntos saca en sus ofensivas' + (x.desfile ? ', y se revela en el desfile' : '') + '. El campeón de la guerra suma todas las batallas.' });
  }
  if (esTorneo(doc)) {
    var nComb = doc.gente.filter(function (g) { return g.combate; }).length, R = rondasDe(Math.max(nComb, 2)), libres = Math.pow(2, R) - nComb;
    lista.push({ t: 'Torneo por eliminatorias', x: 'Esta guerra es un torneo: cada cruce enfrenta a dos ' + (cosas ? 'contendientes' : 'combatientes') + ' y sólo pasa uno. ' +
      (nComb >= 3 ? 'Con ' + nComb + ' habrá ' + plural(R, 'ronda', 'rondas') + (libres ? ', y ' + plural(libres, 'contendiente', 'contendientes').replace('contendiente', cosas ? 'contendiente' : 'combatiente') + ' pasa' + (libres > 1 ? 'n' : '') + ' la primera ronda sin combatir, por sorteo' : '') + '. ' : '') +
      'Una ronda se cierra cuando vota todo el mundo (o cuando lo decide el alto mando, y entonces los votos que falten no cuentan). Al cerrarse, se publica quién pasa, sin cifras: los votos de cada cruce se conocen en ' + (x.desfile ? 'el desfile.' : 'el parte final.') +
      ' Si un cruce acaba empatado a votos, pasa quien vaya mejor en el escalafón de esta guerra; si no hay historia, decide el sorteo del cuadro. Los perdedores de las semifinales se juegan el 3.er puesto.' });
  }
  var cola = doc.diana && doc.diana.activa ? ' Al que se duerma le tocarán diana' + (x.parte ? ', y a mitad de contienda saldrá un parte de guerra con los rezagados.' : '.')
    : (x.parte ? ' A mitad de contienda saldrá un parte de guerra con los rezagados.' : '');
  if (esTorneo(doc)) { /* las rondas ya están explicadas */ }
  else if (doc.ritmo === 'diaria') {
    lista.push({ t: 'Una ofensiva al día', x: (nc ? 'Las ' + nc + ' ofensivas' : 'Las ofensivas') + ' se abren de una en una: la primera, al declararse la guerra; después, una nueva cada mañana a las ' + HORA_OFENSIVA + ':00. Cada día te llegará un correo avisando de que hay batallas nuevas.' +
      ' Las batallas de una ofensiva abierta no caducan: puedes votarlas ese día o cualquier otro, pero no puedes adelantarte a las ofensivas que aún no se han abierto.' +
      (nc ? ' La guerra dura, como mínimo, ' + nc + ' días,' : ' La guerra') + ' y no termina hasta que vota todo el mundo: todos ven quién va con retraso.' + cola });
  } else {
    lista.push({ t: 'Todas las ofensivas, de golpe', x: (nc ? 'Las ' + nc + ' ofensivas' : 'Todas las ofensivas') +
      ' se abren a la vez, como una temporada de Netflix. Vota a tu ritmo: la guerra no termina hasta que vota todo el mundo, y todos ven quién la tiene en pausa.' + cola });
  }
  lista.push({ t: 'Secreto y sin vuelta atrás', x: 'Tu voto es secreto para los demás combatientes y los resultados se ' +
    (x.desfile ? 'revelan en el desfile.' : 'publican cuando acabe la guerra.') +
    (x.proclamas ? ' No hace falta dar razones, pero si quieres puedes dejar una proclama: se leerá ' + (x.desfile ? 'en el desfile' : 'al final') + ' sin tu nombre.' : '') +
    ' Una vez votas no hay vuelta atrás, salvo 10 segundos de cortesía por si te equivocas de botón.' });
  if (esTorneo(doc)) { /* en un torneo no hay puntos: pasa quien más votos saca */ }
  else if (doc.puntuacion === 'votos') {
    lista.push({ t: 'Los puntos', x: 'Cada voto que recibes vale 3 puntos, ganes o pierdas la batalla. Si dos combatientes terminan con los mismos puntos, desempata el enfrentamiento directo.' +
      ' Pero si el empate a puntos es por el primer puesto, no hay cuentas que valgan: se libra un duelo final' + (x.desfile ? ' en directo durante el desfile.' : '.') });
  } else {
    lista.push({ t: 'Los puntos', puntos: true, x: 'Como en el fútbol, vamos. Una batalla acaba en empate si los votos quedan igualados. Si dos combatientes terminan con los mismos puntos, desempata la diferencia de votos (a favor menos en contra) y, si persiste, el enfrentamiento directo.' +
      ' Pero si el empate a puntos es por el primer puesto, no hay cuentas que valgan: se libra un duelo final' + (x.desfile ? ' en directo durante el desfile.' : '.') });
  }
  if (x.porra) lista.push({ t: 'La porra', x: 'Cuando termines tus votos se abre la porra: ordena a todos los combatientes del primero al último. Se suman los puestos de diferencia con el parte final y gana la suma más baja.' +
    (doc.botin ? ' Botín: ' + doc.botin + '.' : '') });
  if (hayParejas(doc) && (x.duelo || x.sincronia || x.lealtad || x.porraPareja || x.guinos)) {
    var nomP = listaParejas(doc).map(function (q) { var G = porId(doc.gente); return G[q[0]].nombre + ' y ' + G[q[1]].nombre; });
    var partes = [];
    if (x.duelo) partes.push('cuando una pareja se enfrenta, es un duelo doméstico' + (x.apuestas ? ' y ésa es la batalla del día de su ofensiva' : ''));
    if (x.sincronia) partes.push('al final se revela en qué porcentaje de batallas votó igual cada pareja (sólo eso, no qué votó cada uno), con medalla de «Almas gemelas» para la más sincronizada y de «Guerra fría en casa» para la que menos');
    if (x.lealtad) partes.push('al final se cuenta cuántas veces votó cada uno a su pareja cuando ésta combatía contra otro');
    if (x.porraPareja && x.porra) partes.push('en la porra, cada uno adivina además el puesto de su pareja');
    if (x.guinos) partes.push('en el desfile, el narrador comenta cuando una pareja queda cerca o lejos');
    lista.push({ t: 'En el amor y en la guerra', x: 'En esta guerra hay parejas: ' + nomP.join('; ') + '. ' + partes.map(function (q) { return q.charAt(0).toUpperCase() + q.slice(1); }).join('. ') + '.' });
  }
  if (x.termometro) lista.push({ t: 'El termómetro', x: 'Cuando pasan los 10 segundos de cortesía de un voto, verás si en esa batalla vas con la mayoría o contra ella. Sin cifras, y es sólo una foto de ese momento: puede cambiar a medida que vota el resto.' });
  if (x.apuestas) lista.push({ t: doc.ritmo === 'diaria' ? 'La batalla del día' : 'La batalla estrella', x: 'En cada ofensiva hay una batalla ' + (doc.ritmo === 'diaria' ? 'del día' : 'estrella') + ', la misma para todos. Si quieres, apuesta quién crees que la ganará: no tiene por qué coincidir con tu voto.' +
    ' La apuesta se hace antes de votar esa batalla, y puedes cambiarla mientras no la votes. Si es uno de tus combates, también puedes apostar.' +
    ' Quien más acierte se lleva el título de «El adivino'+ '»' + (x.desfile ? ', que se revela en el desfile' : '') + '. A igualdad de aciertos, gana quien menos falló. Nadie sabrá qué apostaste.' });
  if (x.desfile && x.narrador !== false) lista.push({ t: 'El narrador', x: 'En el desfile, cada puesto llega con su frase: un narrador con retranca que comenta cómo le fue a cada uno. Se calcula con los resultados, y al alto mando sólo le toca leerla en voz alta.' });
  if (x.espia) lista.push({ t: 'Tu espía', x: 'Cuando haya votado todo el mundo, puedes mandar al espía a descubrir quién ganó un combate. Sólo uno, y sin ver los puntos.' });
  if (x.desfile) lista.push({ t: 'El desfile de la victoria', x: 'El parte de guerra se revela en el desfile, del último puesto al primero' +
    (x.condecoraciones ? ', con condecoraciones al más rebelde, al más borrego y al más tardón.' : '.') +
    (doc.premio ? ' Premio: ' + doc.premio + ', y la cruz al mérito para el campeón.' : ' El campeón se lleva la cruz al mérito.') +
    ' Después, cada uno descubrirá su compañero de trinchera y su enemigo íntimo de voto.' });
  if (esTorneo(doc)) lista.push({ t: 'Rezagados', x: 'Si alguien no vota, la ronda no avanza. El alto mando puede cerrarla sin esperar: los votos que falten no cuentan, y al que se duerma ' + (doc.diana && doc.diana.activa ? 'le tocarán diana.' : 'se le verá en la lista de rezagados.') });
  else lista.push({ t: 'Desertores e indultos', x: 'Si alguien no vota, el alto mando puede firmar el armisticio. Al desertor se le expulsa con deshonor: desaparecen sus combates y sus votos, como si nunca hubiera combatido, y queda en las crónicas como desertor' +
    (x.desfile ? ': el consejo de guerra leerá su sentencia en el desfile.' : '.') +
    ' A quien le falten pocos votos se le puede indultar: sigue en la guerra y sólo se pierden sus votos pendientes.' });
  lista.push({ t: 'Grados', x: 'Cada guerra que terminas te asciende un grado: soldado, cabo, sargento, alférez, teniente, capitán, comandante, coronel y, por fin, general. Tu grado luce en tu carta y en el escalafón. Desertar no asciende.' });
  if (x.raros) lista.push({ t: 'Combate entre raros extremos', x: 'Si en una batalla los dos ' + (cosas ? 'contendientes' : 'combatientes') + ' te parecen rarísimos y elegir es casi imposible, pulsa «¡Combate entre raros extremos!». Igual tienes que votar a uno, pero la batalla queda marcada. Nadie sabe quién la marcó; cuando varios coinciden, Radio Macuto da la alerta, y las batallas más marcadas salen en el desfile como «Las batallas imposibles».' });
  if (x.radio) lista.push({ t: 'Radio Macuto', x: 'Durante la guerra puedes lanzar pullas anónimas por Radio Macuto: salen en antena sin firma. Antes de emitirlas, el alto mando revisa que nadie se pase de la raya.' });
  return lista;
}

// Explicación breve del juego, en piezas con icono: va en el llamamiento a filas (pantalla y correo)
// y en la orden de movilización. Cada pieza: ic (icono), t (titular corto) y x (una o dos frases).
function resumenJuego(doc) {
  var x = doc.extras, cosas = doc.modo === 'cosas', l = [];
  var nc = doc.gente.filter(function (g) { return g.combate; }).length, nb = nc * (nc - 1) / 2, lp = preguntas(doc);
  l.push({ ic: 'casco', t: 'Dos cartas, una pregunta', x: cosas
    ? 'Cada batalla enfrenta a dos contendientes y tú eliges cuál gana. No vale el empate.'
    : 'Cada batalla enfrenta a dos combatientes y eliges a uno. No vale el empate, y en tus propios combates no votas.' });
  if (lp.length > 1) l.push({ ic: 'preguntas', t: lp.length + ' preguntas', x: 'Se turnan por ofensiva: «' + lp.join('», «') + '». Cada una tiene su campeón; el de la guerra suma todo.' });
  if (esTorneo(doc)) l.push({ ic: 'cuadro', t: 'Por eliminatorias', x: 'En cada cruce sólo pasa uno, ronda a ronda, hasta la final.' });
  var cuantas = nc >= 3 ? (esTorneo(doc) ? plural(nc - 1 + (nc >= 4 ? 1 : 0), 'cruce', 'cruces') : nb + ' batallas') : '';
  l.push(esTorneo(doc)
    ? { ic: 'calendario', t: 'Ronda a ronda', x: (cuantas ? cuantas[0].toUpperCase() + cuantas.slice(1) + '. ' : '') + 'Cada ronda se abre al cerrarse la anterior y te avisamos por correo.' }
    : doc.ritmo === 'diaria'
    ? { ic: 'sol', t: 'Una ofensiva al día', x: (cuantas ? cuantas[0].toUpperCase() + cuantas.slice(1) + '. ' : '') + 'Cada mañana, a las ' + HORA_OFENSIVA + ':00, se abre una nueva y te avisamos por correo.' }
    : { ic: 'rayo', t: 'Todo, de golpe', x: (cuantas ? cuantas[0].toUpperCase() + cuantas.slice(1) + ', ' : 'Las batallas, ') + 'abiertas desde el primer día. Votas a tu ritmo, desde el móvil.' });
  l.push({ ic: 'candado', t: 'Voto secreto', x: 'Nadie ve lo que votas. La guerra no termina hasta que vota todo el mundo.' });
  l.push(x.desfile
    ? { ic: 'desfile', t: 'Desfile de la victoria', x: 'El parte de guerra se revela al final, del último puesto al primero.' }
    : { ic: 'parte', t: 'Parte de guerra', x: 'La clasificación se publica al final, de golpe.' });
  if (doc.premio) l.push({ ic: 'medalla', t: 'Premio', x: doc.premio });
  if (x.porra) l.push({ ic: 'porra', t: 'La porra', x: 'Adivina la clasificación final.' });
  if (x.espia) l.push({ ic: 'espia', t: 'Tu espía', x: 'Descubre un combate antes del desfile.' });
  if (x.radio) l.push({ ic: 'radio', t: 'Radio Macuto', x: 'Pullas anónimas desde las trincheras.' });
  if (x.apuestas) l.push({ ic: 'apuesta', t: 'Batalla ' + (doc.ritmo === 'diaria' ? 'del día' : 'estrella'), x: 'Apuesta por quién gana la batalla destacada de cada ofensiva.' });
  if (x.termometro) l.push({ ic: 'termo', t: 'Termómetro', x: 'Descubre si vas con la mayoría.' });
  return l;
}
// Las piezas, como filas con icono (imágenes PNG alojadas en la web: los correos no muestran SVG).
var COLOR_ICONO = { casco: '#5ef0d0', corneta: '#ffd36a', proclama: '#ffd36a', grados: '#8f7bff', micro: '#8f7bff', diana: '#ff6ad5', vs: '#5ef0d0', preguntas: '#8f7bff', cuadro: '#8f7bff', calendario: '#8f7bff', sol: '#ffd36a', rayo: '#ffd36a', candado: '#ff6ad5',
  desfile: '#ff6ad5', parte: '#8f7bff', medalla: '#ffd36a', porra: '#5ef0d0', espia: '#8f7bff', radio: '#ff6ad5', apuesta: '#ffd36a', termo: '#5ef0d0' };
function listaCorreo(items, base) {
  return '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 16px">' + items.map(function (p) {
    return '<tr><td width="52" valign="top" style="padding:0 12px 14px 0"><img src="' + (base || '') + 'assets/correo/ic-' + p.ic + '.png" width="40" height="40" alt="" style="display:block;border:0"></td>' +
      '<td valign="top" style="padding:0 0 14px"><div style="font-family:\'Barlow Condensed\',\'Arial Narrow\',Arial,sans-serif;font-weight:800;font-size:17px;letter-spacing:.5px;text-transform:uppercase;color:' + (COLOR_ICONO[p.ic] || '#5ef0d0') + '">' + esc(p.t) + '</div>' +
      '<div style="font-size:15px;line-height:1.45;color:#d9d5f2">' + esc(p.x) + '</div></td></tr>';
  }).join('') + '</table>';
}
function cifrasCorreo(pares) {
  return '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 10px"><tr>' + pares.map(function (c, k) {
    return '<td width="' + Math.floor(100 / pares.length) + '%" style="padding:' + (k ? '0 0 0 5px' : '0 5px 0 0') + '"><div style="padding:12px 8px;border-radius:12px;background-color:#221d40;text-align:center">' +
      '<div style="font-family:\'Barlow Condensed\',\'Arial Narrow\',Arial,sans-serif;font-weight:800;font-size:34px;line-height:1;color:#ffffff">' + c[0] + '</div>' +
      '<div style="margin-top:4px;font-size:12px;color:#b3aecf">' + esc(c[1]) + '</div></div></td>';
  }).join('') + '</tr></table>';
}
function textoResumen(items) { return items.map(function (p) { return '· ' + p.t + ': ' + p.x; }).join('\n'); }

// ---------------------------------------------------------------- correos

// Marco común de los correos. o.fondo: imagen de fondo (JPG alojado en la web); o.mosaico: repetirla; o.titulo: rótulo grande.
// Pasa a tinta sobre papel un cuerpo de correo pensado para el fondo oscuro.
function aPapel(html) {
  var tinta = { '#ffffff': '#2a2418', '#f2f0ff': '#2a2418', '#cdc8e6': '#3b2f1c', '#d9d5f2': '#3b2f1c', '#b3aecf': '#6b5d43', '#8d88ab': '#6b5d43',
    '#5ef0d0': '#0f7a63', '#ff6ad5': '#b0287f', '#ffd36a': '#8a6512', '#8f7bff': '#4b3a9c' };
  return html.replace(/color:\s*(#[0-9a-fA-F]{6})/g, function (m, c) { return 'color:' + (tinta[c.toLowerCase()] || c); })
    .replace(/background-color:#221d40/g, 'background-color:#e6dcc3')
    .replace(/background:#5ef0d0;color:#0d0b1a/g, 'background:#2a2418;color:#f4eedd;font-family:\'Courier New\',Courier,monospace;letter-spacing:2px;border:2px solid #2a2418');
}
// Correo con aspecto de expediente: carpeta de cartón, hoja a máquina, membrete, número, sellos y firma.
function expedienteCorreo(doc, cuerpo, pie, o) {
  var maquina = 'font-family:\'Courier New\',Courier,monospace', num = String(doc.id || '').slice(-4).toUpperCase();
  var fecha = o.fecha ? new Date(o.fecha).toLocaleDateString('es-ES', { day: 'numeric', month: 'long', year: 'numeric' }).toUpperCase() : '';
  var sello = function (t, c) { return '<span style="display:inline-block;padding:3px 10px;border:3px double ' + c + ';border-radius:6px;color:' + c + ';' + maquina + ';font-weight:bold;font-size:16px;letter-spacing:3px;text-transform:uppercase">' + esc(t) + '</span>'; };
  // Fondo: la mesa de mapas del Estado Mayor (mosaico sin costuras, centrado).
  var fondo = o.fondo ? 'background-image:url(' + o.fondo + ');background-repeat:repeat;background-size:1200px auto;background-position:center top;' : '';
  return '<div style="margin:0;padding:40px 10px 56px;background-color:#0d0b1a;' + fondo + 'font-family:Arial,Helvetica,sans-serif">' +
    '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:540px;margin:0 auto">' +
    '<tr><td style="padding:0 0 0 18px"><span style="display:inline-block;padding:5px 14px;border-radius:8px 8px 0 0;background-color:#c9a86a;' + maquina + ';font-weight:bold;font-size:12px;letter-spacing:1px;color:#3b2f1c">' + esc((o.pestana || 'Expediente') + ' n.º ' + num) + '</span></td></tr>' +
    '<tr><td style="padding:14px;border-radius:4px 14px 14px 14px;background-color:#c9a86a">' +
    '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color:#f4eedd;border-radius:3px;border-bottom:3px solid #d8cfb8">' +
    (o.cabecera ? '<tr><td style="padding:14px 14px 0"><div style="padding:8px;background-color:#fbf8f0;border:1px solid #e5dfcf">' + o.cabecera + '</div></td></tr>' : '') +
    '<tr><td style="padding:20px 22px 6px;' + maquina + ';color:#2a2418">' +
      '<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td valign="top" style="' + maquina + ';font-size:11px;line-height:1.6;letter-spacing:1px;color:#3b2f1c">ESTADO MAYOR DE LA NORMALIDAD<br>' + esc(o.negociado || 'NEGOCIADO DE OPERACIONES') + '</td>' +
      '<td valign="top" align="right" style="' + maquina + ';font-size:11px;line-height:1.6;letter-spacing:1px;color:#3b2f1c">REG. SALIDA ' + esc(num) + (fecha ? '<br>' + esc(fecha) : '') + '</td></tr></table>' +
      '<div style="margin:16px 0 4px;' + maquina + ';font-weight:bold;font-size:28px;line-height:1.1;letter-spacing:1px;text-transform:uppercase;text-decoration:underline;color:#2a2418">' + esc(o.titulo || doc.nombre) + '</div>' +
      '<div style="' + maquina + ';font-size:15px;font-weight:bold;color:#2a2418">' + esc(doc.nombre + (doc.campo ? ' · ' + doc.campo : '')) + '</div>' +
      '<div style="margin:14px 0 4px">' + sello(o.sello || 'Urgente', '#b3261e') + (o.sello2 ? ' &nbsp;' + sello(o.sello2, '#1f6b3a') : '') + '</div>' +
      '<div style="margin:14px 0 0;border-top:1px dashed #b9ad8f"></div></td></tr>' +
    '<tr><td style="padding:14px 22px 8px;' + maquina + ';font-size:15px;line-height:1.6;color:#2a2418">' + aPapel(cuerpo) + '</td></tr>' +
    '<tr><td style="padding:12px 22px 18px;border-top:1px dashed #b9ad8f;' + maquina + ';font-size:12px;line-height:1.5;color:#6b5d43">' + aPapel(pie) +
      '<br><br><span style="letter-spacing:2px">LO QUE SE COMUNICA PARA SU CONOCIMIENTO Y CUMPLIMIENTO.</span></td></tr>' +
    '</table>' +
    '<div style="padding:10px 0 0;text-align:center;' + maquina + ';font-size:10px;letter-spacing:4px;color:#5b4a2c">ARCHIVO DE LA GUERRA</div></td></tr></table>' +
    '<p style="margin:22px 0 0;text-align:center;font-family:\'Barlow Condensed\',\'Arial Narrow\',Arial,sans-serif;font-weight:800;text-transform:uppercase;font-size:18px;letter-spacing:2px;color:#ffffff">¡Sólo puede quedar uno!</p>' +
    '</div>';
}
// Una línea para ponerse el juego en la pantalla de inicio del móvil (va en la orden de movilización y en la primera ofensiva).
function consejoApp() {
  return '<p style="margin:14px 0 0;padding:10px 12px;border:1px dashed #b9ad8f;font-size:14px;line-height:1.5;color:#3b2f1c">' +
    '<strong>Truco:</strong> abre el botón desde el móvil y, en el navegador, elige «Añadir a pantalla de inicio». ' +
    'Tendrás la guerra con su icono, como una app, sin buscar este correo.</p>';
}
function marcoCorreo(doc, cuerpo, pie, o) {
  o = o || {};
  if (o.expediente) return expedienteCorreo(doc, cuerpo, pie, o);
  var fondo = o.fondo ? 'background-image:url(' + o.fondo + ');background-repeat:' + (o.mosaico ? 'repeat' : 'no-repeat') +
    ';background-size:' + (o.mosaico ? '390px auto' : 'cover') + ';background-position:center ' + (o.mosaico ? 'top' : 'bottom') + ';' : '';
  var condensada = 'font-family:\'Barlow Condensed\',\'Arial Narrow\',\'Roboto Condensed\',Arial,sans-serif;font-weight:800;text-transform:uppercase';
  return '<div style="margin:0;padding:44px 14px 64px;background-color:#0d0b1a;' + fondo + 'font-family:Arial,Helvetica,sans-serif">' +
    // Portada: nombre de la guerra y rótulo, directamente sobre el fondo.
    '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;margin:0 auto">' +
    '<tr><td style="padding:0 8px;text-align:center;font-size:13px;font-weight:bold;letter-spacing:3px;text-transform:uppercase;color:#5ef0d0;text-shadow:0 1px 6px #0d0b1a">' + esc(doc.nombre + (doc.campo ? ' · ' + doc.campo : '')) + '</td></tr>' +
    (o.ic ? '<tr><td style="padding:14px 0 0;text-align:center"><img src="' + (o.fondo ? o.fondo.slice(0, o.fondo.indexOf('assets/')) : '') + 'assets/correo/ic-' + o.ic + '.png" width="56" height="56" alt="" style="display:inline-block;border:0"></td></tr>' : '') +
    (o.titulo ? '<tr><td style="padding:10px 8px 0;text-align:center;' + condensada + ';font-size:44px;line-height:1;color:#ffffff;text-shadow:0 2px 14px #0d0b1a">' + esc(o.titulo) + '</td></tr>' : '') +
    '<tr><td style="padding:14px 0 26px;text-align:center"><span style="display:inline-block;width:64px;height:4px;border-radius:2px;background-color:#ff6ad5;background-image:linear-gradient(90deg,#5ef0d0,#8f7bff,#ff6ad5,#ffd36a)"></span></td></tr>' +
    '</table>' +
    '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;margin:0 auto;background-color:#16132b;background-color:rgba(22,19,43,0.82);border:1px solid #3a3566;border-radius:16px;overflow:hidden">' +
    (o.cabecera ? '<tr><td style="padding:0">' + o.cabecera + '</td></tr>' : '') +
    '<tr><td style="padding:24px 24px 24px;font-size:16px;line-height:1.55;color:#f2f0ff">' + cuerpo + '</td></tr>' +
    '<tr><td style="padding:16px 24px 24px;border-top:1px solid #2a2648;font-size:12px;line-height:1.5;color:#8d88ab">' + pie + '</td></tr>' +
    '</table>' +
    '<p style="margin:22px 0 0;text-align:center;' + condensada + ';font-size:18px;letter-spacing:2px;color:#ffffff;text-shadow:0 1px 8px #0d0b1a">¡Sólo puede quedar uno!</p>' +
    '</div>';
}
function botonCorreo(url, texto) {
  return '<p style="margin:24px 0 8px;text-align:center"><a href="' + esc(url) + '" style="display:inline-block;padding:14px 28px;border-radius:12px;background:#5ef0d0;color:#0d0b1a;font-size:17px;font-weight:bold;text-decoration:none;text-transform:uppercase">' + esc(texto) + '</a></p>' +
    '<p style="margin:0 0 16px;text-align:center;font-size:12px;line-height:1.5;color:#b3aecf">Este enlace es sólo tuyo: quien lo tenga vota por ti, así que no lo reenvíes.</p>';
}
function parrafos(texto) {
  return parrafo(texto, 3000).split(/\n+/).filter(Boolean).map(function (l) { return '<p style="margin:0 0 14px">' + esc(l) + '</p>'; }).join('');
}

// ---------------------------------------------------------------- el motor

function crearMotor(env) {
  var ACC = {};

  function ahora() { return env.ahora(); }
  function mandoValido(p) { return !!p.mando && p.mando === env.ajuste('CLAVE_MANDO'); }
  function urlApp() { return env.ajuste('URL_APP') || ''; }
  function cargar(id, fresco) {
    var doc = env.leer('guerra:' + id, fresco);
    exigir(doc, 'noexiste', 'Esa guerra no existe.');
    return doc;
  }
  function guardar(doc) {
    doc.rev = (doc.rev || 0) + 1;
    doc.actualizada = ahora();
    env.escribir('guerra:' + doc.id, doc, doc.nombre + ' · ' + doc.fase);
    var indice = env.leer('indice', true) || { guerras: [] };
    var ficha = { id: doc.id, nombre: doc.nombre, campo: doc.campo || '', fase: doc.fase, creada: doc.creada, publicada: doc.publicada || null };
    var i = indice.guerras.findIndex(function (g) { return g.id === doc.id; });
    if (i < 0) indice.guerras.push(ficha);
    else if (JSON.stringify(indice.guerras[i]) === JSON.stringify(ficha)) return;
    else indice.guerras[i] = ficha;
    env.escribir('indice', indice, plural(indice.guerras.length, 'guerra', 'guerras'));
  }
  function indice() { return (env.leer('indice') || { guerras: [] }).guerras; }
  function anotar(doc, quien, accion, detalle) {
    try { env.registrar([new Date(ahora()).toISOString(), doc ? doc.id : '', quien || '', accion, detalle || '']); } catch (e) { /* el registro nunca tumba una acción */ }
  }
  function mandoDe(doc) { return doc.gente.filter(function (g) { return g.mando; })[0] || null; }
  function nombreMando(doc) { var m = mandoDe(doc); return doc.firma || (m ? m.nombre : 'El alto mando'); }
  function claveGeneral(doc) { return doc.id + '.' + doc.clave; }
  function enlacePersonal(g) { return urlApp() + '#t=' + g.token; }

  // -- contexto de cada petición: quién llama y sobre qué guerra
  function contexto(p, fresco) {
    var ctx = { ahora: ahora(), esMando: mandoValido(p), doc: null, yo: null };
    if (p.p) {
      // Enlace de la presentación: sólo enseña de qué va la guerra, sin cartas ni alistamiento. Manda sobre cualquier otra credencial.
      var trozos = String(p.p).split('.');
      ctx.doc = cargar(trozos[0], fresco);
      exigir(ctx.doc.presenta && ctx.doc.presenta === trozos[1], 'enlace', 'Este enlace no vale.');
      ctx.esMando = false;
    } else if (p.token) {
      var gid = String(p.token).split('.')[0];
      ctx.doc = cargar(gid, fresco);
      ctx.yo = ctx.doc.gente.filter(function (g) { return g.token && g.token === p.token; })[0] || null;
      exigir(ctx.yo, 'enlace', 'Este enlace ya no vale. Pide al alto mando que te mande otro.');
    } else if (p.g) {
      var partes = String(p.g).split('.');
      ctx.doc = cargar(partes[0], fresco);
      exigir(ctx.doc.clave && ctx.doc.clave === partes[1], 'enlace', 'Este enlace no vale.');
    } else if (p.guerra) {
      exigir(ctx.esMando, 'mando', 'Sólo el alto mando puede hacer eso.');
      ctx.doc = cargar(p.guerra, fresco);
    }
    return ctx;
  }
  // Qué móviles han usado cada carta (un número al azar que guarda cada navegador; no identifica a nadie por sí solo).
  // Sirve para detectar que alguien cogió la carta de otro: la misma carta y otra desde el mismo móvil.
  function apuntarDispositivo(g, disp, t, via) {
    if (!g) return;
    if (!g.entrada) g.entrada = { via: via, ts: t };
    disp = String(disp || '').replace(/[^\w-]/g, '').slice(0, 24);
    if (!disp) return;
    var l = g.dispositivos || (g.dispositivos = []), y = l.filter(function (x) { return x.d === disp; })[0];
    if (y) y.ultima = t; else { l.push({ d: disp, primera: t, ultima: t }); if (l.length > 6) l.shift(); }
  }
  function definir(nombre, opciones, hacer) { ACC[nombre] = { escribe: !!opciones.escribe, quien: opciones.quien, hacer: hacer }; }

  function atender(p) {
    p = p || {};
    var def = ACC[p.accion];
    exigir(def, 'accion', 'Acción desconocida.');
    function correr() {
      var ctx = contexto(p, def.escribe);
      if (def.quien === 'mando') exigir(ctx.esMando, 'mando', 'Sólo el alto mando puede hacer eso.');
      if (def.quien === 'token') exigir(ctx.yo, 'enlace', 'Entra con tu enlace personal.');
      if (def.quien === 'general') exigir(ctx.doc && (p.g || ctx.yo || ctx.esMando), 'enlace', 'Este enlace no vale.');
      if (def.escribe && ctx.doc) madurar(ctx.doc, ctx.ahora);
      var res = def.hacer(ctx, p);
      if (def.escribe && ctx.doc && ctx.yo && !ctx.esMando) apuntarDispositivo(ctx.yo, p.disp, ctx.ahora, 'correo');
      if (def.escribe && ctx.doc && !ctx.sinGuardar) guardar(ctx.doc);
      return res;
    }
    return def.escribe ? env.candado(correr) : correr();
  }

  // -- transiciones que ocurren solas con el paso del tiempo
  function debeMadurar(doc, t) {
    if (doc.fase === 'abierta') {
      var vs = votantes(doc);
      if (!vs.length || vs.some(function (v) { return faltan(doc, v) > 0; })) return false;
      return t - ultimoVoto(doc) >= GRACIA + MARGEN;
    }
    var d = doc.duelo;
    if (d && !d.cerrado) {
      if (d.cierra && t >= d.cierra) return true;
      return electoresDuelo(doc).every(function (v) { return d.votos[v.id]; });
    }
    return false;
  }
  function ultimoVoto(doc) {
    var max = 0;
    Object.keys(doc.votos).forEach(function (b) {
      Object.keys(doc.votos[b]).forEach(function (v) { if (doc.votos[b][v][1] > max) max = doc.votos[b][v][1]; });
    });
    return max;
  }
  function madurar(doc, t) {
    if (!debeMadurar(doc, t)) return false;
    if (doc.fase === 'abierta') { if (esTorneo(doc) && doc.cuadro) cerrarRonda(doc, t); else terminar(doc, t); }
    else cerrarDuelo(doc, t);
    return true;
  }
  function totalOfensivas(doc) { return doc.batallas.length ? Math.max.apply(null, doc.batallas.map(function (b) { return b.of; })) : 0; }
  // Con una ofensiva al día: la 1.ª, al declarar; la siguiente, a las 9:00 del día siguiente, y así sucesivamente.
  function primeraHora(doc) { return env.inicioDia(doc.declarada) + HORA_OFENSIVA * 3600000; }
  function abiertas(doc, t) {
    if (esTorneo(doc) && doc.cuadro) return doc.cuadro.actual;
    var total = totalOfensivas(doc);
    if (doc.ritmo !== 'diaria' || doc.fase !== 'abierta') return total;
    // doc.adelanto: ofensivas que el alto mando ha adelantado con la bomba H.
    return Math.min(total, 1 + (doc.adelanto || 0) + Math.max(0, Math.floor((t - primeraHora(doc)) / DIA)));
  }
  // Cuándo se abre la ofensiva n con ritmo diario (la 1.ª, al declarar). Sin ritmo diario no hay fecha: todas están abiertas.
  function horaOfensiva(doc, n) {
    if (doc.ritmo !== 'diaria' || !doc.declarada || esTorneo(doc)) return null;
    var k = n - 1 - (doc.adelanto || 0);
    return k <= 0 ? doc.declarada : primeraHora(doc) + k * DIA;
  }
  function proximaOfensiva(doc, t) {
    var ab = abiertas(doc, t);
    return doc.ritmo === 'diaria' && doc.fase === 'abierta' && ab < totalOfensivas(doc) ? primeraHora(doc) + (ab - (doc.adelanto || 0)) * DIA : null;
  }
  function textoDesfile(doc) {
    var f = doc.desfileFecha ? doc.desfileFecha.charAt(0).toUpperCase() + doc.desfileFecha.slice(1) : '';
    var info = doc.desfileInfo || '';
    if (f && info) info = info.charAt(0).toLowerCase() + info.slice(1);
    return [f, info].filter(Boolean).join(', ');
  }
  function fechaIcs(ts) { return new Date(ts).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, ''); }
  function eventoDesfile(doc, enlace) {
    var x = doc.extras || {};
    return { titulo: (x.desfile ? 'Desfile de la victoria: ' : 'Parte de guerra: ') + doc.nombre, ini: doc.desfileTs, fin: doc.desfileTs + 2 * 3600000,
      detalle: [doc.desfileInfo || '', '¡Sólo puede quedar uno! ' + enlace].filter(Boolean).join('\n') };
  }
  function icsDesfile(doc, enlace) {
    var ev = eventoDesfile(doc, enlace), limpio = function (s) { return String(s).replace(/\\/g, '\\\\').replace(/([,;])/g, '\\$1').replace(/\n/g, '\\n'); };
    return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Guerra de la Normalidad//ES', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', 'BEGIN:VEVENT',
      'UID:' + doc.id + '-desfile@guerra-de-la-normalidad', 'DTSTAMP:' + fechaIcs(ahora()), 'DTSTART:' + fechaIcs(ev.ini), 'DTEND:' + fechaIcs(ev.fin),
      'SUMMARY:' + limpio(ev.titulo), 'DESCRIPTION:' + limpio(ev.detalle),
      'BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:' + limpio(ev.titulo), 'TRIGGER:-PT1H', 'END:VALARM', 'END:VEVENT', 'END:VCALENDAR'].join('\r\n') + '\r\n';
  }
  function enlaceGoogleCalendar(doc, enlace) {
    var ev = eventoDesfile(doc, enlace);
    return 'https://calendar.google.com/calendar/render?action=TEMPLATE&text=' + encodeURIComponent(ev.titulo) +
      '&dates=' + fechaIcs(ev.ini) + '/' + fechaIcs(ev.fin) + '&details=' + encodeURIComponent(ev.detalle);
  }
  function pieFirma(doc, papel) {
    if (!papel) return '<p style="margin:18px 0 0"><strong>' + esc(nombreMando(doc)) + '</strong><br><span style="font-size:13px;color:#b3aecf">Alto mando de la guerra</span></p>';
    return '<p style="margin:18px 0 0"><span style="font-family:\'Brush Script MT\',\'Segoe Script\',cursive;font-size:26px;color:#1d2a6b">' + esc(nombreMando(doc)) + '</span><br><span style="font-size:13px;color:#b3aecf">Por orden del alto mando</span></p>';
  }
  // Correos en tandas: si al reloj se le acaba el tiempo (Google corta a los 6 minutos) o el cupo diario de Gmail,
  // los que falten quedan en doc.pendientes y se mandan en la siguiente vuelta del reloj. Así nunca se pierde ni se repite ninguno.
  function hayMargen() { return (!env.quedaMs || env.quedaMs() > 45000) && (!env.cupo || env.cupo() > 0); }
  function porTurnos(doc, tipo, n, lista, enviar) {
    var enviados = 0;
    for (var i = 0; i < lista.length; i++) {
      if (!hayMargen()) {
        var resto = lista.slice(i).map(function (g) { return g.id; });
        doc.pendientes = (doc.pendientes || []).filter(function (x) { return !(x.tipo === tipo && x.n === n); });
        doc.pendientes.push({ tipo: tipo, n: n, ids: resto, desde: ahora() });
        anotar(doc, '', 'correo', plural(resto.length, 'correo aplazado', 'correos aplazados') + ' (' + tipo + '): ' + (env.cupo && env.cupo() <= 0 ? 'sin cupo de Gmail' : 'sin tiempo') + '; salen en la próxima vuelta del reloj');
        break;
      }
      try { enviar(lista[i]); enviados++; } catch (e) { lista[i].correoError = String(e && e.message || e).slice(0, 200); }
    }
    return enviados;
  }
  function soloDe(ids) { if (!ids) return function () { return true; }; var m = {}; ids.forEach(function (id) { m[id] = true; }); return function (g) { return !!m[g.id]; }; }
  // Vuelve a intentar lo aplazado. Lo que ya no tiene sentido (una ofensiva que ya tiene otra detrás, una guerra cerrada) se descarta.
  function reanudar(doc, t) {
    var cola = doc.pendientes || [];
    if (!cola.length) return false;
    doc.pendientes = [];
    cola.forEach(function (x) {
      if (t - x.desde > 2 * DIA) return;
      if (x.tipo === 'ofensiva' && doc.fase === 'abierta' && x.n === (doc.avisadas || 1)) avisarOfensiva(doc, x.n, t, x.ids);
      else if (x.tipo === 'diana' && doc.fase === 'abierta') tocarDiana(doc, t, x.ids);
      else if (x.tipo === 'fin' && doc.fase === 'terminada') avisarFin(doc, t, x.ids);
    });
    return true;
  }
  function avisarOfensiva(doc, n, t, solo) {
    var total = esTorneo(doc) && doc.cuadro ? doc.cuadro.R : totalOfensivas(doc), torneo = esTorneo(doc) && doc.cuadro, quien = soloDe(solo);
    var lista = votantes(doc).filter(function (g) {
      return g.correo && g.estado === 'activo' && quien(g) && batallasDe(doc, g).some(function (b) { return b.of <= n && !votoDe(doc, b, g.id); });
    });
    var enviados = porTurnos(doc, 'ofensiva', n, lista, function (g) {
      var debe = batallasDe(doc, g).filter(function (b) { return b.of <= n && !votoDe(doc, b, g.id); }).length;
      if (torneo) {
          var ronda = nombreRonda(n, total), pasan = (doc.cuadro.rondas[n - 2] || []).filter(function (nd) { return nd.bid; }).map(function (nd) { return porId(doc.gente)[nd.pasa].nombre; });
          env.correo({
            para: g.correo, nombre: nombreMando(doc), asunto: doc.nombre + ': ' + (n === total ? '¡llega la final!' : 'se abren los ' + ronda.toLowerCase()).replace('los semifinales', 'las semifinales'),
            html: marcoCorreo(doc, '<p style="margin:0 0 14px;font-size:19px;font-weight:bold">' + esc(g.nombre) + ', ' + (n === total ? 'llega la final.' : 'se abre una ronda nueva: ' + esc(ronda.toLowerCase()) + '.') + '</p>' +
              (pasan.length ? '<p style="margin:0 0 14px;color:#cdc8e6">Pasan de ronda: <strong style="color:#ffffff">' + esc(enumerar(pasan)) + '</strong>. Los votos de cada cruce, en el desfile.</p>' : '') +
              '<p style="margin:0 0 14px;color:#cdc8e6">Tienes ' + plural(debe, 'cruce', 'cruces') + ' por votar. La ronda se cierra cuando vote todo el mundo.</p>' +
              botonCorreo(enlacePersonal(g), 'Ver el cuadro y votar') + pieFirma(doc, true),
              '¡Sólo puede quedar uno!', { expediente: true, fondo: urlApp() + 'assets/correo-expediente.jpg', fecha: ahora(), pestana: 'Parte de ronda', negociado: 'NEGOCIADO DE OPERACIONES', sello: n === total ? 'Final' : 'Nueva ronda', titulo: ronda }),
            texto: g.nombre + ', se abre ' + ronda.toLowerCase() + '. A votar: ' + enlacePersonal(g)
          });
          return;
        }
        env.correo({
          para: g.correo, nombre: nombreMando(doc), asunto: doc.nombre + ': se abre la ofensiva ' + n + ' de ' + total,
          html: marcoCorreo(doc, '<p style="margin:0 0 14px;font-size:19px;font-weight:bold">' + esc(g.nombre) + ', hay batallas nuevas.</p>' +
            '<p style="margin:0 0 14px;color:#cdc8e6">Se ha abierto la ofensiva ' + n + ' de ' + total + '. Tienes ' + plural(debe, 'batalla', 'batallas') + ' por votar' + (n < total ? '; mañana a las ' + HORA_OFENSIVA + ':00, la siguiente.' : ': es la última ofensiva.') + '</p>' +
            botonCorreo(enlacePersonal(g), 'A las trincheras') + (n === 2 ? consejoApp() : '') + pieFirma(doc, true),
            'Recibirás un aviso cada día mientras se abran ofensivas.', { expediente: true, fondo: urlApp() + 'assets/correo-expediente.jpg', fecha: ahora(), pestana: 'Parte de ofensiva', negociado: 'NEGOCIADO DE OPERACIONES', sello: n < total ? 'Ofensiva ' + n : 'Última ofensiva', sello2: plural(debe, 'batalla', 'batallas'), titulo: 'Ofensiva ' + n + ' de ' + total }),
          texto: g.nombre + ', se ha abierto la ofensiva ' + n + ' de ' + total + '. A votar: ' + enlacePersonal(g)
        });
    });
    anotar(doc, '', 'correo', 'Aviso de la ofensiva ' + n + ': ' + enviados + ' correos');
  }
  function avisarFin(doc, t, solo) {
    var x = doc.extras, quien = soloDe(solo);
    if (!solo) doc.finAvisado = t;
    var lista = votantes(doc).filter(function (g) { return g.correo && quien(g); });
    var enviados = porTurnos(doc, 'fin', 0, lista, function (g) {
        env.correo({
          para: g.correo, nombre: nombreMando(doc), asunto: doc.nombre + ': alto el fuego',
          html: marcoCorreo(doc, '<p style="margin:0 0 14px;font-size:19px;font-weight:bold">' + esc(g.nombre) + ', la guerra ha terminado.</p>' +
            '<p style="margin:0 0 14px;color:#cdc8e6">Ya no quedan batallas por librar. ' + (x.desfile ? 'El parte de guerra se revelará en el desfile de la victoria.' : 'El alto mando publicará el parte de guerra.') + '</p>' +
            (textoDesfile(doc) ? '<p style="margin:0 0 4px;font-size:12px;letter-spacing:2px;text-transform:uppercase;color:#b3aecf">' + (x.desfile ? 'El desfile' : 'El parte') + '</p><p style="margin:0 0 18px;font-size:20px;font-weight:bold;color:#ffffff">' + esc(textoDesfile(doc)) + '</p>' : '') +
            (x.espia ? '<p style="margin:0 0 14px;color:#cdc8e6">Mientras tanto, puedes mandar a tu espía a descubrir quién ganó un combate. Sólo uno.</p>' : '') +
            (doc.desfileTs ? '<p style="margin:0 0 18px"><a href="' + esc(enlaceGoogleCalendar(doc, enlacePersonal(g))) + '" style="color:#5ef0d0;font-weight:bold;text-decoration:underline">Añadir a Google Calendar</a><br><span style="font-size:13px;color:#b3aecf">Para otro calendario, abre el archivo desfile.ics adjunto.</span></p>' : '') +
            botonCorreo(enlacePersonal(g), x.espia ? 'Mandar al espía' : 'Entrar') + pieFirma(doc),
            '¡Sólo puede quedar uno!', { fondo: urlApp() + 'assets/correo-reflectores.jpg', titulo: 'Alto el fuego', ic: 'proclama' }),
          texto: g.nombre + ', la guerra ha terminado. ' + textoDesfile(doc) + ' ' + enlacePersonal(g),
          adjuntos: doc.desfileTs ? [{ nombre: 'desfile.ics', tipo: 'text/calendar', texto: icsDesfile(doc, enlacePersonal(g)) }] : []
        });
    });
    anotar(doc, '', 'correo', 'Aviso de alto el fuego: ' + enviados + ' correos');
  }
  // Cierra la ronda en curso del torneo: decide quién pasa en cada cruce y monta la siguiente.
  // Los votos que falten (si la cierra el alto mando) no cuentan.
  function cerrarRonda(doc, t) {
    var c = doc.cuadro, r = c.actual, nodos = c.rondas[r - 1], rec = recuento(doc), porB = porId(rec.batallas);
    var decidir = function (nd) {
      if (!nd.bid) return;
      var bt = porB[nd.bid] || { va: 0, vb: 0 };
      nd.pasa = ganaCruce(doc, nd.a, nd.b, bt.va, bt.vb);
    };
    nodos.forEach(decidir);
    if (r === c.R) { if (c.tercero) decidir(c.tercero); terminar(doc, t); return; }
    var sig = 1 + doc.batallas.reduce(function (m, b) { return Math.max(m, b.id); }, 0), nuevos = [];
    for (var k = 0; k < nodos.length; k += 2) {
      var nd = { a: nodos[k].pasa, b: nodos[k + 1].pasa, bid: sig++, pasa: null };
      doc.batallas.push({ id: nd.bid, of: r + 1, a: nd.a, b: nd.b });
      nuevos.push(nd);
    }
    c.rondas.push(nuevos);
    // 3.er puesto: si las dos semifinales fueron batallas de verdad, sus perdedores se lo juegan en la última ronda.
    if (r + 1 === c.R && nodos.length === 2 && nodos[0].bid && nodos[1].bid) {
      var pa = nodos[0].pasa === nodos[0].a ? nodos[0].b : nodos[0].a, pb = nodos[1].pasa === nodos[1].a ? nodos[1].b : nodos[1].a;
      c.tercero = { a: pa, b: pb, bid: sig++, pasa: null };
      doc.batallas.push({ id: c.tercero.bid, of: r + 1, a: pa, b: pb, tercero: true });
    }
    c.actual = r + 1;
    anotar(doc, '', 'ronda', 'Cerrada la ronda ' + r + '; se abre ' + nombreRonda(r + 1, c.R));
    avisarOfensiva(doc, r + 1, t);
  }
  function terminar(doc, t) {
    doc.fase = 'terminada';
    doc.terminada = t;
    doc.resultado = calcular(doc);
    anotar(doc, '', 'fin', 'Guerra terminada');
  }
  function electoresDuelo(doc) {
    var entre = doc.duelo ? doc.duelo.entre : [];
    return votantes(doc).filter(function (v) { return entre.indexOf(v.id) < 0; });
  }
  function abrirDuelo(doc, t, segundos) {
    doc.duelo = { entre: doc.resultado.empate.slice(), votos: {}, abierto: t, cierra: segundos ? t + segundos * 1000 : null, cerrado: null };
  }
  function cerrarDuelo(doc, t) {
    doc.duelo.cerrado = t;
    doc.resultado = calcular(doc);
    if (doc.fase === 'desfile' && doc.desfile) {
      // Tras el duelo se conocen los puestos de cabeza: los perdedores y, al final, el campeón.
      var k = doc.duelo.entre.length;
      doc.desfile.pasos = doc.desfile.pasos.filter(function (p) { return !p.trasDuelo; });
      for (var pos = k; pos > 2; pos--) doc.desfile.pasos.push({ t: 'puesto', pos: pos, trasDuelo: true });
      if (k > 2) doc.desfile.pasos.push({ t: 'finalistas', trasDuelo: true });
      doc.desfile.pasos.push({ t: 'campeon', trasDuelo: true });
    }
    if (doc.fase === 'publicada') doc.cronica = cronicaDe(doc);
    anotar(doc, '', 'duelo', 'Duelo final cerrado');
  }

  // -- personas: quién es quién de una guerra a otra (para grados, escalafón y medallero)
  function personas() { return env.leer('personas', true) || { lista: [], sig: 1 }; }
  function ligarPersonas(doc) {
    var reg = personas();
    doc.gente.forEach(function (g) {
      if (!g.vota && doc.modo === 'cosas') { g.persona = null; return; }
      var p = null;
      if (g.correo) p = reg.lista.filter(function (x) { return x.correo && x.correo === g.correo; })[0];
      if (!p) p = reg.lista.filter(function (x) { return (!x.correo || !g.correo) && norm(x.nombre) === norm(g.nombre); })[0];
      if (!p) { p = { id: 'p' + reg.sig++ }; reg.lista.push(p); }
      p.nombre = g.nombre; p.correo = g.correo || p.correo || ''; p.foto = g.foto || p.foto || null; p.frase = g.frase || p.frase || '';
      if (g.sexo) p.sexo = g.sexo;
      g.persona = p.id;
    });
    env.escribir('personas', reg, plural(reg.lista.length, 'persona', 'personas'));
  }
  function cronicas() {
    return indice().filter(function (g) { return g.fase === 'publicada'; })
      .map(function (g) {
        var d = env.leer('guerra:' + g.id), c = d && d.cronica;
        // Las crónicas de antes no guardaban las batallas: se sacan del resultado, que sigue ahí.
        if (c && d.resultado && (!c.batallas || (c.batallas[0] && c.batallas[0].length < 5))) c.batallas = marcadores(d.resultado);
        if (c && !c.listaPreguntas) c.listaPreguntas = preguntas(d);
        if (c && c.gente) { var vivos = porId(d.gente); c.gente.forEach(function (x) { x.sexo = sexoDe(vivos[x.id] || x); }); }
        if (c && d.resultado) c.evolucion = evolucion(d, d.resultado.tabla);
        return c;
      }).filter(Boolean)
      .sort(function (x, y) { return y.fecha - x.fecha; });
  }
  function guerrasTerminadas(persona, lista) {
    return lista.filter(function (c) { return c.gente.some(function (g) { return g.persona === persona && !g.desertor; }); }).length;
  }
  function marcadores(r) { return (r.batallas || []).map(function (b) { return [b.a, b.b, b.va, b.vb, b.of]; }); }
  // Resumen congelado de una guerra publicada: es lo que leen las crónicas.
  function cronicaDe(doc) {
    var r = doc.resultado, pos = {}, fila = porId(r.tabla);
    r.tabla.forEach(function (f) { pos[f.id] = f.pos; });
    var porraPos = {};
    r.porra.lista.forEach(function (p) { porraPos[p.id] = p; });
    var premiosDe = {};
    Object.keys(r.premios).forEach(function (k) {
      (premiosDe[r.premios[k].id] = premiosDe[r.premios[k].id] || []).push(Object.assign({ cual: k }, r.premios[k]));
    });
    return {
      id: doc.id, nombre: doc.nombre, campo: doc.campo || '', serie: norm(doc.nombre) + '|' + norm(doc.campo || ''), pregunta: doc.pregunta, preguntas: r.preguntas || [], fecha: doc.publicada || doc.terminada,
      modo: doc.modo, puntuacion: doc.puntuacion, premio: doc.premio || '', batallas: marcadores(r), listaPreguntas: preguntas(doc), formato: doc.formato || 'liga',
      campeon: r.empate ? null : r.tabla[0].id,
      porraGana: r.porra.gana, porraSuma: r.porra.lista.length ? r.porra.lista[0].suma : null,
      gente: doc.gente.map(function (g) {
        var f = fila[g.id], a = r.afinidad[g.id];
        return {
          id: g.id, persona: g.persona || null, nombre: g.nombre, foto: g.foto || null, combate: !!g.combate, vota: !!g.vota, sexo: sexoDe(g),
          desertor: g.estado === 'expulsado', indultado: g.estado === 'indultado',
          pos: pos[g.id] || null, pts: f ? f.pts : null, liga: f ? f.liga : null, g: f ? f.g : null, e: f ? f.e : null, p: f ? f.p : null, dif: f ? f.dif : null,
          porra: porraPos[g.id] ? { pos: porraPos[g.id].pos, suma: porraPos[g.id].suma } : null,
          premios: premiosDe[g.id] || [],
          companero: a ? a.companero : null, enemigo: a ? a.enemigo : null
        };
      })
    };
  }

  // -- vistas
  function fichaPublica(doc, g) {
    return { id: g.id, nombre: g.nombre, frase: g.frase || '', foto: g.foto || null, grado: g.grado || 0,
      combate: !!g.combate, vota: !!g.vota, estado: g.estado, mando: !!g.mando, pareja: g.pareja || null, sexo: sexoDe(g) };
  }
  function genteOrdenada(doc) {
    if (!doc.orden) return doc.gente;
    var pos = {};
    doc.orden.forEach(function (id, i) { pos[id] = i; });
    return doc.gente.slice().sort(function (x, y) { return (pos[x.id] == null ? 999 : pos[x.id]) - (pos[y.id] == null ? 999 : pos[y.id]); });
  }
  // El cuadro tal y como lo puede ver todo el mundo: quién pasa, sin votos. La última ronda no se sabe hasta el desfile.
  function vistaCuadro(doc) {
    var c = doc.cuadro, publico = doc.fase === 'publicada';
    var ver = function (nd, r) { return { a: nd.a, b: nd.b, bid: nd.bid, pasa: nd.pasa && (publico || r < c.R) ? nd.pasa : null }; };
    return { R: c.R, actual: c.actual, rondas: c.rondas.map(function (ns, i) { return ns.map(function (nd) { return ver(nd, i + 1); }); }),
      tercero: c.tercero ? ver(c.tercero, c.R) : null };
  }
  function vistaGuerra(doc) {
    var bat = doc.batallas || [];
    return {
      id: doc.id, nombre: doc.nombre, campo: doc.campo || '', ritmo: doc.ritmo || 'golpe', pregunta: doc.pregunta, preguntas: preguntas(doc), premio: doc.premio || '', botin: doc.botin || '', firma: doc.firma || '',
      fase: doc.fase, modo: doc.modo, puntuacion: doc.puntuacion, extras: doc.extras,
      ofensivas: doc.cuadro ? doc.cuadro.R : bat.length ? Math.max.apply(null, bat.map(function (b) { return b.of; })) : 0,
      formato: doc.formato || 'liga', cuadro: doc.cuadro ? vistaCuadro(doc) : null,
      ordenanzas: doc.ordenanzas || ordenanzasAuto(doc), desfileInfo: textoDesfile(doc), desfileTs: doc.desfileTs || null,
      declarada: doc.declarada || null, terminada: doc.terminada || null, publicada: doc.publicada || null,
      alto: nombreMando(doc), diana: doc.diana && doc.diana.activa ? doc.diana.cadaDias : 0
    };
  }
  function resultadoPublico(doc) {
    var r = doc.resultado;
    return {
      tabla: r.tabla, batallas: r.batallas, desertores: r.desertores, indultados: r.indultados,
      porra: r.porra, premios: r.premios, curiosidades: r.curiosidades, empate: r.empate, duelo: r.duelo || null, apuestas: r.apuestas || [], preguntas: r.preguntas || [], parejas: r.parejas || null, raros: r.raros || [],
      evolucion: evolucion(doc, r.tabla),
      proclamas: (doc.estrellas || []).map(function (ref) { return proclamaDe(doc, ref); }).filter(Boolean)
    };
  }
  function proclamaDe(doc, ref) {
    var partes = String(ref).split(':'), b = doc.batallas.filter(function (x) { return String(x.id) === partes[0]; })[0];
    var voto = b && votoDe(doc, b, partes[1]);
    if (!voto || !voto[2]) return null;
    return { batalla: b.id, a: b.a, b: b.b, elegido: voto[0], texto: voto[2] };
  }
  function vistaDuelo(doc, yo) {
    var d = doc.duelo;
    if (!d) return null;
    var electores = electoresDuelo(doc);
    return {
      entre: d.entre, abierto: d.abierto, cierra: d.cierra, cerrado: d.cerrado,
      votaron: electores.filter(function (v) { return d.votos[v.id]; }).length, deben: electores.length,
      puntos: (doc.resultado.tabla.filter(function (f) { return f.id === d.entre[0]; })[0] || {}).pts || 0,
      puedo: !!yo && !d.cerrado && electores.some(function (v) { return v.id === yo.id; }),
      mio: yo ? d.votos[yo.id] || null : null,
      ganador: d.cerrado ? doc.resultado.tabla[0].id : null
    };
  }
  // Guiño del narrador: al revelar un puesto, si su pareja ya salió (quedó por debajo), se comenta.
  function guinoPareja(doc, r, id) {
    if (!doc.extras.guinos) return '';
    var otra = parejaDe(doc, id), pos = {};
    r.tabla.forEach(function (f) { pos[f.id] = f.pos; });
    if (!otra || !pos[otra] || pos[otra] <= pos[id]) return '';
    var nom = porId(doc.gente)[otra].nombre, d = pos[otra] - pos[id], h = (pos[id] * 7 + d) % 3;
    if (d === 1) return ['Y justo detrás, su media naranja, ' + nom + ': en casa se llevan un puesto.', 'Un puesto por delante de ' + nom + '. Esta noche, en casa, alguien presume.', nom + ' le pisa los talones: un puesto les separa. Como en el sofá.'][h];
    return ['Le saca ' + plural(d, 'puesto', 'puestos') + ' a su pareja, ' + nom + '. La cena de hoy la paga quien quedó detrás.', nom + ', su media naranja, se quedó ' + plural(d, 'puesto', 'puestos') + ' más abajo. Habrá revancha en casa.', 'En casa ya hay ' + (sexoDe(porId(doc.gente)[id]) === 'm' ? 'ganadora' : 'ganador') + ': ' + plural(d, 'puesto', 'puestos') + ' por delante de ' + nom + '.'][h];
  }
  function vistaDesfile(doc, yo) {
    var df = doc.desfile, r = doc.resultado, fila = {}, narrador = narrar(doc, r, repertorio().frases);
    r.tabla.forEach(function (f) { fila[f.pos] = f; });
    var vistos = df.pasos.slice(0, df.paso + 1), revelados = [], premios = [], campeonesPregunta = [];
    vistos.forEach(function (p) {
      if (p.t === 'puesto') revelados.push(fila[p.pos]);
      if (p.t === 'campeon') { if (fila[2]) revelados.push(fila[2]); revelados.push(fila[1]); }
      if (p.t === 'condecoracion') premios.push(Object.assign({ cual: p.cual }, r.premios[p.cual]));
      if (p.t === 'pregunta') campeonesPregunta.push(r.preguntas.filter(function (q) { return q.k === p.k; })[0]);
    });
    var paso = df.pasos[df.paso], actual = { t: paso.t };
    if (paso.t === 'consejo') {
      var des = r.desertores.filter(function (d) { return d.id === paso.id; })[0];
      var orden = r.desertores.map(function (d) { return d.id; });
      Object.assign(actual, { id: paso.id, sentencia: des.sentencia, faltaban: des.faltaban, n: orden.indexOf(paso.id) + 1, de: orden.length });
    } else if (paso.t === 'puesto') {
      Object.assign(actual, { pos: paso.pos, fila: fila[paso.pos], frase: narrador[fila[paso.pos].id] || '', guino: guinoPareja(doc, r, fila[paso.pos].id) });
    } else if (paso.t === 'parejas') {
      actual.parejas = r.parejas;
    } else if (paso.t === 'raros') {
      actual.raros = r.raros || [];
    } else if (paso.t === 'proclama') {
      Object.assign(actual, proclamaDe(doc, paso.ref) || {}, { n: paso.n, de: paso.de });
    } else if (paso.t === 'condecoracion') {
      Object.assign(actual, { cual: paso.cual }, r.premios[paso.cual]);
    } else if (paso.t === 'pregunta') {
      Object.assign(actual, r.preguntas.filter(function (q) { return q.k === paso.k; })[0], { de: r.preguntas.length });
    } else if (paso.t === 'duelo') {
      actual.duelo = vistaDuelo(doc, yo);
      if (actual.duelo) actual.duelo.ganador = null;   // el campeón se desvela en su propio paso
    } else if (paso.t === 'finalistas') {
      var ord = doc.orden || [];
      actual.entre = [fila[1].id, fila[2].id].sort(function (x, y) { return ord.indexOf(x) - ord.indexOf(y); });   // orden del sorteo: no delata a nadie
    } else if (paso.t === 'campeon') {
      Object.assign(actual, { frase: narrador[fila[1].id] || '', fraseSegundo: fila[2] ? narrador[fila[2].id] || '' : '', fila: fila[1], segundo: fila[2] || null, porra: { gana: r.porra.gana, suma: r.porra.lista.length ? r.porra.lista[0].suma : null },
        evolucion: evolucion(doc, r.tabla) });
    }
    var sig = df.pasos[df.paso + 1] || null;
    return {
      paso: df.paso, pasos: df.pasos.length, pendienteDuelo: !!r.empate, actual: actual,
      revelados: revelados, premios: premios, preguntas: campeonesPregunta, deContendientes: r.tabla.length,
      porra: doc.extras.porra ? porraParcial(doc, revelados) : [],
      siguiente: sig ? { t: sig.t, pos: sig.pos || null, cual: sig.cual || null, k: sig.k || null } : null,
      ultimo: !sig && !(paso.t === 'duelo')
    };
  }
  function vistaMando(doc, t) {
    var pend = (doc.pullas || []).filter(function (p) { return p.estado === 'pendiente'; });
    var d = doc.diana || {};
    return {
      general: doc.clave ? claveGeneral(doc) : null,
      dobles: doc.fase === 'abierta' && !esTorneo(doc) ? (function () { var ab = abiertas(doc, t), n = doblesPendientes(doc, ab); if (!n) return null; var of = ensayoSinDobles(doc, ab).ofensivas; return { n: n, ofensivas: of, ahora: totalOfensivas(doc), ultima: horaOfensiva(doc, of) }; })() : null,
      // Calendario: cuándo empezó y cuándo se abre la última ofensiva (con ritmo diario); termina en cuanto todos la voten.
      calendario: { diaria: doc.ritmo === 'diaria' && !esTorneo(doc), adelanto: doc.adelanto || 0, inicio: doc.declarada || null, total: totalOfensivas(doc), abiertas: doc.fase === 'abierta' ? abiertas(doc, t) : null, ultima: doc.fase === 'abierta' ? horaOfensiva(doc, totalOfensivas(doc)) : null },
      pullas: pend.map(function (p) { return { id: p.id, de: p.de, texto: p.texto, ts: p.ts }; }),
      emitidas: (doc.pullas || []).filter(function (p) { return p.estado === 'emitida'; }).length,
      proximaDiana: doc.fase === 'abierta' && d.activa ? (d.ultimo || doc.declarada) + d.cadaDias * DIA : null,
      ultimaDiana: d.ultimoInforme || (d.ultimo ? { ts: d.ultimo } : null),
      // Correos: cuántos quedan hoy en el cupo de Gmail, cuántos hacen falta para avisar a toda la tropa y cuántos esperan turno.
      cupo: { quedan: env.cupo ? env.cupo() : null, tropa: votantes(doc).filter(function (g) { return g.correo && g.estado === 'activo'; }).length,
        aplazados: (doc.pendientes || []).reduce(function (n, x) { return n + x.ids.length; }, 0) },
      copia: (function () { var c = env.leer('copia'); return c ? { ts: c.ts, guerras: c.guerras } : null; })(),
      // Despachos de guerra: a quién se pueden mandar y los últimos enviados.
      despacho: { gente: despachables(doc).map(function (g) { return { id: g.id, correo: !!g.correo }; }), sellos: SELLOS_DESPACHO, registro: doc.despachos || [] },
      correos: doc.gente.filter(function (g) { return g.vota; }).map(function (g) {
        var mios = (g.dispositivos || []).map(function (x) { return x.d; });
        var con = doc.gente.filter(function (o) { return o.id !== g.id && o.vota && (o.dispositivos || []).some(function (x) { return mios.indexOf(x.d) >= 0; }); })
          .map(function (o) { return o.id; });
        return { id: g.id, correo: g.correo || '', enviado: g.correoEnviado || null, error: g.correoError || null, reclamada: g.reclamada || null,
          entrada: g.entrada || null, movilesCon: con };
      }),
      voluntarios: (doc.llamamiento && doc.llamamiento.voluntarios) || [],
      fuera: doc.fuera || [],
      // Quién falta por hacer la porra (sólo lo ve el alto mando). «puede»: ya ha votado todo y la tiene abierta.
      // Tras el alto el fuego, quien ya usó su espía no puede hacerla: no se cuenta.
      porraPendiente: doc.extras.porra ? votantes(doc).filter(function (v) { return v.estado === 'activo' && !(doc.porras || {})[v.id] && !(doc.fase !== 'abierta' && (doc.espias || {})[v.id]); })
        .map(function (v) { return { id: v.id, puede: faltan(doc, v) === 0 }; }) : []
    };
  }

  function vistaEstado(ctx) {
    var doc = ctx.doc, yo = ctx.yo, t = ctx.ahora;
    var res = { rev: doc.rev, ahora: t, guerra: vistaGuerra(doc), gente: genteOrdenada(doc).map(function (g) { return fichaPublica(doc, g); }) };
    if (yo) res.yo = { id: yo.id, nombre: yo.nombre, mando: !!yo.mando, vota: !!yo.vota, combate: !!yo.combate, estado: yo.estado, fin: yo.fin || null, grado: yo.grado || 0, persona: yo.persona || null };
    var declarada = ['abierta', 'terminada', 'desfile', 'publicada'].indexOf(doc.fase) >= 0;
    if (declarada) {
      var ab = abiertas(doc, t), pr = progreso(doc, ab);
      res.guerra.abiertas = ab; res.guerra.proxima = proximaOfensiva(doc, t);
      res.progreso = pr;
      res.batallas = batallasVivas(doc).map(function (b) {
        var fila = { id: b.id, of: b.of, a: b.a, b: b.b };
        if (b.tercero) fila.tercero = true;
        if (doc.extras.duelo && esDeParejas(doc, b)) fila.casa = true;   // duelo doméstico
        if (yo && puedeVotar(yo, b)) {
          var v = votoDe(doc, b, yo.id); fila.mia = true; fila.voto = v ? v[0] : null; fila.ts = v ? v[1] : null;
          // En la batalla del día, el termómetro espera a la apuesta: si no, chivaría hacia dónde va la mayoría.
          var sinApostar = doc.extras.apuestas && esDelDia(doc, b) && !((doc.apuestas || {})[yo.id] || {})[b.id];
          if (v && doc.extras.termometro && doc.fase === 'abierta' && t - v[1] > GRACIA + MARGEN && !sinApostar) fila.termo = termometro(doc, b, yo.id);
          if (v && doc.extras.termometro && sinApostar) fila.termoEspera = true;
          // Combate entre raros extremos: si lo has marcado y, una vez votada, cuántos más lo piensan (antes no, para no influir).
          if (doc.extras.raros) { var mr = (doc.raros || {})[b.id] || {}; fila.raros = !!mr[yo.id]; if (v) fila.nRaros = Object.keys(mr).length; }
        }
        if (esDelDia(doc, b)) { fila.delDia = true; if (doc.platos && doc.platos[b.of]) fila.motivo = doc.platos[b.of].motivo; if (yo && doc.apuestas && doc.apuestas[yo.id] && doc.apuestas[yo.id][b.id]) fila.apuesta = doc.apuestas[yo.id][b.id]; }
        return fila;
      });
      if (doc.extras.porra) {
        var puedePorra = !!yo && yo.vota && yo.estado === 'activo' && faltan(doc, yo) === 0 &&
          (doc.fase === 'abierta' || (doc.fase === 'terminada' && !doc.porras[yo.id] && !(doc.espias || {})[yo.id]));
        var miPareja = yo && doc.extras.porraPareja ? parejaDe(doc, yo.id) : null;
        res.porra = { abierta: puedePorra, mia: yo && doc.porras[yo.id] ? doc.porras[yo.id] : null,
          pareja: miPareja && contendientes(doc).some(function (c) { return c.id === miPareja; }) ? miPareja : null,
          recibidas: Object.keys(doc.porras).length, de: votantes(doc).filter(function (v) { return v.estado === 'activo'; }).length };
      }
      if (doc.extras.radio) {
        var emitidas = (doc.pullas || []).filter(function (p) { return p.estado === 'emitida'; })
          .sort(function (x, y) { return y.tsEmision - x.tsEmision; });
        res.radio = { antena: emitidas.slice(0, 30).map(function (p) { return { id: p.id, texto: p.texto, ts: p.tsEmision }; }),
          enCensura: yo ? (doc.pullas || []).filter(function (p) { return p.de === yo.id && p.estado === 'pendiente'; }).length : 0 };
      }
      if (doc.extras.parte && doc.parte) res.parte = { ts: doc.parte };
    }
    if (doc.fase === 'terminada' && doc.extras.espia && yo) {
      var b = (doc.espias || {})[yo.id], usado = null;
      if (b) { var rb = doc.resultado.batallas.filter(function (x) { return x.id === b; })[0]; usado = { batalla: b, gana: rb.va > rb.vb ? rb.a : rb.vb > rb.va ? rb.b : 'empate' }; }
      res.espia = { usado: usado };
    }
    if (doc.fase === 'desfile') res.desfile = vistaDesfile(doc, yo);
    if (doc.fase === 'publicada') {
      res.resultado = resultadoPublico(doc);
      res.duelo = vistaDuelo(doc, yo);
      if (yo) res.mia = { afinidad: doc.resultado.afinidad[yo.id] || null };
    }
    if (doc.fase === 'terminada' || doc.fase === 'desfile') {
      res.bajas = { desertores: doc.resultado.desertores.map(function (d) { return d.id; }), indultados: doc.resultado.indultados };
    }
    if (ctx.esMando) res.mando = vistaMando(doc, t);
    return res;
  }

  // ------------------------------------------------------------ acciones de lectura

  definir('ping', {}, function () { return { version: VERSION, ahora: ahora() }; });

  // Estado completo de la guerra para quien llama. Si algo debe cambiar solo (fin de la guerra,
  // cierre del duelo, carta reclamada), se hace aquí bajo candado antes de responder.
  definir('estado', { quien: 'general' }, function (ctx, p) {
    var doc = ctx.doc, yo = ctx.yo;
    if (debeMadurar(doc, ctx.ahora) || (yo && !yo.reclamada && doc.fase !== 'borrador' && doc.fase !== 'llamamiento')) {
      env.candado(function () {
        var c2 = contexto(p, true);
        madurar(c2.doc, c2.ahora);
        if (c2.yo && !c2.yo.reclamada) { c2.yo.reclamada = c2.ahora; if (!c2.esMando) apuntarDispositivo(c2.yo, p.disp, c2.ahora, 'correo'); }
        guardar(c2.doc);
        ctx.doc = c2.doc; ctx.yo = c2.yo;
      });
    }
    if (p.rev != null && Number(p.rev) === ctx.doc.rev) return { rev: ctx.doc.rev, igual: true, ahora: ctx.ahora };
    return vistaEstado(ctx);
  });

  definir('fotos', {}, function (ctx, p) {
    var res = {};
    (p.ids || []).slice(0, 40).forEach(function (id) { var f = env.leerFoto(String(id)); if (f) res[id] = f; });
    return res;
  });

  // Veteranos: la gente de guerras anteriores, para reclutarla en una nueva sin volver a escribir sus datos.
  definir('veteranos', { quien: 'mando' }, function () {
    var veces = {}, ultima = {};
    cronicas().forEach(function (c) {
      c.gente.forEach(function (g) { if (!g.persona) return; veces[g.persona] = (veces[g.persona] || 0) + 1; ultima[g.persona] = Math.max(ultima[g.persona] || 0, c.fecha || 0); });
    });
    return { lista: personas().lista.filter(function (p) { return p.nombre; }).map(function (p) {
      return { id: p.id, nombre: p.nombre, correo: p.correo || '', foto: p.foto || null, frase: p.frase || '', sexo: p.sexo || null, guerras: veces[p.id] || 0, ultima: ultima[p.id] || 0 };
    }).sort(function (x, y) { return (y.ultima - x.ultima) || x.nombre.localeCompare(y.nombre, 'es'); }) };
  });

  // Entrada del alto mando: sus guerras y, en cada una, su propia carta.
  definir('cuartel', { quien: 'mando' }, function () {
    return {
      guerras: indice().map(function (g) {
        var d = env.leer('guerra:' + g.id), m = d && mandoDe(d);
        return Object.assign({}, g, { token: m && m.token ? m.token : null });
      }).sort(function (x, y) { return y.creada - x.creada; })
    };
  });

  definir('plan', { quien: 'mando' }, function (ctx) {
    var doc = ctx.doc;
    exigir(doc, 'noexiste', 'Esa guerra no existe.');
    return {
      rev: doc.rev,
      plan: {
        id: doc.id, fase: doc.fase, nombre: doc.nombre, pregunta: doc.pregunta, otras: doc.otras || [], premio: doc.premio, botin: doc.botin, firma: doc.firma || '', campo: doc.campo || '', ritmo: doc.ritmo || 'golpe', formato: doc.formato || 'liga',
        pitch: doc.pitch || '', presenta: doc.presenta ? doc.id + '.' + doc.presenta : null,
        modo: doc.modo, puntuacion: doc.puntuacion, extras: Object.assign({ narrador: true }, doc.extras), diana: doc.diana, correo: doc.correo,
        ordenanzas: doc.ordenanzas, ordenanzasAuto: ordenanzasAuto(doc), desfileInfo: doc.desfileInfo || '', desfileTs: doc.desfileTs || null, desfileFecha: doc.desfileFecha || '',
        llamamiento: doc.llamamiento, dueloPorPuntos: doc.dueloPorPuntos !== false,
        gente: doc.gente.map(function (g) {
          return { id: g.id, nombre: g.nombre, correo: g.correo || '', frase: g.frase || '', foto: g.foto || null,
            combate: !!g.combate, vota: !!g.vota, mando: !!g.mando, alistado: g.alistado, estado: g.estado,
            llamada: g.llamada || null, llamadaError: g.llamadaError || null, pareja: g.pareja || null, sexo: g.sexo || null };
        })
      },
      mando: vistaMando(doc, ctx.ahora)
    };
  });

  // Informe clasificado: todo, incluido quién votó a quién. Sólo el alto mando.
  definir('informe', { quien: 'mando' }, function (ctx) {
    var doc = ctx.doc;
    exigir(doc.resultado, 'fase', 'El informe se abre cuando acabe la guerra.');
    var estrellas = {};
    (doc.estrellas || []).forEach(function (r) { estrellas[r] = true; });
    var proclamas = [];
    var detalle = doc.resultado.batallas.map(function (b) {
      var vs = doc.votos[b.id] || {}, a = [], bb = [];
      Object.keys(vs).forEach(function (vid) {
        (vs[vid][0] === b.a ? a : bb).push(vid);
        if (vs[vid][2]) proclamas.push({ ref: b.id + ':' + vid, batalla: b.id, de: vid, elegido: vs[vid][0], texto: vs[vid][2], estrella: !!estrellas[b.id + ':' + vid] });
      });
      return { id: b.id, a: a, b: bb };
    });
    return {
      rev: doc.rev, guerra: vistaGuerra(doc), gente: genteOrdenada(doc).map(function (g) { return fichaPublica(doc, g); }),
      resultado: doc.resultado, votos: detalle, proclamas: proclamas,
      porras: doc.porras, espias: doc.espias || {}, duelo: doc.duelo || null,
      pullas: (doc.pullas || []).map(function (x) { return { id: x.id, de: x.de, auto: x.auto || null, texto: x.texto, ts: x.ts, estado: x.estado }; })
    };
  });

  // Presentación de la guerra: una página sólo explicativa para animar a la gente. Sin nombres ni cartas.
  definir('presentacion', {}, function (ctx, p) {
    exigir(ctx.doc && p.p, 'enlace', 'Este enlace no vale.');
    var doc = ctx.doc, x = doc.extras || {};
    return {
      nombre: doc.nombre, campo: doc.campo || '', pregunta: doc.pregunta, preguntas: preguntas(doc), premio: doc.premio || '', botin: doc.botin || '',
      modo: doc.modo, ritmo: doc.ritmo || 'golpe', formato: doc.formato || 'liga', puntuacion: doc.puntuacion, hora: HORA_OFENSIVA,
      extras: { porra: !!x.porra, espia: !!x.espia, desfile: !!x.desfile, proclamas: !!x.proclamas, raros: !!x.raros, condecoraciones: !!x.condecoraciones, radio: !!x.radio, termometro: !!x.termometro, apuestas: !!x.apuestas, corneta: !!x.corneta, narrador: x.narrador !== false,
        parejas: hayParejas(doc) && !!(x.duelo || x.sincronia || x.lealtad || x.porraPareja || x.guinos) },
      firma: nombreMando(doc), pitch: doc.pitch || '', enMarcha: ['borrador', 'llamamiento'].indexOf(doc.fase) < 0
    };
  });

  // Ensayo privado del desfile: todos sus pasos, sin tocar la guerra ni enseñárselos a nadie.
  definir('ensayo', { quien: 'mando' }, function (ctx) {
    exigir(ctx.doc.fase === 'terminada' && ctx.doc.resultado, 'fase', 'El ensayo se hace entre el alto el fuego y el desfile.');
    var doc = JSON.parse(JSON.stringify(ctx.doc)), vistas = [];
    doc.fase = 'desfile';
    doc.desfile = { paso: 0, pasos: pasosDesfile(doc), iniciado: ctx.ahora };
    for (var i = 0; i < doc.desfile.pasos.length; i++) {
      doc.desfile.paso = i;
      if (doc.desfile.pasos[i].t === 'duelo' && !doc.duelo) abrirDuelo(doc, ctx.ahora, DUELO_SEG);
      vistas.push(vistaDesfile(doc, ctx.yo));
    }
    return { vistas: vistas, conDuelo: !!doc.resultado.empate };
  });

  // Llamamiento a filas y «quién eres»: lo que ve cualquiera con el enlace general.
  definir('convocatoria', { quien: 'general' }, function (ctx) {
    var doc = ctx.doc, ll = doc.llamamiento || {};
    var nc = doc.gente.filter(function (g) { return g.combate; }).length;
    return {
      rev: doc.rev, ahora: ctx.ahora, guerra: vistaGuerra(doc), cierre: ll.cierre || '', cierreTs: ll.cierreTs || null, explicacion: resumenJuego(doc),
      gente: genteOrdenada(doc).map(function (g) {
        return Object.assign(fichaPublica(doc, g), { alistado: g.alistado == null ? null : !!g.alistado, ocupada: !!g.reclamada });
      }),
      batallasSiTodos: nc * (nc - 1) / 2
    };
  });

  // Repertorio del narrador: las frases propias del alto mando, para todas sus guerras.
  function repertorio() { return env.leer('narrador', true) || { frases: [], sig: 1 }; }
  definir('narrador', { quien: 'mando' }, function () { return repertorio(); });
  definir('guardarFrase', { escribe: true, quien: 'mando' }, function (ctx, p) {
    var rep = repertorio();
    if (p.borrar) rep.frases = rep.frases.filter(function (f) { return f.id !== String(p.borrar); });
    else {
      var texto = txt(p.texto, 220), cat = ['campeon', 'segundo', 'tercero', 'ultimo', 'mitad'].indexOf(p.cat) >= 0 ? p.cat : 'mitad';
      exigir(texto, 'frase', 'Escribe la frase.');
      exigir(/\{n\}/.test(texto), 'frase', 'La frase tiene que llevar {n}, que es donde va el nombre.');
      exigir(rep.frases.length < 150, 'frase', 'Ya tienes 150 frases: borra alguna antes.');
      rep.frases.push({ id: 'n' + rep.sig++, cat: cat, texto: texto });
    }
    env.escribir('narrador', rep, plural(rep.frases.length, 'frase', 'frases'));
    ctx.sinGuardar = true;
    return rep;
  });

  // Puesto de cada combatiente en el escalafón de las ediciones anteriores de esta guerra: desempata los cruces.
  function rangosPrevios(doc, previas) {
    var serie = norm(doc.nombre) + '|' + norm(doc.campo || ''), antes = previas.filter(function (c) { return c.serie === serie; }), res = {};
    if (!antes.length) return res;
    var pos = {};
    escalafones(antes, function () { return true; })[0].filas.forEach(function (f, i) { pos[f.clave] = i + 1; });
    doc.gente.forEach(function (g) { var k = g.persona || 'cosa:' + norm(g.nombre); if (pos[k]) res[g.id] = pos[k]; });
    return res;
  }

  // Plato fuerte de cada ofensiva, a partir de las ediciones anteriores de la misma guerra:
  // la revancha más igualada, la gran rivalidad o los vecinos del escalafón. Sin historia, al azar.
  function platosFuertes(doc, previas) {
    var serie = norm(doc.nombre) + '|' + norm(doc.campo || '');
    var antes = previas.filter(function (c) { return c.serie === serie; });
    if (!antes.length) return null;
    var esc0 = escalafones(antes, function () { return true; })[0], ultima = antes[0];
    var clave = function (g) { return g.persona || 'cosa:' + norm(g.nombre); };
    var gente = porId(doc.gente), pos = {}, caras = {};
    esc0.filas.forEach(function (f, i) { if (!f.des || f.gj) pos[f.clave] = i + 1; });
    esc0.caras.forEach(function (p) { caras[p.x + '|' + p.y] = p; });
    // Último cara a cara de cada pareja: el de la edición más reciente.
    var ultimo = {}, idsUlt = {};
    ultima.gente.forEach(function (g) { if (g.combate) idsUlt[g.id] = g.persona || 'cosa:' + norm(g.nombre); });
    (ultima.batallas || []).forEach(function (b) {
      var ka = idsUlt[b[0]], kb = idsUlt[b[1]];
      if (ka && kb) ultimo[ka < kb ? ka + '|' + kb : kb + '|' + ka] = { a: ka, b: kb, va: b[2], vb: b[3] };
    });
    var res = {}, total = Math.max.apply(null, doc.batallas.map(function (b) { return b.of; }));
    for (var of = 1; of <= total; of++) {
      var mejor = null;
      doc.batallas.filter(function (b) { return b.of === of; }).forEach(function (b) {
        var ga = gente[b.a], gb = gente[b.b], ka = clave(ga), kb = clave(gb), par = ka < kb ? ka + '|' + kb : kb + '|' + ka;
        var opciones = [], u = ultimo[par], c = caras[par];
        if (u) {
          var dif = Math.abs(u.va - u.vb), ganaU = u.va === u.vb ? null : (u.va > u.vb ? u.a : u.b);
          var nomU = ganaU === ka ? ga.nombre : gb.nombre, perdU = ganaU === ka ? gb.nombre : ga.nombre;
          opciones.push({ p: 120 - 25 * dif, m: ganaU ? 'Revancha: la última vez, ' + nomU + ' ganó a ' + perdU + ' por ' + Math.max(u.va, u.vb) + ' a ' + Math.min(u.va, u.vb) + '.'
            : 'Revancha: la última vez empataron a ' + u.va + '.' });
        }
        if (c && c.n >= 2) {
          var gx = c.x === ka ? c.gx : c.gy, gy = c.x === ka ? c.gy : c.gx;
          opciones.push({ p: 90 + 15 * c.n - 40 * Math.abs(gx - gy), m: 'La gran rivalidad: ' + ga.nombre + ' y ' + gb.nombre + ' van ' + gx + ' a ' + gy + ' en el cara a cara' + (c.e ? ', con ' + plural(c.e, 'empate', 'empates') : '') + '.' });
        }
        if (pos[ka] && pos[kb]) {
          var d = Math.abs(pos[ka] - pos[kb]), alto = Math.min(pos[ka], pos[kb]);
          opciones.push({ p: 100 - 20 * d - 4 * (alto - 1), m: 'Duelo en el escalafón: ' + (pos[ka] < pos[kb] ? ga.nombre + ', ' + pos[ka] + '.º, contra ' + gb.nombre + ', ' + pos[kb] + '.º.' : gb.nombre + ', ' + pos[kb] + '.º, contra ' + ga.nombre + ', ' + pos[ka] + '.º.') });
        }
        opciones.forEach(function (o) {
          var p = o.p + env.azar() * 0.5;   // desempate al azar entre combates igual de jugosos
          if (!mejor || p > mejor.p) mejor = { p: p, id: b.id, motivo: o.m };
        });
      });
      if (mejor) res[of] = { id: mejor.id, motivo: mejor.motivo };
    }
    return res;
  }

  // Cara a cara: lo que se han hecho dos combatientes en todas las ediciones de una misma guerra.
  // Cada par va con su clave ordenada: x < y. gx y gy son victorias; vx y vy, votos.
  function caraACara(ediciones) {
    var pares = {};
    ediciones.forEach(function (c) {
      var clave = {};
      c.gente.forEach(function (g) { if (g.combate) clave[g.id] = g.persona || 'cosa:' + norm(g.nombre); });
      (c.batallas || []).forEach(function (b) {
        var ka = clave[b[0]], kb = clave[b[1]];
        if (!ka || !kb || ka === kb) return;
        var al = ka < kb, x = al ? ka : kb, y = al ? kb : ka, vx = al ? b[2] : b[3], vy = al ? b[3] : b[2];
        var p = pares[x + '|' + y] || (pares[x + '|' + y] = { x: x, y: y, n: 0, gx: 0, e: 0, gy: 0, vx: 0, vy: 0 });
        p.n++; p.vx += vx; p.vy += vy;
        if (vx > vy) p.gx++; else if (vy > vx) p.gy++; else p.e++;
      });
    });
    return Object.keys(pares).map(function (k) { return pares[k]; });
  }

  // Escalafón: suma de todas las ediciones de una misma guerra, siempre a 3-1-0.
  function escalafones(lista, visible) {
    var series = {};
    lista.forEach(function (c) { (series[c.serie] = series[c.serie] || []).push(c); });
    return Object.keys(series).filter(function (s) { return series[s].some(visible); }).map(function (s) {
      var filas = {};
      series[s].forEach(function (c) {
        c.gente.filter(function (g) { return g.combate; }).forEach(function (g) {
          var k = g.persona || 'cosa:' + norm(g.nombre);
          var f = filas[k] || (filas[k] = { clave: k, persona: g.persona, nombre: g.nombre, foto: g.foto, gj: 0, tit: 0, pts: 0, dif: 0, des: 0 });
          if (g.desertor) { f.des++; return; }
          f.gj++; f.pts += g.liga || 0; f.dif += g.dif || 0;
          if (c.campeon === g.id) f.tit++;
        });
      });
      var orden = Object.keys(filas).map(function (k) { return filas[k]; })
        .sort(function (x, y) { return y.pts - x.pts || y.dif - x.dif || y.tit - x.tit; });
      return { serie: s, nombre: series[s][0].nombre + (series[s][0].campo ? ' · ' + series[s][0].campo : ''), ediciones: series[s].length, filas: orden, caras: caraACara(series[s]) };
    });
  }
  definir('cronicas', {}, function (ctx) {
    exigir(ctx.yo || ctx.esMando, 'enlace', 'Entra con tu enlace personal.');
    var lista = cronicas(), persona = ctx.yo ? ctx.yo.persona : null;
    var visible = function (c) { return persona ? c.gente.some(function (g) { return g.persona === persona; }) : ctx.esMando; };
    var grados = {};
    lista.forEach(function (c) { c.gente.forEach(function (g) { if (g.persona && !g.desertor) grados[g.persona] = (grados[g.persona] || 0) + 1; }); });
    return { persona: persona, guerras: lista.filter(visible), series: escalafones(lista, visible), grados: grados, nombresGrado: GRADOS };
  });

  // ------------------------------------------------------------ plan de guerra y llamamiento

  function guerraNueva(t) {
    var extras = {};
    EXTRAS.forEach(function (k) { extras[k] = true; });
    extras.lealtad = false;   // la más delicada: revela a quién votó cada uno en los combates de su pareja
    return {
      id: 'g' + env.id(8), v: 1, rev: 0, creada: t, fase: 'borrador',
      nombre: '', pregunta: '', premio: '', botin: '', modo: 'combatientes', puntuacion: 'liga', extras: extras,
      diana: { activa: true, cadaDias: 2, frases: [], ultimo: null },
      correo: { asunto: '', apertura: '', remate: '' },
      ordenanzas: null, desfileInfo: '', dueloPorPuntos: true,
      llamamiento: { activo: false, cierre: '', soloAlistados: true, voluntarios: [] },
      clave: env.id(12), presenta: env.id(12), pitch: '', gente: [], sig: 1,
      batallas: [], votos: {}, porras: {}, espias: {}, pullas: [], estrellas: [], parte: null, duelo: null, desfile: null, resultado: null
    };
  }
  function aplicarPlan(doc, p) {
    var previa = ['borrador', 'llamamiento'].indexOf(doc.fase) >= 0;
    if (p.premio != null) doc.premio = txt(p.premio, 160);
    if (p.firma != null) doc.firma = txt(p.firma, 60);
    if (p.pitch != null) doc.pitch = txt(p.pitch, 600);
    if (!doc.presenta) doc.presenta = env.id(12);
    if (p.campo != null) doc.campo = txt(p.campo, 60);
    if (p.botin != null) doc.botin = txt(p.botin, 160);
    if (p.desfileInfo != null) doc.desfileInfo = txt(p.desfileInfo, 200);
    if (p.desfileTs !== undefined) { doc.desfileTs = Number(p.desfileTs) || null; doc.desfileFecha = doc.desfileTs ? txt(p.desfileFecha, 80) : ''; }
    if (p.ordenanzas !== undefined) {
      doc.ordenanzas = Array.isArray(p.ordenanzas) && p.ordenanzas.length
        ? p.ordenanzas.slice(0, 20).map(function (o) { return { t: txt(o.t, 80), x: parrafo(o.x, 1200), puntos: !!o.puntos }; }) : null;
    }
    if (p.diana) {
      doc.diana.activa = !!p.diana.activa;
      doc.diana.cadaDias = [1, 2, 3].indexOf(Number(p.diana.cadaDias)) >= 0 ? Number(p.diana.cadaDias) : 2;
      doc.diana.frases = (p.diana.frases || []).map(function (f) { return txt(f, 200); }).filter(Boolean).slice(0, 30);
    }
    if (p.correo) doc.correo = { asunto: txt(p.correo.asunto, 150), apertura: parrafo(p.correo.apertura, 1500), remate: parrafo(p.correo.remate, 1500) };
    if (previa) {
      if (p.nombre != null) doc.nombre = txt(p.nombre, 80);
      if (p.pregunta != null) doc.pregunta = txt(p.pregunta, 160);
      if (p.otras != null) doc.otras = (Array.isArray(p.otras) ? p.otras : String(p.otras).split('\n')).map(function (q) { return txt(q, 160); }).filter(Boolean).slice(0, 4);
      if (p.modo) doc.modo = p.modo === 'cosas' ? 'cosas' : 'combatientes';
      if (p.puntuacion) doc.puntuacion = p.puntuacion === 'votos' ? 'votos' : 'liga';
      if (p.ritmo) doc.ritmo = p.ritmo === 'diaria' ? 'diaria' : 'golpe';
      if (p.formato) doc.formato = p.formato === 'torneo' ? 'torneo' : 'liga';
      if (doc.formato === 'torneo') doc.ritmo = 'golpe';
      if (p.dueloPorPuntos != null) doc.dueloPorPuntos = !!p.dueloPorPuntos;
      if (p.extras) EXTRAS.forEach(function (k) { if (p.extras[k] != null) doc.extras[k] = !!p.extras[k]; });
      if (p.llamamiento) {
        if (p.llamamiento.cierre != null) doc.llamamiento.cierre = txt(p.llamamiento.cierre, 80);
        if (p.llamamiento.cierreTs !== undefined) doc.llamamiento.cierreTs = Number(p.llamamiento.cierreTs) > 0 ? Number(p.llamamiento.cierreTs) : null;
        if (p.llamamiento.nota != null) doc.llamamiento.nota = parrafo(p.llamamiento.nota, 1500);
        if (p.llamamiento.soloAlistados != null) doc.llamamiento.soloAlistados = !!p.llamamiento.soloAlistados;
      }
    }
    var antesDesfile = ['abierta', 'terminada'].indexOf(doc.fase) >= 0;
    if (!previa && antesDesfile && p.extras) {
      var cambia = false;
      EXTRAS_PAREJA.forEach(function (k) { if (p.extras[k] != null && !!doc.extras[k] !== !!p.extras[k]) { doc.extras[k] = !!p.extras[k]; cambia = true; } });
      EXTRAS_EN_MARCHA.forEach(function (k) {
        if (p.extras[k] != null && !!doc.extras[k] !== !!p.extras[k]) {
          doc.extras[k] = !!p.extras[k]; anotar(doc, 'mando', 'extra', k + (doc.extras[k] ? ' encendido' : ' apagado') + ' con la guerra en marcha');
          if (k === 'raros' && doc.extras.raros && doc.fase === 'abierta' && !doc.rarosAnunciado) { doc.rarosAnunciado = ahora(); anunciarRaros(doc); }
        }
      });
      if (cambia && p.extras.duelo != null) doc.parejasDesde = abiertas(doc, ahora());
    }
    if (Array.isArray(p.gente)) {
      var vieja = porId(doc.gente), lista = [], porIndice = [];
      p.gente.slice(0, 40).forEach(function (g, pIdx) {
        var nombre = txt(g.nombre, 40);
        if (!nombre) return;
        var item = g.id && vieja[g.id];
        if (!item) {
          if (!previa) return;   // con la guerra declarada no entra ni sale nadie
          item = { id: 'c' + doc.sig++, token: null, alistado: null, reclamada: null, estado: 'activo', fin: null };
        }
        item.nombre = nombre;
        item.correo = txt(g.correo, 120).toLowerCase();
        item.frase = txt(g.frase, 100);
        item.foto = g.foto ? txt(g.foto, 40) : null;
        if (g.sexo === 'h' || g.sexo === 'm') item.sexo = g.sexo;
        if (previa) {
          item.combate = doc.modo === 'cosas' ? !!g.combate : true;
          item.vota = doc.modo === 'cosas' ? !g.combate : true;
          item.mando = !!g.mando && item.vota;
        }
        lista.push(item);
        porIndice[pIdx] = item;
      });
      if (previa) doc.gente = lista;
      // Parejas: «parejaK» es la posición de la pareja en la misma lista que se envía. Siempre en los dos sentidos.
      if (previa || antesDesfile) {
        var antes = JSON.stringify(doc.gente.map(function (g) { return g.pareja || null; }));
        doc.gente.forEach(function (g) { g.pareja = null; });
        p.gente.slice(0, 40).forEach(function (g, i) {
          var yo = porIndice[i], otro = g.parejaK != null ? porIndice[Number(g.parejaK)] : null;
          if (!yo || !otro || otro === yo || yo.pareja || otro.pareja) return;
          yo.pareja = otro.id; otro.pareja = yo.id;
        });
        if (!previa && antes !== JSON.stringify(doc.gente.map(function (g) { return g.pareja || null; }))) doc.parejasDesde = abiertas(doc, ahora());
      }
      var mandos = doc.gente.filter(function (g) { return g.mando; });
      mandos.slice(1).forEach(function (g) { g.mando = false; });
      if (doc.llamamiento.activo && mandos[0]) mandos[0].alistado = true;
    }
  }

  definir('crearGuerra', { escribe: true, quien: 'mando' }, function (ctx, p) {
    var doc = guerraNueva(ctx.ahora);
    aplicarPlan(doc, p.plan || {});
    ctx.doc = doc;
    anotar(doc, 'mando', 'crear', doc.nombre);
    return { id: doc.id };
  });

  definir('guardarPlan', { escribe: true, quien: 'mando' }, function (ctx, p) {
    exigir(ctx.doc, 'noexiste', 'Esa guerra no existe.');
    aplicarPlan(ctx.doc, p.plan || {});
    return { rev: ctx.doc.rev + 1 };
  });

  // Se puede borrar en cualquier fase: desaparece de las crónicas, del escalafón y de los grados.
  definir('borrarGuerra', { escribe: true, quien: 'mando' }, function (ctx) {
    var doc = ctx.doc;
    anotar(doc, 'mando', 'borrar', doc.nombre + ' (' + doc.fase + ')');
    env.borrar('guerra:' + doc.id);
    var ind = env.leer('indice', true) || { guerras: [] };
    ind.guerras = ind.guerras.filter(function (g) { return g.id !== doc.id; });
    env.escribir('indice', ind, plural(ind.guerras.length, 'guerra', 'guerras'));
    ctx.sinGuardar = true;
    return {};
  });

  definir('abrirLlamamiento', { escribe: true, quien: 'mando' }, function (ctx) {
    var doc = ctx.doc;
    exigir(doc.fase === 'borrador' || doc.fase === 'llamamiento', 'fase', 'La guerra ya está declarada.');
    exigir(doc.nombre && doc.pregunta, 'plan', 'Pon antes el nombre y la pregunta de la guerra.');
    doc.fase = 'llamamiento';
    doc.llamamiento.activo = true;
    var m = mandoDe(doc);
    if (m) m.alistado = true;
    return { general: claveGeneral(doc) };
  });

  definir('alistar', { escribe: true, quien: 'general' }, function (ctx, p) {
    var doc = ctx.doc;
    exigir(doc.fase === 'llamamiento', 'fase', 'El alistamiento está cerrado.');
    var g = doc.gente.filter(function (x) { return x.id === p.id; })[0];
    exigir(g && (g.vota || g.combate), 'noexiste', 'Esa carta no está en la lista.');
    var conLlave = !!g.llave && p.llave === g.llave;
    exigir(g.alistado == null || conLlave || ctx.esMando, 'respondida',
      'Esta carta ya ha respondido. Si eres ' + g.nombre + ' y quieres cambiarlo, usa el enlace de tu correo o avisa al alto mando.');
    g.alistado = !!p.si;
    anotar(doc, g.nombre, 'alistar', p.si ? 'se alista' : 'no se alista');
    return { alistado: g.alistado };
  });

  definir('voluntario', { escribe: true, quien: 'general' }, function (ctx, p) {
    var doc = ctx.doc, nombre = txt(p.nombre, 40);
    exigir(doc.fase === 'llamamiento', 'fase', 'El alistamiento está cerrado.');
    exigir(nombre, 'nombre', 'Dinos cómo te llamas.');
    exigir(doc.llamamiento.voluntarios.length < 30, 'lleno', 'Hay demasiados voluntarios en espera.');
    if (!doc.llamamiento.voluntarios.some(function (v) { return norm(v.nombre) === norm(nombre); })) {
      doc.llamamiento.voluntarios.push({ id: 'v' + doc.sig++, nombre: nombre, ts: ctx.ahora });
    }
    return {};
  });

  definir('reclutar', { escribe: true, quien: 'mando' }, function (ctx, p) {
    var doc = ctx.doc, ll = doc.llamamiento;
    var v = ll.voluntarios.filter(function (x) { return x.id === p.id; })[0];
    exigir(v, 'noexiste', 'Ese voluntario ya no está.');
    ll.voluntarios = ll.voluntarios.filter(function (x) { return x.id !== p.id; });
    if (p.si !== false) {
      doc.gente.push({ id: 'c' + doc.sig++, nombre: v.nombre, correo: '', frase: '', foto: null, token: null,
        alistado: true, reclamada: null, estado: 'activo', fin: null, combate: doc.modo !== 'cosas', vota: true, mando: false });
    }
    return {};
  });

  // Refuerzos: incorporar a alguien con la guerra ya empezada (sólo en liga). Combate contra todos los que siguen
  // en pie: cada batalla nueva va a la ofensiva en la que su rival descansa o, si no hay, a la que menos le cargue,
  // mejor las que aún no se han abierto. Recibe su orden de movilización y vota todas las batallas en las que no está.
  definir('incorporar', { escribe: true, quien: 'mando' }, function (ctx, p) {
    var doc = ctx.doc, t = ctx.ahora;
    exigir(doc.fase === 'abierta', 'fase', 'Sólo se puede incorporar a alguien mientras la guerra está abierta.');
    exigir(!esTorneo(doc), 'formato', 'En formato torneo no se puede incorporar a nadie con el cuadro ya hecho.');
    var nombre = txt(p.nombre, 40), correo = txt(p.correo, 120).toLowerCase();
    exigir(nombre, 'nombre', 'Falta el nombre.');
    exigir(!correo || /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(correo), 'correo', 'Ese correo no parece válido.');
    exigir(!doc.gente.some(function (g) { return norm(g.nombre) === norm(nombre); }), 'gente', 'Ya hay una carta con el nombre «' + nombre + '».');
    var combate = doc.modo !== 'cosas' && p.combate !== false;
    var g = { id: 'c' + doc.sig++, nombre: nombre, correo: correo, frase: txt(p.frase, 80), foto: p.foto ? txt(p.foto, 40) : null,
      alistado: true, reclamada: null, estado: 'activo', fin: null, combate: combate, vota: true, mando: false, incorporado: t };
    if (p.sexo === 'h' || p.sexo === 'm') g.sexo = p.sexo;
    doc.gente.push(g);
    ligarPersonas(doc);
    g.grado = g.persona ? Math.min(guerrasTerminadas(g.persona, cronicas()), GRADOS.length - 1) : 0;
    g.token = doc.id + '.' + env.id(20);
    doc.orden = (doc.orden || []).concat([g.id]);
    var nuevas = 0;
    if (combate) {
      var total = totalOfensivas(doc), ab = abiertas(doc, t), sig = doc.batallas.reduce(function (m, b) { return Math.max(m, b.id); }, 0) + 1;
      var rivales = barajar(contendientes(doc).filter(function (c) { return c.id !== g.id; }), env.azar);
      var mias = rivales.map(function (r) { return env.azar() < 0.5 ? { id: sig++, of: 0, a: g.id, b: r.id } : { id: sig++, of: 0, a: r.id, b: g.id }; });
      // Primero, en las ofensivas en las que su rival descansa (sin alargar nada); si alguno no descansa nunca,
      // se reorganizan las ofensivas que aún no se han abierto y se añaden las que hagan falta: nadie combate dos veces el mismo día.
      var ocupado = ocupacion(doc.batallas), mio = {};
      var cabe = mias.every(function (b) {
        var r = b.a === g.id ? b.b : b.a, libres = [];
        for (var k = 1; k <= total; k++) if (!mio[k] && !(ocupado[k] && ocupado[k][r])) libres.push(k);
        if (!libres.length) return false;
        b.of = libres[libres.length - 1]; mio[b.of] = true; return true;
      });
      if (!cabe) {
        mias.forEach(function (b) { b.of = 0; });
        doc.batallas = doc.batallas.concat(mias);
        sinDobles(doc, ab, mias);
      } else doc.batallas = doc.batallas.concat(mias);
      nuevas = mias.length;
      var alargada = totalOfensivas(doc) - total;
    }
    guardar(doc);
    anotar(doc, 'mando', 'incorporar', nombre + ' (' + nuevas + ' batallas nuevas)');
    var enviada = enviarOrden(doc, g, t), avisados = 0;
    if (p.avisar !== false) {
      var informe = informeRefuerzo(doc, g), foto = g.foto ? env.leerFoto(g.foto) : null;
      if (foto && !/^data:image\//.test(String(foto))) foto = null;
      votantes(doc).forEach(function (o) {
        if (o.id === g.id || !o.correo || !o.token) return;
        try { env.correo(componerRefuerzo(doc, g, o, informe, foto)); avisados++; }
        catch (e) { anotar(doc, 'mando', 'correo fallido', 'Aviso de refuerzo a ' + o.nombre + ': ' + String(e && e.message || e).slice(0, 200)); }
      });
      if (avisados) anotar(doc, 'mando', 'correo', 'Aviso de la llegada de ' + nombre + ' a ' + plural(avisados, 'combatiente', 'combatientes'));
    }
    return { id: g.id, batallas: nuevas, enviada: enviada, sinCorreo: !correo, avisados: avisados, alargada: alargada || 0, ofensivas: totalOfensivas(doc), ultima: horaOfensiva(doc, totalOfensivas(doc)) };
  });

  definir('declarar', { escribe: true, quien: 'mando' }, function (ctx, p) {
    var doc = ctx.doc, t = ctx.ahora;
    p = p || {};
    exigir(doc.fase === 'borrador' || doc.fase === 'llamamiento', 'fase', 'La guerra ya está declarada.');
    exigir(doc.nombre && doc.pregunta, 'plan', 'Faltan el nombre o la pregunta de la guerra.');
    if (doc.llamamiento.activo && doc.llamamiento.soloAlistados) {
      doc.fuera = doc.gente.filter(function (g) { return g.vota && g.alistado !== true; })
        .map(function (g) { return { nombre: g.nombre, objetor: g.alistado === false }; });
      doc.gente = doc.gente.filter(function (g) { return !g.vota || g.alistado === true; });
    }
    var cs = doc.gente.filter(function (g) { return g.combate; }), vs = doc.gente.filter(function (g) { return g.vota; });
    exigir(cs.length >= 3, 'gente', 'Hacen falta al menos 3 contendientes.');
    exigir(vs.length >= (doc.modo === 'cosas' ? 2 : 3), 'gente', 'Hacen falta más votantes.');
    var nombres = {};
    doc.gente.forEach(function (g) {
      exigir(!nombres[norm(g.nombre)], 'gente', 'Hay dos cartas con el nombre «' + g.nombre + '».');
      nombres[norm(g.nombre)] = true;
      exigir(!g.correo || /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(g.correo), 'gente', 'El correo de ' + g.nombre + ' no parece válido.');
    });
    ligarPersonas(doc);
    var previas = cronicas();
    doc.gente.forEach(function (g) {
      g.grado = g.persona ? Math.min(guerrasTerminadas(g.persona, previas), GRADOS.length - 1) : 0;
      g.estado = 'activo'; g.fin = null;
      if (g.vota) g.token = doc.id + '.' + env.id(20);
    });
    doc.orden = barajar(doc.gente.map(function (g) { return g.id; }), env.azar);
    if (esTorneo(doc)) {
      doc.ritmo = 'golpe';
      doc.rangos = rangosPrevios(doc, previas);
      doc.cuadro = montarCuadro(cs.map(function (g) { return g.id; }), env.azar);
      var bid = 1;
      doc.batallas = [];
      doc.cuadro.rondas[0].forEach(function (nd) { if (nd.b) { nd.bid = bid++; doc.batallas.push({ id: nd.bid, of: 1, a: nd.a, b: nd.b }); } });
    } else {
      doc.cuadro = null;
      doc.batallas = calendario(cs.map(function (g) { return g.id; }), env.azar);
    }
    doc.platos = doc.extras.apuestas ? platosFuertes(doc, previas) : null;
    doc.votos = {}; doc.porras = {}; doc.espias = {}; doc.estrellas = []; doc.parte = null;
    doc.fase = 'abierta';
    doc.declarada = t;
    doc.avisadas = 1; doc.finAvisado = null;
    doc.diana.ultimo = null;
    // La tropa dibujada por el alto mando (las cartas con sus fotos) va en la orden de movilización.
    if (typeof p.tropa === 'string' && p.tropa.length <= 700000 && /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(p.tropa)) {
      env.escribirFoto('tropa:' + doc.id, p.tropa); doc.tropa = true;
    }
    guardar(doc);                       // primero se guarda la guerra; los correos no pueden dejarla a medias
    anotar(doc, 'mando', 'declarar', cs.length + ' contendientes, ' + doc.batallas.length + ' batallas');
    var enviados = 0;
    vs.forEach(function (g) { if (enviarOrden(doc, g, t)) enviados++; });
    return { batallas: doc.batallas.length, enviados: enviados, sinCorreo: vs.filter(function (g) { return !g.correo; }).length };
  });

  // Con la guerra sin declarar aún no hay batallas: se calculan como quedarán.
  function cuentasDe(doc, g) {
    if (doc.batallas && doc.batallas.length) {
      return { mias: batallasDe(doc, g).length, of: Math.max.apply(null, doc.batallas.map(function (b) { return b.of; })) };
    }
    var nc = doc.gente.filter(function (x) { return x.combate; }).length, nb = nc * (nc - 1) / 2;
    return { mias: g.combate ? nb - (nc - 1) : nb, of: nc % 2 ? nc : nc - 1 };
  }
  // Ficha de filiación del soldado para la orden de movilización: su foto grapada y sus datos a máquina.
  function fichaFiliacion(doc, g, foto) {
    var M = 'font-family:\'Courier New\',Courier,monospace', fila = function (k, v) {
      return '<tr><td style="padding:3px 0 0;' + M + ';font-size:10px;letter-spacing:1px;color:#6b5d43">' + esc(k) + '</td></tr>' +
        '<tr><td style="padding:0 0 4px;border-bottom:1px dashed #d8cfb8;' + M + ';font-size:14px;font-weight:bold;color:#2a2418;text-transform:uppercase">' + v + '</td></tr>';
    };
    var cara = foto ? '<img src="cid:foto" width="112" height="112" alt="Foto de ' + esc(g.nombre) + '" style="display:block;width:112px;height:112px;border:0">'
      : '<div style="width:112px;height:112px;background-color:#3b2f1c;color:#f4eedd;text-align:center;' + M + ';font-size:56px;line-height:112px;font-weight:bold">' + esc(String(g.nombre).charAt(0).toUpperCase()) + '</div>';
    var num = (String(doc.id).slice(-4) + '-' + String(g.id).slice(-4)).toUpperCase();
    var incorp = new Date(ahora()).toLocaleDateString('es-ES', { day: 'numeric', month: 'long', year: 'numeric' });
    return '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 18px;border:1px solid #d8cfb8;background-color:#fbf8f0"><tr>' +
      '<td valign="top" width="136" style="padding:12px 0 12px 12px"><div style="padding:6px 6px 4px;background-color:#fffefa;border:1px solid #e5dfcf">' + cara +
        '<div style="padding:5px 0 0;text-align:center;' + M + ';font-size:10px;letter-spacing:1px;color:#3b2f1c">FIG. 1 · ' + esc(String(g.nombre).toUpperCase()) + '</div></div></td>' +
      '<td valign="top" style="padding:12px 12px 10px 14px"><div style="' + M + ';font-size:11px;font-weight:bold;letter-spacing:2px;color:#3b2f1c;padding:0 0 4px">FICHA DE FILIACIÓN N.º ' + esc(num) + '</div>' +
        '<table role="presentation" width="100%" cellpadding="0" cellspacing="0">' +
        fila('NOMBRE', esc(g.nombre)) + fila('GRADO', esc(GRADOS[g.grado || 0] || GRADOS[0])) + fila('DESTINO', esc(doc.nombre)) +
        fila('INCORPORACIÓN', esc(incorp)) + (g.frase ? fila('GRITO DE GUERRA', '«' + esc(g.frase) + '»') : '') + '</table>' +
        '<div style="padding:8px 0 0"><span style="display:inline-block;padding:2px 8px;border:3px double #1f6b3a;border-radius:6px;color:#1f6b3a;' + M + ';font-weight:bold;font-size:13px;letter-spacing:2px">APTO PARA EL COMBATE</span></div></td>' +
      '</tr></table>';
  }
  function componerOrden(doc, g, enlace) {
    var k = cuentasDe(doc, g), mias = k.mias, of = k.of;
    var tropa = doc.tropa ? env.leerFoto('tropa:' + doc.id) : null;
    var foto = g.foto ? env.leerFoto(g.foto) : null;
    if (foto && !/^data:image\//.test(String(foto))) foto = null;
    var c = doc.correo || {};
    var lp = preguntas(doc);
    var cuerpo = fichaFiliacion(doc, g, foto) + '<p style="margin:0 0 14px;font-size:19px;font-weight:bold">' + esc(g.nombre) + ', la patria te reclama.</p>' + parrafos(c.apertura) +
      '<p style="margin:0 0 4px;font-size:12px;letter-spacing:2px;text-transform:uppercase;color:#b3aecf">' + (lp.length > 1 ? 'Qué se dirime, una pregunta por ofensiva' : 'Qué se dirime') + '</p>' +
      '<p style="margin:0 0 18px;font-size:20px;font-weight:bold;color:#ffffff">' + lp.map(esc).join('<br>') + '</p>' +
      cifrasCorreo([[mias, mias === 1 ? 'batalla por votar' : 'batallas por votar'], [of, of === 1 ? 'ofensiva' : 'ofensivas']]) +
      '<p style="margin:0 0 18px;font-size:15px;color:#d9d5f2">' + (doc.ritmo === 'diaria'
        ? 'La primera ofensiva ya está abierta; cada mañana a las ' + HORA_OFENSIVA + ':00 se abre otra y te avisamos.'
        : 'Todas abiertas ya: vota a tu ritmo.') + '</p>' +
      (doc.llamamiento && doc.llamamiento.activo ? '' : '<p style="margin:0 0 8px;font-weight:bold;color:#5ef0d0">Así es esta guerra</p>' + listaCorreo(resumenJuego(doc), urlApp())) +
      (tropa ? '<div style="margin:18px 0 4px;padding:8px;background-color:#fbf8f0;border:1px solid #e5dfcf"><img src="cid:tropa" width="470" alt="Los combatientes de la ' + esc(doc.nombre) + '" style="display:block;width:100%;max-width:470px;height:auto;border:0">' +
        '<div style="padding:8px 4px 0;font-family:\'Courier New\',Courier,monospace;font-size:12px;letter-spacing:1px;text-transform:uppercase;color:#3b2f1c;text-align:center">Fig. 2 · Tu unidad: ' + plural(doc.gente.filter(function (x) { return x.combate; }).length, 'combatiente', 'combatientes') + ' · ¡que empiece el combate!</div></div>' : '') +
      botonCorreo(enlace, 'Entrar a la guerra') + consejoApp() + parrafos(c.remate) + pieFirma(doc, true);
    var extras = ['las ordenanzas'].concat(doc.extras.porra ? ['la porra'] : []).concat(['las crónicas']);
    return {
      para: g.correo, nombre: nombreMando(doc), asunto: c.asunto || '¡Comienza la ' + doc.nombre + '!',
      html: marcoCorreo(doc, cuerpo, 'Dentro tienes ' + enumerar(extras) + '.', { expediente: true, fondo: urlApp() + 'assets/correo-expediente.jpg', fecha: ahora(), pestana: 'Orden', negociado: 'NEGOCIADO DE RECLUTAMIENTO', titulo: 'Orden de movilización', sello: 'Urgente', sello2: 'Incorporación inmediata' }),
      imagenes: (tropa ? [{ cid: 'tropa', datos: tropa }] : []).concat(foto ? [{ cid: 'foto', datos: foto }] : []),
      texto: (c.apertura ? c.apertura + '\n\n' : '') + 'Entra a la guerra con tu enlace personal (no lo reenvíes): ' + enlace + (c.remate ? '\n\n' + c.remate : '')
    };
  }
  // ---------------------------------------------------------------- bomba H: adelantar ofensivas
  // Abre ya las n ofensivas siguientes (o todas) y corre el calendario: la guerra acaba antes. Avisa por correo.
  definir('adelantar', { escribe: true, quien: 'mando' }, function (ctx, p) {
    var doc = ctx.doc, t = ctx.ahora;
    exigir(doc.fase === 'abierta', 'fase', 'Sólo se puede adelantar una guerra abierta.');
    exigir(doc.ritmo === 'diaria' && !esTorneo(doc), 'ritmo', 'Sólo las guerras con una ofensiva al día tienen ofensivas que adelantar.');
    var total = totalOfensivas(doc), ab = abiertas(doc, t), quedan = total - ab;
    exigir(quedan > 0, 'quedan', 'Ya están abiertas todas las ofensivas.');
    var n = p.n === 'todas' ? quedan : Math.floor(Number(p.n));
    exigir(n >= 1, 'n', 'Elige cuántas ofensivas adelantar.');
    n = Math.min(n, quedan);
    doc.adelanto = (doc.adelanto || 0) + n;
    var ahora2 = abiertas(doc, t);
    doc.avisadas = ahora2;  // el aviso de las 9:00 no repite estas
    guardar(doc);
    anotar(doc, 'mando', 'bomba H', 'Adelantadas ' + plural(n, 'ofensiva', 'ofensivas') + ': abiertas ' + ahora2 + ' de ' + total);
    var enviados = p.avisar === false ? 0 : avisarBomba(doc, ab + 1, ahora2, n, t);
    return { adelantadas: n, abiertas: ahora2, total: total, ultima: ahora2 < total ? horaOfensiva(doc, total) : null, avisados: enviados };
  });
  function avisarBomba(doc, desde, hasta, n, t) {
    var total = totalOfensivas(doc), enviados = 0, ultima = hasta < total ? horaOfensiva(doc, total) : null;
    var rango = desde === hasta ? 'la ofensiva ' + desde : 'las ofensivas ' + desde + ' a ' + hasta;
    var dia = function (ts) { return new Date(ts).toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long' }); };
    votantes(doc).forEach(function (g) {
      if (!g.correo || g.estado !== 'activo') return;
      var debe = batallasDe(doc, g).filter(function (b) { return b.of <= hasta && !votoDe(doc, b, g.id); }).length;
      if (!debe) return;
      try {
        env.correo({
          para: g.correo, nombre: nombreMando(doc), asunto: doc.nombre + ': ¡bomba H! Se adelanta la guerra',
          html: marcoCorreo(doc, '<p style="margin:0 0 14px;font-size:19px;font-weight:bold">' + esc(g.nombre) + ', ¡bomba H!</p>' +
            '<p style="margin:0 0 14px">El alto mando ha lanzado la bomba H y adelanta la guerra ' + plural(n, 'ofensiva', 'ofensivas') + ': se abren de golpe ' + rango + ' de ' + total + '.</p>' +
            cifrasCorreo([[debe, debe === 1 ? 'batalla por votar' : 'batallas por votar'], [hasta + '/' + total, 'ofensivas abiertas']]) +
            '<p style="margin:0 0 14px">' + (ultima ? 'La última ofensiva se abrirá el ' + dia(ultima) + ' a las ' + HORA_OFENSIVA + ':00.' : 'Ya están abiertas todas las ofensivas: la guerra termina en cuanto todo el mundo vote.') + '</p>' +
            botonCorreo(enlacePersonal(g), 'A las trincheras') + pieFirma(doc, true),
            'Tu enlace es personal: no lo reenvíes.', { expediente: true, fondo: urlApp() + 'assets/correo-expediente.jpg', fecha: t, pestana: 'Parte de ofensiva', negociado: 'NEGOCIADO DE OPERACIONES', titulo: '¡Bomba H!', sello: 'Bomba H', sello2: plural(n, 'ofensiva adelantada', 'ofensivas adelantadas') }),
          texto: g.nombre + ', el alto mando adelanta la guerra: se abren ' + rango + '. Tienes ' + plural(debe, 'batalla', 'batallas') + ' por votar: ' + enlacePersonal(g)
        });
        enviados++;
      } catch (e) { g.correoError = String(e && e.message || e).slice(0, 200); }
    });
    anotar(doc, '', 'correo', 'Bomba H: ' + enviados + ' correos');
    guardar(doc);
    return enviados;
  }

  // ---------------------------------------------------------------- reparto sin duelos dobles
  // Quién combate en cada ofensiva: { ofensiva: { id: n.º de batallas } }.
  function ocupacion(batallas) {
    var o = {};
    batallas.forEach(function (b) { if (!b.of) return; var k = o[b.of] = o[b.of] || {}; k[b.a] = (k[b.a] || 0) + 1; k[b.b] = (k[b.b] || 0) + 1; });
    return o;
  }
  // Duelos dobles (alguien que combate dos veces en una misma ofensiva) en las ofensivas que aún no se han abierto.
  function doblesPendientes(doc, ab) {
    var o = ocupacion(doc.batallas.filter(function (b) { return b.of > ab; })), n = 0;
    Object.keys(o).forEach(function (k) { Object.keys(o[k]).forEach(function (id) { n += o[k][id] - 1; }); });
    return n;
  }
  // Reparte de nuevo las batallas de las ofensivas aún cerradas (y las sueltas de «extra») desde la ofensiva ab+1,
  // sin que nadie combata dos veces en la misma ofensiva; añade ofensivas al final si hace falta.
  // Primero las de quien más batallas tiene pendientes: así sale el menor número de ofensivas.
  function sinDobles(doc, ab, extra) {
    var mover = doc.batallas.filter(function (b) { return b.of > ab || extra.indexOf(b) >= 0; });
    var fijas = ocupacion(doc.batallas.filter(function (b) { return mover.indexOf(b) < 0; }));
    // Las sueltas, antes en una ofensiva ya abierta si los dos están libres en ella.
    extra.forEach(function (b) {
      for (var k = ab; k >= 1; k--) { var f = fijas[k] = fijas[k] || {}; if (!f[b.a] && !f[b.b]) { b.of = k; f[b.a] = f[b.b] = 1; mover.splice(mover.indexOf(b), 1); return; } }
    });
    var resto = mover.slice(), k = ab + 1;
    while (resto.length) {
      var grado = {};
      resto.forEach(function (b) { grado[b.a] = (grado[b.a] || 0) + 1; grado[b.b] = (grado[b.b] || 0) + 1; });
      resto.sort(function (x, y) {
        return (Math.max(grado[y.a], grado[y.b]) - Math.max(grado[x.a], grado[x.b])) || (grado[y.a] + grado[y.b] - grado[x.a] - grado[x.b]) || (x.id - y.id);
      });
      var usado = {}, f = fijas[k] || {}, quedan = [];
      Object.keys(f).forEach(function (id) { usado[id] = true; });
      resto.forEach(function (b) { if (!usado[b.a] && !usado[b.b]) { b.of = k; usado[b.a] = usado[b.b] = true; } else quedan.push(b); });
      resto = quedan; k++;
    }
  }
  // Ensayo: cuántas ofensivas tendría la guerra si se quitan los duelos dobles pendientes.
  function ensayoSinDobles(doc, ab) {
    var copia = { batallas: doc.batallas.map(function (b) { return { id: b.id, of: b.of, a: b.a, b: b.b }; }) };
    sinDobles(copia, ab, []);
    return { dobles: doblesPendientes(doc, ab), ofensivas: totalOfensivas(copia), copia: copia };
  }
  definir('quitarDobles', { escribe: true, quien: 'mando' }, function (ctx, p) {
    var doc = ctx.doc, t = ctx.ahora;
    exigir(doc.fase === 'abierta' && !esTorneo(doc), 'fase', 'Sólo en una guerra de liga abierta.');
    var ab = abiertas(doc, t), antes = totalOfensivas(doc), e = ensayoSinDobles(doc, ab);
    exigir(e.dobles > 0, 'dobles', 'No quedan duelos dobles en las ofensivas que aún no se han abierto.');
    var nuevas = {}; e.copia.batallas.forEach(function (b) { nuevas[b.id] = b.of; });
    doc.batallas.forEach(function (b) { b.of = nuevas[b.id]; });
    guardar(doc);
    anotar(doc, 'mando', 'reorganizar', 'Sin duelos dobles: de ' + antes + ' a ' + totalOfensivas(doc) + ' ofensivas');
    return { antes: antes, ofensivas: totalOfensivas(doc), ultima: horaOfensiva(doc, totalOfensivas(doc)) };
  });

  // ---------------------------------------------------------------- aviso de refuerzo al resto de la tropa
  var TIT_PREMIO = { rebelde: ['el más rebelde', 'la más rebelde'], borrego: ['el más borrego', 'la más borrega'], tardon: ['el más tardón', 'la más tardona'], adivino: ['el adivino', 'la adivina'] };
  // Lo que cabe esperar del refuerzo: su hoja de servicios si es veterano y una predicción del servicio de inteligencia.
  function informeRefuerzo(doc, g) {
    var m = sexoDe(g) === 'm', puntos = [], lista = g.persona ? cronicas() : [];
    var hoja = [];
    lista.forEach(function (c) { c.gente.forEach(function (x) { if (x.persona === g.persona && !x.desertor) hoja.push({ c: c, x: x }); }); });
    if (hoja.length) {
      puntos.push(generar('{{Veterano|Veterana}} de ' + plural(hoja.length, 'guerra', 'guerras') + '. Grado: ' + (GRADOS[g.grado || 0] || GRADOS[0]).toLowerCase() + '.', g));
      var con = hoja.filter(function (h) { return h.x.combate && h.x.pos; });
      var oros = con.filter(function (h) { return h.c.campeon === h.x.id; });
      if (oros.length) puntos.push(generar('Ha ganado ' + (oros.length === 1 ? 'la ' + oros[0].c.nombre : plural(oros.length, 'guerra', 'guerras')) + '. Viene a por más.', g));
      else if (con.length) {
        var mejor = con.reduce(function (a, b) { return b.x.pos < a.x.pos ? b : a; });
        puntos.push('Su mejor puesto: ' + mejor.x.pos + '.º de ' + mejor.c.gente.filter(function (y) { return y.combate; }).length + ' en la ' + mejor.c.nombre + '.');
      }
      var med = [];
      hoja.forEach(function (h) { (h.x.premios || []).forEach(function (pr) { if (TIT_PREMIO[pr.cual]) med.push(TIT_PREMIO[pr.cual][m ? 1 : 0]); }); });
      if (med.length) puntos.push('Condecoraciones: ' + enumerar(med.filter(function (v, i) { return med.indexOf(v) === i; }).map(function (v) { return '«' + v + '»'; })) + '.');
    } else {
      puntos.push(generar('Sin hoja de servicios: es la primera guerra en la que {{se le ve|se la ve}}. Nadie sabe de qué es capaz.', g));
    }
    if (g.frase) puntos.push('Su grito de guerra: «' + g.frase + '».');
    var PRED = [
      'Llega con las piernas frescas mientras los demás ya acusan el desgaste. Ojo.',
      'Fuentes cercanas aseguran que lleva días {{preparado|preparada}} para este momento.',
      '{{Su perfil es el del francotirador|Su perfil es el de la francotiradora}}: callado, paciente y letal en la votación.',
      'Los analistas creen que puede darle la vuelta a la clasificación entera.',
      'El servicio de inteligencia no descarta que sea un caballo de Troya.',
      'Viene sin rencores acumulados: nadie {{le|la}} ha votado en contra… todavía.'
    ];
    puntos.push(generar(PRED[Math.floor(env.azar() * PRED.length)], g));
    return puntos;
  }
  function componerRefuerzo(doc, g, o, informe, foto) {
    var mia = doc.batallas.filter(function (b) { return (b.a === g.id && b.b === o.id) || (b.b === g.id && b.a === o.id); })[0];
    var porVotar = doc.batallas.filter(function (b) { return (b.a === g.id || b.b === g.id) && b.a !== o.id && b.b !== o.id && o.vota; }).length;
    var ab = abiertas(doc, ahora()), el = sexoDe(g) === 'm' ? 'ella' : 'él';
    var cifras = [];
    if (porVotar) cifras.push([porVotar, porVotar === 1 ? 'batalla nueva por votar' : 'batallas nuevas por votar']);
    if (mia) cifras.push([mia.of, 'ofensiva de tu duelo']);
    var cuerpo = fichaFiliacion(doc, g, foto) +
      '<p style="margin:0 0 14px;font-size:19px;font-weight:bold">' + esc(o.nombre) + ', llegan refuerzos al frente.</p>' +
      '<p style="margin:0 0 16px">' + esc(generar('{{El|La}} combatiente ', g) + g.nombre + ' se incorpora a la ' + doc.nombre + ' con la guerra ya en marcha.') +
        (g.combate ? ' Combatirá contra todos los que siguen en pie.' : ' Votará como uno más.') + '</p>' +
      '<p style="margin:0 0 6px;font-size:12px;letter-spacing:2px;text-transform:uppercase;color:#6b5d43">Informe de inteligencia · Qué cabe esperar de ' + el + '</p>' +
      '<ul style="margin:0 0 18px;padding:0 0 0 20px">' + informe.map(function (x) { return '<li style="margin:0 0 6px">' + esc(x) + '</li>'; }).join('') + '</ul>' +
      (cifras.length ? cifrasCorreo(cifras) : '') +
      (mia ? '<p style="margin:0 0 16px">' + (mia.of <= ab ? 'Vuestro duelo ya está abierto: lo votan los demás.' : 'Vuestro duelo llegará en la ofensiva ' + mia.of + '.') + '</p>' : '') +
      (porVotar ? '<p style="margin:0 0 16px">La guerra no se cierra hasta que se voten sus batallas: entra y vota.</p>' : '') +
      botonCorreo(enlacePersonal(o), porVotar ? 'Votar las batallas nuevas' : 'Entrar a la guerra') + pieFirma(doc, true);
    return {
      para: o.correo, nombre: nombreMando(doc), asunto: 'Llegan refuerzos: ' + g.nombre + ' se une a la ' + doc.nombre,
      html: marcoCorreo(doc, cuerpo, 'Tu enlace es personal: no lo reenvíes.', { expediente: true, fondo: urlApp() + 'assets/correo-expediente.jpg', fecha: ahora(), pestana: 'Parte', negociado: 'NEGOCIADO DE INTELIGENCIA', titulo: 'Llegan refuerzos', sello: 'Confidencial', sello2: 'Nuevo combatiente' }),
      imagenes: foto ? [{ cid: 'foto', datos: foto }] : [],
      texto: g.nombre + ' se ha unido a la ' + doc.nombre + '.\n\n' + informe.join('\n') + '\n\nEntra con tu enlace personal (no lo reenvíes): ' + enlacePersonal(o)
    };
  }
  function enviarOrden(doc, g, t) {
    if (!g.correo) return false;
    try {
      env.correo(componerOrden(doc, g, enlacePersonal(g)));
      g.correoEnviado = t; g.correoError = null;
      anotar(doc, 'mando', 'correo', 'Orden de movilización a ' + g.nombre + ' <' + g.correo + '>');
      return true;
    } catch (e) {
      g.correoError = String(e && e.message || e).slice(0, 200);
      anotar(doc, 'mando', 'correo fallido', 'Orden de movilización a ' + g.nombre + ': ' + g.correoError);
      return false;
    }
  }

  function componerLlamada(doc, g, url) {
    var ll = doc.llamamiento;
    var cuerpo = (ll.nota ? parrafos(ll.nota) : '') +
      '<p style="margin:0 0 14px">El alto mando prepara una nueva guerra, la <strong>' + esc(doc.nombre) + '</strong>, y estás en la lista de reclutas.</p>' +
      '<p style="margin:0 0 4px;font-size:12px;letter-spacing:2px;text-transform:uppercase;color:#b3aecf">Qué se dirime</p>' +
      '<p style="margin:0 0 18px;font-size:20px;font-weight:bold;color:#ffffff">' + preguntas(doc).map(esc).join('<br>') + '</p>' +
      '<p style="margin:0 0 8px;font-weight:bold;color:#5ef0d0">Así es esta guerra</p>' + listaCorreo(resumenJuego(doc), urlApp()) +
      '<p style="margin:0 0 14px">¿Te alistas? Responde con este botón, que te lleva directo a tu carta. Es sólo tuyo: con él puedes cambiar de opinión hasta que se declare la guerra.' + (ll.cierre ? ' Cierre del alistamiento: <strong>' + esc(ll.cierre) + '</strong>.' : '') + '</p>' +
      '<p style="margin:24px 0 8px;text-align:center"><a href="' + esc(url) + '" style="display:inline-block;padding:14px 28px;border-radius:12px;background:#5ef0d0;color:#0d0b1a;font-size:17px;font-weight:bold;text-decoration:none;text-transform:uppercase">Responder al llamamiento</a></p>' +
      '<p style="margin:0 0 14px;font-size:13px;color:#b3aecf">Si te alistas, cuando se declare la guerra te llegará otro correo: tu orden de movilización, con tu enlace personal para votar.</p>' +
      '<p style="margin:18px 0 0"><strong>' + esc(nombreMando(doc)) + '</strong><br><span style="font-size:13px;color:#b3aecf">Alto mando de la guerra</span></p>';
    return {
      para: g.correo, nombre: nombreMando(doc), asunto: '¡Llamamiento a filas! Se avecina la ' + doc.nombre,
      html: marcoCorreo(doc, cuerpo, 'Responde antes del cierre del alistamiento.', { fondo: urlApp() + 'assets/correo-reflectores.jpg', titulo: '¡Llamamiento a filas!', ic: 'corneta' }),
      texto: 'El alto mando prepara la ' + doc.nombre + ': ' + preguntas(doc).join(' / ') + '\n\n' + textoResumen(resumenJuego(doc)) + '\n\n¿Te alistas? Responde aquí: ' + url
    };
  }
  function enviarLlamada(doc, g, t) {
    if (!g.llave) g.llave = env.id(16);
    try {
      env.correo(componerLlamada(doc, g, urlApp() + '#g=' + claveGeneral(doc) + '&r=' + g.id + '~' + g.llave));
      g.llamada = t; g.llamadaError = null;
      anotar(doc, 'mando', 'correo', 'Llamamiento a ' + g.nombre + ' <' + g.correo + '>');
      return true;
    } catch (e) {
      g.llamadaError = String(e && e.message || e).slice(0, 200);
      anotar(doc, 'mando', 'correo fallido', 'Llamamiento a ' + g.nombre + ': ' + g.llamadaError);
      return false;
    }
  }

  definir('previaCorreo', { quien: 'mando' }, function (ctx, p) {
    var doc = ctx.doc, votan = doc.gente.filter(function (g) { return g.vota; });
    var g = votan.filter(function (x) { return !x.mando && x.correo; })[0] || votan.filter(function (x) { return x.correo; })[0] ||
      votan[0] || { id: 'c0', nombre: 'Recluta', correo: 'recluta@ejemplo.com', combate: doc.modo !== 'cosas', vota: true };
    var m = p.tipo === 'llamamiento'
      ? componerLlamada(doc, g, urlApp() + '#g=' + (doc.clave ? claveGeneral(doc) : 'ejemplo') + '&r=' + g.id)
      : componerOrden(doc, g, urlApp() + '#t=enlace-personal-de-' + norm(g.nombre).replace(/[^a-z0-9]+/g, '-'));
    return { para: g.nombre + (g.correo ? ' <' + g.correo + '>' : ''), de: m.nombre, asunto: m.asunto, html: m.html };
  });

  definir('enviarLlamamiento', { escribe: true, quien: 'mando' }, function (ctx, p) {
    var doc = ctx.doc;
    exigir(doc.fase === 'llamamiento', 'fase', 'El llamamiento no está abierto.');
    var lista = doc.gente.filter(function (g) { return g.vota && !g.mando && g.alistado == null && g.correo && (p.todos || !g.llamada); });
    exigir(lista.length, 'nadie', 'No queda nadie sin respuesta a quien mandárselo.');
    var enviados = 0, fallos = [];
    lista.forEach(function (g) { if (enviarLlamada(doc, g, ctx.ahora)) enviados++; else fallos.push(g.nombre); });
    return { enviados: enviados, fallos: fallos };
  });

  definir('reenviarOrden', { escribe: true, quien: 'mando' }, function (ctx, p) {
    var doc = ctx.doc, g = doc.gente.filter(function (x) { return x.id === p.id; })[0];
    exigir(doc.fase === 'abierta', 'fase', 'La guerra no está abierta.');
    exigir(g && g.vota, 'noexiste', 'Esa carta no vota en esta guerra.');
    if (p.correo != null) g.correo = txt(p.correo, 120).toLowerCase();
    if (p.nuevoEnlace) { g.token = doc.id + '.' + env.id(20); g.reclamada = null; }
    exigir(g.correo, 'correo', g.nombre + ' no tiene correo.');
    exigir(enviarOrden(doc, g, ctx.ahora), 'correo', 'No se pudo enviar: ' + (g.correoError || ''));
    return {};
  });

  // «¿Alguien entró con tu carta?»: el alto mando la libera y los enlaces viejos dejan de valer.
  definir('liberarCarta', { escribe: true, quien: 'mando' }, function (ctx, p) {
    var doc = ctx.doc, g = doc.gente.filter(function (x) { return x.id === p.id; })[0];
    exigir(g && g.vota && g.token, 'noexiste', 'Esa carta no tiene enlace.');
    g.token = doc.id + '.' + env.id(20);
    g.reclamada = null; g.entrada = null; g.dispositivos = [];
    var borrados = 0;
    if (p.borrarVotos) {
      exigir(doc.fase === 'abierta', 'fase', 'Los votos sólo se pueden borrar mientras la guerra está abierta.');
      Object.keys(doc.votos).forEach(function (b) { if (doc.votos[b][g.id]) { delete doc.votos[b][g.id]; borrados++; } });
      if (doc.porras) delete doc.porras[g.id];
      if (doc.apuestas) delete doc.apuestas[g.id];
      if (doc.espias) delete doc.espias[g.id];
    }
    anotar(doc, 'mando', 'liberar', g.nombre + (p.borrarVotos ? ' (y ' + borrados + ' votos borrados)' : ''));
    return { borrados: borrados };
  });

  // «Identifícate, soldado»: con el enlace general, la primera persona que toca una carta libre se la queda.
  definir('reclamar', { escribe: true, quien: 'general' }, function (ctx, p) {
    var doc = ctx.doc, g = doc.gente.filter(function (x) { return x.id === p.id; })[0];
    exigir(['abierta', 'terminada', 'desfile', 'publicada'].indexOf(doc.fase) >= 0, 'fase', 'La guerra aún no se ha declarado.');
    exigir(g && g.vota && g.token, 'noexiste', 'Esa carta no vota en esta guerra.');
    exigir(!g.reclamada, 'ocupada', 'Esa carta ya tiene dueño en otro móvil. Entra con el enlace de tu orden de movilización.');
    g.reclamada = ctx.ahora;
    g.entrada = { via: 'general', ts: ctx.ahora };
    apuntarDispositivo(g, p.disp, ctx.ahora, 'general');
    anotar(doc, g.nombre, 'reclamar', 'enlace general');
    return { token: g.token };
  });

  // ------------------------------------------------------------ la guerra

  // ---------------------------------------------------------------- combate entre raros extremos
  var PULLAS_RAROS = [
    'Alerta en las trincheras: en {a} contra {b} nadie sabe qué hacer. Ya van {n} votos de «raros extremos».',
    'Última hora: {a} y {b}, declarados combate entre raros extremos por {n} votantes. Elegir es misión imposible.',
    'Se busca a alguien normal en {a} contra {b}. Se ruega llamar a Radio Macuto: {n} votantes no lo encuentran.',
    'Parte meteorológico: rareza extrema sobre la batalla {a} contra {b}. {n} votantes ya han pedido refuerzos.',
    '¿{a} o {b}? {n} votantes se han rendido: combate entre raros extremos confirmado.'
  ];
  definir('raros', { escribe: true, quien: 'token' }, function (ctx, p) {
    var doc = ctx.doc, yo = ctx.yo, t = ctx.ahora;
    exigir(doc.extras.raros, 'extra', 'En esta guerra no hay combates entre raros extremos.');
    exigir(doc.fase === 'abierta', 'fase', 'La guerra ya no admite marcas.');
    exigir(yo.vota && yo.estado === 'activo', 'voto', 'No votas en esta guerra.');
    var b = doc.batallas.filter(function (x) { return x.id === Number(p.batalla); })[0];
    exigir(b, 'noexiste', 'Esa batalla no existe.');
    exigir(puedeVotar(yo, b), 'propia', 'En tus propios combates no se marca.');
    exigir(b.of <= abiertas(doc, t), 'cerrada', 'Esa ofensiva aún no se ha abierto.');
    var todas = doc.raros || (doc.raros = {}), m = todas[b.id] || (todas[b.id] = {});
    if (p.si === false) delete m[yo.id]; else m[yo.id] = t;
    var n = Object.keys(m).length, umbral = votantes(doc).length >= 8 ? 3 : 2;
    // Radio Macuto da la alerta una vez por batalla, sin nombres de quién marcó.
    var avisadas = doc.rarosRadio || (doc.rarosRadio = {});
    if (doc.extras.radio && n >= umbral && !avisadas[b.id]) {
      avisadas[b.id] = t;
      var G = porId(doc.gente), frase = PULLAS_RAROS[Math.floor(env.azar() * PULLAS_RAROS.length)];
      doc.pullas.push({ id: 'r' + doc.sig++, de: null, auto: 'raros', texto: frase.replace('{a}', G[b.a].nombre).replace('{b}', G[b.b].nombre).replace('{n}', n), ts: t, estado: 'emitida', tsEmision: t });
    }
    anotar(doc, yo.nombre, 'raros', 'batalla ' + b.id + (p.si === false ? ' (desmarca)' : ''));
    return { si: !!m[yo.id], n: votoDe(doc, b, yo.id) ? n : null };
  });
  // Aviso a la tropa cuando el alto mando enciende el extra con la guerra en marcha.
  function anunciarRaros(doc) {
    var enviados = 0, t = ahora();
    votantes(doc).forEach(function (g) {
      if (!g.correo || g.estado !== 'activo' || !g.token) return;
      try {
        env.correo({
          para: g.correo, nombre: nombreMando(doc), asunto: doc.nombre + ': nueva arma en el frente, ¡combate entre raros extremos!',
          html: marcoCorreo(doc, '<p style="margin:0 0 14px;font-size:19px;font-weight:bold">' + esc(g.nombre) + ', hay una nueva arma en el frente.</p>' +
            '<p style="margin:0 0 14px">Desde hoy, en cada batalla tienes el botón <strong>«¡Combate entre raros extremos!»</strong>. Púlsalo cuando los dos te parezcan tan raros que elegir sea casi imposible.</p>' +
            '<ul style="margin:0 0 16px;padding:0 0 0 20px"><li style="margin:0 0 6px">Igual tienes que votar a uno: la marca no sustituye al voto.</li>' +
            '<li style="margin:0 0 6px">Es anónima: nadie sabe quién marcó qué. Después de votar verás cuántos más piensan lo mismo.</li>' +
            (doc.extras.radio ? '<li style="margin:0 0 6px">Cuando varios coincidan, Radio Macuto dará la alerta.</li>' : '') +
            '<li style="margin:0 0 6px">Las batallas más marcadas saldrán en el desfile como «Las batallas imposibles».</li>' +
            '<li style="margin:0 0 6px">Sirve también para las batallas que ya has votado.</li></ul>' +
            botonCorreo(enlacePersonal(g), 'Ir a las trincheras') + pieFirma(doc, true),
            'Tu enlace es personal: no lo reenvíes.', { expediente: true, fondo: urlApp() + 'assets/correo-expediente.jpg', fecha: t, pestana: 'Circular', negociado: 'NEGOCIADO DE ARMAMENTO', titulo: 'Nueva arma: raros extremos', sello: 'Nueva arma', sello2: 'Con efecto inmediato' }),
          texto: g.nombre + ', nueva arma en el frente: en cada batalla tienes el botón «¡Combate entre raros extremos!» para cuando los dos te parezcan rarísimos. Igual hay que votar a uno; es anónimo. ' + enlacePersonal(g)
        });
        enviados++;
      } catch (e) { g.correoError = String(e && e.message || e).slice(0, 200); }
    });
    anotar(doc, 'mando', 'correo', 'Aviso del combate entre raros extremos: ' + enviados + ' correos');
    return enviados;
  }

  definir('votar', { escribe: true, quien: 'token' }, function (ctx, p) {
    var doc = ctx.doc, yo = ctx.yo, t = ctx.ahora;
    exigir(doc.fase === 'abierta', 'fase', 'La guerra ya no admite votos.');
    exigir(yo.vota && yo.estado === 'activo', 'voto', 'No votas en esta guerra.');
    var b = doc.batallas.filter(function (x) { return x.id === Number(p.batalla); })[0];
    exigir(b, 'noexiste', 'Esa batalla no existe.');
    exigir(puedeVotar(yo, b), 'propia', 'En tus propios combates no votas.');
    exigir(b.of <= abiertas(doc, t), 'cerrada', 'Esa ofensiva aún no se ha abierto.');
    exigir(!cerradaYa(doc, b), 'cerrada', 'Esa ronda ya se ha cerrado.');
    exigir(p.elegido === b.a || p.elegido === b.b, 'voto', 'Hay que elegir a uno de los dos.');
    var vs = doc.votos[b.id] || (doc.votos[b.id] = {});
    if (vs[yo.id]) {
      exigir(vs[yo.id][0] === p.elegido, 'repetido', 'Ya votaste esta batalla y no hay vuelta atrás.');
      ctx.sinGuardar = true;                       // reintento del mismo voto: no pasa nada
      return { ts: vs[yo.id][1], faltan: faltan(doc, yo) };
    }
    var proclama = doc.extras.proclamas ? txt(p.proclama, 200) : '';
    vs[yo.id] = proclama ? [p.elegido, t, proclama] : [p.elegido, t];
    var f = faltan(doc, yo);
    if (f === 0) yo.fin = t;
    if (doc.extras.parte && !doc.parte) { var pr = progreso(doc); if (pr.emitidos * 2 >= pr.total) doc.parte = t; }
    anotar(doc, yo.nombre, 'voto', 'batalla ' + b.id);
    return { ts: t, faltan: f, gracia: GRACIA };
  });

  definir('apostar', { escribe: true, quien: 'token' }, function (ctx, p) {
    var doc = ctx.doc, yo = ctx.yo;
    exigir(doc.extras.apuestas, 'apuesta', 'En esta guerra no hay apuestas.');
    exigir(doc.fase === 'abierta', 'fase', 'Las apuestas ya están cerradas.');
    exigir(yo.vota && yo.estado === 'activo', 'voto', 'No votas en esta guerra.');
    var b = batallasVivas(doc).filter(function (x) { return x.id === Number(p.batalla); })[0];
    exigir(b && esDelDia(doc, b), 'noexiste', 'Sólo se apuesta en la batalla del día.');
    exigir(b.of <= abiertas(doc, ctx.ahora), 'cerrada', 'Esa ofensiva aún no se ha abierto.');
    // La apuesta va en su propia carta, al final de las batallas del día (después de votarlas). Una vez votada
    // la batalla y hecha la apuesta, ya no se cambia: con el termómetro a la vista sería hacer trampa.
    var previa = ((doc.apuestas || {})[yo.id] || {})[b.id];
    exigir(!(previa && votoDe(doc, b, yo.id)), 'apostada', 'Ya apostaste en esa batalla.');
    exigir(p.elegido === b.a || p.elegido === b.b, 'apuesta', 'Hay que apostar por uno de los dos.');
    doc.apuestas = doc.apuestas || {};
    (doc.apuestas[yo.id] = doc.apuestas[yo.id] || {})[b.id] = p.elegido;
    anotar(doc, yo.nombre, 'apuesta', 'batalla ' + b.id);
    return { batalla: b.id, elegido: p.elegido };
  });

  definir('retirar', { escribe: true, quien: 'token' }, function (ctx, p) {
    var doc = ctx.doc, yo = ctx.yo, vs = doc.votos[Number(p.batalla)];
    exigir(doc.fase === 'abierta', 'fase', 'La guerra ya no admite cambios.');
    exigir(vs && vs[yo.id], 'noexiste', 'No hay voto que retirar.');
    exigir(ctx.ahora - vs[yo.id][1] <= GRACIA + MARGEN, 'tarde', 'Han pasado los 10 segundos de cortesía.');
    delete vs[yo.id];
    yo.fin = null;
    anotar(doc, yo.nombre, 'retirada', 'batalla ' + p.batalla);
    return { faltan: faltan(doc, yo) };
  });

  definir('porra', { escribe: true, quien: 'token' }, function (ctx, p) {
    var doc = ctx.doc, yo = ctx.yo;
    exigir(doc.extras.porra, 'extra', 'En esta guerra no hay porra.');
    exigir(yo.vota && yo.estado === 'activo' && faltan(doc, yo) === 0, 'porra', 'La porra se abre cuando termines tus votos.');
    if (doc.fase === 'terminada') {
      exigir(!doc.porras[yo.id], 'porra', 'La porra se cerró al acabar la guerra.');
      exigir(!(doc.espias || {})[yo.id], 'porra', 'Ya mandaste al espía: no puedes hacer la porra.');
    } else exigir(doc.fase === 'abierta', 'fase', 'La porra está cerrada.');
    var ids = contendientes(doc).map(function (c) { return c.id; }), orden = (p.orden || []).map(String);
    exigir(orden.length === ids.length && ids.every(function (id) { return orden.indexOf(id) >= 0; }), 'porra', 'La porra debe ordenar a todos los contendientes.');
    doc.porras[yo.id] = { orden: orden, ts: ctx.ahora };
    // Porra cruzada: en qué puesto quedará tu pareja.
    var suPareja = parejaDe(doc, yo.id);
    if (doc.extras.porraPareja && suPareja && ids.indexOf(suPareja) >= 0 && p.pareja != null) {
      var pp = Number(p.pareja);
      exigir(pp >= 1 && pp <= ids.length && pp === Math.floor(pp), 'porra', 'El puesto de tu pareja tiene que ir del 1 al ' + ids.length + '.');
      doc.porras[yo.id].pareja = pp;
    }
    return {};
  });

  definir('pulla', { escribe: true, quien: 'token' }, function (ctx, p) {
    var doc = ctx.doc, yo = ctx.yo, texto = txt(p.texto, 140);
    exigir(doc.extras.radio, 'extra', 'En esta guerra no hay Radio Macuto.');
    exigir(doc.fase === 'abierta' || doc.fase === 'terminada', 'fase', 'Radio Macuto ya ha cerrado la emisión.');
    exigir(texto, 'texto', 'Escribe algo.');
    exigir(doc.pullas.filter(function (x) { return x.de === yo.id && x.estado === 'pendiente'; }).length < 5, 'lleno', 'Tienes demasiadas pullas en censura.');
    var directa = !!yo.mando;
    doc.pullas.push({ id: 'r' + doc.sig++, de: yo.id, texto: texto, ts: ctx.ahora, estado: directa ? 'emitida' : 'pendiente', tsEmision: directa ? ctx.ahora : null });
    var m = mandoDe(doc);
    if (!directa && m && m.correo) {
      try {
        env.correo({
          para: m.correo, nombre: 'Radio Macuto', asunto: doc.nombre + ': pulla de ' + yo.nombre + ' en censura',
          html: marcoCorreo(doc, '<p style="margin:0 0 14px">' + esc(yo.nombre) + ' quiere emitir esto por Radio Macuto:</p>' +
            '<p style="margin:0 0 14px;font-size:19px;font-style:italic">«' + esc(texto) + '»</p>' +
            '<p style="margin:24px 0 8px;text-align:center"><a href="' + esc(enlacePersonal(m) + '&ir=cuartel') + '" style="display:inline-block;padding:14px 28px;border-radius:12px;background:#ff6ad5;color:#0d0b1a;font-size:17px;font-weight:bold;text-decoration:none;text-transform:uppercase">Ir a la censura</a></p>' +
            '<p style="margin:0;font-size:13px;color:#b3aecf">Hasta que no pulses «Emitir», no sale en antena.</p>',
            'Sólo tú recibes este aviso y sólo tú ves quién escribe cada pulla.', { fondo: urlApp() + 'assets/correo-mapa.jpg', mosaico: true, titulo: 'Radio Macuto', ic: 'radio' }),
          texto: yo.nombre + ' quiere emitir por Radio Macuto: «' + texto + '». Censura: ' + enlacePersonal(m) + '&ir=cuartel'
        });
      } catch (e) { /* el aviso es opcional */ }
    }
    return { emitida: directa };
  });

  definir('moderar', { escribe: true, quien: 'mando' }, function (ctx, p) {
    var pl = ctx.doc.pullas.filter(function (x) { return x.id === p.id; })[0];
    exigir(pl, 'noexiste', 'Esa pulla no existe.');
    pl.estado = p.emitir ? 'emitida' : 'censurada';
    pl.tsEmision = p.emitir ? ctx.ahora : null;
    var doc = ctx.doc, avisados = 0;
    if (p.emitir && p.avisar && !pl.avisada) {
      pl.avisada = ctx.ahora;
      votantes(doc).forEach(function (g) {
        if (!g.correo || g.mando) return;
        try {
          env.correo({
            para: g.correo, nombre: 'Radio Macuto', asunto: doc.nombre + ': Radio Macuto está en antena',
            html: marcoCorreo(doc, '<p style="margin:0 0 14px">' + esc(g.nombre) + ', alguien ha dicho esto por Radio Macuto:</p>' +
              '<p style="margin:0 0 14px;font-size:19px;font-style:italic">«' + esc(pl.texto) + '»</p>' +
              '<p style="margin:24px 0 8px;text-align:center"><a href="' + esc(enlacePersonal(g) + '&ir=radio') + '" style="display:inline-block;padding:14px 28px;border-radius:12px;background:#ff6ad5;color:#0d0b1a;font-size:17px;font-weight:bold;text-decoration:none;text-transform:uppercase">Responder con otra pulla</a></p>' +
              '<p style="margin:0;font-size:13px;color:#b3aecf">Las pullas salen en antena sin firma. Este enlace es sólo tuyo: no lo reenvíes.</p>',
              'Radio Macuto: pullas anónimas desde las trincheras.', { fondo: urlApp() + 'assets/correo-mapa.jpg', mosaico: true, titulo: 'Radio Macuto', ic: 'radio' }),
            texto: 'Alguien ha dicho por Radio Macuto: «' + pl.texto + '». Responde: ' + enlacePersonal(g) + '&ir=radio'
          });
          avisados++;
        } catch (e) { /* un correo fallido no para la emisión */ }
      });
      anotar(doc, 'mando', 'correo', 'Aviso de Radio Macuto: ' + avisados + ' correos');
    }
    return { avisados: avisados };
  });

  definir('tocarDiana', { escribe: true, quien: 'mando' }, function (ctx) {
    exigir(ctx.doc.fase === 'abierta', 'fase', 'La guerra no está abierta.');
    return { enviados: tocarDiana(ctx.doc, ctx.ahora) };
  });

  function tocarDiana(doc, t, solo) {
    var pr = progreso(doc, abiertas(doc, t)), gente = porId(doc.gente), quien = soloDe(solo), porR = {};
    var frases = doc.diana.frases && doc.diana.frases.length ? doc.diana.frases : null;
    pr.rezagados.forEach(function (r) { porR[r.id] = r; });
    var lista = pr.rezagados.map(function (r) { return gente[r.id]; }).filter(function (g) { return g.correo && quien(g); });
    var enviados = porTurnos(doc, 'diana', 0, lista, function (g) {
      var r = porR[g.id];
      var frase = frases ? frases[Math.floor(env.azar() * frases.length)].replace(/\{nombre\}/g, g.nombre).replace(/\{faltan\}/g, r.faltan)
        : g.nombre + ', el enemigo sigue esperando: ' + (r.faltan === 1 ? 'te queda 1 batalla.' : 'te quedan ' + r.faltan + ' batallas.');
      var otros = pr.rezagados.filter(function (x) { return x.id !== r.id; }).map(function (x) { return gente[x.id].nombre + ' (' + x.faltan + ')'; });
      var cuerpo = '<p style="margin:0 0 14px;font-size:19px;font-weight:bold">' + esc(frase) + '</p>' +
        '<p style="margin:0 0 14px;color:#cdc8e6">Llevas ' + (r.de - r.faltan) + ' de ' + r.de + '. ' +
        (otros.length ? 'No eres el único: también ' + (otros.length === 1 ? 'falta ' : 'faltan ') + esc(enumerar(otros)) + '. ' : 'Eres el único que falta. ') +
        'La guerra no termina hasta que ' + (otros.length ? 'votéis todos.' : 'votes.') + '</p>' +
        botonCorreo(enlacePersonal(g), 'Volver a la guerra') +
        '<p style="margin:18px 0 0"><strong>' + esc(nombreMando(doc)) + '</strong><br><span style="font-size:13px;color:#b3aecf">Alto mando de la guerra</span></p>';
        env.correo({
          para: g.correo, nombre: nombreMando(doc),
          asunto: doc.nombre + ': toque de diana, te ' + (r.faltan === 1 ? 'queda 1 batalla' : 'quedan ' + r.faltan + ' batallas'),
          html: marcoCorreo(doc, cuerpo, doc.diana.activa ? 'Te tocarán diana cada ' + plural(doc.diana.cadaDias, 'día', 'días') + ' mientras te queden batallas.' : 'Toque de diana del alto mando.', { fondo: urlApp() + 'assets/correo-mapa.jpg', mosaico: true, titulo: 'Toque de diana', ic: 'diana' }),
          texto: frase + '\n\nVuelve a la guerra con tu enlace personal: ' + enlacePersonal(g)
        });
    });
    // Para el cuartel: cuándo sonó la última diana, a cuántos les llegó y si alguno falló. Lo que sale después de un aplazamiento se suma al mismo toque.
    if (solo && doc.diana.ultimoInforme) { doc.diana.ultimoInforme.enviados += enviados; anotar(doc, '', 'diana', enviados + ' toques aplazados'); return enviados; }
    doc.diana.ultimo = t;
    doc.diana.ultimoInforme = { ts: t, rezagados: pr.rezagados.length, enviados: enviados, sinCorreo: pr.rezagados.filter(function (r) { return !gente[r.id].correo; }).length };
    anotar(doc, '', 'diana', enviados + ' toques');
    return enviados;
  }

  // Despacho de guerra: comunicado del alto mando por correo a los combatientes que elija, con estilo de expediente.
  // Comodines: {nombre}, {soldado} (soldado/soldada) y {el} (él/ella). Con «prueba» sólo le llega al alto mando, personalizado como el primero.
  var SELLOS_DESPACHO = ['Recordatorio', 'Aviso', 'Advertencia', 'Felicitación', 'Orden directa'];
  function despachables(doc) { return doc.gente.filter(function (g) { return !g.mando && g.estado !== 'expulsado' && (g.vota || g.combate); }); }
  function componerDespacho(doc, g, d, para) {
    var ella = sexoDe(g) === 'm';
    var sus = function (t) { return t.replace(/\{nombre\}/gi, g.nombre).replace(/\{soldado\}/gi, ella ? 'soldada' : 'soldado').replace(/\{el\}/gi, ella ? 'ella' : 'él'); };
    var asunto = sus(d.asunto), texto = sus(d.texto);
    var cuerpo = '<p style="margin:0 0 6px;font-size:12px;letter-spacing:2px;text-transform:uppercase;color:#6b5d43">Asunto: ' + esc(asunto) + '</p>' +
      '<p style="margin:0 0 14px;font-size:19px;font-weight:bold">Combatiente ' + esc(g.nombre) + ':</p>' + parrafos(texto) +
      (d.boton && g.token ? botonCorreo(enlacePersonal(g), 'Volver a la guerra') : '') + pieFirma(doc, true);
    return {
      para: para, nombre: nombreMando(doc), asunto: (d.prueba ? '[Prueba] ' : '') + 'Despacho de guerra: ' + asunto,
      html: marcoCorreo(doc, cuerpo, 'Despacho personal y reservado. Destrúyase después de leído (o no: es un correo).',
        { expediente: true, fondo: urlApp() + 'assets/correo-expediente.jpg', fecha: ahora(), pestana: 'Despacho', negociado: 'GABINETE DEL ALTO MANDO', titulo: 'Despacho de guerra', sello: 'Sólo para sus ojos', sello2: d.sello || '' }),
      texto: 'DESPACHO DE GUERRA · SÓLO PARA SUS OJOS\n\nAsunto: ' + asunto + '\n\nCombatiente ' + g.nombre + ':\n\n' + texto +
        (d.boton && g.token ? '\n\nVuelve a la guerra con tu enlace personal (no lo reenvíes): ' + enlacePersonal(g) : '') + '\n\n' + nombreMando(doc) + '\nPor orden del alto mando'
    };
  }
  definir('despacho', { escribe: true, quien: 'mando' }, function (ctx, p) {
    var doc = ctx.doc, t = ctx.ahora;
    exigir(['borrador', 'llamamiento'].indexOf(doc.fase) < 0, 'fase', 'La guerra aún no se ha declarado.');
    var d = { asunto: txt(p.asunto, 120), texto: parrafo(p.texto, 3000), sello: SELLOS_DESPACHO.indexOf(p.sello) >= 0 ? p.sello : '', boton: p.boton !== false, prueba: !!p.prueba };
    exigir(d.asunto, 'asunto', 'Falta el asunto del despacho.');
    exigir(d.texto, 'texto', 'Falta el comunicado.');
    var ids = Array.isArray(p.ids) ? p.ids : [], todos = porId(despachables(doc));
    var lista = ids.map(function (id) { return todos[id]; }).filter(function (g, i, l) { return g && l.indexOf(g) === i; });
    exigir(lista.length, 'nadie', 'Marca al menos a un combatiente.');
    if (d.prueba) {
      var m = mandoDe(doc);
      exigir(m && m.correo, 'correo', 'No tienes correo en esta guerra: añádelo en tu ficha para recibir la prueba.');
      env.correo(componerDespacho(doc, lista[0], d, m.correo));
      ctx.sinGuardar = true;
      return { prueba: true, como: lista[0].nombre };
    }
    var enviados = 0, sinCorreo = [], fallos = [];
    lista.forEach(function (g) {
      if (!g.correo) { sinCorreo.push(g.nombre); return; }
      try { env.correo(componerDespacho(doc, g, d, g.correo)); enviados++; }
      catch (e) { fallos.push(g.nombre); g.correoError = String(e && e.message || e).slice(0, 200); }
    });
    // Registro para el cuartel (sólo lo ve el alto mando): los 30 últimos.
    var reg = doc.despachos || (doc.despachos = []);
    reg.unshift({ ts: t, asunto: d.asunto, sello: d.sello, para: lista.map(function (g) { return g.id; }), enviados: enviados, sinCorreo: sinCorreo, fallos: fallos });
    if (reg.length > 30) reg.length = 30;
    anotar(doc, 'mando', 'despacho', d.asunto + ': ' + enviados + ' correos');
    return { enviados: enviados, sinCorreo: sinCorreo, fallos: fallos };
  });

  definir('cerrarRonda', { escribe: true, quien: 'mando' }, function (ctx) {
    var doc = ctx.doc;
    exigir(doc.fase === 'abierta' && esTorneo(doc) && doc.cuadro, 'fase', 'No hay ninguna ronda abierta.');
    var r = doc.cuadro.actual;
    cerrarRonda(doc, ctx.ahora);
    return { cerrada: r, fase: doc.fase };
  });

  definir('armisticio', { escribe: true, quien: 'mando' }, function (ctx, p) {
    var doc = ctx.doc, t = ctx.ahora, dec = p.decisiones || {};
    exigir(doc.fase === 'abierta', 'fase', 'La guerra no está abierta.');
    exigir(!esTorneo(doc), 'torneo', 'En un torneo no hay armisticio: cierra la ronda desde el cuartel.');
    var rez = progreso(doc).rezagados, gente = porId(doc.gente);
    rez.forEach(function (r) {
      exigir(dec[r.id] && (dec[r.id].accion === 'expulsar' || dec[r.id].accion === 'indultar'), 'decision', 'Falta decidir qué hacer con ' + gente[r.id].nombre + '.');
    });
    var expulsados = rez.filter(function (r) { return dec[r.id].accion === 'expulsar'; });
    var quedan = contendientes(doc).filter(function (c) { return !expulsados.some(function (r) { return r.id === c.id; }); });
    exigir(quedan.length >= 2, 'gente', 'No pueden quedar menos de 2 contendientes.');
    expulsados.forEach(function (r) {
      var g = gente[r.id];
      g.estado = 'expulsado'; g.faltaban = r.faltan; g.sentencia = txt(dec[r.id].sentencia, 300);
      Object.keys(doc.votos).forEach(function (b) { delete doc.votos[b][g.id]; });
      delete doc.porras[g.id];
    });
    // Se limpian los votos de las batallas que desaparecen con los expulsados.
    var vivas = porId(batallasVivas(doc));
    Object.keys(doc.votos).forEach(function (b) { if (!vivas[b]) delete doc.votos[b]; });
    rez.filter(function (r) { return dec[r.id].accion === 'indultar'; }).forEach(function (r) {
      var g = gente[r.id];
      g.estado = 'indultado'; g.faltaban = faltan(doc, g);
    });
    anotar(doc, 'mando', 'armisticio', expulsados.length + ' expulsados, ' + (rez.length - expulsados.length) + ' indultados');
    terminar(doc, t);
    guardar(doc);
    avisarFin(doc, t);
    return { contendientes: quedan.length, batallas: batallasVivas(doc).length };
  });

  definir('espiar', { escribe: true, quien: 'token' }, function (ctx, p) {
    var doc = ctx.doc, yo = ctx.yo;
    exigir(doc.extras.espia, 'extra', 'En esta guerra no hay espías.');
    exigir(doc.fase === 'terminada', 'fase', 'El espía sólo sale entre el alto el fuego y el desfile.');
    exigir(yo.vota && yo.estado !== 'expulsado', 'voto', 'No tienes espía en esta guerra.');
    exigir(!doc.espias[yo.id], 'gastado', 'Ya gastaste a tu espía.');
    var b = doc.resultado.batallas.filter(function (x) { return x.id === Number(p.batalla); })[0];
    exigir(b, 'noexiste', 'Esa batalla no existe.');
    doc.espias[yo.id] = b.id;
    doc.resultado.curiosidades = curiosidades(doc, { batallas: doc.resultado.batallas });
    return { batalla: b.id, gana: b.va > b.vb ? b.a : b.vb > b.va ? b.b : 'empate' };
  });

  definir('estrella', { escribe: true, quien: 'mando' }, function (ctx, p) {
    var doc = ctx.doc, ref = Number(p.batalla) + ':' + String(p.de);
    exigir(doc.fase === 'terminada', 'fase', 'Las proclamas se eligen antes del desfile.');
    exigir(proclamaDe(doc, ref), 'noexiste', 'Esa proclama no existe.');
    doc.estrellas = doc.estrellas.filter(function (r) { return r !== ref; });
    if (p.si) doc.estrellas.push(ref);
    return { estrellas: doc.estrellas.length };
  });

  // ------------------------------------------------------------ desfile, publicación y duelo final

  definir('desfile', { escribe: true, quien: 'mando' }, function (ctx, p) {
    var doc = ctx.doc, t = ctx.ahora, df = doc.desfile;
    if (p.orden === 'empezar') {
      exigir(doc.fase === 'terminada', 'fase', 'El desfile empieza cuando acaba la guerra.');
      exigir(doc.extras.desfile, 'extra', 'Esta guerra no tiene desfile: publica los resultados.');
      doc.fase = 'desfile';
      doc.desfile = df = { paso: 0, pasos: pasosDesfile(doc), iniciado: t };
      if (df.pasos[0].t === 'duelo') abrirDuelo(doc, t, DUELO_SEG);
      anotar(doc, 'mando', 'desfile', 'empieza');
      return { paso: 0 };
    }
    exigir(doc.fase === 'desfile', 'fase', 'El desfile no está en marcha.');
    var actual = df.pasos[df.paso];
    if (p.orden === 'siguiente') {
      if (actual.t === 'duelo' && !doc.duelo.cerrado) cerrarDuelo(doc, t);
      exigir(df.paso < df.pasos.length - 1, 'fin', 'El desfile ha terminado.');
      df.paso++;
      if (df.pasos[df.paso].t === 'duelo' && !doc.duelo) abrirDuelo(doc, t, DUELO_SEG);
    } else if (p.orden === 'anterior') {
      if (df.paso > 0) df.paso--;
    } else if (p.orden === 'terminar') {
      exigir(df.pasos[df.paso].t === 'campeon', 'fase', 'El desfile termina con el campeón.');
      publicar(doc, t);
    } else exigir(false, 'orden', 'Orden desconocida.');
    return { paso: df.paso };
  });

  function publicar(doc, t) {
    doc.fase = 'publicada';
    doc.publicada = t;
    if (doc.desfile) doc.desfile.terminado = t;
    if (doc.resultado.empate && !doc.duelo) abrirDuelo(doc, t, 0);   // sin desfile, el duelo se vota después
    doc.cronica = cronicaDe(doc);
    anotar(doc, 'mando', 'publicar', '');
  }

  definir('publicar', { escribe: true, quien: 'mando' }, function (ctx) {
    exigir(ctx.doc.fase === 'terminada', 'fase', 'Sólo se publica una guerra terminada.');
    exigir(!ctx.doc.extras.desfile, 'extra', 'Esta guerra tiene desfile: los resultados se revelan allí.');
    publicar(ctx.doc, ctx.ahora);
    return {};
  });

  definir('votarDuelo', { escribe: true, quien: 'token' }, function (ctx, p) {
    var doc = ctx.doc, yo = ctx.yo, d = doc.duelo;
    exigir(d && !d.cerrado, 'fase', 'El duelo final está cerrado.');
    exigir(electoresDuelo(doc).some(function (v) { return v.id === yo.id; }), 'voto', 'En este duelo no votas.');
    exigir(d.entre.indexOf(p.elegido) >= 0, 'voto', 'Hay que elegir a uno de los duelistas.');
    exigir(!d.votos[yo.id] || d.votos[yo.id] === p.elegido, 'repetido', 'Ya votaste en el duelo.');
    d.votos[yo.id] = p.elegido;
    if (!d.cierra) madurar(doc, ctx.ahora);        // duelo sin reloj: se cierra cuando votan todos
    return {};
  });

  definir('cerrarDuelo', { escribe: true, quien: 'mando' }, function (ctx) {
    exigir(ctx.doc.duelo && !ctx.doc.duelo.cerrado, 'fase', 'No hay duelo abierto.');
    cerrarDuelo(ctx.doc, ctx.ahora);
    return {};
  });

  definir('contraofensiva', { escribe: true, quien: 'mando' }, function (ctx) {
    var vieja = ctx.doc, doc = guerraNueva(ctx.ahora);
    ['nombre', 'pregunta', 'otras', 'premio', 'botin', 'firma', 'campo', 'ritmo', 'formato', 'modo', 'puntuacion', 'desfileInfo', 'dueloPorPuntos'].forEach(function (k) { doc[k] = vieja[k]; });
    doc.extras = JSON.parse(JSON.stringify(vieja.extras));
    doc.diana = { activa: vieja.diana.activa, cadaDias: vieja.diana.cadaDias, frases: vieja.diana.frases.slice(), ultimo: null };
    doc.correo = JSON.parse(JSON.stringify(vieja.correo));
    doc.gente = vieja.gente.concat([]).map(function (g) {
      return { id: 'c' + doc.sig++, nombre: g.nombre, correo: g.correo || '', frase: g.frase || '', foto: g.foto || null, token: null,
        alistado: null, reclamada: null, estado: 'activo', fin: null, combate: !!g.combate, vota: !!g.vota, mando: !!g.mando };
    });
    guardar(doc);
    ctx.sinGuardar = true;
    return { id: doc.id };
  });

  definir('subirFoto', { escribe: true, quien: 'mando' }, function (ctx, p) {
    var datos = String(p.datos || '');
    exigir(/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(datos), 'foto', 'La foto no tiene un formato válido.');
    exigir(datos.length <= 120000, 'foto', 'La foto pesa demasiado.');
    var id = 'f' + env.id(14);
    env.escribirFoto(id, datos);
    ctx.sinGuardar = true;
    return { id: id };
  });

  // ------------------------------------------------------------ reloj (cada hora)

  function reloj() {
    var t = ahora(), hora = env.hora(), quedan = false;
    indice().filter(function (g) { return g.fase === 'abierta' || g.fase === 'terminada' || g.fase === 'desfile' || g.fase === 'publicada'; }).forEach(function (g) {
      env.candado(function () {
        var doc = env.leer('guerra:' + g.id, true);
        if (!doc) return;
        var cambio = madurar(doc, t);
        if (reanudar(doc, t)) cambio = true;
        var d = doc.diana;
        if (doc.fase === 'abierta' && d.activa && hora >= 10 && hora < 22 && t >= (d.ultimo || doc.declarada) + d.cadaDias * DIA) {
          tocarDiana(doc, t);
          cambio = true;
        }
        if (doc.fase === 'abierta' && doc.ritmo === 'diaria') {
          var ab = abiertas(doc, t);
          if (ab > (doc.avisadas || 1)) { doc.avisadas = ab; avisarOfensiva(doc, ab, t); cambio = true; }
        }
        if (doc.fase === 'terminada' && !doc.finAvisado && t - doc.terminada < 2 * DIA) { avisarFin(doc, t); cambio = true; }
        if (cambio) guardar(doc);
        if (doc.pendientes && doc.pendientes.length) quedan = true;
      });
    });
    // Si quedan correos aplazados, el reloj vuelve en unos minutos en vez de esperar a la hora siguiente.
    // Si no queda nada, se borra la vuelta extra que hubiera (los activadores de un solo uso no se borran solos).
    if (env.reprogramar) env.reprogramar(quedan ? (env.cupo && env.cupo() <= 0 ? 60 : 2) : 0);
    if (hora === 3) copiaDeSeguridad(t);
  }

  // Copia de seguridad: de madrugada, si algo ha cambiado desde la última, todas las guerras van en un archivo
  // adjunto a un correo para el alto mando. No incluye las fotos (pesan demasiado), que siguen en la hoja.
  function huellaTexto(texto) { var h = 5381; for (var i = 0; i < texto.length; i++) h = (h * 33 + texto.charCodeAt(i)) | 0; return (h >>> 0).toString(36) + ':' + texto.length; }
  function copiaDeSeguridad(t) {
    try {
      var ids = indice().map(function (g) { return g.id; }), docs = {};
      ids.forEach(function (id) { var d = env.leer('guerra:' + id, true); if (d) docs[id] = d; });
      var lista = Object.keys(docs).map(function (id) { return docs[id]; }).sort(function (a, b) { return (b.actualizada || 0) - (a.actualizada || 0); });
      var para = null;
      lista.some(function (d) { var m = mandoDe(d); if (m && m.correo) { para = m.correo; return true; } return false; });
      if (!para || !lista.length) return;
      var texto = JSON.stringify({ copia: 'Guerra de la Normalidad', version: VERSION, ts: t, indice: env.leer('indice', true), guerras: docs });
      var previa = env.leer('copia', true) || {}, huella = huellaTexto(texto.replace(/"ts":\d+,/, ''));
      if (previa.huella === huella && t - previa.ts < 7 * DIA) return;
      if (env.cupo && env.cupo() < 5) return;          // el cupo de hoy es para la tropa
      var fecha = new Date(t).toISOString().slice(0, 10);
      env.correo({
        para: para, nombre: 'Archivo del cuartel general', asunto: 'Copia de seguridad de la Guerra de la Normalidad · ' + fecha,
        html: '<p>Copia de seguridad automática de ' + plural(lista.length, 'guerra', 'guerras') + ' (' + lista.map(function (d) { return esc(d.nombre) + ' · ' + esc(d.fase); }).join(', ') + ').</p>' +
          '<p>Guarda este correo: si algún día se pierde o se estropea la hoja de cálculo, el archivo adjunto permite reconstruir las guerras (sin las fotos). No hace falta abrirlo.</p>' +
          '<p style="color:#777;font-size:12px">Sólo llega cuando algo ha cambiado desde la copia anterior, y como mucho una vez al día.</p>',
        texto: 'Copia de seguridad automática de la Guerra de la Normalidad (' + fecha + '). Guarda este correo: el adjunto permite reconstruir las guerras si se pierde la hoja.',
        adjuntos: [{ nombre: 'guerra-copia-' + fecha + '.json', tipo: 'application/json', texto: texto }]
      });
      env.escribir('copia', { ts: t, huella: huella, bytes: texto.length, guerras: lista.length }, 'Última copia de seguridad');
      anotar(null, '', 'copia', 'Copia de seguridad enviada: ' + lista.length + ' guerras, ' + Math.round(texto.length / 1024) + ' KB');
    } catch (e) { anotar(null, '', 'copia', 'La copia de seguridad falló: ' + String(e && e.message || e).slice(0, 200)); }
  }

  return { atender: atender, reloj: reloj, acciones: Object.keys(ACC) };
}

// ---------------------------------------------------------------- adaptador de Google Apps Script

function gas(cfg) {
  /* global SpreadsheetApp, CacheService, PropertiesService, LockService, MailApp, Utilities, ContentService, ScriptApp */
  var libro = SpreadsheetApp.getActiveSpreadsheet();
  var cache = CacheService.getScriptCache();
  var props = PropertiesService.getScriptProperties();
  var TROZO = 45000, TROZO_CACHE = 30000, hojas = {}, arranque = Date.now();

  function hoja(nombre, cabecera) {
    if (hojas[nombre]) return hojas[nombre];
    var h = libro.getSheetByName(nombre);
    if (!h) { h = libro.insertSheet(nombre); h.appendRow(cabecera); h.setFrozenRows(1); }
    return (hojas[nombre] = h);
  }
  function documentos() { return hoja('documentos', ['clave', 'resumen', 'actualizado', 'datos']); }
  function fotos() { return hoja('fotos', ['id', 'subida', 'datos']); }
  function fila(h, clave) {
    var ck = 'fila:' + h.getName() + ':' + clave, f = Number(cache.get(ck));
    if (f && f <= h.getLastRow() && h.getRange(f, 1).getValue() === clave) return f;
    var celda = h.getRange(1, 1, Math.max(h.getLastRow(), 1), 1).createTextFinder(clave).matchEntireCell(true).matchCase(true).findNext();
    if (!celda) return 0;
    cache.put(ck, String(celda.getRow()), 21600);
    return celda.getRow();
  }
  function leerFila(h, clave, desde) {
    var f = fila(h, clave);
    if (!f) return null;
    var ancho = h.getLastColumn() - desde + 1;
    if (ancho < 1) return null;
    return h.getRange(f, desde, 1, ancho).getValues()[0].map(function (v) { v = String(v); return v ? v.slice(1) : ''; }).join('');
  }
  function escribirFila(h, clave, previos, texto) {
    var trozos = [];
    // Cada trozo lleva una virgulilla delante: así Sheets nunca lo toma por número, fecha o fórmula.
    for (var i = 0; i < texto.length; i += TROZO) trozos.push('~' + texto.slice(i, i + TROZO));
    var f = fila(h, clave), valores = [clave].concat(previos).concat(trozos);
    if (valores.length > h.getMaxColumns()) h.insertColumnsAfter(h.getMaxColumns(), valores.length - h.getMaxColumns());
    if (!f) { h.appendRow(valores); return; }
    var ancho = Math.max(h.getLastColumn(), valores.length);
    while (valores.length < ancho) valores.push('');
    h.getRange(f, 1, 1, ancho).setValues([valores]);
  }
  function cachePoner(clave, texto) {
    try {
      var mapa = {}, n = 0;
      for (var i = 0; i < texto.length; i += TROZO_CACHE) mapa['d:' + clave + ':' + n++] = texto.slice(i, i + TROZO_CACHE);
      mapa['d:' + clave] = String(n);
      cache.putAll(mapa, 900);
    } catch (e) { cache.remove('d:' + clave); }
  }
  function cacheLeer(clave) {
    var n = Number(cache.get('d:' + clave));
    if (!n) return null;
    var claves = [];
    for (var i = 0; i < n; i++) claves.push('d:' + clave + ':' + i);
    var mapa = cache.getAll(claves), texto = '';
    for (var j = 0; j < n; j++) { if (mapa[claves[j]] == null) return null; texto += mapa[claves[j]]; }
    return texto;
  }

  var env = {
    ahora: function () { return Date.now(); },
    azar: Math.random,
    hora: function () { return Number(Utilities.formatDate(new Date(), 'Europe/Madrid', 'H')); },
    inicioDia: function (ts) {
      var p = Utilities.formatDate(new Date(ts), 'Europe/Madrid', 'H:m:s').split(':').map(Number);
      return ts - (ts % 1000) - (p[0] * 3600 + p[1] * 60 + p[2]) * 1000;
    },
    id: function (n) { var s = ''; while (s.length < n) s += Utilities.getUuid().replace(/-/g, ''); return s.slice(0, n); },
    leer: function (clave, fresco) {
      var texto = fresco ? null : cacheLeer(clave);
      if (texto == null) {
        texto = leerFila(documentos(), clave, 4);
        if (texto && !fresco) cachePoner(clave, texto);
      }
      return texto ? JSON.parse(texto) : null;
    },
    escribir: function (clave, obj, resumen) {
      var texto = JSON.stringify(obj);
      cache.remove('d:' + clave);
      escribirFila(documentos(), clave, [resumen || '', new Date()], texto);
      cachePoner(clave, texto);
    },
    borrar: function (clave) {
      var h = documentos(), f = fila(h, clave);
      cache.remove('d:' + clave);
      if (f) h.deleteRow(f);
      cache.remove('fila:' + h.getName() + ':' + clave);
    },
    leerFoto: function (id) {
      var texto = cache.get('f:' + id);
      if (texto) return texto;
      texto = leerFila(fotos(), id, 3);
      if (texto && texto.length < 90000) cache.put('f:' + id, texto, 21600);
      return texto;
    },
    escribirFoto: function (id, datos) { escribirFila(fotos(), id, [new Date()], datos); },
    registrar: function (f) { hoja('registro', ['cuándo', 'guerra', 'quién', 'qué', 'detalle']).appendRow(f); },
    candado: function (fn) {
      var c = LockService.getScriptLock();
      c.waitLock(25000);
      try { return fn(); } finally { c.releaseLock(); }
    },
    correo: function (m) {
      var o = { to: m.para, subject: m.asunto, htmlBody: m.html, body: m.texto, name: m.nombre };
      if (m.adjuntos && m.adjuntos.length) o.attachments = m.adjuntos.map(function (a) { return Utilities.newBlob(a.texto, a.tipo, a.nombre); });
      // Imágenes dentro del correo (cid:…), como la tropa de la orden de movilización.
      if (m.imagenes && m.imagenes.length) {
        o.inlineImages = {};
        m.imagenes.forEach(function (im) {
          var b64 = String(im.datos).split(',')[1] || '', tipo = (/^data:([^;]+);/.exec(im.datos) || [])[1] || 'image/jpeg';
          o.inlineImages[im.cid] = Utilities.newBlob(Utilities.base64Decode(b64), tipo, im.cid + '.jpg');
        });
      }
      MailApp.sendEmail(o);
    },
    ajuste: function (k) { return props.getProperty(k); },
    // Tiempo que le queda a esta ejecución: Google corta a los 6 minutos; dejamos margen.
    quedaMs: function () { return arranque + 330000 - Date.now(); },
    cupo: function () { try { return MailApp.getRemainingDailyQuota(); } catch (e) { return 100; } },
    // Una vuelta extra del reloj dentro de unos minutos (una sola a la vez; la anterior se borra).
    reprogramar: function (minutos) {
      try {
        var previo = props.getProperty('reloj:extra');
        if (!previo && !minutos) return;
        ScriptApp.getProjectTriggers().forEach(function (tr) { if (tr.getUniqueId() === previo) ScriptApp.deleteTrigger(tr); });
        props.deleteProperty('reloj:extra');
        if (minutos) props.setProperty('reloj:extra', ScriptApp.newTrigger('tictac').timeBased().after(minutos * 60000).create().getUniqueId());
      } catch (e) { /* sin vuelta extra: se hará en la hora siguiente */ }
    }
  };
  var motor = crearMotor(env);

  function salida(obj) { return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON); }
  function web(e) {
    try {
      var p = e && e.postData && e.postData.contents ? JSON.parse(e.postData.contents) : { accion: 'ping' };
      return salida({ ok: true, datos: motor.atender(p) });
    } catch (err) {
      if (!err.fallo) { try { env.registrar([new Date().toISOString(), '', '', 'ERROR', String(err && err.stack || err).slice(0, 900)]); } catch (e2) { /* nada */ } }
      return salida({ ok: false, codigo: err.codigo || 'interno', error: err.fallo ? err.message : 'El cuartel general ha tenido un problema. Vuelve a intentarlo.' });
    }
  }
  // Se ejecuta una vez desde el editor: prepara la hoja, la clave del alto mando y el reloj.
  function instalar() {
    documentos(); fotos(); hoja('registro', ['cuándo', 'guerra', 'quién', 'qué', 'detalle']);
    if (!props.getProperty('CLAVE_MANDO')) props.setProperty('CLAVE_MANDO', env.id(28));
    props.setProperty('URL_APP', cfg.urlApp);
    var hay = ScriptApp.getProjectTriggers().some(function (t) { return t.getHandlerFunction() === 'tictac'; });
    if (!hay) ScriptApp.newTrigger('tictac').timeBased().everyHours(1).create();
    var enlace = cfg.urlApp + '#mando=' + props.getProperty('CLAVE_MANDO');
    var h = hoja('inicio', ['Guerra de la Normalidad']);
    h.getRange(2, 1, 4, 1).setValues([
      ['Tu enlace de alto mando (no lo compartas con nadie):'], [enlace],
      ['Esta hoja guarda las guerras, los votos y las fotos. No hace falta tocarla: se maneja sola desde la app.'],
      ['Motor instalado: versión ' + VERSION]
    ]);
    return enlace;
  }
  return { web: web, reloj: motor.reloj, instalar: instalar, motor: motor };
}

return {
  VERSION: VERSION, GRADOS: GRADOS, GRACIA: GRACIA, MARGEN: MARGEN,
  crear: crearMotor, gas: gas, adivinarSexo: adivinarSexo, generar: generar,
  reglas: { calendario: calendario, recuento: recuento, clasificar: clasificar, calcular: calcular, pasosDesfile: pasosDesfile, ordenanzasAuto: ordenanzasAuto, progreso: progreso }
};
})()
