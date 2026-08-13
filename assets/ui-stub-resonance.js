/*
 * Simulador de líneas de transmisión — v1.18
 * Módulo: ui-stub-resonance.js
 * UI de stub sin pérdidas (Etapa 5) y resonancia / factor Q (Etapa 10).
 *
 * Este archivo se ejecuta como <script> clásico (no ES module) junto a los
 * demás módulos de /assets, en el orden indicado en index.html. Las variables
 * y funciones declaradas a nivel superior (let/const/function) se comparten
 * entre todos estos archivos porque el navegador las ejecuta en el mismo
 * ámbito léxico global — igual que el <script> único de la v1.17.
 */
  // ---------- UI: STUB SIN PÉRDIDAS (Etapa 5) ----------
  const stubCardsEl = document.getElementById('stubCards');
  stubCardsEl.querySelectorAll('.load-card').forEach(card=>{
    card.onclick = ()=>{
      state.stubMode = card.dataset.mode;
      stubCardsEl.querySelectorAll('.load-card').forEach(c=>c.classList.toggle('active', c===card));
      refreshStub();
    };
  });
  stubCardsEl.querySelector(`[data-mode="${state.stubMode}"]`).classList.add('active');

  const stubLenSlider = document.getElementById('stubLenSlider');
  stubLenSlider.value = state.stubLenFrac;
  const stubLenValEl = document.getElementById('stubLenVal');
  stubLenSlider.oninput = ()=>{
    state.stubLenFrac = +stubLenSlider.value;
    refreshStub();
  };

  document.querySelectorAll('#resonNCards .load-card').forEach(card=>{
    card.onclick = ()=>{
      state.resonN = +card.dataset.n;
      document.querySelectorAll('#resonNCards .load-card').forEach(c=>c.classList.toggle('active', c===card));
      state.stubLenFrac = state.resonN*25; // sincroniza con el slider de la Etapa 5 (misma fuente de estado)
      stubLenSlider.value = state.stubLenFrac;
      refreshStub();
    };
  });
  document.querySelector(`#resonNCards [data-n="${state.resonN}"]`).classList.add('active');

  let stubPhys = null; // { l, Xi, type, Leq, Ceq }

  function refreshStub(){
    if(!phys) return;
    const frac = state.stubLenFrac/100; // fracción de λ
    stubLenValEl.textContent = frac.toFixed(2)+'λ';
    const betaL = 2*Math.PI*frac; // β·l = 2π·(l/λ), independiente de la frecuencia real
    const Z0 = phys.Z0ll;
    const omega = 2*Math.PI*phys.f;
    let Xi;
    if(state.stubMode==='short'){
      Xi = Z0*Math.tan(betaL);
    } else {
      const c = Math.tan(betaL);
      // -Z0·cot(βl) = -Z0/tan(βl): al acercarse c a 0 por el lado positivo (l→0+, el único
      // alcanzable ya que l no puede ser negativa), el límite es -Z0/c → -∞ (capacitivo), no +∞.
      // La rama anterior (c>=0 ? +1e9 : -1e9) tenía el signo invertido, lo que producía un salto
      // de signo discontinuo exactamente en l=0 (mostraba inductivo en vez de capacitivo) —
      // corregido para que coincida con el límite real y con los valores vecinos del slider.
      Xi = Math.abs(c) < 1e-9 ? (c>=0?-1e9:1e9) : -Z0/c; // -Z0·cot(βl), evita división por 0 exacto
    }
    const CLAMP = Z0*30;
    if(Xi>CLAMP) Xi=CLAMP; if(Xi<-CLAMP) Xi=-CLAMP;
    const l = frac*phys.lambdaLL;
    let type, Leq=null, Ceq=null;
    if(Xi>=0){ type='inductive'; Leq = Xi/omega; }
    else { type='capacitive'; Ceq = -1/(omega*Xi); }
    stubPhys = { frac, betaL, Z0, Xi, l, type, Leq, Ceq };
    updateStubDOM();
    drawStubDiagram();
    drawStubChart();
    refreshResonance(); // depende de stubPhys.l y de state.stubMode: se encadena acá, mismo criterio de siempre
  }

  function updateStubDOM(){
    if(!stubPhys) return;
    const rt = document.getElementById('reactanceType');
    rt.className = 'reactance-type '+stubPhys.type;
    rt.textContent = stubPhys.type==='inductive' ? 'Reactancia INDUCTIVA' : 'Reactancia CAPACITIVA';
    document.getElementById('valXi').textContent = (stubPhys.type==='inductive'?'+j':'−j')+Math.abs(stubPhys.Xi).toFixed(2);
    if(stubPhys.type==='inductive'){
      const e = engNotation(stubPhys.Leq);
      document.getElementById('valEquiv').textContent = e.mantissa.toFixed(3);
      document.getElementById('uEquiv').textContent = e.prefix+'H  (inductor)';
    } else {
      const e = engNotation(stubPhys.Ceq);
      document.getElementById('valEquiv').textContent = e.mantissa.toFixed(3);
      document.getElementById('uEquiv').textContent = e.prefix+'F  (capacitor)';
    }
    document.getElementById('losslessNote').innerHTML =
      `Aproximación sin pérdidas: Z₀ ≈ <b>${phys.Z0ll.toFixed(2)} Ω</b> (real pura) &nbsp;·&nbsp; `+
      `Z₀ con pérdidas (Etapa 2): <b>${phys.Z0mag.toFixed(2)} Ω</b>. `+
      (Math.abs(phys.Z0ll-phys.Z0mag)/phys.Z0ll > 0.05
        ? 'Difieren más de un 5% a esta frecuencia — la aproximación sin pérdidas es menos precisa acá.'
        : 'Muy cercanas a esta frecuencia — la aproximación sin pérdidas es razonable.');
  }

  function drawStubDiagram(){
    const svg = document.getElementById('stubDiagram');
    if(!svg || !stubPhys) return;
    const W=260,H=160;
    const lineY1=60, lineY2=90, x0=20, x1=150;
    let content = `<line x1="${x0}" y1="${lineY1}" x2="${x1}" y2="${lineY1}" stroke="var(--copper)" stroke-width="3"/>
                   <line x1="${x0}" y1="${lineY2}" x2="${x1}" y2="${lineY2}" stroke="var(--copper)" stroke-width="3"/>`;
    if(state.stubMode==='short'){
      content += `<line x1="${x1}" y1="${lineY1}" x2="${x1}" y2="${lineY2}" stroke="var(--copper-bright)" stroke-width="4"/>`;
    } else {
      content += `<circle cx="${x1}" cy="${lineY1}" r="2.5" fill="var(--copper-bright)"/><circle cx="${x1}" cy="${lineY2}" r="2.5" fill="var(--copper-bright)"/>`;
    }
    content += `<text x="${(x0+x1)/2}" y="${lineY1-10}" fill="var(--text-dim)" font-size="9" text-anchor="middle" font-family="JetBrains Mono">l = ${stubPhys.frac.toFixed(2)}λ</text>`;
    content += `<text x="${(x0+x1)/2}" y="${lineY2+22}" fill="var(--text-dim)" font-size="8" text-anchor="middle" font-family="JetBrains Mono">${state.stubMode==='short'?'corto circuito':'circuito abierto'}</text>`;

    // flecha "equivalente a"
    content += `<line x1="${x1+15}" y1="75" x2="${x1+35}" y2="75" stroke="var(--text-dim)" stroke-width="1.5" marker-end="url(#arrowStub)"/>`;
    content += `<defs><marker id="arrowStub" markerWidth="6" markerHeight="6" refX="5" refY="3" orient="auto"><path d="M0,0 L6,3 L0,6 z" fill="var(--text-dim)"/></marker></defs>`;

    const cx = 210, cy=75;
    if(stubPhys.type==='inductive'){
      let coil='';
      for(let i=0;i<4;i++){ coil += `<path d="M${cx-24+i*12},${cy} a6,10 0 0 1 12,0" fill="none" stroke="var(--copper-bright)" stroke-width="2.5"/>`; }
      content += `<line x1="${cx-36}" y1="${cy}" x2="${cx-24}" y2="${cy}" stroke="var(--copper-bright)" stroke-width="2.5"/>`;
      content += coil;
      content += `<line x1="${cx+24}" y1="${cy}" x2="${cx+36}" y2="${cy}" stroke="var(--copper-bright)" stroke-width="2.5"/>`;
      content += `<text x="${cx}" y="${cy+28}" fill="var(--copper-bright)" font-size="9" text-anchor="middle" font-family="JetBrains Mono">L</text>`;
    } else {
      content += `<line x1="${cx-36}" y1="${cy}" x2="${cx-6}" y2="${cy}" stroke="var(--dielectric)" stroke-width="2.5"/>`;
      content += `<line x1="${cx-6}" y1="${cy-16}" x2="${cx-6}" y2="${cy+16}" stroke="var(--dielectric)" stroke-width="2.5"/>`;
      content += `<line x1="${cx+6}" y1="${cy-16}" x2="${cx+6}" y2="${cy+16}" stroke="var(--dielectric)" stroke-width="2.5"/>`;
      content += `<line x1="${cx+6}" y1="${cy}" x2="${cx+36}" y2="${cy}" stroke="var(--dielectric)" stroke-width="2.5"/>`;
      content += `<text x="${cx}" y="${cy+28}" fill="var(--dielectric)" font-size="9" text-anchor="middle" font-family="JetBrains Mono">C</text>`;
    }
    svg.innerHTML = content;
  }

  function drawStubChart(){
    const canvas = document.getElementById('chartStub');
    if(!canvas || !stubPhys) return;
    const ctx = canvas.getContext('2d');
    const W = canvas.clientWidth || 460;
    const H = 220;
    canvas.width=W*2; canvas.height=H*2;
    ctx.setTransform(2,0,0,2,0,0);
    ctx.clearRect(0,0,W,H);

    const padL=34, padR=10, padT=10, padB=22;
    const plotW=W-padL-padR, plotH=H-padT-padB;
    const xMax=1.5; // en λ
    const yMax=6;   // Xi/Z0 clamp visual
    const yMid = padT+plotH/2;
    const xPos = frac => padL+plotW*(frac/xMax);
    const yPos = ratio => yMid - (plotH/2)*(Math.max(-yMax,Math.min(yMax,ratio))/yMax);

    // fondos de región inductiva/capacitiva
    ctx.fillStyle='#C97B4A12';
    ctx.fillRect(padL,padT,plotW,plotH/2);
    ctx.fillStyle='#5EC9C012';
    ctx.fillRect(padL,padT+plotH/2,plotW,plotH/2);

    // eje central
    ctx.strokeStyle='#2C3E52'; ctx.lineWidth=1;
    ctx.beginPath(); ctx.moveTo(padL,yMid); ctx.lineTo(padL+plotW,yMid); ctx.stroke();

    // asíntotas
    ctx.strokeStyle='#3A4D5F'; ctx.setLineDash([2,3]);
    [0.25,0.75,1.25].forEach(f=>{ const x=xPos(f); ctx.beginPath(); ctx.moveTo(x,padT); ctx.lineTo(x,padT+plotH); ctx.stroke(); });
    [0.5,1.0,1.5].forEach(f=>{ const x=xPos(f); ctx.beginPath(); ctx.moveTo(x,padT); ctx.lineTo(x,padT+plotH); ctx.stroke(); });
    ctx.setLineDash([]);

    function plotFn(fn, color, dashed){
      ctx.strokeStyle=color; ctx.lineWidth=2;
      if(dashed) ctx.setLineDash([4,3]);
      const N=600;
      let started=false;
      for(let k=0;k<=N;k++){
        const frac = xMax*k/N;
        const val = fn(frac);
        const x = xPos(frac);
        const y = yPos(val);
        if(!isFinite(val) || Math.abs(val)>yMax*1.6){
          if(started){ ctx.stroke(); started=false; } // cierra la rama actual: sin esto, el próximo beginPath() la borraba
          continue;
        }
        if(!started){ ctx.beginPath(); ctx.moveTo(x,y); started=true; } else { ctx.lineTo(x,y); }
      }
      if(started) ctx.stroke(); // la última rama termina junto con el bucle, no con una asíntota
      ctx.setLineDash([]);
    }
    plotFn(f=>Math.tan(2*Math.PI*f), '#6FB7E0', state.stubMode!=='short');
    plotFn(f=>{ const c=Math.tan(2*Math.PI*f); return Math.abs(c)<1e-9? NaN : -1/c; }, '#5EC9C0', state.stubMode!=='open');

    // punto actual
    const curRatio = stubPhys.Xi/stubPhys.Z0;
    const cx = xPos(stubPhys.frac), cy = yPos(curRatio);
    ctx.fillStyle='#E0B34D';
    ctx.beginPath(); ctx.arc(cx,cy,4,0,2*Math.PI); ctx.fill();
    ctx.strokeStyle='#E0B34D'; ctx.setLineDash([2,2]); ctx.lineWidth=1;
    ctx.beginPath(); ctx.moveTo(cx,padT); ctx.lineTo(cx,padT+plotH); ctx.stroke();
    ctx.setLineDash([]);

    // ejes
    ctx.fillStyle='#8FA0AF'; ctx.font='9px JetBrains Mono'; ctx.textAlign='center';
    [0,0.25,0.5,0.75,1.0,1.25,1.5].forEach(f=>{ ctx.fillText(f.toFixed(2)+'λ', xPos(f), H-6); });
    ctx.textAlign='left';
    ctx.fillText('inductiva', 4, padT+12);
    ctx.fillText('capacitiva', 4, padT+plotH-4);
  }

  // ---------- ETAPA 10: resonancia, factor Q (sec. 2.17) ----------
  let resonPhys = null;

  function refreshResonance(){
    if(!phys || !stubPhys) return;
    const n = state.resonN;
    // longitud resonante a la frecuencia ACTUAL, con el mismo β "sin pérdidas" que usa el resto de
    // la carta/stub (Etapa 5/8) para definir longitudes — coherente con cómo ya se calcula stubPhys.l
    // longitud resonante: se usa la λ REAL (con pérdidas, misma β que usa el barrido de la
    // curva más abajo) en vez de lambdaLL (λ sin pérdidas). Con lambdaLL, β(f0)·lRes no daba
    // exactamente n·π/2 salvo en el límite sin pérdidas — a bajas frecuencias (ej. el default de
    // 1kHz, tras corregirse en v1.19) la discrepancia entre β real y β sin pérdidas llega a ~22%,
    // y el pico verdadero de |Zi(f)| terminaba ~35% por debajo de la f0 etiquetada. Usando
    // phys.lambda (=2π/phys.beta, calculada con la MISMA β que se usa para definir "f0" como "la
    // frecuencia actual"), β(f0)·lRes = n·π/2 exacto por construcción, así que el pico cae
    // exactamente en f0 sin importar el régimen.
    const lRes = n*0.25*phys.lambda;
    const gl = {re: phys.alpha*lRes, im: phys.beta*lRes}; // acá SÍ con el γ real (con pérdidas): es lo que define Q
    const tanh_gl = cDiv(cSinh(gl), cCosh(gl));
    const Z0c = {re: loadPhys ? loadPhys.Z0c.re : phys.Z0mag, im: loadPhys ? loadPhys.Z0c.im : 0};
    const Zi = state.stubMode==='short' ? cMul(Z0c, tanh_gl) : cDiv(Z0c, tanh_gl);
    const Q = phys.beta/(2*phys.alpha); // ec. 2-114 — no depende de n
    const f0 = phys.f;
    const bw = Q>0 ? f0/Q : 0;
    resonPhys = { n, lRes, Zi, Q, f0, bw };
    updateResonDOM();
    drawResonanceChart();
  }

  function updateResonDOM(){
    if(!resonPhys) return;
    document.getElementById('valResonF0').textContent = fmtFreq(resonPhys.f0);
    document.getElementById('valResonQ').textContent = resonPhys.Q.toFixed(1);
    document.getElementById('valResonZi').textContent = engNotation(cAbs(resonPhys.Zi)).str+'Ω';
    document.getElementById('valResonBW').textContent = engNotation(resonPhys.bw).str+'Hz';
    const parallel = state.stubMode==='short';
    document.getElementById('resonTermNote').innerHTML =
      `Terminación actual (Etapa 5): <b>${state.stubMode==='short'?'corto circuito':'circuito abierto'}</b> → equivalente a un RLC `+
      `<b>${parallel?'paralelo':'serie'}</b> (fig. 2-47${parallel?'b':'a'}): ${parallel?'alta':'baja'} impedancia justo en resonancia. `+
      `l = ${resonPhys.n}·λ/4 = ${engNotation(resonPhys.lRes).str}m.`;
  }

  function drawResonanceChart(){
    const canvas = document.getElementById('chartResonance');
    if(!canvas || !resonPhys || !phys) return;
    const ctx = canvas.getContext('2d');
    const W = canvas.clientWidth || 460;
    const H = 170;
    canvas.width=W*2; canvas.height=H*2;
    ctx.setTransform(2,0,0,2,0,0);
    ctx.clearRect(0,0,W,H);

    const padL=46, padR=12, padT=12, padB=22;
    const plotW=W-padL-padR, plotH=H-padT-padB;
    const f0 = resonPhys.f0;
    const halfSpan = Math.max(f0*8/Math.max(resonPhys.Q,4), f0*0.02); // más angosto cuanto mayor Q; piso del 2%
    const fLo = Math.max(f0-halfSpan, f0*0.01), fHi = f0+halfSpan;
    const N=140;
    const Z0c = loadPhys ? loadPhys.Z0c : {re:phys.Z0mag,im:0};
    const vals=[];
    for(let k=0;k<=N;k++){
      const f = fLo + (fHi-fLo)*k/N;
      const sp = physAtFreq(f);
      const gl = {re: sp.alpha*resonPhys.lRes, im: sp.beta*resonPhys.lRes};
      const th = cDiv(cSinh(gl), cCosh(gl));
      const Zi = state.stubMode==='short' ? cMul(Z0c, th) : cDiv(Z0c, th);
      vals.push(cAbs(Zi));
    }
    const vMax = Math.max(...vals.filter(isFinite));

    ctx.strokeStyle='#24344470'; ctx.lineWidth=1;
    for(let g=0; g<=4; g++){
      const y = padT+plotH*g/4;
      ctx.beginPath(); ctx.moveTo(padL,y); ctx.lineTo(padL+plotW,y); ctx.stroke();
    }
    ctx.strokeStyle='#2C3E52';
    ctx.beginPath(); ctx.moveTo(padL,padT+plotH); ctx.lineTo(padL+plotW,padT+plotH); ctx.stroke();

    ctx.strokeStyle='#E0B34D'; ctx.lineWidth=2; ctx.beginPath();
    vals.forEach((v,k)=>{
      const x = padL+plotW*k/N, y = padT+plotH*(1-Math.min(v,vMax)/vMax);
      k===0 ? ctx.moveTo(x,y) : ctx.lineTo(x,y);
    });
    ctx.stroke();

    const f0x = padL+plotW*(f0-fLo)/(fHi-fLo);
    ctx.strokeStyle='#8FA0AF'; ctx.setLineDash([2,2]); ctx.lineWidth=1;
    ctx.beginPath(); ctx.moveTo(f0x,padT); ctx.lineTo(f0x,padT+plotH); ctx.stroke();
    ctx.setLineDash([]);

    ctx.fillStyle='#8FA0AF'; ctx.font='9px JetBrains Mono'; ctx.textAlign='center';
    ctx.fillText('f₀', f0x, padT-2<10?12:padT-2);
    ctx.textAlign='left'; ctx.fillText(fmtFreq(fLo), padL, H-6);
    ctx.textAlign='right'; ctx.fillText(fmtFreq(fHi), padL+plotW, H-6);
    ctx.textAlign='right';
    ctx.fillText(engNotation(vMax).str+'Ω', padL-4, padT+8);
    ctx.fillText('0', padL-4, padT+plotH+3);
  }

