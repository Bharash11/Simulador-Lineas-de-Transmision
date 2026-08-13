/*
 * Simulador de líneas de transmisión — v1.21
 * Módulo: tests.js — testSuite + runAllTests().
 * NO se carga en el arranque: main.js lo inyecta on-demand la primera vez que
 * se abre el panel de tests (ver runAllTests() ahí, que actúa como "loader"
 * hasta que este archivo lo redefine con la versión real).
 *
 * MODELO: este archivo y el mecanismo de mostrar/ocultar el panel (5 clicks
 * al badge de versión → botón "🧪 Tests" oculto → panel con grid+log) están
 * tomados del Sim_MatyEns (assets/tests.js + FIX #27/#9 de ese changelog), a
 * pedido del usuario. No se copiaron los tests de aquel simulador —son de
 * otro dominio— sólo la arquitectura: panel oculto por defecto, carga
 * diferida, y visibilidad controlada por el mismo gesto "modo desarrollador".
 *
 * DISEÑO DE CADA TEST: la mayoría de las funciones de este simulador leen el
 * `state` global en vez de recibir parámetros (a diferencia de Sim_MatyEns,
 * que tiene más funciones puras). Por eso cada test que necesita un estado
 * puntual usa withState(cambios, fn): aplica `cambios` sobre el `state` actual
 * (reutilizando mergeStateFromURL(), ya definida en state-share.js), llama a
 * render(), corre `fn()`, y SIEMPRE devuelve el estado exactamente a como
 * estaba antes de ese test puntual — así correr la suite nunca deja la app en
 * una configuración distinta a la que la persona tenía antes de abrir el panel.
 */

  function withState(changes, fn){
    const before = JSON.parse(JSON.stringify(state));
    try{
      mergeStateFromURL(changes);
      render();
      return fn();
    } finally {
      mergeStateFromURL(before);
      render();
    }
  }

  function approxTest(a, b, tol){ return Math.abs(a-b) <= tol; }

  const testSuite = [

    // ---- Etapa 1 · Ejercicio 2-2 del libro (bifilar, cobre, polietileno, 1kHz) ----
    {
      id: 'ej_2_2', group: 'Etapa 1 — L,C,R,G',
      name: 'Ejercicio 2-2 — f≈1kHz, régimen de baja frecuencia',
      run: () => withState(DEFAULT_STATE_SNAPSHOT, () => {
        const res = computeAll();
        const ok = approxTest(res.f, 1000, 1) && res.lowFreq===true && res.skin > res.refLength;
        return ok
          ? { ok:true, msg:`f=${res.f.toFixed(2)}Hz, baja frecuencia, δ=${(res.skin*1e3).toFixed(3)}mm > a=${(res.refLength*1e3).toFixed(3)}mm` }
          : { ok:false, msg:`f=${res.f.toFixed(2)}Hz, lowFreq=${res.lowFreq}` };
      })
    },

    // ---- Etapa 5 · fix v1.19 #4 (signo del stub abierto en l=0) ----
    {
      id: 'stub_open_l0', group: 'Etapa 5 — Stub',
      name: 'Stub abierto en l=0 → reactancia capacitiva',
      run: () => withState({stubMode:'open', stubLenFrac:0}, () => {
        const ok = stubPhys.type==='capacitive' && stubPhys.Xi<0;
        return ok ? {ok:true, msg:`type=${stubPhys.type}, Xi=${stubPhys.Xi.toFixed(1)}Ω`}
                   : {ok:false, msg:`type=${stubPhys.type}, Xi=${stubPhys.Xi.toFixed(1)}Ω (se esperaba capacitivo)`};
      })
    },

    // ---- Etapa 6 · fix v1.19 #5 (potencia disponible con Z0 complejo) ----
    {
      id: 'gen_pi_ideal', group: 'Etapa 6 — Generador',
      name: 'Pi/PiIdeal=100% con Zg=Z0=ZL (Z0 complejo)',
      run: () => withState({genMode:'matched', loadMode:'matched'}, () => {
        const ok = approxTest(genPhys.ratio, 1, 0.01);
        return { ok, msg:`ratio=${(genPhys.ratio*100).toFixed(2)}%, Im(Z0)=${loadPhys.Z0c.im.toExponential(2)}` };
      })
    },

    // ---- Etapa 7 · fix v1.19 #6 (guarda de overflow en αl extremo) ----
    {
      id: 'abcd_overflow', group: 'Etapa 7 — ABCD',
      name: 'αl extremo → mensaje claro, no NaN/Infinity',
      run: () => withState({
        condIdx:0, dielIdx:9, freqSliderVal:100, lengthSliderVal:100,
        dims:{bifilar:{a:0.1, d:state.dims.bifilar.d}}, // mergeStateFromURL mezcla "dims" un solo nivel:
        // hay que pasar también "d" explícito o Object.assign reemplazaría el sub-objeto entero y lo perdería.
      }, () => {
        const txt = document.getElementById('valMatA').textContent;
        const ok = abcdPhys.overflow===true && !txt.includes('NaN') && !txt.includes('Infinity');
        return { ok, msg:`overflow=${abcdPhys.overflow}, valMatA="${txt}"` };
      })
    },

    // ---- Etapa 7 · autochequeo interno (ZL vía ABCD == ZL real, Etapa 4) ----
    {
      id: 'abcd_consistent_matched', group: 'Etapa 7 — ABCD',
      name: 'Autochequeo ABCD consistente — carga acoplada',
      run: () => withState({loadMode:'matched'}, () => {
        return { ok: abcdPhys.consistent, msg:`mismatch=${(abcdPhys.mismatch*100).toExponential(2)}%` };
      })
    },
    {
      id: 'abcd_consistent_custom', group: 'Etapa 7 — ABCD',
      name: 'Autochequeo ABCD consistente — carga custom R+jX',
      run: () => withState({loadMode:'custom', loadR:37, loadX:64}, () => {
        return { ok: abcdPhys.consistent, msg:`mismatch=${(abcdPhys.mismatch*100).toExponential(2)}%` };
      })
    },
    {
      // agregado en v1.22: hasta v1.21 este caso quedaba afuera porque el chequeo
      // dividía V/I con I≈0 (circuito abierto), amplificando ruido de punto flotante
      // a un número sin sentido — ver Changelog v1.22 y abcdPhys.openLike.
      id: 'abcd_consistent_open', group: 'Etapa 7 — ABCD',
      name: 'Autochequeo ABCD consistente — circuito abierto (fix v1.22)',
      run: () => withState({loadMode:'open'}, () => {
        return { ok: abcdPhys.consistent, msg:`mismatch=${(abcdPhys.mismatch*100).toExponential(2)}%` };
      })
    },

    // ---- Etapa 8 · Carta de Smith — Ejercicio 2-30 (transformador λ/4) ----
    {
      id: 'ej_2_30', group: 'Etapa 8 — Carta de Smith',
      name: 'Ejercicio 2-30 — transformador λ/4: Za=63.25Ω, la=0.000λ',
      run: () => {
        const Z0=50, ZL={re:80, im:0};
        const rho = cDiv(cSub(ZL,{re:Z0,im:0}), cAdd(ZL,{re:Z0,im:0}));
        const best = matchQuarterWave(rho, 1, Z0)[0]; // beta=1: la/λ=la·β/2π no depende de la elección de β
        const laOverLambda = best.la/(2*Math.PI);
        const ok = approxTest(laOverLambda, 0, 0.001) && approxTest(best.Za, 63.25, 0.05);
        return { ok, msg:`la/λ=${laOverLambda.toFixed(4)}, Za=${best.Za.toFixed(2)}Ω` };
      }
    },

    // ---- Etapa 8 · Carta de Smith — Ejercicio 2-36 (stub simple shunt/CC) ----
    {
      id: 'ej_2_36', group: 'Etapa 8 — Carta de Smith',
      name: 'Ejercicio 2-36 — stub simple shunt/CC: l1=0.2314λ, L1=0.1473λ',
      run: () => {
        const Z0=100, ZL={re:120, im:80};
        const rho = cDiv(cSub(ZL,{re:Z0,im:0}), cAdd(ZL,{re:Z0,im:0}));
        const sols = matchSingleStub(rho, 1, 'shunt', 'short').map(s=>({l1:s.l1/(2*Math.PI), L1:s.L1/(2*Math.PI)}));
        const ok = sols.some(s=>approxTest(s.l1,0.2314,0.001) && approxTest(s.L1,0.1473,0.001));
        return { ok, msg:'soluciones: '+sols.map(s=>`(l1=${s.l1.toFixed(4)}λ, L1=${s.L1.toFixed(4)}λ)`).join(' ; ') };
      }
    },

    // ---- Etapa 8 · Carta de Smith — leyenda L/E/i vs. tira de escalas (v1.20) ----
    {
      id: 'smith_legend_scales', group: 'Etapa 8 — Carta de Smith',
      name: 'Leyenda "● L/● E/● i" y escalas |Γ| son mutuamente excluyentes',
      run: () => withState({loadMode:'custom', loadR:10, loadX:30, smithShowScales:true}, () => {
        const svgOn = document.getElementById('smithChart').innerHTML;
        state.smithShowScales = false; render();
        const svgOff = document.getElementById('smithChart').innerHTML;
        const onOk  = !svgOn.includes('● L') && svgOn.includes('|Γ|');
        const offOk = svgOff.includes('● L') && svgOff.includes('● E') && svgOff.includes('● i') && !svgOff.includes('|Γ|');
        return { ok: onOk && offOk, msg: `con escalas: leyenda=${!onOk?'presente(mal)':'ausente(ok)'} · sin escalas: leyenda=${offOk?'presente(ok)':'ausente(mal)'}` };
      })
    },

    // ---- Etapa 10 · identidad Zi,corto·Zi,abierto = Z0² en resonancia ----
    {
      id: 'reson_identity_n1', group: 'Etapa 10 — Resonancia',
      name: 'Zi,corto·Zi,abierto = Z0² en resonancia (n=1)',
      run: () => withState({resonN:1, stubMode:'short'}, () => {
        const ZiShort = resonPhys.Zi;
        state.stubMode = 'open'; render();
        const ZiOpen = resonPhys.Zi;
        const Z0c = loadPhys.Z0c;
        const relErr = cAbs(cSub(cMul(ZiShort,ZiOpen), cMul(Z0c,Z0c))) / cAbs(cMul(Z0c,Z0c));
        return { ok: relErr<0.01, msg:`error relativo=${(relErr*100).toFixed(3)}%` };
      })
    },
    {
      id: 'reson_identity_n3', group: 'Etapa 10 — Resonancia',
      name: 'Zi,corto·Zi,abierto = Z0² en resonancia (n=3)',
      run: () => withState({resonN:3, stubMode:'short'}, () => {
        const ZiShort = resonPhys.Zi;
        state.stubMode = 'open'; render();
        const ZiOpen = resonPhys.Zi;
        const Z0c = loadPhys.Z0c;
        const relErr = cAbs(cSub(cMul(ZiShort,ZiOpen), cMul(Z0c,Z0c))) / cAbs(cMul(Z0c,Z0c));
        return { ok: relErr<0.01, msg:`error relativo=${(relErr*100).toFixed(3)}%` };
      })
    },

    // ---- state-share.js (v1.20) — ida y vuelta por URL ----
    {
      id: 'share_url_roundtrip', group: 'Compartir / URL',
      name: 'Estado codificado y decodificado por URL es idéntico',
      run: () => withState({geo:'coaxial', loadMode:'custom', loadR:123, loadX:-45}, () => {
        const before = JSON.parse(JSON.stringify(state));
        const encoded = encodeStateForURL();
        const decoded = decodeStateFromURL(encoded);
        mergeStateFromURL(decoded);
        render();
        const ok = JSON.stringify(before) === JSON.stringify(state);
        return { ok, msg: ok ? 'estado idéntico tras codificar/decodificar' : 'el estado decodificado difiere del original' };
      })
    },

    // ---- humo general: las 9 pestañas cambian sin dejar el panel colgado ----
    {
      id: 'tabs_switch', group: 'General',
      name: 'Las 9 pestañas cambian de panel activo sin error',
      run: () => {
        const before = activeTab; // variable interna de main.js, accesible acá por compartir el mismo ámbito global
        let allOk = true, detail = [];
        for(let n=1; n<=9; n++){
          switchTab(n);
          const panel = document.querySelector(`.tab-panel[data-tab="${n}"]`);
          const ok = panel && panel.classList.contains('active');
          if(!ok){ allOk=false; detail.push(n); }
        }
        switchTab(before);
        return allOk ? {ok:true, msg:'9/9 pestañas activan su panel correctamente'}
                      : {ok:false, msg:`fallaron: ${detail.join(', ')}`};
      }
    },
  ];

  function runAllTests(){
    const panel = document.getElementById('testPanel');
    if(panel) panel.style.display = 'block';
    const body = document.getElementById('testPanelBody');
    if(body) body.style.display = 'block';
    const icon = document.getElementById('tpToggleIcon');
    if(icon) icon.textContent = '▼';

    const grid = document.getElementById('testGrid');
    const log = document.getElementById('testLog');
    const summary = document.getElementById('testSummary');
    const badge = document.getElementById('tpBadge');

    let passed=0, failed=0;
    const logLines = [];
    grid.innerHTML = '';

    for(const test of testSuite){
      let result;
      try{ result = test.run(); }
      catch(e){ result = { ok:false, msg:`Error: ${e.message}` }; }

      if(result.ok) passed++; else failed++;
      const status = result.ok ? 'pass' : 'fail';

      const card = document.createElement('div');
      card.className = 'test-card';
      card.innerHTML = `<div class="tc-group">${test.group}</div>`+
        `<div class="tc-name">${test.name}</div>`+
        `<div class="tc-status ${status}">${result.ok?'✓ OK':'✗ FALLÓ'}</div>`+
        `<div class="tc-detail">${result.msg}</div>`;
      grid.appendChild(card);

      const cls = result.ok ? 'tl-pass' : 'tl-fail';
      logLines.push(`<span class="${cls}">[${result.ok?'✓':'✗'}] ${test.name}: ${result.msg}</span>`);
    }

    log.innerHTML = logLines.join('\n');
    const total = passed+failed;
    summary.innerHTML = `<span style="color:var(--success)">✓ ${passed} OK</span>`+
      (failed?` <span style="color:var(--danger)">✗ ${failed} FALLÓ</span>`:'')+
      ` <span style="color:var(--text-dim)">— ${total} total</span>`;
    badge.textContent = `${passed}/${total}`;
    badge.style.color = failed>0 ? 'var(--danger)' : 'var(--success)';
    badge.style.background = failed>0 ? '#3A1E18' : '#16302A';
    log.scrollTop = 0;
  }
