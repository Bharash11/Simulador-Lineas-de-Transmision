/*
 * Simulador de líneas de transmisión — v1.18
 * Módulo: ui-generator-abcd.js
 * UI de generador Vg/Zg (Etapa 6), matriz ABCD y V(z)/I(z) (Etapa 7), pérdidas y eficiencia (Etapa 9).
 *
 * Este archivo se ejecuta como <script> clásico (no ES module) junto a los
 * demás módulos de /assets, en el orden indicado en index.html. Las variables
 * y funciones declaradas a nivel superior (let/const/function) se comparten
 * entre todos estos archivos porque el navegador las ejecuta en el mismo
 * ámbito léxico global — igual que el <script> único de la v1.17.
 */
  // ---------- UI: GENERADOR Vg, Zg (Etapa 6) ----------
  const genVgSlider = document.getElementById('genVgSlider');
  genVgSlider.value = state.genVg;
  const genVgValEl = document.getElementById('genVgVal');
  genVgValEl.textContent = state.genVg.toFixed(1)+' V';
  genVgSlider.oninput = ()=>{
    state.genVg = +genVgSlider.value;
    genVgValEl.textContent = state.genVg.toFixed(1)+' V';
    refreshGen();
  };

  const genCardsEl = document.getElementById('genCards');
  const customGenFieldsEl = document.getElementById('customGenFields');

  function buildCustomGenFields(){
    customGenFieldsEl.innerHTML='';
    if(state.genMode!=='custom') return;
    const defs = [
      {key:'genR', label:'R_g (parte resistiva)', min:0, max:500, step:1, unit:'Ω'},
      {key:'genX', label:'X_g (parte reactiva, + inductiva / − capacitiva)', min:-300, max:300, step:1, unit:'Ω'},
    ];
    defs.forEach(def=>{
      const row = document.createElement('div');
      row.className='field-row';
      row.innerHTML = `<label>${def.label} <span class="val">${state[def.key].toFixed(0)} ${def.unit}</span></label>
        <input type="range" min="${def.min}" max="${def.max}" step="${def.step}" value="${state[def.key]}">`;
      const input = row.querySelector('input');
      const valSpan = row.querySelector('.val');
      input.oninput = ()=>{
        state[def.key] = +input.value;
        valSpan.textContent = state[def.key].toFixed(0)+' '+def.unit;
        refreshGen();
      };
      customGenFieldsEl.appendChild(row);
    });
  }

  genCardsEl.querySelectorAll('.load-card').forEach(card=>{
    card.onclick = ()=>{
      state.genMode = card.dataset.mode;
      genCardsEl.querySelectorAll('.load-card').forEach(c=>c.classList.toggle('active', c===card));
      buildCustomGenFields();
      refreshGen();
    };
  });
  genCardsEl.querySelector(`[data-mode="${state.genMode}"]`).classList.add('active');
  buildCustomGenFields();

  let genPhys = null;

  function refreshGen(){
    if(!phys || !loadPhys) return;
    const Z0c = loadPhys.Z0c, Zi = loadPhys.Zi;
    let Zg;
    if(state.genMode==='matched'){
      Zg = Z0c;
    } else if(state.genMode==='short'){
      Zg = {re:0, im:0};
    } else if(state.genMode==='open'){
      Zg = {re:1e9, im:0};
    } else {
      Zg = {re:state.genR, im:state.genX};
    }
    const rhoG = cDiv(cSub(Zg,Z0c), cAdd(Zg,Z0c));
    const rhoGMag = cAbs(rhoG);

    // divisor de tensión: Vi = Vg·Zi/(Zg+Zi); Ii = Vi/Zi; Pi = ½Re(Vi·Ii*)
    const Vg = {re:state.genVg, im:0};
    const Vi = cDiv(cMul(Vg,Zi), cAdd(Zg,Zi));
    const Ii = cDiv(Vi, Zi);
    const Pi = 0.5*(Vi.re*Ii.re + Vi.im*Ii.im); // Re(Vi·conj(Ii))

    // Potencia disponible exacta cuando Zg=Z0=ZL (todos iguales, aunque Z0 sea complejo): con
    // Zi=Zg=Z0c, Vi=Vg/2 y Pi=½Re(Vi·conj(Ii))=(Vg²/8)·Re(Z0c)/|Z0c|². La versión anterior usaba
    // Vg²/(8·|Z0|), válida sólo si Z0 es real — con Z0 complejo (como es siempre en esta app, ya
    // que la línea tiene pérdidas) esa fórmula hace que el cociente Pi/PiIdeal nunca llegue a 100%
    // ni en el caso perfectamente acoplado: da exactamente cos(∠Z0) en vez de 1. Corregido acá.
    const Z0normSq = Z0c.re*Z0c.re + Z0c.im*Z0c.im;
    const PiIdeal = (state.genVg*state.genVg)/8 * (Z0c.re/Z0normSq);
    const ratio = PiIdeal>0 ? Pi/PiIdeal : 0;

    const roundTripMag = rhoGMag * cAbs(loadPhys.rhoExp); // |ρ|·|ρg|·e^(-2αl)

    const matched = rhoGMag<0.01 && loadPhys.rhoMag<0.01;

    genPhys = { Zg, rhoG, rhoGMag, rhoGPhase: Math.atan2(rhoG.im,rhoG.re)*180/Math.PI,
                Vi, Ii, ViMag: cAbs(Vi), IiMag: cAbs(Ii), Pi, PiIdeal, ratio, roundTripMag, matched };
    updateGenDOM();
    drawGenDiagram();
    drawEchoChart();
    refreshAbcd(); // depende de genPhys.Vi/Ii: se encadena acá para que nunca quede desactualizado
  }

  function fmtPower(w){
    const e = engNotation(w);
    return e.mantissa.toFixed(3)+' '+e.prefix+'W';
  }

  function updateGenDOM(){
    if(!genPhys) return;
    const badge = document.getElementById('genBadge');
    if(genPhys.matched){
      badge.className='reactance-type capacitive';
      badge.textContent='Generador acoplado — sin reflexión de vuelta';
    } else {
      badge.className='reactance-type inductive';
      badge.textContent='Generador desacoplado — hay eco de vuelta hacia la carga';
    }
    document.getElementById('genSummary').innerHTML =
      `V<sub>g</sub> = <b>${state.genVg.toFixed(1)} V</b> (interna, fig. 2-27)<br>`+
      `Z<sub>i</sub> visto por el generador (Etapa 4) = <b>${cAbs(loadPhys.Zi).toFixed(2)} Ω</b><br>`+
      `condición ideal: Z<sub>g</sub> = Z₀ = Z<sub>L</sub> → máxima potencia entregada, sin ecos`;

    document.getElementById('valZg').textContent =
      state.genMode==='open' ? '∞ (abierto)' :
      state.genMode==='short' ? '0 (corto)' :
      `${genPhys.Zg.re.toFixed(1)} ${genPhys.Zg.im>=0?'+':'−'} j${Math.abs(genPhys.Zg.im).toFixed(1)}`;
    document.getElementById('valRhoGMag').textContent = genPhys.rhoGMag.toFixed(3);
    document.getElementById('valRhoGPhase').textContent = genPhys.rhoGPhase.toFixed(1);
    document.getElementById('valRoundTrip').textContent = genPhys.roundTripMag.toExponential(2);

    document.getElementById('valGenVi').textContent = genPhys.ViMag.toFixed(3);
    document.getElementById('valGenIi').textContent = genPhys.IiMag.toFixed(4);
    document.getElementById('valGenPi').textContent = fmtPower(genPhys.Pi);
    document.getElementById('valGenRatio').textContent = (genPhys.ratio*100).toFixed(1)+'%';
  }

  function drawGenDiagram(){
    const svg = document.getElementById('genDiagram');
    if(!svg || !genPhys) return;
    const W=280,H=150;
    const y=70, x0=20, xg=70, x1=110, x2=220;
    let content = '';
    // fuente Vg
    content += `<circle cx="${x0+18}" cy="${y}" r="18" fill="none" stroke="var(--copper-bright)" stroke-width="2"/>`;
    content += `<text x="${x0+18}" y="${y+4}" fill="var(--copper-bright)" font-size="11" text-anchor="middle" font-family="JetBrains Mono">V${'\u2098'}</text>`;
    content += `<line x1="${x0+36}" y1="${y}" x2="${xg}" y2="${y}" stroke="var(--text-dim)" stroke-width="2"/>`;
    // Zg (resistor box)
    content += `<rect x="${xg}" y="${y-10}" width="30" height="20" fill="none" stroke="var(--field-h)" stroke-width="2"/>`;
    content += `<text x="${xg+15}" y="${y+4}" fill="var(--field-h)" font-size="9" text-anchor="middle" font-family="JetBrains Mono">Zg</text>`;
    content += `<line x1="${xg+30}" y1="${y}" x2="${x1}" y2="${y}" stroke="var(--text-dim)" stroke-width="2"/>`;
    // linea (box that represents the whole transmission line seen as Zi)
    content += `<rect x="${x1}" y="${y-22}" width="${x2-x1}" height="44" fill="none" stroke="var(--copper)" stroke-width="2" stroke-dasharray="5,3"/>`;
    content += `<text x="${(x1+x2)/2}" y="${y-28}" fill="var(--text-dim)" font-size="9" text-anchor="middle" font-family="JetBrains Mono">línea, longitud l</text>`;
    content += `<text x="${(x1+x2)/2}" y="${y+5}" fill="var(--copper-bright)" font-size="10" text-anchor="middle" font-family="JetBrains Mono">Zi</text>`;
    // ZL at the end
    content += `<line x1="${x2}" y1="${y}" x2="${x2+30}" y2="${y}" stroke="var(--text-dim)" stroke-width="2"/>`;
    content += `<rect x="${x2+30}" y="${y-10}" width="20" height="20" fill="none" stroke="var(--dielectric)" stroke-width="2"/>`;
    content += `<text x="${x2+40}" y="${y+4}" fill="var(--dielectric)" font-size="9" text-anchor="middle" font-family="JetBrains Mono">ZL</text>`;
    // return wire (bottom)
    content += `<line x1="${x0+18}" y1="${y+18}" x2="${x0+18}" y2="${y+40}" stroke="var(--text-dim)" stroke-width="2"/>`;
    content += `<line x1="${x0+18}" y1="${y+40}" x2="${x2+40}" y2="${y+40}" stroke="var(--text-dim)" stroke-width="2"/>`;
    content += `<line x1="${x2+40}" y1="${y+40}" x2="${x2+40}" y2="${y+10}" stroke="var(--text-dim)" stroke-width="2"/>`;
    // marcador de eco si desacoplado
    if(!genPhys.matched){
      content += `<text x="${(x1+x2)/2}" y="${y+34}" fill="var(--amber)" font-size="8" text-anchor="middle" font-family="JetBrains Mono">↔ ecos entre extremos</text>`;
    }
    svg.innerHTML = content;
  }

  function drawEchoChart(){
    const canvas = document.getElementById('chartEcho');
    if(!canvas || !genPhys) return;
    const ctx = canvas.getContext('2d');
    const W = canvas.clientWidth || 460;
    const H = 150;
    canvas.width=W*2; canvas.height=H*2;
    ctx.setTransform(2,0,0,2,0,0);
    ctx.clearRect(0,0,W,H);

    const padL=34, padR=10, padT=10, padB=24;
    const plotW=W-padL-padR, plotH=H-padT-padB;
    const N=7; // ecos 0..6
    const r = Math.min(genPhys.roundTripMag, 1);
    const vals = []; for(let n=0;n<N;n++) vals.push(Math.pow(r,n));

    ctx.strokeStyle='#2C3E52'; ctx.lineWidth=1;
    ctx.beginPath(); ctx.moveTo(padL,padT+plotH); ctx.lineTo(padL+plotW,padT+plotH); ctx.stroke();

    const barW = plotW/N*0.6, gap = plotW/N;
    vals.forEach((v,i)=>{
      const x = padL + gap*i + (gap-barW)/2;
      const h = plotH*v;
      ctx.fillStyle = i===0 ? '#C97B4A' : '#E0B34D';
      ctx.fillRect(x, padT+plotH-h, barW, h);
    });

    ctx.fillStyle='#8FA0AF'; ctx.font='9px JetBrains Mono'; ctx.textAlign='center';
    vals.forEach((v,i)=>{
      const x = padL + gap*i + gap/2;
      ctx.fillText(i===0 ? 'original' : 'eco '+i, x, H-8);
    });
    ctx.textAlign='right';
    ctx.fillText('1.0', padL-4, padT+8);
    ctx.fillText('0', padL-4, padT+plotH+3);
  }

  // ---------- UI: MATRIZ ABCD Y V(z)/I(z) (Etapa 7) ----------
  const abcdZSlider = document.getElementById('abcdZSlider');
  abcdZSlider.value = state.abcdZFrac;
  abcdZSlider.oninput = ()=>{
    state.abcdZFrac = +abcdZSlider.value;
    refreshAbcd();
  };

  let abcdPhys = null;

  function fmtComplex(c, dec){
    dec = dec===undefined?2:dec;
    const re = Math.abs(c.re)<Math.pow(10,-dec)/2 ? 0 : c.re; // evita el "-0.0000" feo por error de redondeo
    return `${re.toFixed(dec)} ${c.im>=0?'+':'−'} j${Math.abs(c.im).toFixed(dec)}`;
  }

  function refreshAbcd(){
    if(!phys || !loadPhys || !genPhys) return;
    const Z0c = loadPhys.Z0c;
    const gl = {re: phys.alpha*phys.length, im: phys.beta*phys.length};
    const coshGl = cCosh(gl), sinhGl = cSinh(gl);
    // con αl muy grande (línea larguísima + mucha pérdida + frecuencia muy alta, combinados)
    // cosh/sinh desbordan a Infinity en punto flotante (>~e^709), y de ahí en más todo el resto
    // de la cadena (A,B,C,D,Vz,Iz,Zz y luego la Etapa 9) se vuelve NaN/Infinity sin explicación.
    // Se detecta acá una sola vez y se usa para mostrar un mensaje claro en vez de esos valores
    // crudos — no se reescribe la fórmula cosh/sinh en sí, que es correcta y ya está validada
    // para el rango normal (se probó exacta hasta αl≈2.9 sin problema).
    const overflow = !isFinite(coshGl.re) || !isFinite(coshGl.im) || !isFinite(sinhGl.re) || !isFinite(sinhGl.im);
    const A = coshGl, D = coshGl;
    const B = cMul(Z0c, sinhGl);
    const C = cDiv(sinhGl, Z0c);

    // chequeo de consistencia: V(z=l) e I(z=l) calculados con las fórmulas de esta etapa
    // deben coincidir con VL=IL·ZL de la Etapa 4 (misma física, otro camino algebraico)
    const VLcheck = cSub(cMul(genPhys.Vi, coshGl), cMul(cMul(genPhys.Ii,Z0c), sinhGl));
    const ILcheck = cSub(cMul(genPhys.Ii, coshGl), cMul(cDiv(genPhys.Vi,Z0c), sinhGl));
    const ZLcheck = cDiv(VLcheck, ILcheck);
    const ZLreal = loadPhys.ZL;
    // circuito abierto (ZL≈∞, aproximado en la Etapa 4 como 1e9Ω): ILcheck da correctamente
    // un valor ~0 A, pero dividir VLcheck/ILcheck para comparar contra ZLreal amplifica el
    // ruido de punto flotante de esa corriente casi nula a un número sin sentido (detectado
    // por tests/regression.mjs al agregarse el caso 'open' en v1.22) — en ese caso se compara la
    // corriente directamente contra una escala de corriente característica de la línea
    // (|Vi|/|Z0|), en vez de comparar la impedancia derivada de dividir por casi-cero.
    let mismatch, consistent;
    const openLike = cAbs(ZLreal) > 1e6;
    if(openLike){
      const Iscale = Math.max(1e-12, cAbs(genPhys.Vi)/cAbs(Z0c));
      mismatch = cAbs(ILcheck) / Iscale;
      consistent = mismatch < 0.01;
    } else {
      mismatch = cAbs(cSub(ZLcheck, ZLreal)) / Math.max(1, cAbs(ZLreal));
      consistent = mismatch < 0.01;
    }

    // posición z elegida por el usuario
    const zFrac = state.abcdZFrac/100;
    const z = phys.length*zFrac;
    const gz = {re: phys.alpha*z, im: phys.beta*z};
    const coshGz = cCosh(gz), sinhGz = cSinh(gz);
    const Vz = cSub(cMul(genPhys.Vi, coshGz), cMul(cMul(genPhys.Ii,Z0c), sinhGz));
    const Iz = cSub(cMul(genPhys.Ii, coshGz), cMul(cDiv(genPhys.Vi,Z0c), sinhGz));
    const Zz = cDiv(Vz, Iz);

    abcdPhys = { A, B, C, D, gl, VLcheck, ILcheck, ZLcheck, consistent, mismatch, openLike,
                 z, zFrac, Vz, Iz, Zz, overflow };
    updateAbcdDOM();
    drawAbcdChart();
    refreshP9(); // depende de abcdPhys.VLcheck/ILcheck y genPhys.Pi: se encadena acá, mismo criterio que las demás etapas
  }

  function updateAbcdDOM(){
    if(!abcdPhys) return;
    if(abcdPhys.overflow){
      const msg = 'línea con pérdidas extremas — αl demasiado grande para representar (fuera de rango de punto flotante)';
      document.getElementById('valMatA').textContent = '—';
      document.getElementById('valMatB').textContent = '—';
      document.getElementById('valMatC').textContent = '—';
      document.getElementById('valMatD').textContent = '—';
      const badge = document.getElementById('matBadge');
      badge.className='reactance-type inductive';
      badge.textContent='αl fuera de rango representable';
      document.getElementById('matSummary').innerHTML =
        `βl = <b>${(phys.beta*phys.length).toFixed(3)} rad</b> · αl = <b>${(phys.alpha*phys.length).toExponential(2)}</b><br>`+
        `<span style="color:var(--amber)">⚠ ${msg}. Con tanta atenuación la señal no llega a la carga de forma medible — probá con una línea más corta, mejor conductor/dieléctrico, o menor frecuencia.</span>`;
      document.getElementById('abcdZVal').textContent = '—';
      document.getElementById('valVz').textContent = '—';
      document.getElementById('valIz').textContent = '—';
      document.getElementById('valZz').textContent = '—';
      document.getElementById('valAbcdCheck').textContent = '—';
      document.getElementById('valAbcdCheckSub').textContent = msg;
      return;
    }
    document.getElementById('valMatA').textContent = fmtComplex(abcdPhys.A);
    document.getElementById('valMatB').textContent = fmtComplex(abcdPhys.B)+' Ω';
    document.getElementById('valMatC').textContent = fmtComplex(abcdPhys.C,4)+' S';
    document.getElementById('valMatD').textContent = fmtComplex(abcdPhys.D);

    const lossless = phys.alpha*phys.length < 0.01;
    const badge = document.getElementById('matBadge');
    if(lossless){
      badge.className='reactance-type capacitive';
      badge.textContent='αl ≈ 0 — caso simplificado, ec. 2-66';
    } else {
      badge.className='reactance-type inductive';
      badge.textContent='αl ≠ 0 — matriz general con pérdidas, ec. 2-65';
    }
    // en circuito abierto (ZL≈∞) el cociente V/I que da ZLcheck amplifica ruido de punto
    // flotante de una corriente ~0 hasta un número sin sentido — mostrarlo tal cual, aunque
    // el chequeo ya esté corregido para no leerlo (ver abcdPhys.openLike más arriba), seguiría
    // confundiendo a quien lo lea. Se muestra en su lugar la corriente recuperada, que es la
    // cantidad que realmente se está chequeando en ese caso.
    const checkLine = abcdPhys.openLike
      ? `chequeo: I<sub>L</sub> recuperada desde V<sub>i</sub>,I<sub>i</sub> vía la matriz = <b>${fmtComplex(abcdPhys.ILcheck,3)} A</b> (≈0, como corresponde a circuito abierto) `
      : `chequeo: Z<sub>L</sub> recuperada desde V<sub>i</sub>,I<sub>i</sub> vía la matriz = <b>${fmtComplex(abcdPhys.ZLcheck)} Ω</b> `;
    document.getElementById('matSummary').innerHTML =
      `βl = <b>${(phys.beta*phys.length).toFixed(3)} rad</b> = <b>${(phys.length/phys.lambda).toFixed(3)}λ</b> · αl = <b>${(phys.alpha*phys.length).toExponential(2)}</b><br>`+
      checkLine +
      (abcdPhys.consistent ? '<span style="color:var(--copper-bright)">✓ coincide con la Etapa 4</span>'
                            : `<span style="color:var(--amber)">⚠ discrepancia ${(abcdPhys.mismatch*100).toFixed(1)}%</span>`);

    document.getElementById('abcdZVal').textContent =
      `z = ${engNotation(abcdPhys.z).str}m (${abcdPhys.zFrac.toFixed(2)}·l)`;
    document.getElementById('valVz').textContent = cAbs(abcdPhys.Vz).toFixed(3);
    document.getElementById('valIz').textContent = cAbs(abcdPhys.Iz).toFixed(4);
    document.getElementById('valZz').textContent = fmtComplex(abcdPhys.Zz);

    let checkLabel, checkSub;
    if(abcdPhys.zFrac<0.02){
      checkLabel = 'z≈0: debe ser Vi,Ii'; checkSub = `Etapa 6: |Vi|=${genPhys.ViMag.toFixed(3)} V`;
    } else if(abcdPhys.zFrac>0.98){
      checkLabel = 'z≈l: debe ser VL,IL'; checkSub = `Ohm en la carga: ZL=${fmtComplex(loadPhys.ZL,1)} Ω`;
    } else {
      checkLabel = 'punto intermedio'; checkSub = 'entre el generador y la carga';
    }
    document.getElementById('valAbcdCheck').textContent = checkLabel;
    document.getElementById('valAbcdCheckSub').textContent = checkSub;
  }

  function drawAbcdChart(){
    const canvas = document.getElementById('chartAbcd');
    if(!canvas || !abcdPhys || !phys) return;
    const ctx = canvas.getContext('2d');
    const W = canvas.clientWidth || 460;
    const H = 170;
    canvas.width=W*2; canvas.height=H*2;
    ctx.setTransform(2,0,0,2,0,0);
    ctx.clearRect(0,0,W,H);

    const padL=44, padR=12, padT=12, padB=22;
    const plotW=W-padL-padR, plotH=H-padT-padB;
    const Z0c = loadPhys.Z0c;
    const N=160;
    const vals=[];
    for(let k=0;k<=N;k++){
      const z = phys.length*k/N;
      const gz = {re: phys.alpha*z, im: phys.beta*z};
      const Vz = cSub(cMul(genPhys.Vi, cCosh(gz)), cMul(cMul(genPhys.Ii,Z0c), cSinh(gz)));
      vals.push(cAbs(Vz));
    }
    const vMax = Math.max(...vals, 1e-9);

    ctx.strokeStyle='#24344470'; ctx.lineWidth=1;
    for(let g=0; g<=4; g++){
      const y = padT+plotH*g/4;
      ctx.beginPath(); ctx.moveTo(padL,y); ctx.lineTo(padL+plotW,y); ctx.stroke();
    }
    ctx.strokeStyle='#2C3E52';
    ctx.beginPath(); ctx.moveTo(padL,padT+plotH); ctx.lineTo(padL+plotW,padT+plotH); ctx.stroke();

    ctx.strokeStyle='#C97B4A'; ctx.lineWidth=2; ctx.beginPath();
    vals.forEach((v,k)=>{
      const x = padL+plotW*k/N, y = padT+plotH*(1-v/vMax);
      k===0 ? ctx.moveTo(x,y) : ctx.lineTo(x,y);
    });
    ctx.stroke();

    // punto elegido
    const zx = padL+plotW*abcdPhys.zFrac;
    const zy = padT+plotH*(1-cAbs(abcdPhys.Vz)/vMax);
    ctx.strokeStyle='#E0B34D'; ctx.setLineDash([2,2]); ctx.lineWidth=1;
    ctx.beginPath(); ctx.moveTo(zx,padT); ctx.lineTo(zx,padT+plotH); ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle='#E0B34D'; ctx.beginPath(); ctx.arc(zx,zy,4,0,2*Math.PI); ctx.fill();

    ctx.fillStyle='#8FA0AF'; ctx.font='9px JetBrains Mono';
    ctx.textAlign='left'; ctx.fillText('gen. (z=0)', padL+2, padT+10);
    ctx.textAlign='right'; ctx.fillText('carga (z=l)', padL+plotW-2, padT+10);
    ctx.fillText(vMax.toFixed(2)+' V', padL-4, padT+8);
    ctx.fillText('0', padL-4, padT+plotH+3);
  }

  // ---------- ETAPA 9: pérdidas, eficiencia (2.14) ----------
  let p9Phys = null;

  function refreshP9(){
    if(!phys || !loadPhys || !genPhys || !abcdPhys) return;
    if(abcdPhys.overflow){
      // hereda el mismo caso extremo de la Etapa 7: sin V(l)/I(l) representables no hay Pload
      p9Phys = { overflow:true };
      updateP9DOM();
      return;
    }
    const Pin = genPhys.Pi;
    const Pload = 0.5*(abcdPhys.VLcheck.re*abcdPhys.ILcheck.re + abcdPhys.VLcheck.im*abcdPhys.ILcheck.im);
    const eta = Pin>0 ? Pload/Pin : 0;
    const rhoMag = loadPhys.rhoMag;
    // |ρ|puede superar 1 cuando Z0 es complejo (línea con pérdidas) — es física real, no un error:
    // la "pérdida de retorno" -20log10(|ρ|) se vuelve negativa en ese caso, lo cual no tiene lectura
    // convencional (RL se reporta siempre como valor positivo). En vez de mostrar un número negativo
    // confuso, se señaliza el caso aparte para que la UI lo explique (ver updateP9DOM).
    const rhoOverOne = rhoMag>=1;
    const RL = rhoOverOne ? null : (rhoMag>1e-6 ? -20*Math.log10(rhoMag) : Infinity);
    const etaIdealMismatch = isFinite(loadPhys.vswr) ? 4*loadPhys.vswr/Math.pow(1+loadPhys.vswr,2) : 0;
    p9Phys = { Pin, Pload, eta, RL, rhoOverOne, etaIdealMismatch };
    updateP9DOM();
    drawRoeZChart();
  }

  function updateP9DOM(){
    if(!p9Phys) return;
    if(p9Phys.overflow){
      document.getElementById('valP9Pin').textContent = '—';
      document.getElementById('valP9Pload').textContent = '—';
      document.getElementById('valP9Eta').textContent = '—';
      document.getElementById('valP9RL').textContent = '—';
      document.getElementById('valP9Note').innerHTML =
        `<span style="color:var(--amber)">Esta línea tiene tanta atenuación (ver Etapa 7) que la potencia en la carga no es representable en punto flotante — no hay nada medible que llegue al otro extremo.</span>`;
      return;
    }
    document.getElementById('valP9Pin').textContent = fmtPower(p9Phys.Pin);
    document.getElementById('valP9Pload').textContent = fmtPower(p9Phys.Pload);
    document.getElementById('valP9Eta').textContent = (p9Phys.eta*100).toFixed(1)+'%';
    document.getElementById('valP9RL').textContent = p9Phys.rhoOverOne ? '—' : (isFinite(p9Phys.RL) ? p9Phys.RL.toFixed(2) : '∞');
    const lossy = phys.alpha*phys.length > 0.01;
    const rhoOverOneNote = p9Phys.rhoOverOne
      ? ` <b>Nota sobre la RL:</b> con esta carga y esta línea, |ρ|=${loadPhys.rhoMag.toFixed(3)} supera 1 — esto es física real (no un error): cuando Z₀ es <i>complejo</i> (línea con pérdidas), el coeficiente de reflexión puede superar 1 en magnitud sin violar la conservación de energía. La "pérdida de retorno" −20·log₁₀|ρ| se define para |ρ|≤1 y da negativa acá, así que se muestra "—" en vez de un valor sin sentido convencional.`
      : '';
    document.getElementById('valP9Note').innerHTML =
      `Ojo, son dos cosas distintas: la η de arriba es P<sub>carga</sub>/P<sub>entrada</sub> real, con las tensiones y corrientes totales (incidente+reflejada) en cada extremo — por conservación de energía, en una línea <b>ideal</b> siempre da 100%, sin importar el desacople (lo que no se absorbe en la carga rebota de vuelta, no se destruye en el camino). `+
      `La fórmula del libro (ec. 2-89, función sólo del VSWR de la carga) mide algo más específico — qué fracción de la <i>onda incidente</i> se refleja en la carga — y da <b>${(p9Phys.etaIdealMismatch*100).toFixed(1)}%</b> acá. `+
      (lossy ? `Con esta línea (αl=${(phys.alpha*phys.length).toExponential(2)}) ninguna de las dos coincide con 100%: la η real de arriba ya incluye tanto el desacople como lo que se disipa en los conductores/dieléctrico.`
             : `Con esta línea prácticamente sin pérdidas, la η real de arriba da ~100% aunque la carga esté desacoplada — la ec. 2-89 es la que sí capta el efecto del desacople por sí solo.`)
      + rhoOverOneNote;
  }

  function drawRoeZChart(){
    const canvas = document.getElementById('chartRoeZ');
    if(!canvas || !loadPhys || !phys) return;
    const ctx = canvas.getContext('2d');
    const W = canvas.clientWidth || 460;
    const H = 150;
    canvas.width=W*2; canvas.height=H*2;
    ctx.setTransform(2,0,0,2,0,0);
    ctx.clearRect(0,0,W,H);

    const padL=40, padR=12, padT=12, padB=22;
    const plotW=W-padL-padR, plotH=H-padT-padB;
    const N=120;
    const vals=[];
    for(let k=0;k<=N;k++){
      const z = phys.length*k/N; // z=0 generador, z=length carga
      const rhoZ = loadPhys.rhoMag*Math.exp(-2*phys.alpha*(phys.length-z)); // ec. 2-83
      vals.push(rhoZ<0.999 ? (1+rhoZ)/(1-rhoZ) : 999);
    }
    const vMax = Math.max(...vals.filter(isFinite), 1.1);
    const vCap = Math.min(vMax, 20);

    ctx.strokeStyle='#24344470'; ctx.lineWidth=1;
    for(let g=0; g<=4; g++){
      const y = padT+plotH*g/4;
      ctx.beginPath(); ctx.moveTo(padL,y); ctx.lineTo(padL+plotW,y); ctx.stroke();
    }
    ctx.strokeStyle='#2C3E52';
    ctx.beginPath(); ctx.moveTo(padL,padT+plotH); ctx.lineTo(padL+plotW,padT+plotH); ctx.stroke();

    ctx.strokeStyle='#E0B34D'; ctx.lineWidth=2; ctx.beginPath();
    vals.forEach((v,k)=>{
      const vc = Math.min(v, vCap);
      const x = padL+plotW*k/N, y = padT+plotH*(1-(vc-1)/(vCap-1));
      k===0 ? ctx.moveTo(x,y) : ctx.lineTo(x,y);
    });
    ctx.stroke();

    ctx.fillStyle='#8FA0AF'; ctx.font='9px JetBrains Mono';
    ctx.textAlign='left'; ctx.fillText('gen. (z=0)', padL+2, padT+10);
    ctx.textAlign='right'; ctx.fillText('carga (z=l)', padL+plotW-2, padT+10);
    ctx.fillText(vCap.toFixed(1), padL-4, padT+8);
    ctx.fillText('1.0', padL-4, padT+plotH+3);
  }

