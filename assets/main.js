/*
 * Simulador de líneas de transmisión — v1.18
 * Módulo: main.js
 * Render principal (updateAll/render), listeners globales y navegación por pestañas (Etapas).
 *
 * Este archivo se ejecuta como <script> clásico (no ES module) junto a los
 * demás módulos de /assets, en el orden indicado en index.html. Las variables
 * y funciones declaradas a nivel superior (let/const/function) se comparten
 * entre todos estos archivos porque el navegador las ejecuta en el mismo
 * ámbito léxico global — igual que el <script> único de la v1.17.
 */
  // ---------- RENDER ----------
  function updateAll(){
    syncZ0Lock(); // si Z0 está fijado, despeja la dimensión correspondiente antes de calcular nada
    const cond = CONDUCTORS[state.condIdx];
    const diel = DIELECTRICS[state.dielIdx];
    document.getElementById('condMeta').innerHTML = `σc = <b>${cond.sigma.toExponential(2)}</b> S/m`;
    document.getElementById('dielMeta').innerHTML = `εr = <b>${diel.epsr}</b> &nbsp; tan δ = <b>${diel.tand.toExponential(2)}</b>`;

    document.getElementById('freqVal').textContent = fmtFreq(freqFromSlider(state.freqSliderVal));

    const res = computeAll();

    drawDiagram(res);

    // regime badge
    const badge = document.getElementById('regimeBadge');
    if(res.onlyHigh){
      badge.className='regime-badge high';
      badge.textContent='Alta frecuencia (única formulación disponible)';
    } else if(res.lowFreq){
      badge.className='regime-badge low';
      badge.textContent='Baja frecuencia — efecto pelicular no dominante';
    } else {
      badge.className='regime-badge high';
      badge.textContent='Alta frecuencia — efecto pelicular dominante';
    }
    document.getElementById('skinInfo').innerHTML =
      `profundidad de penetración ℓ = <b>${engNotation(res.skin).str}m</b><br>`+
      `${res.refLabel} = <b>${engNotation(res.refLength).str}m</b><br>`+
      (res.onlyHigh ? 'el libro no da fórmulas de baja frecuencia para placas paralelas' :
        `criterio: ℓ ${res.lowFreq?'≥':'<'} ${res.refLabel} → régimen ${res.lowFreq?'de baja':'de alta'} frecuencia`);

    // results
    const setRes = (id,unitId,val,unit)=>{
      const e = engNotation(val);
      document.getElementById(id).textContent = e.mantissa.toFixed(3);
      document.getElementById(unitId).textContent = e.prefix+unit;
    };
    setRes('valL','uL',res.L,'H/m');
    setRes('valC','uC',res.C,'F/m');
    setRes('valR','uR',res.R,'Ω/m');
    setRes('valG','uG',res.G,'S/m');

    document.getElementById('formulaBody').innerHTML = formulaText(res).replace(/\n/g,'<br>');

    drawChart();

    // ---- Parámetros secundarios ----
    const omega = 2*Math.PI*res.f;
    const sp = secondaryParams(res.L,res.C,res.R,res.G,omega);
    updateZ0LockNote(sp);
    const vp = sp.beta>0 ? omega/sp.beta : 0;
    const lambda = sp.beta>0 ? 2*Math.PI/sp.beta : 0;
    const lambda0 = C_LIGHT/res.f;

    const eA = engNotation(sp.alpha);
    document.getElementById('valAlpha').textContent = eA.mantissa.toFixed(3);
    document.getElementById('uAlpha').textContent = eA.prefix+'Np/m';
    document.getElementById('valAlphaDB').textContent = (8.686*sp.alpha).toExponential(3);
    document.getElementById('valBeta').textContent = sp.beta.toExponential(3);
    const eG = engNotation(sp.gammaMag);
    document.getElementById('valGammaMag').textContent = eG.mantissa.toFixed(3);
    document.getElementById('uGammaMag').textContent = eG.prefix+'1/m';

    document.getElementById('valZ0Mag').textContent = sp.Z0mag.toFixed(2);
    document.getElementById('valZ0Phase').textContent = sp.Z0phase.toFixed(2);
    document.getElementById('valZ0Re').textContent = sp.Z0re.toFixed(2);
    document.getElementById('valZ0Im').textContent = sp.Z0im.toFixed(2);

    const eVp = engNotation(vp);
    document.getElementById('valVp').textContent = eVp.mantissa.toFixed(3);
    document.querySelector('#valVp').parentElement.querySelector('.sub').textContent = eVp.prefix+'m/s';
    document.getElementById('valVpFrac').textContent = (vp/C_LIGHT).toFixed(4);

    const eLam = engNotation(lambda);
    document.getElementById('valLambda').textContent = eLam.mantissa.toFixed(3);
    document.getElementById('uLambda').textContent = eLam.prefix+'m';
    const eLam0 = engNotation(lambda0);
    document.getElementById('valLambda0').textContent = eLam0.mantissa.toFixed(3);
    document.getElementById('uLambda0').textContent = eLam0.prefix+'m';

    const vpIdeal = C_LIGHT/Math.sqrt(res.diel.epsr);
    const Z0Ideal = Math.sqrt(res.L/res.C);
    document.getElementById('idealCompare').innerHTML =
      `Comparación con línea <b>sin pérdidas</b> equivalente (ec. 2-24 y √L/C): `+
      `Z₀ → <b>${Z0Ideal.toFixed(2)} Ω</b> (real pura) &nbsp;·&nbsp; `+
      `v<sub>p</sub> → <b>${engNotation(vpIdeal).str}m/s</b> = c/√ε<sub>r</sub>. `+
      `A medida que sube la frecuencia, Z₀ y v<sub>p</sub> calculados tienden a estos valores ideales — igual que en el Ejercicio 2-4.`;

    // longitud de línea y retardo
    const length = lengthFromSlider(state.lengthSliderVal);
    document.getElementById('lengthVal').textContent = length>=1000 ? (length/1000).toFixed(2)+' km' : length.toFixed(1)+' m';
    const td = vp>0 ? length/vp : 0;
    const eTd = engNotation(td);
    const totalDB = 8.686*sp.alpha*length;
    document.getElementById('delayReadout').innerHTML =
      `t<sub>d</sub> = l / v<sub>p</sub> = <b>${eTd.mantissa.toFixed(3)} ${eTd.prefix}s</b><br>`+
      `atenuación total ≈ <b>${totalDB.toExponential(2)} dB</b>`;

    drawSecondaryChart();

    // física compartida para la animación de onda (Etapa 3): se actualiza en cada input,
    // la animación la lee cuadro a cuadro sin necesidad de reiniciarse
    phys = { alpha: sp.alpha, beta: sp.beta, Z0mag: sp.Z0mag, Z0phase: sp.Z0phase*Math.PI/180,
             lambda: lambda, vp: vp, length: length, f: res.f,
             L: res.L, C: res.C };
    // aproximación sin pérdidas (sec. 2.8): Z0≈√(L/C), β≈ω√(LC) — usada sólo en Etapa 5
    phys.Z0ll = Math.sqrt(res.L/res.C);
    phys.betaLL = omega*Math.sqrt(res.L*res.C);
    phys.lambdaLL = phys.betaLL>0 ? 2*Math.PI/phys.betaLL : lambda;
    refreshLoad();
    refreshStub();
    refreshGen();

    document.getElementById('footnote').textContent =
      `Nota pedagógica: σd se estima a partir de tan δ mediante σd = ω·εr·ε0·tan δ, suponiendo tan δ constante con la frecuencia — misma simplificación usada en los ejercicios 2-2 y 2-3 del libro. Se asume μr = 1 para todos los conductores.`;
  }

  // render() se usa sólo cuando cambia la ESTRUCTURA (geometría): reconstruye sliders + recalcula todo.
  // Para cualquier otro cambio (dimensión, material, frecuencia, longitud) se llama updateAll() directamente,
  // así los sliders nunca se destruyen mientras el usuario los está arrastrando.
  function render(){
    document.querySelectorAll('.geo-card').forEach(el=>{
      el.classList.toggle('active', el.dataset.geo===state.geo);
    });
    refreshZ0SolveOptions();
    buildDimFields();
    updateAll();
  }

  // formula toggle
  document.getElementById('formulaToggle').onclick = function(){
    const body = document.getElementById('formulaBody');
    const open = body.classList.toggle('open');
    this.textContent = (open?'▾':'▸') + ' Ver fórmulas empleadas (Cuadros 2-1 / 2-2 / 2-3)';
  };

  window.addEventListener('resize', ()=>{ drawChart(); drawSecondaryChart(); drawEchoChart(); drawAbcdChart(); drawRoeZChart(); drawResonanceChart(); });

  // ---------- TABS (navegación por etapa) ----------
  let activeTab = 1;
  function switchTab(n){
    activeTab = n;
    document.querySelectorAll('.tab-btn').forEach(b=>{
      b.classList.toggle('active', +b.dataset.tab===n);
    });
    document.querySelectorAll('.tab-panel').forEach(p=>{
      p.classList.toggle('active', +p.dataset.tab===n);
    });
    // los canvas ocultos no conocen su ancho real hasta hacerse visibles: redibujar al cambiar
    if(n===1) drawChart();
    if(n===2) drawSecondaryChart();
    if(n===4) drawStubChart();
    if(n===5) drawEchoChart();
    if(n===6) drawAbcdChart();
    if(n===7) drawSmithChart();
    if(n===8) drawRoeZChart();
    if(n===9) drawResonanceChart();
  }
  document.querySelectorAll('.tab-btn').forEach(btn=>{
    btn.onclick = ()=> switchTab(+btn.dataset.tab);
  });
  switchTab(1);

  // botón "Copiar link de esta configuración" (Etapa: header) — la codificación/decodificación
  // vive en state-share.js; acá sólo se conecta el click, igual que cualquier otro control.
  document.getElementById('shareLinkBtn').onclick = function(){ copyShareLink(this); };

  // ---------- PANEL DE TESTS (modo desarrollador) ----------
  // Modelado en el mismo mecanismo que ya usa el Sim_MatyEns: el botón "🧪 Tests" arranca
  // oculto (nadie que abra el simulador para estudiar necesita verlo) y sólo se revela con
  // 5 clicks al badge de versión en menos de 2 segundos — un gesto que nadie hace por
  // accidente, pero fácil de recordar para quien esté armando/revisando el simulador.
  let verClickCount = 0, verClickTimer = null;
  function handleVerBadgeClick(){
    verClickCount++;
    if(verClickTimer) clearTimeout(verClickTimer);
    verClickTimer = setTimeout(()=>{ verClickCount=0; }, 2000);
    if(verClickCount>=5){
      verClickCount=0; clearTimeout(verClickTimer);
      const btn = document.getElementById('testHeaderBtn');
      const showing = btn.style.display!=='none';
      btn.style.display = showing?'none':'inline-flex';
      if(showing){
        const panel = document.getElementById('testPanel');
        if(panel) panel.style.display='none';
      }
    }
  }
  window.handleVerBadgeClick = handleVerBadgeClick;

  // testSuite/runAllTests "de verdad" viven en assets/tests.js (~cientos de líneas), que NO
  // se carga al arrancar la página — nadie que sólo esté estudiando con el simulador necesita
  // bajar ese peso extra. runAllTests() es su propio "loader": si tests.js todavía no cargó,
  // lo inyecta y se vuelve a llamar a sí misma apenas termina — en ese momento ya quedó
  // redefinida por la función real que trae tests.js, así que la 2da llamada sí ejecuta la
  // suite. Funciona sin importar qué botón se toque primero (mismo patrón que Sim_MatyEns).
  let testsScriptLoading = false;
  function runAllTests(){
    if(testsScriptLoading) return;
    testsScriptLoading = true;
    const s = document.createElement('script');
    s.src = 'assets/tests.js';
    s.onload = ()=>{ testsScriptLoading=false; runAllTests(); };
    s.onerror = ()=>{
      testsScriptLoading = false;
      const log = document.getElementById('testLog');
      if(log) log.textContent = 'No se pudo cargar assets/tests.js (¿se movió el archivo o se abrió sin las demás piezas de la carpeta?).';
    };
    document.head.appendChild(s);
  }
  window.runAllTests = runAllTests;

  function toggleTestPanelFromHeader(){
    const panel = document.getElementById('testPanel');
    if(!panel) return;
    panel.style.display = panel.style.display==='none' ? 'block' : 'none';
    if(panel.style.display==='block'){
      panel.scrollIntoView({behavior:'smooth', block:'nearest'});
      runAllTests();
    }
  }
  window.toggleTestPanelFromHeader = toggleTestPanelFromHeader;

  function toggleTestPanel(){
    const body = document.getElementById('testPanelBody');
    const icon = document.getElementById('tpToggleIcon');
    if(!body) return;
    const open = body.style.display!=='none';
    body.style.display = open?'none':'block';
    if(icon) icon.textContent = open?'▶':'▼';
  }
  window.toggleTestPanel = toggleTestPanel;

  function clearTestLog(){
    const log = document.getElementById('testLog');
    const grid = document.getElementById('testGrid');
    const summary = document.getElementById('testSummary');
    const badge = document.getElementById('tpBadge');
    if(log) log.textContent = 'Presioná "Ejecutar todos los tests" para comenzar...';
    if(grid) grid.innerHTML = '';
    if(summary) summary.innerHTML = '';
    if(badge){ badge.textContent='—'; badge.style.color=''; badge.style.background=''; }
  }
  window.clearTestLog = clearTestLog;

  render();
  requestAnimationFrame(waveFrame); // arranca la animación de la onda (Etapa 3), independiente de render()
