// Recorrido de las parejas: se marcan en la ficha, se encienden sus extras, se combate y se ven en el desfile y el informe.
// Ejecutar con: NODE_PATH=/opt/npm-tools/node_modules node pruebas/parejas.js [carpeta de capturas]
'use strict';
const { spawn } = require('child_process');
const path = require('path'), fs = require('fs'), assert = require('assert');
const { chromium } = require('playwright');
const plan = require('./ayuda-plan');
const PUERTO = 8137, BASE = 'http://localhost:' + PUERTO + '/', SALIDA = process.argv[2] || '/tmp/gn-parejas', errores = [];
const NOMBRES = ['Lucía', 'Pablo', 'Elena', 'Javi', 'Rosa', 'Fran'];
async function api(accion, p) {
  const r = await fetch(BASE + (accion === '_prueba' ? '_prueba' : 'api'), { method: 'POST', body: JSON.stringify(Object.assign({ accion }, p)) });
  const j = await r.json();
  if (!j.ok) throw new Error(accion + ': ' + j.error);
  return j.datos;
}
async function pagina(nav, ancho, alto, hash) {
  const p = await (await nav.newContext({ viewport: { width: ancho, height: alto } })).newPage();
  p.on('pageerror', (e) => errores.push(e.message));
  p.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errores.push(m.text()); });
  await p.addLocatorHandler(p.locator('[data-a="saltarEstrella"]'), async (b) => { await b.click(); });
  await p.addLocatorHandler(p.locator('[data-a="alCombate"]'), async (b) => { await b.click(); });
  await p.goto(BASE + hash); await p.waitForLoadState('networkidle');
  return p;
}
const foto = (p, n, entera) => p.screenshot({ path: path.join(SALIDA, n + '.png'), fullPage: !!entera });
const quieto = async (p) => { await p.waitForLoadState('networkidle'); await p.waitForTimeout(200); };
(async () => {
  fs.mkdirSync(SALIDA, { recursive: true });
  const servidor = spawn('node', [path.join(__dirname, '..', 'herramientas', 'servidor.js'), String(PUERTO)], { stdio: ['ignore', 'pipe', 'inherit'] });
  await new Promise((r) => servidor.stdout.once('data', r));
  const nav = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
  try {
    const m = await pagina(nav, 390, 844, '#mando=mando-local');
    await m.getByRole('button', { name: 'Plan de guerra nuevo' }).first().click(); await quieto(m);
    await m.fill('#p-nombre', 'Guerra de las Parejas'); await m.fill('#p-pregunta', '¿Quién es más normal?');
    await plan.paso(m, 2);
    for (let i = 0; i < NOMBRES.length; i++) await plan.reclutar(m, i, NOMBRES[i], 'c' + i + '@ejemplo.test');
    await plan.soyYo(m, 5);
    // Guardar el borrador sin cambiar de paso.
    await m.locator('.plan-pie [data-a="guardarPlan"]').click();
    await m.getByText('Borrador guardado.').waitFor();
    const guardado = (await api('plan', { mando: 'mando-local', guerra: (await api('cuartel', { mando: 'mando-local' })).guerras[0].id })).plan;
    assert.strictEqual(guardado.gente.length, NOMBRES.length, 'el borrador se guarda desde el paso 2');
    assert.ok(await m.locator('[aria-current="step"][data-v="2"]').count(), 'sigue en el paso 2');
    await foto(m, '01b-guardar-borrador');
    // Lucía y Pablo; Elena y Javi. Luego Elena cambia a Rosa y Javi queda suelto.
    // Con GN_FOTOS=ruta1,ruta2 se ponen fotos a Lucía y a Pablo (para ver la cara enamorada; no se suben al repositorio).
    const fotos = (process.env.GN_FOTOS || '').split(',').filter(Boolean);
    if (!fotos.length) {
      // Sin fotos de verdad: un retrato inventado (círculos de colores) para Lucía y Pablo.
      for (const [k, color] of [[0, '#e07a5f'], [1, '#3d85c6']]) {
        const datos = await m.evaluate((c) => { const cv = document.createElement('canvas'); cv.width = cv.height = 600; const x = cv.getContext('2d');
          x.fillStyle = '#f4e3c3'; x.fillRect(0, 0, 600, 600); x.fillStyle = c; x.beginPath(); x.arc(300, 260, 150, 0, 7); x.fill(); x.fillRect(150, 420, 300, 180); return cv.toDataURL('image/png').split(',')[1]; }, color);
        const ruta = path.join(SALIDA, 'retrato-' + k + '.png'); fs.writeFileSync(ruta, Buffer.from(datos, 'base64')); fotos.push(ruta);
      }
    }
    for (let i = 0; i < fotos.length && i < 2; i++) {
      await m.locator(`[data-a="abrirFicha"][data-v="${i}"]`).click();
      await m.locator(`input[type=file][data-v="${i}"]`).setInputFiles(fotos[i]);
      await m.waitForSelector('.recorte-marco img'); await m.locator('.recorte-si').click(); await m.waitForSelector('.retrato img');
      await m.locator('.hoja [data-a="cerrarFicha"]').click();
    }
    await m.locator('[data-a="abrirFicha"][data-v="0"]').click();
    await m.selectOption('#gp-0', '1');
    await foto(m, '01-ficha-pareja');
    await m.locator('.hoja [data-a="cerrarFicha"]').click();
    await m.locator('[data-a="abrirFicha"][data-v="2"]').click();
    await m.selectOption('#gp-2', '3');
    await m.selectOption('#gp-2', '4');
    await m.locator('.hoja [data-a="cerrarFicha"]').click();
    await m.locator('[data-a="abrirFicha"][data-v="3"]').click();
    assert.strictEqual(await m.locator('#gp-3').inputValue(), '', 'Javi se queda sin pareja al cambiar Elena');
    await m.locator('.hoja [data-a="cerrarFicha"]').click();
    await foto(m, '02-fichas-con-parejas', true);
    // Fran es un nombre dudoso: la ficha avisa y se confirma «él».
    assert.ok(await m.locator('.fichas [data-a="abrirFicha"][data-v="5"]', { hasText: '¿Él o ella?' }).count(), 'avisa de que Fran es dudoso');
    await m.locator('[data-a="abrirFicha"][data-v="5"]').click();
    assert.ok(await m.locator('#gs-5 .nota-sexo:not([hidden])').count(), 'la ficha pide elegir');
    assert.strictEqual(await m.locator('#gs-5 [data-v="5:h"]').getAttribute('aria-pressed'), 'true');
    await m.locator('#gs-5 [data-v="5:h"]').click();
    assert.ok(!(await m.locator('#gs-5 .nota-sexo:not([hidden])').count()), 'al elegir, deja de avisar');
    await foto(m, '02b-ficha-el-o-ella');
    await m.locator('.hoja [data-a="cerrarFicha"]').click();
    assert.ok(!(await m.locator('.fichas [data-a="abrirFicha"][data-v="5"]', { hasText: '¿Él o ella?' }).count()));
    await plan.paso(m, 4);
    await m.locator('[data-a="extra"][data-v="lealtad"]').click();
    await foto(m, '03-extras-parejas', true);
    await plan.paso(m, 5); await plan.abrir(m, 'ordenanzas');
    const ord = await m.locator('body').innerText();
    await foto(m, '04-ordenanzas', true); if (!/en el amor y en la guerra/i.test(ord)) console.log(ord.slice(0, 3000));
    assert.ok(/en el amor y en la guerra/i.test(ord), 'las ordenanzas explican las parejas');
    await foto(m, '04-ordenanzas', true);
    const presenta = (await api('plan', { mando: 'mando-local', guerra: (await api('cuartel', { mando: 'mando-local' })).guerras[0].id })).plan.presenta;
    const pr = await pagina(nav, 390, 844, '#p=' + presenta);
    await pr.waitForSelector('.propina-amor .escena-beso');
    await pr.locator('.propina-amor').scrollIntoViewIfNeeded(); await pr.waitForTimeout(500);
    await pr.locator('.propina-amor').screenshot({ path: path.join(SALIDA, '04b-presentacion-amor.png') });
    await plan.declarar(m);
    await m.locator('[data-a="declararYa"]').click();
    await m.waitForFunction(() => location.hash === '#/cuartel');
    const correos = (await api('_prueba', {})).correos.filter((c) => /Comienza/.test(c.asunto));
    // La orden de movilización de Lucía lleva su ficha de filiación con su foto.
    const deLucia = correos.find((c) => c.para === 'c0@ejemplo.test');
    assert.ok(/FICHA DE FILIACIÓN/.test(deLucia.html) && /cid:foto/.test(deLucia.html) && deLucia.imagenes.some((im) => im.cid === 'foto'), 'la orden lleva la ficha con la foto');
    fs.writeFileSync(path.join(SALIDA, 'correo-orden-lucia.html'), deLucia.imagenes.reduce((h, im) => h.split('cid:' + im.cid).join(im.datos), deLucia.html));
    const deJavi = correos.find((c) => c.para === 'c3@ejemplo.test');
    assert.ok(/FICHA DE FILIACIÓN/.test(deJavi.html) && !/cid:foto/.test(deJavi.html), 'sin foto, la ficha lleva la inicial');
    const tok = {};
    correos.forEach((c) => { tok[NOMBRES[Number(c.para[1])]] = /#t=([\w.]+)/.exec(c.html)[1]; });
    const est0 = await api('estado', { token: tok['Lucía'] });
    const ordz = await pagina(nav, 390, 844, '#t=' + tok['Rosa']);
    await ordz.evaluate(() => { location.hash = '#/ordenanzas'; }); await quieto(ordz);
    assert.ok(await ordz.locator('.regla-beso .escena-beso').count(), 'el beso sale en la ordenanza de las parejas');
    await ordz.locator('.regla-beso').scrollIntoViewIfNeeded(); await ordz.waitForTimeout(500);
    await foto(ordz, '04c-ordenanzas-amor');
    const id = (n) => est0.gente.find((g) => g.nombre === n).id;
    assert.strictEqual(est0.gente.find((g) => g.nombre === 'Lucía').pareja, id('Pablo'));
    assert.strictEqual(est0.gente.find((g) => g.nombre === 'Rosa').pareja, id('Elena'));
    assert.ok(!est0.gente.find((g) => g.nombre === 'Javi').pareja);
    // La batalla de Lucía contra Pablo lleva el corazón partido.
    const casa = est0.batallas.find((b) => b.casa);
    assert.ok(casa, 'hay una batalla de pareja marcada');
    const j = await pagina(nav, 1280, 860, '#t=' + tok['Javi']);
    for (let k = 0; k < 15 && !(await j.locator('.casa-marca').count()); k++) { await j.locator('[data-a="mover"][data-v="1"]').first().click(); await j.waitForTimeout(250); }
    assert.ok(await j.locator('.casa-marca').count(), 'Javi ve el duelo doméstico');
    assert.strictEqual(await j.locator('.carta.amor').count(), 2, 'las dos cartas del duelo doméstico van con marco de amor');
    if (fotos.length) await j.waitForSelector('.cara-amor', { timeout: 20000 }).catch(() => {});
    await j.waitForTimeout(1600);
    await foto(j, '05-batalla');
    const jm = await pagina(nav, 390, 844, '#t=' + tok['Javi']);
    for (let k = 0; k < 15 && !(await jm.locator('.casa-marca').count()); k++) { await jm.locator('[data-a="mover"][data-v="1"]').first().click(); await jm.waitForTimeout(250); }
    if (fotos.length) await jm.waitForSelector('.cara-amor', { timeout: 20000 }).catch(() => {});
    await jm.waitForTimeout(1600);
    await foto(jm, '05b-batalla-movil');
    // Tu carta: al tocar tu foto de arriba ves tu carta de combate como la ven los demás.
    await jm.locator('[data-a="miCarta"]').click();
    await jm.waitForSelector('#lupa .mi-carta .carta');
    assert.ok(/así te ven en el frente/i.test(await jm.locator('#lupa').innerText()));
    await jm.waitForTimeout(600); await foto(jm, '05c-tu-carta');
    await jm.locator('#lupa [data-a="miMedallero"]').click();
    await jm.waitForFunction(() => location.hash.includes('/cronicas') && !document.getElementById('lupa'));
    await jm.goBack(); await jm.waitForTimeout(500);
    // Rosa coge por error la carta de Elena en el enlace general (desde su móvil) y vota con ella.
    const gid = tok['Elena'].split('.')[0], cid = est0.gente.find((x) => x.nombre === 'Elena').id;
    await api('liberarCarta', { mando: 'mando-local', guerra: gid, id: cid });
    const general = (await api('plan', { mando: 'mando-local', guerra: gid })).mando.general;
    tok['Elena'] = (await api('reclamar', { g: general, id: cid, disp: 'movil-de-rosa' })).token;
    // Todos votan; Lucía se vota a sí misma contra Pablo y Rosa le da la porra cruzada a Elena.
    let k = 0;
    for (const n of NOMBRES) {
      const s = await api('estado', { token: tok[n] });
      const disp = n === 'Rosa' || n === 'Elena' ? 'movil-de-rosa' : undefined;
      // Con la carta de Elena, Rosa sólo llega a votar una batalla: la guerra sigue abierta.
      for (const b of s.batallas.filter((x) => x.mia).slice(0, n === 'Elena' ? 1 : 99)) await api('votar', { token: tok[n], batalla: b.id, elegido: k++ % 3 ? b.a : b.b, disp });
    }
    // El cuartel general lo avisa y deja liberar la carta borrando sus votos; Elena vuelve a votar.
    await m.goto(BASE + '#mando=mando-local'); await quieto(m);
    await m.evaluate((g) => { location.hash = '#/cuartel'; }, gid); await quieto(m);
    if (!(await m.locator('.carta-enlace').count())) { await m.locator('[data-a="abrir"][data-v="' + gid + '"]').first().click().catch(() => {}); await quieto(m); }
    await m.waitForSelector('.carta-enlace');
    const alerta = await m.locator('.caja.rosa', { hasText: 'Posible carta cambiada' }).innerText();
    assert.ok(/elena/i.test(alerta) && /rosa/i.test(alerta), 'avisa de que la carta de Elena se usó desde el móvil de Rosa: ' + alerta);
    await m.locator('.caja.rosa', { hasText: 'Posible carta cambiada' }).scrollIntoViewIfNeeded();
    await foto(m, '06a-carta-cambiada', true);
    const boton = m.locator('[data-a="liberarBorrar"][data-v="' + cid + '"]');
    await boton.click(); await boton.click();
    await m.getByText(/1 voto borrado/).first().waitFor();
    await api('reenviarOrden', { mando: 'mando-local', guerra: gid, id: cid });
    const orden = (await api('_prueba', {})).correos.filter((c) => c.para === 'c2@ejemplo.test').pop();
    tok['Elena'] = /#t=([\w.]+)/.exec(orden.html)[1];
    const sE = await api('estado', { token: tok['Elena'] });
    assert.ok(sE.batallas.filter((x) => x.mia).every((b) => !b.voto), 'la carta de Elena empieza de cero');
    for (const b of sE.batallas.filter((x) => x.mia)) await api('votar', { token: tok['Elena'], batalla: b.id, elegido: b.a });
    // Refuerzos: con la guerra empezada se incorpora alguien nuevo desde el cuartel general.
    await m.reload(); await quieto(m);
    await m.locator('[data-a="abrirRefuerzo"]').click(); await m.waitForSelector('#rf-nombre');
    await m.locator('input[type=file][data-c="refuerzoFoto"]').setInputFiles(fotos[0]);
    await m.waitForSelector('.recorte-marco img'); await m.locator('.recorte-si').click(); await m.waitForSelector('.hoja .retrato img');
    await m.fill('#rf-nombre', 'Irene'); await m.fill('#rf-correo', 'irene@ejemplo.test');
    await foto(m, '06b-refuerzos', true);
    await m.locator('[data-a="incorporar"]').click();
    await m.getByText(/Irene se incorpora a la guerra con \d+ batallas/).first().waitFor();
    const ordenIrene = (await api('_prueba', {})).correos.filter((c) => c.para === 'irene@ejemplo.test').pop();
    assert.ok(ordenIrene, 'Irene recibe su orden de movilización');
    tok['Irene'] = /#t=([\w.]+)/.exec(ordenIrene.html)[1];
    const avisoIrene = (await api('_prueba', {})).correos.filter((c) => /Llegan refuerzos/.test(c.asunto || ''));
    assert.ok(avisoIrene.length >= 5 && avisoIrene.every((c) => c.para !== 'irene@ejemplo.test' && (c.imagenes || []).some((x) => x.cid === 'foto')), 'el resto recibe el aviso con la foto de Irene');
    fs.writeFileSync(path.join(SALIDA, 'aviso-refuerzo.html'), avisoIrene[0].html.replace(/cid:foto/g, avisoIrene[0].imagenes.find((x) => x.cid === 'foto').datos));
    for (const n of Object.keys(tok)) {
      const sn = await api('estado', { token: tok[n] });
      for (const b of sn.batallas.filter((x) => x.mia && !x.voto)) await api('votar', { token: tok[n], batalla: b.id, elegido: b.b });
    }
    const vivos = (await api('estado', { token: tok['Rosa'] })).gente.filter((g) => g.combate).map((g) => g.id);
    const r = await pagina(nav, 390, 844, '#t=' + tok['Rosa']);
    await r.evaluate(() => { location.hash = '#/porra'; }); await quieto(r);
    await r.selectOption('#porra-pareja', '2');
    await foto(r, '06-porra-cruzada', true);
    await r.locator('[data-a="porraEnviar"]').click(); await quieto(r);
    assert.ok(vivos.length > 2);
    await api('_prueba', { salto: 20000 });
    await m.reload(); await quieto(m);
    await m.getByRole('button', { name: 'Informe clasificado' }).first().click(); await quieto(m);
    await m.waitForSelector('.pareja-desfile');
    await foto(m, '07-informe-parejas', true);
    await m.getByRole('button', { name: '¡Que empiece el desfile!' }).first().click(); await quieto(m);
    const vis = await pagina(nav, 390, 844, '#t=' + tok['Lucía']);
    let est = await api('estado', { token: tok['Lucía'] }), vistoGuino = false;
    for (;;) {
      const a = est.desfile.actual;
      if (a.t === 'puesto' && a.guino && !vistoGuino) { vistoGuino = true; await vis.reload(); await quieto(vis); await foto(vis, '08-guino', true); }
      if (a.t === 'parejas') { await vis.reload(); await quieto(vis); await foto(vis, '09-desfile-parejas', true); }
      if (a.t === 'campeon') {
        await vis.reload(); await quieto(vis);
        await vis.waitForSelector('.carrera .carrera-fila');
        await vis.locator('.carrera').scrollIntoViewIfNeeded();
        await vis.waitForTimeout(2200); await foto(vis, '09b-carrera-en-marcha');
        await vis.waitForFunction(() => !document.querySelector('.carrera.corriendo'), null, { timeout: 30000 });
        await vis.waitForTimeout(1000); await foto(vis, '09c-carrera-final');
        const orden = await vis.evaluate(() => [...document.querySelectorAll('.carrera-fila')].sort((x, y) => x.getBoundingClientRect().top - y.getBoundingClientRect().top).map((el) => el.dataset.id));
        assert.deepStrictEqual(orden, a.evolucion[a.evolucion.length - 1].filas.map((f) => f.id), 'la carrera acaba en la clasificación final');
      }
      if (est.desfile.ultimo) break;
      if (a.t === 'duelo') await api('desfile', { mando: 'mando-local', token: tok['Fran'], orden: 'cerrarDuelo' }).catch(() => {});
      await api('desfile', { mando: 'mando-local', token: tok['Fran'], orden: 'siguiente' });
      est = await api('estado', { token: tok['Lucía'] });
    }
    assert.ok(fs.existsSync(path.join(SALIDA, '09-desfile-parejas.png')), 'el desfile tiene el paso de las parejas');
    // Parte de guerra final, como expediente.
    await api('desfile', { mando: 'mando-local', token: tok['Fran'], orden: 'terminar' });
    const pf = await pagina(nav, 390, 844, '#t=' + tok['Rosa']);
    await pf.waitForSelector('.expediente'); await pf.waitForTimeout(500);
    assert.ok(/parte n\.º/i.test(await pf.locator('.parte-portada').innerText()), 'el parte lleva su número');
    await foto(pf, '10-parte-final-movil', true);
    await pf.evaluate(() => { location.hash = '#/porra'; }); await quieto(pf);
    assert.ok(await pf.locator('.porra-vs tbody tr').count() >= 6, 'la porra se compara con el parte final');
    const ELLAS = ['Lucía', 'Elena', 'Rosa'];
    const ganaPorra = (await pf.locator('.caja.oro strong.bc').first().innerText()).trim().replace(/^tú$/i, 'Rosa');
    const etiqueta = (await pf.locator('.caja.oro .sobre.oro').first().innerText()).toLowerCase();
    assert.strictEqual(etiqueta.startsWith('ganadora'), ELLAS.some((n) => n.toLowerCase() === ganaPorra.toLowerCase()), 'ganador/ganadora según quién gana la porra: ' + ganaPorra + ' → ' + etiqueta);
    await foto(pf, '10b-porra-comparada', true);
    // La cara de otro combatiente se ve en grande sin salir de la porra.
    await pf.locator('.porra-vs .avatar[data-nombre]').first().click();
    await pf.waitForSelector('#lupa .lupa-foto img'); await pf.waitForTimeout(400);
    await foto(pf, '10c-foto-en-grande');
    await pf.keyboard.press('Escape');
    assert.ok(!(await pf.locator('#lupa').count()), 'Escape cierra la foto');
    assert.ok(/porra/.test(await pf.evaluate(() => location.hash)), 'sigue en la porra');
    // Y lo mismo en las crónicas.
    await pf.locator('[data-a="ir"][data-v="/cronicas"]:visible').first().click(); await quieto(pf);
    await pf.waitForSelector('.cronicas-papel'); await pf.waitForTimeout(800);
    if (!(await pf.locator('.cronicas-papel .avatar[data-nombre]').count())) { await pf.locator('[data-a="abrirCronica"]').first().click(); await quieto(pf); }
    await pf.locator('.cronicas-papel .avatar[data-nombre]').first().click();
    await pf.waitForSelector('#lupa .lupa-foto img'); await pf.waitForTimeout(400);
    await foto(pf, '10d-foto-en-grande-cronicas');
    await pf.locator('#lupa').click();
    assert.ok(!(await pf.locator('#lupa').count()) && /cronicas/.test(await pf.evaluate(() => location.hash)), 'se cierra y sigue en las crónicas');
    const pfc = await pagina(nav, 1280, 860, '#t=' + tok['Lucía']);
    await pfc.waitForSelector('.expediente'); await pfc.waitForTimeout(500);
    await foto(pfc, '11-parte-final-pc', true);
    // Ritmo diario: la ofensiva con duelo doméstico da la bienvenida con el beso.
    const { id: id2 } = await api('crearGuerra', { mando: 'mando-local', plan: {} });
    const p2 = (await api('plan', { mando: 'mando-local', guerra: id2 })).plan;
    Object.assign(p2, { nombre: 'Guerra diaria de parejas', pregunta: '¿Quién es más normal?', ritmo: 'diaria' });
    p2.gente = ['Ana', 'Beto', 'Ceci', 'Dani'].map((n, i) => ({ nombre: n, correo: 'd' + i + '@ejemplo.test', frase: '', foto: null, combate: true, mando: i === 3, parejaK: i === 0 ? 1 : i === 1 ? 0 : null }));
    await api('guardarPlan', { mando: 'mando-local', guerra: id2, plan: p2 });
    await api('declarar', { mando: 'mando-local', guerra: id2 });
    const c2 = (await api('_prueba', {})).correos.filter((c) => /^d2@/.test(c.para) && /#t=/.test(c.html)).pop();
    const t2 = /#t=([\w.]+)/.exec(c2.html)[1];
    let vistoBeso = false;
    for (let dia = 0; dia < 4 && !vistoBeso; dia++) {
      const pb = await (await nav.newContext({ viewport: { width: 390, height: 844 } })).newPage();
      pb.on('pageerror', (e) => errores.push(e.message));
      await pb.goto(BASE + '#t=' + t2); await quieto(pb);
      if (await pb.locator('.bienvenida .escena-beso').count()) { vistoBeso = true; await pb.waitForTimeout(600); await foto(pb, '12-bienvenida-duelo-domestico'); }
      else {
        if (await pb.locator('[data-a="alCombate"]').count()) await pb.locator('[data-a="alCombate"]').click();
        await api('_prueba', { salto: 24 * 3600 * 1000, reloj: true });
      }
      await pb.close();
    }
    assert.ok(vistoBeso, 'la bienvenida del día del duelo doméstico lleva el beso');
    // Guerra nueva con veteranos: se reclutan desde el archivo y se pueden editar.
    await m.goto(BASE + '#mando=mando-local'); await quieto(m);
    await m.getByRole('button', { name: 'Plan de guerra nuevo' }).first().click(); await quieto(m);
    await m.fill('#p-nombre', 'Guerra de los veteranos'); await m.fill('#p-pregunta', '¿Quién es más normal?');
    await plan.paso(m, 2);
    await m.locator('[data-a="abrirVeteranos"]').click();
    await m.waitForSelector('.lista-veteranos .veterano');
    const nVet = await m.locator('.lista-veteranos .veterano').count();
    assert.ok(nVet >= 6, 'salen los veteranos de las guerras anteriores: ' + nVet);
    await m.fill('#vet-buscar', 'luc').catch(() => {});
    await m.locator('.veterano', { hasText: 'Lucía' }).click();
    await m.fill('#vet-buscar', '').catch(() => {});
    await m.locator('.veterano', { hasText: 'Pablo' }).click();
    await m.locator('.veterano', { hasText: 'Rosa' }).click();
    await foto(m, '13-veteranos');
    await m.locator('[data-a="reclutarVeteranos"]').click(); await m.waitForTimeout(200);
    assert.strictEqual(await m.locator('.fichas [data-a="abrirFicha"]').count(), 3, 'entran los tres veteranos');
    await m.locator('[data-a="abrirFicha"][data-v="0"]').click();
    assert.strictEqual(await m.inputValue('#gc-0'), 'c0@ejemplo.test', 'el veterano trae su correo');
    await m.fill('#gf-0', 'Vuelvo con más ganas');
    await m.locator('.hoja [data-a="cerrarFicha"]').click();
    await plan.paso(m, 3);
    const p3 = (await api('plan', { mando: 'mando-local', guerra: (await api('cuartel', { mando: 'mando-local' })).guerras[0].id })).plan;
    assert.strictEqual(p3.gente[0].frase, 'Vuelvo con más ganas', 'los datos del veterano se pueden cambiar');
    await m.locator('[data-a="pasoPlan"][data-v="2"]').first().click(); await quieto(m);
    await m.locator('[data-a="abrirVeteranos"]').click(); await m.waitForSelector('.lista-veteranos .veterano');
    assert.ok(await m.locator('.veterano:disabled', { hasText: 'Lucía' }).count(), 'quien ya está sale marcado y no se duplica');
    await foto(m, '14-veteranos-ya-dentro');
  } finally { await nav.close(); servidor.kill(); }
  if (errores.length) { console.log('ERRORES DE PANTALLA:\n' + errores.join('\n')); process.exit(1); }
  console.log('Parejas sin errores. Capturas en ' + SALIDA);
})().catch((e) => { console.error(e); process.exit(1); });
