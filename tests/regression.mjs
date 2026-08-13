#!/usr/bin/env node
/*
 * Simulador de líneas de transmisión — v1.20
 * tests/regression.mjs
 *
 * QUÉ ES ESTO
 * -----------
 * Un chequeo de regresión que abre la app REAL en Chromium headless (vía
 * Playwright) y llama a las mismas funciones globales que usa la UI
 * (render(), computeAll(), matchSingleStub(), etc.) para verificar que un
 * puñado de resultados ya validados —ejercicios puntuales del libro y bugs
 * corregidos en versiones anteriores, documentados en Changelog.txt— sigan
 * dando el mismo resultado. No reemplaza la revisión conceptual de un
 * ejercicio nuevo, pero si alguien toca physics.js, smith-chart.js, etc. en
 * el futuro, esto avisa enseguida si rompió algo que ya se sabía correcto,
 * en vez de descubrirlo recién en la próxima sesión de estudio.
 *
 * Antes de este archivo (v1.20), esa validación se hacía a mano, sesión a
 * sesión, cruzando resultados contra el libro o contra un script de Python
 * aparte que no quedaba guardado en el repo — es decir, nada evitaba que una
 * corrección futura rompiera en silencio un ejercicio ya resuelto antes.
 *
 * CÓMO CORRERLO
 * -------------
 *   cd tests
 *   npm install          (una sola vez; instala Playwright)
 *   npx playwright install chromium   (una sola vez; baja el navegador)
 *   node regression.mjs
 *
 * Termina con código de salida 0 si todo pasó, o 1 si algo falló (para poder
 * engancharlo en un pre-commit o CI si se quiere, aunque no es obligatorio).
 *
 * NO TOCA NINGÚN ARCHIVO del simulador: sólo lo abre y lee/escribe el objeto
 * `state` y las funciones globales ya existentes, exactamente como lo hace
 * cualquier click en la UI real.
 */

import { chromium } from 'playwright';
import { fileURLToPath } from 'url';
import path from 'path';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const INDEX_URL = 'file://' + path.resolve(__dirname, '..', 'index.html');

const TOL = 1e-6; // tolerancia genérica para comparaciones de punto flotante "deberían ser exactamente iguales"

function approx(a, b, tol){ return Math.abs(a-b) <= tol; }

const results = []; // { name, pass, detail }

function record(name, pass, detail){
  results.push({ name, pass, detail });
}

async function freshPage(browser){
  // cada test arranca de una pestaña nueva con la app recién cargada (estado
  // por defecto), para que ningún test dependa del orden en que corren los demás.
  const page = await browser.newPage();
  await page.goto(INDEX_URL);
  await page.waitForTimeout(150);
  return page;
}

