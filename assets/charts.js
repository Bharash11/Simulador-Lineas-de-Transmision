/*
 * Simulador de líneas de transmisión — v1.18
 * Módulo: charts.js
 * Gráficos de L/C/R/G vs frecuencia, gráfico secundario y animación de onda v(z,t)/i(z,t).
 *
 * Este archivo se ejecuta como <script> clásico (no ES module) junto a los
 * demás módulos de /assets, en el orden indicado en index.html. Las variables
 * y funciones declaradas a nivel superior (let/const/function) se comparten
 * entre todos estos archivos porque el navegador las ejecuta en el mismo
 * ámbito léxico global — igual que el <script> único de la v1.17.
 */
  // ---------- FORMULAS ----------
  function formulaText(res){
    const geo = state.geo;
    if(geo==='bifilar'){
      return `Bifilar — ${res.lowFreq?'BAJA':'ALTA'} frecuencia (Cuadro 2-1)
<span class="active-eq">${res.lowFreq
  ? 'L = (μ/π)[ 1/4 + cosh⁻¹(d/2a) ]     R = 2 / (σc·π·a²)'
  : 'L = (μ/π)·cosh⁻¹(d/2a)             R = 1 / (π·a·ℓ·σc)'}</span>
C = π·ε / cosh⁻¹(d/2a)                (misma fórmula en ambos regímenes)
G = π·σd / cosh⁻¹(d/2a)                (misma fórmula en ambos regímenes)`;
    } else if(geo==='coaxial'){
      return `Coaxial — ${res.lowFreq?'BAJA':'ALTA'} frecuencia (Cuadro 2-2)
<span class="active-eq">${res.lowFreq
  ? 'L = (μ/2π){ ln(b/a) + 1/4 + [1/4(c²−b²)]·[b²−3c²+4c⁴/(c²−b²)·ln(c/b)] }\nR = (1/σc·π)·(1/a² + 1/(c²−b²))'
  : 'L = (μ/2π)·ln(b/a)                 R = (1/2π·ℓ·σc)·(1/a + 1/b)'}</span>
C = 2π·ε / ln(b/a)                     (misma fórmula en ambos regímenes)
G = 2π·σd / ln(b/a)                    (misma fórmula en ambos regímenes)`;
    } else {
      return `Placas paralelas — el libro sólo da fórmulas de ALTA frecuencia (Cuadro 2-3, b>>a)
<span class="active-eq">L = μ·a/b     C = ε·b/a     R = 2/(σc·ℓ·b)     G = σd·b/a</span>`;
    }
  }

  // ---------- CHART ----------
  function drawChart(){
    const canvas = document.getElementById('chartRG');
    const ctx = canvas.getContext('2d');
    const W = canvas.clientWidth || 460;
    const H = 180;
    canvas.width = W*2; canvas.height=H*2;
    ctx.setTransform(2,0,0,2,0,0);
    ctx.clearRect(0,0,W,H);

    const cond = CONDUCTORS[state.condIdx];
    const diel = DIELECTRICS[state.dielIdx];
    const geo = state.geo;
    const d = state.dims[geo];
    const mm = x=>x/1000;

    const N=50;
    const freqs=[]; const Rs=[]; const Gs=[];
    for(let i=0;i<N;i++){
      const fexp = FREQ_MIN_EXP + (FREQ_MAX_EXP-FREQ_MIN_EXP)*i/(N-1);
      const f = Math.pow(10,fexp);
      let r;
      if(geo==='bifilar') r = computeBifilar(mm(d.a),mm(d.d),cond.sigma,diel.epsr,diel.tand,f);
      else if(geo==='coaxial') r = computeCoaxial(mm(d.a),mm(d.b),mm(d.b+d.wall),cond.sigma,diel.epsr,diel.tand,f);
      else r = computePlacas(mm(d.a),mm(d.b),cond.sigma,diel.epsr,diel.tand,f);
      freqs.push(f); Rs.push(r.R); Gs.push(Math.max(r.G,1e-18));
    }

    const padL=8, padR=8, padT=10, padB=18;
    const plotW = W-padL-padR, plotH = H-padT-padB;

    const logR = Rs.map(Math.log10);
    const logG = Gs.map(Math.log10);
    const rMin=Math.min(...logR), rMax=Math.max(...logR);
    const gMin=Math.min(...logG), gMax=Math.max(...logG);

    function xPos(i){ return padL + plotW*i/(N-1); }
    function yPosNorm(val, mn, mx){
      const span = (mx-mn)||1;
      return padT + plotH*(1-(val-mn)/span);
    }

    // grid
    ctx.strokeStyle='#24344470';
    ctx.lineWidth=1;
    for(let g=0; g<=8; g++){
      const x = padL + plotW*g/8;
      ctx.beginPath(); ctx.moveTo(x,padT); ctx.lineTo(x,padT+plotH); ctx.stroke();
    }

    // R curve
    ctx.strokeStyle = getComputedStyle(document.documentElement).getPropertyValue('--copper-bright') || '#E8A876';
    ctx.lineWidth=2;
    ctx.beginPath();
    logR.forEach((v,i)=>{ const x=xPos(i), y=yPosNorm(v,rMin,rMax); i===0?ctx.moveTo(x,y):ctx.lineTo(x,y); });
    ctx.stroke();

    // G curve
    ctx.strokeStyle = '#5EC9C0';
    ctx.lineWidth=2;
    ctx.beginPath();
    logG.forEach((v,i)=>{ const x=xPos(i), y=yPosNorm(v,gMin,gMax); i===0?ctx.moveTo(x,y):ctx.lineTo(x,y); });
    ctx.stroke();

    // current freq marker
    const curF = freqFromSlider(state.freqSliderVal);
    const curIdx = (Math.log10(curF)-FREQ_MIN_EXP)/(FREQ_MAX_EXP-FREQ_MIN_EXP)*(N-1);
    const curX = xPos(curIdx);
    ctx.strokeStyle = '#E9E5DC';
    ctx.setLineDash([2,3]);
    ctx.lineWidth=1;
    ctx.beginPath(); ctx.moveTo(curX,padT); ctx.lineTo(curX,padT+plotH); ctx.stroke();
    ctx.setLineDash([]);

    // axis labels (freq decades)
    ctx.fillStyle='#8FA0AF';
    ctx.font='9px JetBrains Mono';
    ctx.textAlign='center';
    const labels=freqAxisLabels();
    labels.forEach((lab,i)=>{ ctx.fillText(lab, padL+plotW*i/8, H-4); });
  }

  function drawSecondaryChart(){
    const canvas = document.getElementById('chartSecondary');
    const ctx = canvas.getContext('2d');
    const W = canvas.clientWidth || 460;
    const H = 180;
    canvas.width = W*2; canvas.height=H*2;
    ctx.setTransform(2,0,0,2,0,0);
    ctx.clearRect(0,0,W,H);

    const cond = CONDUCTORS[state.condIdx];
    const diel = DIELECTRICS[state.dielIdx];
    const geo = state.geo;
    const d = state.dims[geo];
    const mm = x=>x/1000;

    const N=50;
    const alphas=[]; const z0mags=[];
    for(let i=0;i<N;i++){
      const fexp = FREQ_MIN_EXP + (FREQ_MAX_EXP-FREQ_MIN_EXP)*i/(N-1);
      const f = Math.pow(10,fexp);
      const omega = 2*Math.PI*f;
      let r;
      if(geo==='bifilar') r = computeBifilar(mm(d.a),mm(d.d),cond.sigma,diel.epsr,diel.tand,f);
      else if(geo==='coaxial') r = computeCoaxial(mm(d.a),mm(d.b),mm(d.b+d.wall),cond.sigma,diel.epsr,diel.tand,f);
      else r = computePlacas(mm(d.a),mm(d.b),cond.sigma,diel.epsr,diel.tand,f);
      const sp = secondaryParams(r.L,r.C,r.R,r.G,omega);
      alphas.push(Math.max(sp.alpha,1e-18));
      z0mags.push(Math.max(sp.Z0mag,1e-6));
    }

    const padL=8, padR=8, padT=10, padB=18;
    const plotW = W-padL-padR, plotH = H-padT-padB;

    const logA = alphas.map(Math.log10);
    const logZ = z0mags.map(Math.log10);
    const aMin=Math.min(...logA), aMax=Math.max(...logA);
    const zMin=Math.min(...logZ), zMax=Math.max(...logZ);

    function xPos(i){ return padL + plotW*i/(N-1); }
    function yPosNorm(val, mn, mx){
      const span=(mx-mn)||1;
      return padT + plotH*(1-(val-mn)/span);
    }

    ctx.strokeStyle='#24344470';
    ctx.lineWidth=1;
    for(let g=0; g<=8; g++){
      const x = padL + plotW*g/8;
      ctx.beginPath(); ctx.moveTo(x,padT); ctx.lineTo(x,padT+plotH); ctx.stroke();
    }

    ctx.strokeStyle = '#6FB7E0';
    ctx.lineWidth=2;
    ctx.beginPath();
    logA.forEach((v,i)=>{ const x=xPos(i), y=yPosNorm(v,aMin,aMax); i===0?ctx.moveTo(x,y):ctx.lineTo(x,y); });
    ctx.stroke();

    ctx.strokeStyle = '#E0B34D';
    ctx.lineWidth=2;
    ctx.beginPath();
    logZ.forEach((v,i)=>{ const x=xPos(i), y=yPosNorm(v,zMin,zMax); i===0?ctx.moveTo(x,y):ctx.lineTo(x,y); });
    ctx.stroke();

    const curF = freqFromSlider(state.freqSliderVal);
    const curIdx = (Math.log10(curF)-FREQ_MIN_EXP)/(FREQ_MAX_EXP-FREQ_MIN_EXP)*(N-1);
    const curX = xPos(curIdx);
    ctx.strokeStyle = '#E9E5DC';
    ctx.setLineDash([2,3]);
    ctx.lineWidth=1;
    ctx.beginPath(); ctx.moveTo(curX,padT); ctx.lineTo(curX,padT+plotH); ctx.stroke();
    ctx.setLineDash([]);

    ctx.fillStyle='#8FA0AF';
    ctx.font='9px JetBrains Mono';
    ctx.textAlign='center';
    const labels=freqAxisLabels();
    labels.forEach((lab,i)=>{ ctx.fillText(lab, padL+plotW*i/8, H-4); });
  }

  // ---------- ANIMACIÓN DE ONDA (Etapa 3) ----------
  function drawWave(){
    const canvas = document.getElementById('chartWave');
    if(!canvas) return;
    const ctx = canvas.getContext('2d');
    const W = canvas.clientWidth || 460;
    const H = 260;
    canvas.width = W*2; canvas.height = H*2;
    ctx.setTransform(2,0,0,2,0,0);
    ctx.clearRect(0,0,W,H);
    if(!phys || !loadPhys) return;

    const V0 = state.waveAmplitude;
    const alpha = phys.alpha, beta = phys.beta;
    const Z0c = loadPhys.Z0c, rhoExp = loadPhys.rhoExp;
    const length = phys.length || 1;
    const lambda = phys.lambda>0 ? phys.lambda : length;

    // ventana anclada al extremo de la carga (z = length siempre es el borde derecho)
    const N_LAMBDA_WINDOW = 6;
    let dispRange = length;
    if(lambda>0 && lambda*N_LAMBDA_WINDOW < length){ dispRange = lambda*N_LAMBDA_WINDOW; }
    if(!isFinite(dispRange) || dispRange<=0) dispRange = 1;
    const zStart = Math.max(0, length - dispRange);

    const Nz=220;
    const zs=[]; const vArr=[]; const iArr=[]; const vMagArr=[]; const iMagArr=[];
    for(let k=0;k<Nz;k++){
      const z = zStart + dispRange*k/(Nz-1);
      const term1 = cExpn({re:-alpha*z, im:-beta*z});             // e^{-γz}  (incidente)
      const term2 = cMul(rhoExp, cExpn({re:alpha*z, im:beta*z})); // ρ·e^{-2γl}·e^{γz}  (reflejada)
      const Vz = cMul({re:V0,im:0}, cAdd(term1,term2));
      const Iz = cDiv(cMul({re:V0,im:0}, cSub(term1,term2)), Z0c);
      const magV = cAbs(Vz), angV = Math.atan2(Vz.im,Vz.re);
      const magI = cAbs(Iz), angI = Math.atan2(Iz.im,Iz.re);
      vArr.push(magV*Math.cos(animPhase+angV));
      iArr.push(magI*Math.cos(animPhase+angI));
      vMagArr.push(magV); iMagArr.push(magI);
      zs.push(z);
    }
    const vMax = Math.max(...vMagArr), vMin = Math.min(...vMagArr);
    const iMax = Math.max(...iMagArr);

    const padL=46, padR=14, padT=16, gapMid=30, padB=22;
    const plotW = W-padL-padR;
    const subH = (H-padT-padB-gapMid)/2;

    function drawSubplot(yTop, arr, magArr, peak, color, label){
      const yMid = yTop+subH/2;
      const scale = peak>0 ? (subH/2*0.88)/peak : 1;

      ctx.strokeStyle='#24344470'; ctx.lineWidth=1;
      for(let g=0; g<=6; g++){
        const x = padL+plotW*g/6;
        ctx.beginPath(); ctx.moveTo(x,yTop); ctx.lineTo(x,yTop+subH); ctx.stroke();
      }
      ctx.beginPath(); ctx.moveTo(padL,yMid); ctx.lineTo(padL+plotW,yMid); ctx.strokeStyle='#2C3E52'; ctx.stroke();

      // envolvente real |V(z)| / |I(z)| -> onda estacionaria (máximos y mínimos)
      ctx.strokeStyle='#E0B34D'; ctx.setLineDash([3,3]); ctx.lineWidth=1;
      ctx.beginPath();
      for(let k=0;k<Nz;k++){
        const x = padL+plotW*k/(Nz-1);
        const y = yMid - magArr[k]*scale;
        k===0?ctx.moveTo(x,y):ctx.lineTo(x,y);
      }
      ctx.stroke();
      ctx.beginPath();
      for(let k=0;k<Nz;k++){
        const x = padL+plotW*k/(Nz-1);
        const y = yMid + magArr[k]*scale;
        k===0?ctx.moveTo(x,y):ctx.lineTo(x,y);
      }
      ctx.stroke();
      ctx.setLineDash([]);

      // curva instantánea
      ctx.strokeStyle=color; ctx.lineWidth=2;
      ctx.beginPath();
      for(let k=0;k<Nz;k++){
        const x = padL+plotW*k/(Nz-1);
        const y = yMid - arr[k]*scale;
        k===0?ctx.moveTo(x,y):ctx.lineTo(x,y);
      }
      ctx.stroke();

      // marca de la carga en el borde derecho
      ctx.beginPath(); ctx.moveTo(padL+plotW,yTop); ctx.lineTo(padL+plotW,yTop+subH); ctx.strokeStyle='#C97B4A'; ctx.lineWidth=2; ctx.stroke();

      ctx.fillStyle='#8FA0AF'; ctx.font='9px JetBrains Mono'; ctx.textAlign='right';
      ctx.fillText(label, padL-6, yTop+11);
      ctx.fillText('0', padL-6, yMid+3);
    }

    drawSubplot(padT, vArr, vMagArr, vMax||1, '#6FB7E0', 'v(z,t)');
    drawSubplot(padT+subH+gapMid, iArr, iMagArr, iMax||1, '#5EC9C0', 'i(z,t)');

    ctx.fillStyle='#8FA0AF'; ctx.font='9px JetBrains Mono'; ctx.textAlign='center';
    for(let g=0; g<=6; g++){
      const x = padL+plotW*g/6;
      const e = engNotation(zStart+dispRange*g/6);
      ctx.fillText(e.mantissa.toFixed(1)+e.prefix+'m', x, H-6);
    }
    ctx.fillStyle='#C97B4A'; ctx.textAlign='right'; ctx.font='9px JetBrains Mono';
    ctx.fillText('Z_L →', padL+plotW-4, padT-4);

    document.getElementById('valVmax').textContent = vMax.toFixed(3);
    document.getElementById('valVmin').textContent = vMin.toFixed(3);
    const eWin = engNotation(dispRange);
    document.getElementById('valWindow').textContent = eWin.mantissa.toFixed(2)+' '+eWin.prefix+'m';
    document.getElementById('valWinDB').textContent = engNotation(zStart).mantissa.toFixed(2)+' '+engNotation(zStart).prefix;
  }

  function waveFrame(timestamp){
    if(lastFrameTime===null) lastFrameTime = timestamp;
    const dt = Math.min((timestamp-lastFrameTime)/1000, 0.1); // evita saltos si la pestaña estuvo inactiva
    lastFrameTime = timestamp;
    if(state.animPlaying && phys){
      animPhase += 2*Math.PI*state.animSpeedHz*dt;
      if(animPhase > 1e5) animPhase = animPhase % (2*Math.PI);
    }
    if(activeTab===3) drawWave(); // evita cómputo pesado cuando esa pestaña no está visible
    requestAnimationFrame(waveFrame);
  }