async function run(){
  const browser = await chromium.launch();
  const consoleErrors = [];

  // ---------------------------------------------------------------
  // TEST 1 — Ejercicio 2-2 (estado por defecto): f≈1kHz, régimen de baja
  // frecuencia, profundidad de penetración > radio del conductor. Corregido
  // en v1.19 (antes el default caía en 6.43 kHz / alta frecuencia).
  // ---------------------------------------------------------------
  {
    const page = await freshPage(browser);
    // computeAll() es la función pura que arma estos campos (lowFreq/skin/refLength);
    // el `phys` global sólo guarda un subconjunto para la animación de la Etapa 3, así
    // que se llama a computeAll() directo en vez de leerlos de ahí.
    const r = await page.evaluate(() => computeAll());
    const pass = approx(r.f, 1000, 1) && r.lowFreq === true && r.skin > r.refLength;
    record('Ejercicio 2-2 — f≈1kHz, régimen de baja frecuencia', pass,
      `f=${r.f.toFixed(2)}Hz, lowFreq=${r.lowFreq}, skin=${(r.skin*1e3).toFixed(3)}mm, refLength=${(r.refLength*1e3).toFixed(3)}mm`);
    await page.close();
  }

  // ---------------------------------------------------------------
  // TEST 2 — Signo de la reactancia del stub abierto en l=0 (fix v1.19 #4).
  // Un stub en circuito abierto de longitud l→0 debe verse capacitivo
  // (Xi muy negativa), no inductivo.
  // ---------------------------------------------------------------
  {
    const page = await freshPage(browser);
    const r = await page.evaluate(() => {
      state.stubMode = 'open';
      state.stubLenFrac = 0;
      render();
      return { type: stubPhys.type, Xi: stubPhys.Xi };
    });
    const pass = r.type === 'capacitive' && r.Xi < 0;
    record('Stub abierto en l=0 → capacitivo (fix v1.19 #4)', pass, `type=${r.type}, Xi=${r.Xi.toFixed(1)}`);
    await page.close();
  }

  // ---------------------------------------------------------------
  // TEST 3 — Potencia disponible ideal con Z0 complejo (fix v1.19 #5):
  // con Zg=Z0=ZL (generador y carga acoplados a Z0, aunque Z0 sea complejo
  // por tener pérdidas), Pi/PiIdeal debe llegar a 100%.
  // ---------------------------------------------------------------
  {
    const page = await freshPage(browser);
    const r = await page.evaluate(() => {
      state.genMode = 'matched';
      state.loadMode = 'matched';
      render();
      return { ratio: genPhys.ratio, Z0im: loadPhys.Z0c.im };
    });
    const pass = approx(r.ratio, 1, 0.01) && Math.abs(r.Z0im) > 1e-9; // Z0im>0 asegura que el caso realmente ejercita Z0 complejo
    record('Pi/PiIdeal=100% con Zg=Z0=ZL, Z0 complejo (fix v1.19 #5)', pass, `ratio=${r.ratio.toFixed(4)}, Im(Z0)=${r.Z0im.toExponential(2)}`);
    await page.close();
  }

  // ---------------------------------------------------------------
  // TEST 4 — Guarda de overflow en αl extremo (fix v1.19 #6): con pérdidas
  // extremas (peor conductor+dieléctrico, línea de 100km, 110GHz), la
  // Etapa 7 debe mostrar el mensaje de "fuera de rango", no NaN.
  // ---------------------------------------------------------------
  {
    const page = await freshPage(browser);
    const r = await page.evaluate(() => {
      state.condIdx = 0; // Fierro — peor conductor de la lista
      state.dielIdx = 9; // Baquelita — peor tan δ de la lista
      state.freqSliderVal = 100; // 110 GHz (tope del slider)
      state.lengthSliderVal = 100; // 100 km (tope del slider)
      state.dims.bifilar.a = 0.1; // mm, conductor delgado (más R)
      render();
      return { overflow: abcdPhys.overflow, valMatA: document.getElementById('valMatA').textContent };
    });
    const pass = r.overflow === true && r.valMatA === '—' && !r.valMatA.includes('NaN');
    record('Guarda de αl con overflow → mensaje, no NaN (fix v1.19 #6)', pass, `overflow=${r.overflow}, valMatA="${r.valMatA}"`);
    await page.close();
  }

  // ---------------------------------------------------------------
  // TEST 5 — Identidad Zi,corto·Zi,abierto = Z0² en resonancia (Etapa 10),
  // para n=1,3,5 — independiente de n por construcción (ec. 2-113).
  // ---------------------------------------------------------------
  {
    const page = await freshPage(browser);
    for(const n of [1,3,5]){
      const r = await page.evaluate((n) => {
        state.resonN = n;
        state.stubMode = 'short';
        render();
        const ZiShort = resonPhys.Zi;
        state.stubMode = 'open';
        render();
        const ZiOpen = resonPhys.Zi;
        const Z0c = loadPhys.Z0c;
        const prod = cMul(ZiShort, ZiOpen);
        const Z0sq = cMul(Z0c, Z0c);
        const relErr = cAbs(cSub(prod, Z0sq)) / cAbs(Z0sq);
        return { relErr, prod, Z0sq };
      }, n);
      const pass = r.relErr < 0.01;
      record(`Zi,corto·Zi,abierto = Z0² en resonancia, n=${n}`, pass, `error relativo=${(r.relErr*100).toFixed(3)}%`);
    }
    await page.close();
  }

  // ---------------------------------------------------------------
  // TEST 6 — Autochequeo ABCD (Etapa 7): ZL recuperada con las fórmulas de
  // esa etapa debe coincidir con la ZL real de la Etapa 4, en varias cargas.
  // ---------------------------------------------------------------
  {
    const page = await freshPage(browser);
    // 'open' se sumó en v1.22: la app representa "circuito abierto" con un ZL proxy
    // finito pero enorme (1e9 Ω, ver ui-core.js) en vez de infinito real. Contra ese
    // valor, comparar VLcheck/ILcheck directamente (con ILcheck≈0) queda mal
    // condicionado numéricamente — hasta v1.21 esto quedaba afuera de la prueba a
    // propósito por eso mismo. La corrección de v1.22 (ver Changelog) hace que, para
    // |ZL| grande, abcdPhys compare la corriente recuperada contra una escala de
    // corriente característica en vez de dividir por esa corriente casi nula — así que
    // ahora sí se puede validar 'open' con el mismo criterio que el resto de los casos.
    const casos = [
      { loadMode:'matched' },
      { loadMode:'short' },
      { loadMode:'open' },
      { loadMode:'custom', loadR:37, loadX:64 },
      { loadMode:'custom', loadR:37, loadX:-64 },
    ];
    for(const c of casos){
      const r = await page.evaluate((c) => {
        Object.assign(state, c);
        render();
        return { consistent: abcdPhys.consistent, mismatch: abcdPhys.mismatch };
      }, c);
      const pass = r.consistent === true && r.mismatch < 0.01;
      record(`Autochequeo ABCD consistente — carga ${JSON.stringify(c)}`, pass, `mismatch=${(r.mismatch*100).toExponential(2)}%`);
    }
    await page.close();
  }

  // ---------------------------------------------------------------
  // TEST 7 — Ejercicio 2-30 (transformador λ/4): Z0=50Ω, ZL=80Ω (real) →
  // Za=63.25Ω, la=0.000λ (solución de menor longitud). Prueba directa de
  // matchQuarterWave(), sin pasar por la UI.
  // ---------------------------------------------------------------
  {
    const page = await freshPage(browser);
    const r = await page.evaluate(() => {
      const Z0 = 50, ZL = {re:80, im:0};
      const rho = cDiv(cSub(ZL,{re:Z0,im:0}), cAdd(ZL,{re:Z0,im:0}));
      const beta = 1; // arbitrario: la/λ = la·β/2π no depende de la elección de β
      const sols = matchQuarterWave(rho, beta, Z0);
      const best = sols[0]; // ordenadas por la ascendente
      return { la_over_lambda: best.la*beta/(2*Math.PI), Za: best.Za };
    });
    const pass = approx(r.la_over_lambda, 0, 0.001) && approx(r.Za, 63.25, 0.05);
    record('Ejercicio 2-30 — transformador λ/4, Za=63.25Ω, la=0.000λ', pass,
      `la/λ=${r.la_over_lambda.toFixed(4)}, Za=${r.Za.toFixed(2)}Ω`);
    await page.close();
  }

  // ---------------------------------------------------------------
  // TEST 8 — Ejercicio 2-36 (stub simple, shunt/CC): Z0=100Ω,
  // ZL=120+j80Ω → l1=0.2314λ, L1=0.1473λ (alguna de las 2 soluciones).
  // Prueba directa de matchSingleStub(), sin pasar por la UI.
  // ---------------------------------------------------------------
  {
    const page = await freshPage(browser);
    const r = await page.evaluate(() => {
      const Z0 = 100, ZL = {re:120, im:80};
      const rho = cDiv(cSub(ZL,{re:Z0,im:0}), cAdd(ZL,{re:Z0,im:0}));
      const beta = 1;
      const sols = matchSingleStub(rho, beta, 'shunt', 'short');
      return sols.map(s => ({ l1: s.l1*beta/(2*Math.PI), L1: s.L1*beta/(2*Math.PI) }));
    });
    const pass = r.some(s => approx(s.l1, 0.2314, 0.001) && approx(s.L1, 0.1473, 0.001));
    record('Ejercicio 2-36 — stub simple shunt/CC, l1=0.2314λ L1=0.1473λ', pass,
      'soluciones: ' + r.map(s=>`(l1=${s.l1.toFixed(4)}λ, L1=${s.L1.toFixed(4)}λ)`).join(' ; '));
    await page.close();
  }

  // ---------------------------------------------------------------
  // TEST 9 — Carta de Smith: leyenda "● L/● E/● i" y tira de escalas |Γ| son
  // mutuamente excluyentes y comparten altura (agregado en v1.20).
  // ---------------------------------------------------------------
  {
    const page = await freshPage(browser);
    const r = await page.evaluate(() => {
      switchTab(7);
      state.loadMode = 'custom'; state.loadR = 10; state.loadX = 30; // carga con pérdidas visibles (marcador E)
      render();
      state.smithShowScales = true; render();
      const svgOn = document.getElementById('smithChart').innerHTML;
      state.smithShowScales = false; render();
      const svgOff = document.getElementById('smithChart').innerHTML;
      return {
        onHasLegend: svgOn.includes('● L') || svgOn.includes('● i') || svgOn.includes('● E'),
        onHasGamma: svgOn.includes('|Γ|'),
        offHasLegend: svgOff.includes('● L') && svgOff.includes('● i') && svgOff.includes('● E'),
        offHasGamma: svgOff.includes('|Γ|'),
      };
    });
    const pass = !r.onHasLegend && r.onHasGamma && r.offHasLegend && !r.offHasGamma;
    record('Carta de Smith — leyenda L/E/i sólo con escalas ocultas (v1.20)', pass, JSON.stringify(r));
    await page.close();
  }

  // ---------------------------------------------------------------
  // TEST 10 — Estado compartible por URL (agregado en v1.20): codificar el
  // estado actual, "abrirlo" en otra pestaña, y verificar que el `state`
  // resultante es idéntico.
  // ---------------------------------------------------------------
  {
    const page = await freshPage(browser);
    const shareUrl = await page.evaluate(() => {
      state.geo = 'coaxial';
      state.loadMode = 'custom'; state.loadR = 123; state.loadX = -45;
      state.stubMatch.enabled = true;
      render();
      return buildShareURL();
    });
    const before = await page.evaluate(() => JSON.parse(JSON.stringify(state)));
    const page2 = await browser.newPage();
    await page2.goto(shareUrl);
    await page2.waitForTimeout(150);
    const after = await page2.evaluate(() => JSON.parse(JSON.stringify(state)));
    const pass = JSON.stringify(before) === JSON.stringify(after);
    record('Estado compartible por URL — ida y vuelta idéntica (v1.20)', pass,
      pass ? 'estado idéntico' : `antes=${JSON.stringify(before)} después=${JSON.stringify(after)}`);
    await page.close();
    await page2.close();
  }

  // ---------------------------------------------------------------
  // TEST 11 — Cero errores de consola navegando las 9 pestañas (chequeo
  // general de humo, no específico de ningún fix).
  // ---------------------------------------------------------------
  {
    const page = await browser.newPage();
    const errs = [];
    page.on('pageerror', e => errs.push(String(e)));
    page.on('console', m => { if(m.type()==='error') errs.push(m.text()); });
    await page.goto(INDEX_URL);
    await page.waitForTimeout(200);
    const tabs = await page.$$('button[data-tab]');
    for(const t of tabs){ await t.click(); await page.waitForTimeout(80); }
    const pass = errs.length === 0;
    record('Sin errores de consola navegando las 9 pestañas', pass, pass ? 'ok' : errs.join(' | '));
    await page.close();
  }

  await browser.close();

  // ---------------- reporte ----------------
  console.log('\n=== Regresión — Simulador de líneas de transmisión ===\n');
  let anyFail = false;
  for(const r of results){
    const mark = r.pass ? '✓' : '✗ FALLÓ';
    if(!r.pass) anyFail = true;
    console.log(`${mark}  ${r.name}`);
    console.log(`     ${r.detail}`);
  }
  console.log(`\n${results.filter(r=>r.pass).length}/${results.length} pruebas OK.`);
  process.exit(anyFail ? 1 : 0);
}

run().catch(err => { console.error('Error corriendo la regresión:', err); process.exit(1); });
