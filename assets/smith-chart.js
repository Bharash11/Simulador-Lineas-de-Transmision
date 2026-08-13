/*
 * Simulador de líneas de transmisión — v1.18
 * Módulo: smith-chart.js
 * Carta de Smith (Etapa 8): acoplamiento con stubs, transformador de λ/4 y dibujo de la carta.
 *
 * Este archivo se ejecuta como <script> clásico (no ES module) junto a los
 * demás módulos de /assets, en el orden indicado en index.html. Las variables
 * y funciones declaradas a nivel superior (let/const/function) se comparten
 * entre todos estos archivos porque el navegador las ejecuta en el mismo
 * ámbito léxico global — igual que el <script> único de la v1.17.
 */
  // ---------- UI: CARTA DE SMITH (Etapa 8) ----------
  // ---------- ACOPLAMIENTO CON STUBS (sec. 2.16.2 a 2.16.4) ----------
  // Todo se resuelve en el mismo plano Γ de la carta (sin pérdidas, como todo el resto de esta etapa):
  // en modo 'shunt' se interpretan los círculos r,x de la carta como g,b (admitancias, sec. 2.16.2);
  // en modo 'series' se usan directamente como r,x (impedancias). El círculo objetivo (g=1 ó r=1)
  // es siempre el mismo: centro (0.5,0), radio 0.5.
  function admittanceAt(gamma){ return cDiv(cSub({re:1,im:0},gamma), cAdd({re:1,im:0},gamma)); } // ŷ=(1-Γ)/(1+Γ)
  function impedanceAt(gamma){ return cDiv(cAdd({re:1,im:0},gamma), cSub({re:1,im:0},gamma)); }  // ẑ=(1+Γ)/(1-Γ)

  function circleIntersect(c1,r1,c2,r2){
    const dx=c2.re-c1.re, dy=c2.im-c1.im;
    const d = Math.sqrt(dx*dx+dy*dy);
    if(d>r1+r2+1e-9 || d<Math.abs(r1-r2)-1e-9 || d<1e-9) return null;
    const a = (r1*r1-r2*r2+d*d)/(2*d);
    const h = Math.sqrt(Math.max(0, r1*r1-a*a));
    const px = c1.re+a*dx/d, py = c1.im+a*dy/d;
    return [
      {re: px+h*dy/d, im: py-h*dx/d},
      {re: px-h*dy/d, im: py+h*dx/d},
    ];
  }

  // longitud (0,λ/2) tal que tan(βL)=value
  function lenFromTan(value, beta){
    let bl = Math.atan(value);
    if(bl<=1e-9) bl += Math.PI;
    return bl/beta;
  }
  // longitud (0,λ/2) tal que cot(βL)=value
  function lenFromCot(value, beta){
    const bl = Math.PI/2 - Math.atan(value);
    return bl/beta;
  }
  // longitud del equilibrador para que aporte exactamente +j·needed (susceptancia si 'shunt', reactancia si 'series')
  function stubLength(needed, connType, termType, beta){
    if(connType==='shunt'){
      return termType==='short' ? lenFromCot(-needed,beta) : lenFromTan(needed,beta);
    } else {
      return termType==='short' ? lenFromTan(needed,beta) : lenFromCot(-needed,beta);
    }
  }

  function matchSingleStub(rho, beta, connType, termType){
    const rhoMag = cAbs(rho);
    if(rhoMag<1e-4) return []; // ya está acoplada
    const startGamma = connType==='shunt' ? {re:-rho.re, im:-rho.im} : rho;
    const pts = circleIntersect({re:0,im:0}, rhoMag, {re:0.5,im:0}, 0.5);
    if(!pts) return [];
    const angStart = Math.atan2(startGamma.im, startGamma.re);
    return pts.map(P=>{
      const angP = Math.atan2(P.im,P.re);
      let rot = angStart-angP;
      rot = ((rot%(2*Math.PI))+2*Math.PI)%(2*Math.PI);
      const l1 = rot/(2*beta);
      const val = impedanceAt(P); // (1+P)/(1-P): da ŷ si P está en el plano ρi (shunt), da ẑ si P está en ρv (series)
      const needed = -val.im;
      const L1 = stubLength(needed, connType, termType, beta);
      return {l1, L1, point:P};
    }).sort((a,b)=>a.l1-b.l1);
  }

  function matchDoubleStub(rho, beta, d0, d12, connType, termType){
    const rhoMag = cAbs(rho);
    const startGamma = connType==='shunt' ? {re:-rho.re, im:-rho.im} : rho;
    const angStart = Math.atan2(startGamma.im, startGamma.re);
    const angB = angStart-2*beta*d0;
    const B = {re:rhoMag*Math.cos(angB), im:rhoMag*Math.sin(angB)};
    const yB = impedanceAt(B); // idem: misma fórmula sirve para ambos casos según en qué plano viva B
    const gB = yB.re, bB = yB.im;
    if(gB<=0) return {error:'La carga transferida a esta distancia tiene parte real ≤ 0 (caso degenerado) — probá otro d0.'};
    const gCircleC = {re:gB/(1+gB), im:0}, gCircleR = 1/(1+gB);
    const shift = 2*beta*d12;
    const auxC = {re:0.5*Math.cos(shift), im:0.5*Math.sin(shift)};
    const pts = circleIntersect(gCircleC, gCircleR, auxC, 0.5);
    if(!pts) return {error:'No hay solución para esta carga con estas distancias (círculos sin intersección) — probá otro d0/d12, o usá 3 stubs (el libro lo menciona explícitamente para este caso).'};
    const sols = pts.map(P=>{
      const S1 = impedanceAt(P).im - bB;
      const L1 = stubLength(S1, connType, termType, beta);
      const magP = cAbs(P), angP = Math.atan2(P.im,P.re);
      const angC = angP-2*beta*d12;
      const C = {re:magP*Math.cos(angC), im:magP*Math.sin(angC)};
      const bC = impedanceAt(C).im;
      const S2 = -bC;
      const L2 = stubLength(S2, connType, termType, beta);
      return {L1, L2, B, P, C};
    });
    return {sols, B, gB, bB};
  }

  // ---------- TRANSFORMADOR DE λ/4 (sec. 2.16.1) ----------
  // Se rota la carga (mismo β, la carta asume línea sin pérdidas como el resto de esta etapa) hasta el
  // primer punto donde ẑ es puramente real (ec. 2-100) — hay dos por vuelta: a 0° (máximo de tensión,
  // ZB=Z0·VSWR) y a 180° (mínimo, ZB=Z0/VSWR). Ahí Za=√(Z0·ZB) (ec. 2-99/2-101) deja Z0 acoplado en A.
  function matchQuarterWave(rho, beta, Z0mag){
    const rhoMag = cAbs(rho);
    const angL = Math.atan2(rho.im, rho.re);
    return [0, Math.PI].map(targetAngle=>{
      let rot = angL - targetAngle;
      rot = ((rot % (2*Math.PI)) + 2*Math.PI) % (2*Math.PI);
      const la = rot/(2*beta);
      const point = {re: rhoMag*Math.cos(targetAngle), im: rhoMag*Math.sin(targetAngle)};
      const ZB = impedanceAt(point).re * Z0mag; // impedanceAt da ẑ normalizada a Z0=1; se denormaliza acá
      const Za = Math.sqrt(Z0mag * ZB);
      return {la, ZB, Za, point, atMax: targetAngle===0};
    }).sort((a,b)=>a.la-b.la);
  }

  function admittanceToGamma(y){ return cDiv(cSub(y,{re:1,im:0}), cAdd(y,{re:1,im:0})); } // inversa de (1+Γ)/(1-Γ)
  const zToGamma = admittanceToGamma; // mismo álgebra (y-1)/(y+1): con y={re:r,im:x} da el Γ de esa impedancia normalizada.
  // Única fuente de verdad para ubicar CUALQUIER etiqueta r/x en la carta — nunca una fórmula derivada a mano
  // por separado, que es justo lo que causó el bug del punto mal ubicado la vez pasada.

  function fmtRoe(v){ return isFinite(v) ? v.toFixed(2) : '∞'; }

  function segmentTable(title, rows){
    let html = `<div class="subhead" style="margin-top:16px;"><span>${title}</span></div><table class="stub-table"><thead><tr><th>Punto</th><th>ŷ / ẑ (normalizada)</th><th>ROE del tramo</th></tr></thead><tbody>`;
    rows.forEach(r=>{
      html += `<tr><td>${r.label}</td><td>${r.y?fmtComplex(r.y,3):'—'}</td><td>${r.roe!=null?fmtRoe(r.roe):'—'}</td></tr>`;
    });
    return html+'</tbody></table>';
  }

  function drawStubSchematic(sm, info){
    const svg = document.getElementById('stubSchematic');
    if(!svg) return;
    const W=440,H=90,y=45,x0=20,x1=400;
    let s = `<line x1="${x0}" y1="${y}" x2="${x1}" y2="${y}" stroke="var(--text-dim)" stroke-width="2"/>`;
    s += `<circle cx="${x1}" cy="${y}" r="5" fill="var(--dielectric)"/><text x="${x1}" y="${y-12}" fill="var(--dielectric)" font-size="10" text-anchor="middle" font-family="JetBrains Mono">carga</text>`;
    s += `<text x="${x0}" y="${y-30}" fill="var(--text-dim)" font-size="9" text-anchor="middle" font-family="JetBrains Mono">generador →</text>`;
    const stubMark = (xPos,label,len)=>{
      s += `<line x1="${xPos}" y1="${y}" x2="${xPos}" y2="${y-22}" stroke="var(--copper-bright)" stroke-width="2"/>`;
      s += `<text x="${xPos}" y="${y-28}" fill="var(--copper-bright)" font-size="9" text-anchor="middle" font-family="JetBrains Mono">${label}</text>`;
      s += `<text x="${xPos}" y="${y+16}" fill="var(--text-dim)" font-size="8" text-anchor="middle" font-family="JetBrains Mono">${len}</text>`;
    };
    if(sm.count===1 && info.sol){
      const frac = info.sol.l1/phys.length; // posición relativa entre generador(0) y carga(1) a lo largo de lo dibujado
      const xs = x1-(x1-x0)*Math.min(1,frac);
      stubMark(xs, 'stub', (info.sol.l1/phys.lambda).toFixed(3)+'λ');
      s += `<text x="${(xs+x1)/2}" y="${y+30}" fill="var(--text-dim)" font-size="8" text-anchor="middle" font-family="JetBrains Mono">l₁=${(info.sol.l1/phys.lambda).toFixed(3)}λ</text>`;
    } else if(sm.count===2 && info.sol){
      const d0=sm.d0Frac*phys.lambda, d12=sm.d12Frac*phys.lambda, span=d0+d12;
      const spanPx = Math.min(x1-x0-40, (x1-x0)*0.8);
      const x1pos = x1-spanPx*(d0/span), x2pos = x1-spanPx;
      stubMark(x1pos,'stub 1',(sm.d0Frac).toFixed(3)+'λ');
      stubMark(x2pos,'stub 2',(sm.d12Frac).toFixed(3)+'λ');
      s += `<text x="${(x1pos+x1)/2}" y="${y+30}" fill="var(--text-dim)" font-size="8" text-anchor="middle" font-family="JetBrains Mono">d₀</text>`;
      s += `<text x="${(x1pos+x2pos)/2}" y="${y+30}" fill="var(--text-dim)" font-size="8" text-anchor="middle" font-family="JetBrains Mono">d₁₂</text>`;
    } else if(sm.method==='quarter' && info.q4){
      const frac = info.q4.la/phys.length;
      const xs = x1-(x1-x0)*Math.min(1,frac);
      const w = 26;
      s += `<rect x="${xs-w/2}" y="${y-11}" width="${w}" height="22" fill="none" stroke="var(--sm-e)" stroke-width="2"/>`;
      s += `<text x="${xs}" y="${y-16}" fill="var(--sm-e)" font-size="9" text-anchor="middle" font-family="JetBrains Mono">Za=${info.q4.Za.toFixed(1)}Ω</text>`;
      s += `<text x="${xs}" y="${y+26}" fill="var(--text-dim)" font-size="8" text-anchor="middle" font-family="JetBrains Mono">λ/4, l\u2090=${(info.q4.la/phys.lambda).toFixed(3)}λ</text>`;
    }
    svg.innerHTML = s;
  }

  function drawSmithChart(){
    const svg = document.getElementById('smithChart');
    if(!svg || !loadPhys || !phys) return;
    const cx=290, cy=300, R=160, VBW=620, VBH=760;
    svg.setAttribute('viewBox', `0 0 ${VBW} ${VBH}`);
    svg.setAttribute('class', state.smithPrintMode ? 'smith-print' : '');
    const toX = u => cx+u*R;
    const toY = v => cy-v*R;
    const toXr = u => cx-u*R; // rotado 180° respecto del centro: rejilla de admitancia
    const toYr = v => cy+v*R;

    let s = '';
    s += `<defs><clipPath id="smithClip"><circle cx="${cx}" cy="${cy}" r="${R}"/></clipPath></defs>`;
    s += `<rect x="0" y="0" width="${VBW}" height="${VBH}" fill="var(--sm-bg)"/>`;

    // ===== CAPA 1: todas las líneas/círculos de fondo (sin texto todavía) =====
    // jerarquía visual (igual que una carta de Smith impresa real / el archivo de referencia): las
    // circunferencias r=1 y x=1 (las más usadas como referencia) van remarcadas; las que tienen
    // etiqueta van con peso medio; el resto de la grilla queda fina, de fondo. Mismo juego de valores
    // que el artefacto standalone (13 por familia, hasta 50) para que sea "la misma carta".
    const rVals = [0.2,0.4,0.6,0.8,1,1.5,2,3,4,5,10,20,50];
    const majorVals = [0.2,0.4,2,3];
    rVals.forEach(r=>{
      const cu = r/(1+r), rad = 1/(1+r); // el CENTRO del círculo (para dibujarlo) — no confundir con dónde cruza el eje real
      const unity = r===1;
      const major = majorVals.includes(r);
      const stroke = unity ? 'var(--sm-res-mid)' : 'var(--sm-res-dim)';
      const width = unity ? 2.2 : major ? 1.3 : 0.9;
      s += `<circle cx="${toX(cu).toFixed(2)}" cy="${cy}" r="${(rad*R).toFixed(2)}" fill="none" stroke="${stroke}" stroke-width="${width}"/>`;
    });
    const xVals = [0.2,0.4,0.6,0.8,1,1.5,2,3,4,5,10,20,50];
    s += `<g clip-path="url(#smithClip)">`;
    xVals.forEach(x=>{
      const unity = x===1;
      const major = majorVals.includes(x);
      [1,-1].forEach(sign=>{
        const xv = x*sign, cv = 1/xv, rad = 1/Math.abs(xv);
        const stroke = unity ? (sign>0?'var(--sm-reac)':'var(--sm-reac-mid)') : 'var(--sm-reac-dim)';
        const width = unity ? (sign>0?2.2:1.9) : major ? 1.3 : 0.9;
        const dash = unity ? '' : `stroke-dasharray="5,3"`; // guion fino: distingue r de x sin depender del color (daltonismo)
        s += `<circle cx="${toX(1).toFixed(2)}" cy="${toY(cv).toFixed(2)}" r="${(rad*R).toFixed(2)}" fill="none" stroke="${stroke}" stroke-width="${width}" ${dash}/>`;
      });
    });
    s += `</g>`;

    // ===== rejilla de admitancia (g,b) — opcional: misma rejilla de r,x rotada 180°, porque
    // Gamma(y) = -Gamma(z) cuando y=1/z (normalizados). Punteada/guion-punto para distinguirla
    // también sin depender del color. =====
    if(state.smithShowAdmittance){
      s += `<g clip-path="url(#smithClip)">`;
      rVals.forEach(g=>{
        const cu = g/(1+g), rad = 1/(1+g), unity = g===1;
        const major = majorVals.includes(g);
        s += `<circle cx="${toXr(cu).toFixed(2)}" cy="${cy}" r="${(rad*R).toFixed(2)}" fill="none" stroke="var(--sm-adm)" stroke-width="${unity?1.8:major?1.1:0.7}" stroke-dasharray="1.5,3.5" opacity="${unity?0.95:0.55}"/>`;
      });
      xVals.forEach(b=>{
        const unity = b===1;
        const major = majorVals.includes(b);
        [1,-1].forEach(sign=>{
          const bv = b*sign, cv = 1/bv, rad = 1/Math.abs(bv);
          s += `<circle cx="${toXr(1).toFixed(2)}" cy="${toYr(cv).toFixed(2)}" r="${(rad*R).toFixed(2)}" fill="none" stroke="var(--sm-adm)" stroke-width="${unity?1.6:major?1.0:0.7}" stroke-dasharray="7,3,1.5,3" opacity="${unity?0.95:0.5}"/>`;
        });
      });
      s += `</g>`;
    }

    s += `<line x1="${toX(-1).toFixed(2)}" y1="${cy}" x2="${toX(1).toFixed(2)}" y2="${cy}" stroke="var(--sm-phosphor-dim)" stroke-width="1.4"/>`;
    s += `<circle cx="${cx}" cy="${cy}" r="${R}" fill="none" stroke="var(--sm-phosphor)" stroke-width="2.2"/>`;
    s += `<circle cx="${cx}" cy="${cy}" r="3" fill="var(--sm-phosphor)"/>`;

    // ===== anillo de ángulo de Γ (grados) =====
    for(let deg=-180; deg<180; deg+=10){
      const rad = deg*Math.PI/180, major = (deg%30===0);
      const r0 = R+14, r1 = major ? R+22 : R+19;
      const x1=cx+r0*Math.cos(rad), y1=cy-r0*Math.sin(rad);
      const x2=cx+r1*Math.cos(rad), y2=cy-r1*Math.sin(rad);
      s += `<line x1="${x1.toFixed(2)}" y1="${y1.toFixed(2)}" x2="${x2.toFixed(2)}" y2="${y2.toFixed(2)}" stroke="var(--sm-text-dim)" stroke-width="${major?1.1:0.6}"/>`;
      if(major){
        const bump = Math.abs(Math.sin(rad))<0.35 ? 14 : 0;
        const rl = R+32+bump;
        const xl=cx+rl*Math.cos(rad), yl=cy-rl*Math.sin(rad);
        s += `<text x="${xl.toFixed(2)}" y="${(yl+3).toFixed(2)}" fill="var(--sm-text-dim)" font-size="7.5" text-anchor="middle" font-family="JetBrains Mono">${deg}°</text>`;
      }
    }

    // ===== anillos WTG (hacia el generador, horario) y WTL (hacia la carga, antihorario) =====
    // WTG(θ)=(180-θ)/720, WTL=0.5-WTG — mismas fórmulas verificadas en el artefacto standalone.
    const wlRing = (thetaFn, r0, majR, labR, color) => {
      let out = '';
      for(let wm=0; wm<=0.50001; wm+=0.02){
        const wv=Math.min(wm,0.5), rad=thetaFn(wv)*Math.PI/180;
        const major = Math.abs((wm*100)%10)<1e-6;
        const rOut = major ? majR : r0+5;
        const x1=cx+r0*Math.cos(rad), y1=cy-r0*Math.sin(rad);
        const x2=cx+rOut*Math.cos(rad), y2=cy-rOut*Math.sin(rad);
        out += `<line x1="${x1.toFixed(2)}" y1="${y1.toFixed(2)}" x2="${x2.toFixed(2)}" y2="${y2.toFixed(2)}" stroke="${color}" stroke-width="${major?1.1:0.6}"/>`;
      }
      for(let wm=0; wm<=0.50001; wm+=0.05){
        const wv=Math.min(wm,0.5);
        if(Math.abs(wv)<1e-6 || Math.abs(wv-0.25)<1e-6 || Math.abs(wv-0.5)<1e-6) continue; // ya están CC/CA
        const rad=thetaFn(wv)*Math.PI/180;
        const bump = Math.abs(Math.sin(rad))<0.35 ? 16 : 0;
        const rl = labR+bump;
        const xl=cx+rl*Math.cos(rad), yl=cy-rl*Math.sin(rad);
        out += `<text x="${xl.toFixed(2)}" y="${(yl+3).toFixed(2)}" fill="${color}" font-size="7" font-weight="700" text-anchor="middle" font-family="JetBrains Mono">${wv.toFixed(2)}λ</text>`;
      }
      return out;
    };
    s += wlRing(wl=>180-wl*720, R+38, R+46, R+56, 'var(--sm-wtg)');
    s += wlRing(wl=>180+wl*720, R+62, R+70, R+80, 'var(--sm-wtl)');

    // ===== CAPA 2: etiquetas de la grilla, dibujadas DESPUÉS de todas las líneas para que ninguna las tape =====
    // Ambas etiquetas (r y x) se ubican con la MISMA función zToGamma(r,x) — una sola fuente de verdad,
    // nunca una fórmula derivada a mano por separado para cada caso (eso fue justo lo que causó el bug anterior).
    rVals.forEach((r,i)=>{
      const g = zToGamma({re:r, im:0}); // punto donde el círculo de esa r cruza el eje real
      const crowded = Math.abs(g.re)>0.55; // zona apretada cerca de los extremos (r chico o r grande)
      const dy = crowded && i%2===0 ? 20 : 11;
      s += `<text x="${toX(g.re).toFixed(2)}" y="${cy+dy}" fill="var(--sm-text)" font-size="8" font-weight="600" text-anchor="middle" font-family="JetBrains Mono">${r}</text>`;
    });
    xVals.forEach((x,i)=>{
      [1,-1].forEach(sign=>{
        const xv = x*sign;
        const g = zToGamma({re:0, im:xv}); // r=0, x=xv: el punto donde ESE círculo toca el borde exterior
        const scale = 1.07;
        s += `<text x="${(toX(g.re*scale)).toFixed(2)}" y="${(toY(g.im*scale)+2.5).toFixed(2)}" fill="var(--sm-text)" font-size="8" font-weight="600" text-anchor="middle" font-family="JetBrains Mono">${sign>0?'+':'−'}j${x}</text>`;
      });
    });
    // etiquetas g (eje, arriba — no chocan con las de r que van abajo)
    if(state.smithShowAdmittance){
      rVals.forEach((g,i)=>{
        if(g===1) return; // coincide exactamente con r=1 (z=1 ⟺ y=1), ya rotulado
        const gm = zToGamma({re:g, im:0});
        const crowded = Math.abs(gm.re)>0.55;
        const dy = crowded && i%2===0 ? -16 : -8;
        s += `<text x="${toXr(gm.re).toFixed(2)}" y="${cy+dy}" fill="var(--sm-adm)" font-size="7.5" font-weight="600" text-anchor="middle" font-family="JetBrains Mono" opacity="0.9">${g}</text>`;
      });
    }
    s += `<text x="${toX(1)+10}" y="${cy+3}" fill="var(--sm-text)" font-size="9" font-family="JetBrains Mono">0°</text>`;
    s += `<text x="${toX(-1)-24}" y="${cy+3}" fill="var(--sm-text)" font-size="9" font-family="JetBrains Mono">180°</text>`;

    // ===== CAPA 3: círculo de |ρv| y resaltado de r,x exactos (por encima de la grilla, por debajo de los marcadores) =====
    const rho = loadPhys.rhoMag;
    s += `<circle cx="${cx}" cy="${cy}" r="${(rho*R).toFixed(2)}" fill="none" stroke="var(--sm-wtg)" stroke-width="1.2" stroke-dasharray="4,3"/>`;

    const uL = loadPhys.rho.re, vL = loadPhys.rho.im;
    const angL = Math.atan2(vL,uL);
    const sweep = (2*phys.beta*phys.length) % (2*Math.PI);
    const angI = angL - sweep;
    const uI = rho*Math.cos(angI), vI = rho*Math.sin(angI);

    if(rho>0.01){
      let path='';
      const NPTS=48;
      for(let k=0;k<=NPTS;k++){
        const a = angL - sweep*k/NPTS;
        const x = toX(rho*Math.cos(a)), y = toY(rho*Math.sin(a));
        path += (k===0?'M':'L')+x.toFixed(2)+','+y.toFixed(2)+' ';
      }
      s += `<path d="${path}" fill="none" stroke="var(--sm-text-dim)" stroke-width="1.4"/>`;
    }

    // resaltar los círculos EXACTOS de r y x de la carga y de la entrada, con su valor — así no hay que "adivinar" leyendo la grilla
    const zHatLraw = impedanceAt(loadPhys.rho);
    const zHatIraw = impedanceAt({re:uI,im:vI});
    const exactCircles = (zh,color)=>{
      let out='';
      if(zh.re>=0 && isFinite(zh.re)){
        const cu=zh.re/(1+zh.re), rad=1/(1+zh.re);
        out += `<circle cx="${toX(cu).toFixed(2)}" cy="${cy}" r="${(rad*R).toFixed(2)}" fill="none" stroke="${color}" stroke-width="1.6" stroke-dasharray="6,3" opacity="0.9"/>`;
      }
      if(Math.abs(zh.im)>1e-6 && isFinite(zh.im)){
        const cv=1/zh.im, rad=1/Math.abs(zh.im);
        out += `<g clip-path="url(#smithClip)"><circle cx="${toX(1).toFixed(2)}" cy="${toY(cv).toFixed(2)}" r="${(rad*R).toFixed(2)}" fill="none" stroke="${color}" stroke-width="1.6" stroke-dasharray="6,3" opacity="0.9"/></g>`;
      }
      return out;
    };
    s += exactCircles(zHatLraw,'var(--sm-l)');
    s += exactCircles(zHatIraw,'var(--sm-i)');

    s += `<circle cx="${toX(uL).toFixed(2)}" cy="${toY(vL).toFixed(2)}" r="5.5" fill="var(--sm-l)" stroke="var(--sm-bg)" stroke-width="1.5"/>`;
    s += `<text x="${(toX(uL)+9).toFixed(2)}" y="${(toY(vL)-7).toFixed(2)}" fill="var(--sm-l)" font-size="12" font-weight="700" font-family="JetBrains Mono">L</text>`;
    s += `<circle cx="${toX(uI).toFixed(2)}" cy="${toY(vI).toFixed(2)}" r="5.5" fill="var(--sm-i)" stroke="var(--sm-bg)" stroke-width="1.5"/>`;
    s += `<text x="${(toX(uI)+9).toFixed(2)}" y="${(toY(vI)-7).toFixed(2)}" fill="var(--sm-i)" font-size="12" font-weight="700" font-family="JetBrains Mono">i</text>`;

    // ===== punto E (sec. 2.15): la entrada REAL con pérdidas — mismo ángulo que "i" (β no cambia),
    // pero radio reducido por e^(-2αl) (ec. 2-83/2-91): con pérdidas la trayectoria deja de ser un
    // círculo y se vuelve una espiral hacia el centro. "i" queda como la construcción auxiliar sin
    // pérdidas (llamada B' en el ejercicio 2-27 del libro); "E" es el punto que de verdad importa.
    const lossyE = phys.alpha*phys.length > 0.005;
    let zHatE=null, shrinkVal=null;
    if(lossyE){
      const shrink = Math.exp(-2*phys.alpha*phys.length);
      const uE = uI*shrink, vE = vI*shrink;
      s += `<line x1="${toX(uI).toFixed(2)}" y1="${toY(vI).toFixed(2)}" x2="${toX(uE).toFixed(2)}" y2="${toY(vE).toFixed(2)}" stroke="var(--sm-e)" stroke-width="1.3" stroke-dasharray="2,2" opacity="0.85"/>`;
      s += `<circle cx="${toX(uE).toFixed(2)}" cy="${toY(vE).toFixed(2)}" r="5.5" fill="var(--sm-e)" stroke="var(--sm-bg)" stroke-width="1.5"/>`;
      s += `<text x="${(toX(uE)+9).toFixed(2)}" y="${(toY(vE)-7).toFixed(2)}" fill="var(--sm-e)" font-size="12" font-weight="700" font-family="JetBrains Mono">E</text>`;
      zHatE = impedanceAt({re:uE,im:vE});
      shrinkVal = shrink;
    }

    // ===== leyenda "● L / ● i / ● E" (r,x exactos de carga, entrada auxiliar y entrada real):
    // sólo se muestra cuando la tira de escalas radiales está oculta (checkbox "escalas
    // auxiliares" desmarcado), y a la misma altura donde iría la fila de |Γ| de esa tira —
    // así el espacio bajo la carta siempre se usa para una sola cosa a la vez, nunca las dos
    // superpuestas. La tira, cuando está visible, ya reserva ese espacio (ver drawParamStrip
    // más abajo: stripTop + 2*34 = fila de |Γ|), así que reusamos la misma coordenada acá. =====
    if(!state.smithShowScales){
      const legendY = cy+R+52+2*34;
      s += `<text x="14" y="${legendY}" fill="var(--sm-l)" font-size="10" font-family="JetBrains Mono">● L: r=${zHatLraw.re.toFixed(2)}, x=${zHatLraw.im.toFixed(2)}</text>`;
      s += `<text x="${cx+10}" y="${legendY}" fill="var(--sm-i)" font-size="10" font-family="JetBrains Mono">● i: r=${zHatIraw.re.toFixed(2)}, x=${zHatIraw.im.toFixed(2)} (${(phys.length/phys.lambda*2).toFixed(3)} vueltas ↻)${lossyE?' — auxiliar, sin pérdidas':''}</text>`;
      if(lossyE){
        s += `<text x="14" y="${legendY+14}" fill="var(--sm-e)" font-size="10" font-family="JetBrains Mono">● E: entrada real (ec. 2-91) — r=${zHatE.re.toFixed(2)}, x=${zHatE.im.toFixed(2)} · e${'\u207b'}²${'\u1D45'}ˡ=${shrinkVal.toFixed(3)}</text>`;
      }
    }

    // ===== tira de parámetros a escala radial (ROE, pérdida de retorno, |Γ|, pérdida por
    // desadaptación, transmisión) — todas alineadas por el mismo |Γ| en 0..1, igual que en el
    // artefacto standalone. Ocultable con state.smithShowScales (checkbox), igual que la rejilla
    // de admitancia — deja espacio en blanco abajo en vez de recalcular el viewBox, más simple. =====
    if(state.smithShowScales) (function drawParamStrip(){
      const stripLeft = cx-R, stripRight = cx+R, stripW = stripRight-stripLeft;
      const stripTop = cy+R+52;
      const xg = g => stripLeft + Math.min(1,Math.max(0,g))*stripW;
      const rows = [
        {label:'ROE', values:[1,1.5,2,3,5,10,20], toG:v=>(v-1)/(v+1)},
        {label:'PÉRD. RETORNO (dB)', values:[30,20,15,10,7,5,3,1,0.5], toG:v=>Math.pow(10,-v/20)},
        {label:'|Γ|', values:[0,0.2,0.4,0.6,0.8,1], toG:v=>v},
        {label:'PÉRD. DESADAPT. (dB)', values:[0,0.2,0.5,1,2,3,5], toG:v=>Math.sqrt(Math.max(0,1-Math.pow(10,-v/10)))},
        {label:'TRANSMISIÓN (P)', values:[1,0.8,0.6,0.4,0.2,0], toG:v=>Math.sqrt(Math.max(0,1-v))},
      ];
      rows.forEach((row,i)=>{
        const y = stripTop + i*34;
        s += `<line x1="${stripLeft}" y1="${y}" x2="${stripRight}" y2="${y}" stroke="var(--sm-phosphor-dim)" stroke-width="1"/>`;
        s += `<text x="${stripLeft-10}" y="${y+3}" fill="var(--sm-text-dim)" font-size="7.5" text-anchor="end" font-family="JetBrains Mono">${row.label}</text>`;
        row.values.forEach(v=>{
          const x = xg(row.toG(v));
          s += `<line x1="${x.toFixed(1)}" y1="${(y-5).toFixed(1)}" x2="${x.toFixed(1)}" y2="${(y+5).toFixed(1)}" stroke="var(--sm-phosphor-dim)" stroke-width="1"/>`;
          s += `<text x="${x.toFixed(1)}" y="${(y-8).toFixed(1)}" fill="var(--sm-text)" font-size="7" text-anchor="middle" font-family="JetBrains Mono">${(Math.round(v*100)/100)}</text>`;
        });
      });
    })();

    // ---- overlay: acoplamiento con stubs (opcional) ----
    let stubResultsHTML='', stubNoteHTML='', stubBreakdownHTML='';
    const schematicInfo = {};
    if(state.stubMatch.enabled){
      const sm = state.stubMatch, beta = phys.beta;
      const fmtL = m => (m/phys.lambda).toFixed(3)+'λ';
      if(sm.method==='stub'){
        s += `<circle cx="${toX(0.5).toFixed(2)}" cy="${cy}" r="${(0.5*R).toFixed(2)}" fill="none" stroke="var(--sm-phosphor)" stroke-width="1.3" stroke-dasharray="2,2"/>`;
      }
      const dot=(pt,lab,col)=>{
        s += `<circle cx="${toX(pt.re).toFixed(2)}" cy="${toY(pt.im).toFixed(2)}" r="5" fill="${col}" stroke="var(--sm-bg)" stroke-width="1.5"/>`;
        s += `<text x="${(toX(pt.re)+7).toFixed(2)}" y="${(toY(pt.im)-6).toFixed(2)}" fill="${col}" font-size="10" font-weight="700" font-family="JetBrains Mono">${lab}</text>`;
      };
      const rotatePath = (gammaStart, sweepAng)=>{
        const mag=cAbs(gammaStart), a0=Math.atan2(gammaStart.im,gammaStart.re);
        let path=''; const N=36;
        for(let k=0;k<=N;k++){
          const a = a0 - sweepAng*k/N;
          const x=toX(mag*Math.cos(a)), y=toY(mag*Math.sin(a));
          path += (k===0?'M':'L')+x.toFixed(2)+','+y.toFixed(2)+' ';
        }
        return path;
      };
      const jumpPath = (yStart, bEnd)=>{
        let path=''; const N=24;
        for(let k=0;k<=N;k++){
          const b = yStart.im + (bEnd-yStart.im)*k/N;
          const g = admittanceToGamma({re:yStart.re, im:b});
          const x=toX(g.re), y=toY(g.im);
          path += (k===0?'M':'L')+x.toFixed(2)+','+y.toFixed(2)+' ';
        }
        return path;
      };

      const SOL_COLORS = ['#7FD48C','#B98CE0'];
      const startGamma = sm.conn==='shunt' ? {re:-loadPhys.rho.re, im:-loadPhys.rho.im} : loadPhys.rho;

      if(sm.method==='stub'){
      if(sm.conn==='shunt'){
        dot(startGamma, "L'", 'var(--sm-text-dim)'); // punto de la admitancia de la carga (diametralmente opuesto a L)
      }

      if(sm.count===1){
        const sols = matchSingleStub(loadPhys.rho, beta, sm.conn, sm.term);
        if(sols.length<2){
          stubResultsHTML = `<div class="complex-card hero" style="grid-column:1/-1;"><div class="sym">Ya está acoplada</div><div class="num" style="font-size:0.85rem;">|ρ|≈0 — no hace falta ningún stub.</div></div>`;
        } else {
        const solIdxList = sm.compareBoth ? [0,1] : [sm.solution];
        solIdxList.forEach((idx,i)=>{
          const sol = sols[idx]; if(!sol) return;
          const col = sm.compareBoth ? SOL_COLORS[i] : '#7FD48C';
          const rotAng = ((Math.atan2(startGamma.im,startGamma.re)-Math.atan2(sol.point.im,sol.point.re))%(2*Math.PI)+2*Math.PI)%(2*Math.PI);
          s += `<path d="${rotatePath(startGamma, rotAng)}" fill="none" stroke="${col}" stroke-width="1.3" stroke-dasharray="${i===1?'5,3':'0'}"/>`;
          const ySol = impedanceAt(sol.point);
          s += `<path d="${jumpPath(ySol, 0)}" fill="none" stroke="${col}" stroke-width="1.3" stroke-dasharray="2,2"/>`;
          dot(sol.point, sm.compareBoth?(idx===0?'A':'B'):'S', col);
          if(!sm.compareBoth) schematicInfo.sol = sol;
        });
        if(sm.compareBoth){
          stubResultsHTML = `
            <div class="complex-card" style="border-color:${SOL_COLORS[0]};"><div class="sym">A: l₁ / L₁</div><div class="num">${fmtL(sols[0].l1)} / ${fmtL(sols[0].L1)}</div></div>
            <div class="complex-card" style="border-color:${SOL_COLORS[1]};"><div class="sym">B: l₁ / L₁</div><div class="num">${fmtL(sols[1].l1)} / ${fmtL(sols[1].L1)}</div></div>`;
        } else {
          const sol = sols[sm.solution];
          stubResultsHTML = `
            <div class="complex-card"><div class="sym">l₁ (carga → stub)</div><div class="num">${fmtL(sol.l1)}</div></div>
            <div class="complex-card hero"><div class="sym">L₁ (longitud del stub)</div><div class="num">${fmtL(sol.L1)}</div></div>`;
        }
        stubNoteHTML = `${sm.conn==='shunt'?"<b>L'</b> = admitancia de la carga (diametralmente opuesta a L). ":''}El punto resaltado = donde la línea ya tiene ${sm.conn==='shunt'?'g':'r'}=1 (línea sólida = giro hacia el generador; punteada = lo que aporta el stub).`;
        const rows = (idx)=>{
          const sol = sols[idx];
          return [
            {label:'Carga', y: impedanceAt(startGamma), roe: loadPhys.vswr},
            {label:`Antes del stub (l₁=${fmtL(sol.l1)})`, y: {re: impedanceAt(sol.point).re, im: impedanceAt(startGamma).im}, roe: loadPhys.vswr},
            {label:'Después del stub (acoplado)', y:{re:1,im:0}, roe:1},
          ];
        };
        stubBreakdownHTML = sm.compareBoth
          ? segmentTable('Detalle — Solución A', rows(0)) + segmentTable('Detalle — Solución B', rows(1))
          : segmentTable('Detalle del tramo', rows(sm.solution));
        }
      } else {
        const d0 = sm.d0Frac*phys.lambda, d12 = sm.d12Frac*phys.lambda;
        const res = matchDoubleStub(loadPhys.rho, beta, d0, d12, sm.conn, sm.term);
        if(res.error){
          stubResultsHTML = `<div class="complex-card hero" style="grid-column:1/-1;"><div class="sym">Sin solución</div><div class="num" style="font-size:0.8rem;font-weight:500;color:var(--amber);">${res.error}</div></div>`;
        } else {
          dot(res.B,'B','var(--sm-text-dim)');
          const angB = Math.atan2(res.B.im,res.B.re), angStart0 = Math.atan2(startGamma.im,startGamma.re);
          const rot0 = ((angStart0-angB)%(2*Math.PI)+2*Math.PI)%(2*Math.PI);
          const solIdxList = sm.compareBoth ? [0,1] : [0];
          solIdxList.forEach((idx,i)=>{
            const sol = res.sols[idx]; if(!sol) return;
            const col = sm.compareBoth ? SOL_COLORS[i] : '#7FD48C';
            const dash = i===1?'5,3':'0';
            s += `<path d="${rotatePath(startGamma, rot0)}" fill="none" stroke="${col}" stroke-width="1.3" stroke-dasharray="${dash}"/>`;
            const yB = impedanceAt(res.B), yAfter1 = impedanceAt(sol.P);
            s += `<path d="${jumpPath(yB, yAfter1.im)}" fill="none" stroke="${col}" stroke-width="1.3" stroke-dasharray="2,2"/>`;
            const rot12 = ((Math.atan2(sol.P.im,sol.P.re)-Math.atan2(sol.C.im,sol.C.re))%(2*Math.PI)+2*Math.PI)%(2*Math.PI);
            s += `<path d="${rotatePath(sol.P, rot12)}" fill="none" stroke="${col}" stroke-width="1.3" stroke-dasharray="${dash}"/>`;
            const yBefore2 = impedanceAt(sol.C);
            s += `<path d="${jumpPath(yBefore2, 0)}" fill="none" stroke="${col}" stroke-width="1.3" stroke-dasharray="2,2"/>`;
            dot(sol.P, sm.compareBoth?(idx===0?'1A':'1B'):'1', col);
            dot(sol.C, sm.compareBoth?(idx===0?'2A':'2B'):'2', sm.compareBoth?col:'#E0B34D');
            if(!sm.compareBoth) schematicInfo.sol = sol;
          });
          if(sm.compareBoth){
            stubResultsHTML = `
              <div class="complex-card" style="border-color:${SOL_COLORS[0]};"><div class="sym">A: L₁ / L₂</div><div class="num">${fmtL(res.sols[0].L1)} / ${fmtL(res.sols[0].L2)}</div></div>
              <div class="complex-card" style="border-color:${SOL_COLORS[1]};"><div class="sym">B: L₁ / L₂</div><div class="num">${fmtL(res.sols[1].L1)} / ${fmtL(res.sols[1].L2)}</div></div>`;
          } else {
            const sol = res.sols[0];
            stubResultsHTML = `
              <div class="complex-card"><div class="sym">L₁ (stub en d₀)</div><div class="num">${fmtL(sol.L1)}</div></div>
              <div class="complex-card hero"><div class="sym">L₂ (stub en d₀+d₁₂)</div><div class="num">${fmtL(sol.L2)}</div></div>`;
          }
          stubNoteHTML = `${sm.conn==='shunt'?"<b>L'</b> = admitancia de la carga. ":''}<b>B</b> = en d₀ (antes del stub 1). <b>1</b> = justo después del stub 1. <b>2</b> = en d₀+d₁₂, ya sobre ${sm.conn==='shunt'?'g':'r'}=1 (el stub 2 cierra el acople). Línea sólida = tramo de línea; punteada = lo que aporta cada stub.`;
          const rows = (idx)=>{
            const sol = res.sols[idx];
            const yB = impedanceAt(res.B), yAfter1 = impedanceAt(sol.P), yBefore2 = impedanceAt(sol.C);
            const roeB = (1+cAbs(res.B))/(1-cAbs(res.B));
            const roeMid = (1+cAbs(sol.P))/(1-cAbs(sol.P));
            return [
              {label:'Carga', y: impedanceAt(startGamma), roe: loadPhys.vswr},
              {label:`Antes del stub 1 (d₀=${sm.d0Frac.toFixed(3)}λ)`, y: yB, roe: roeB},
              {label:'Stub 1 (aporta)', y: {re:0, im: yAfter1.im-yB.im}, roe: null},
              {label:'Después del stub 1', y: yAfter1, roe: roeMid},
              {label:`Antes del stub 2 (+d₁₂=${sm.d12Frac.toFixed(3)}λ)`, y: yBefore2, roe: roeMid},
              {label:'Stub 2 (aporta)', y: {re:0, im: -yBefore2.im}, roe: null},
              {label:'Después del stub 2 (acoplado)', y:{re:1,im:0}, roe:1},
            ];
          };
          stubBreakdownHTML = sm.compareBoth
            ? segmentTable('Detalle — Solución A', rows(0)) + segmentTable('Detalle — Solución B', rows(1))
            : segmentTable('Detalle por tramo', rows(0));
        }
      }
      } else if(sm.method==='quarter'){
        const Z0mag = cAbs(loadPhys.Z0c);
        const sols = matchQuarterWave(loadPhys.rho, beta, Z0mag);
        const sol = sols[sm.q4Solution] || sols[0];
        dot(sol.point, sol.atMax ? 'Bmax' : 'Bmin', 'var(--sm-e)');
        const rotAng = ((Math.atan2(startGamma.im,startGamma.re)-Math.atan2(sol.point.im,sol.point.re))%(2*Math.PI)+2*Math.PI)%(2*Math.PI);
        s += `<path d="${rotatePath(loadPhys.rho, rotAng)}" fill="none" stroke="var(--sm-e)" stroke-width="1.3"/>`;
        stubResultsHTML = `
          <div class="complex-card"><div class="sym">l<sub>a</sub> (carga → transformador)</div><div class="num">${fmtL(sol.la)}</div></div>
          <div class="complex-card"><div class="sym">Z<sub>B</sub> (real, en ese punto)</div><div class="num">${sol.ZB.toFixed(2)} Ω</div></div>
          <div class="complex-card hero"><div class="sym">Z<sub>a</sub> (Z₀ del transformador)</div><div class="num">${sol.Za.toFixed(2)} Ω</div></div>
          <div class="complex-card"><div class="sym">Longitud del transformador</div><div class="num">λ/4</div></div>`;
        stubNoteHTML = `Punto <b>${sol.atMax?'Bmax':'Bmin'}</b> = ${sol.atMax?'máximo':'mínimo'} de tensión, la primera impedancia puramente real que se encuentra girando desde la carga hacia el generador (ec. 2-100). El tramo de λ/4 con Z₀=Z<sub>a</sub>=√(Z₀·Z<sub>B</sub>) intercalado justo ahí deja Z₀ acoplado del lado del generador (ec. 2-99/2-101). Recordá: este método es angosto en banda — si cambia la frecuencia, el tramo deja de medir exactamente λ/4.`;
        stubBreakdownHTML = segmentTable('Detalle', [
          {label:'Carga', y: impedanceAt(loadPhys.rho), roe: loadPhys.vswr},
          {label:`En B (l\u2090=${fmtL(sol.la)})`, y: {re: sol.ZB/Z0mag, im:0}, roe: sol.atMax ? loadPhys.vswr : 1/loadPhys.vswr},
          {label:'Después del transformador λ/4', y: {re:1,im:0}, roe: 1},
        ]);
        schematicInfo.q4 = sol;
      }
    }

    svg.innerHTML = s;
    if(document.getElementById('stubResultsGrid')){
      document.getElementById('stubResultsGrid').innerHTML = stubResultsHTML;
      document.getElementById('stubMatchNote').innerHTML = stubNoteHTML;
      document.getElementById('stubBreakdown').innerHTML = stubBreakdownHTML;
      if(state.stubMatch.enabled) drawStubSchematic(state.stubMatch, schematicInfo);
    }

    const Z0c = loadPhys.Z0c;
    const zHatL = state.loadMode==='open' ? null : cDiv(loadPhys.ZL, Z0c);
    document.getElementById('valZhatL').textContent = state.loadMode==='open' ? '→ ∞ (abierto)' : fmtComplex(zHatL,3);
    document.getElementById('valRhoChart').textContent = `${rho.toFixed(3)} ∠ ${loadPhys.rhoPhase.toFixed(1)}°`;

    const gammaI = {re:uI, im:vI};
    const zHatI = cDiv(cAdd({re:1,im:0},gammaI), cSub({re:1,im:0},gammaI));
    document.getElementById('valZhatI').textContent = fmtComplex(zHatI,3);
    document.getElementById('valSmithVSWR').textContent = isFinite(loadPhys.vswr) ? loadPhys.vswr.toFixed(2) : '∞';

    const lossy = phys.alpha*phys.length > 0.01;
    let note = `l/λ = <b>${(phys.length/phys.lambda).toFixed(3)}</b> → en la carta esto son <b>${(phys.length/phys.lambda*2).toFixed(3)} vueltas</b> (cada vuelta = 0.5λ).`;
    if(lossy){
      const ZiChartMag = cAbs(cMul(zHatI, Z0c));
      note += ` <br><span style="color:var(--amber)">Esta línea tiene pérdidas (αl=${(phys.alpha*phys.length).toExponential(2)}): "i" (azul) es la construcción auxiliar sin pérdidas — no coincide con la Z<sub>i</sub> real de la Etapa 4 (${cAbs(loadPhys.Zi).toFixed(2)} Ω). El punto <b>E</b> (rosa, sec. 2.15) sí: es "i" acercado al centro por e<sup>−2αl</sup>, la espiral real (ec. 2-91). Activá "Línea ideal" en Materiales para que E e i coincidan.</span>`;
    } else {
      note += ` <br><span style="color:var(--copper-bright)">αl≈0: la Z<sub>i</sub> leída acá coincide con la de la Etapa 4 (${cAbs(loadPhys.Zi).toFixed(2)} Ω) ✓</span>`;
    }
    document.getElementById('smithNote').innerHTML = note;
  }

  // ---------- UI: ACOPLAMIENTO CON STUBS ----------
  const stubMatchCheck = document.getElementById('stubMatchCheck');
  const stubMatchFieldsEl = document.getElementById('stubMatchFields');
  const stubOneFieldsEl = document.getElementById('stubOneFields');
  const stubTwoFieldsEl = document.getElementById('stubTwoFields');
  const stubMethodFieldsEl = document.getElementById('stubMethodFields');
  const quarterFieldsEl = document.getElementById('quarterFields');

  function selectCard(containerId, attr, value){
    document.querySelectorAll(`#${containerId} .load-card`).forEach(c=>{
      c.classList.toggle('active', c.dataset[attr]===String(value));
    });
  }
  document.querySelectorAll('#matchMethodCards .load-card').forEach(card=>{
    card.onclick = ()=>{
      state.stubMatch.method = card.dataset.method;
      selectCard('matchMethodCards','method',state.stubMatch.method);
      stubMethodFieldsEl.style.display = state.stubMatch.method==='stub' ? 'block' : 'none';
      quarterFieldsEl.style.display = state.stubMatch.method==='quarter' ? 'block' : 'none';
      drawSmithChart();
    };
  });
  selectCard('matchMethodCards','method',state.stubMatch.method);
  document.getElementById('q4SolutionSelect').onchange = (e)=>{
    state.stubMatch.q4Solution = +e.target.value;
    drawSmithChart();
  };
  document.querySelectorAll('#stubCountCards .load-card').forEach(card=>{
    card.onclick = ()=>{
      state.stubMatch.count = +card.dataset.count;
      selectCard('stubCountCards','count',state.stubMatch.count);
      stubOneFieldsEl.style.display = state.stubMatch.count===1 ? 'block' : 'none';
      stubTwoFieldsEl.style.display = state.stubMatch.count===2 ? 'block' : 'none';
      drawSmithChart();
    };
  });
  document.querySelectorAll('#stubConnCards .load-card').forEach(card=>{
    card.onclick = ()=>{
      state.stubMatch.conn = card.dataset.conn;
      selectCard('stubConnCards','conn',state.stubMatch.conn);
      drawSmithChart();
    };
  });
  document.querySelectorAll('#stubTermCards .load-card').forEach(card=>{
    card.onclick = ()=>{
      state.stubMatch.term = card.dataset.term;
      selectCard('stubTermCards','term',state.stubMatch.term);
      drawSmithChart();
    };
  });
  selectCard('stubCountCards','count',state.stubMatch.count);
  selectCard('stubConnCards','conn',state.stubMatch.conn);
  selectCard('stubTermCards','term',state.stubMatch.term);

  document.getElementById('stubSolutionSelect').onchange = (e)=>{
    state.stubMatch.solution = +e.target.value;
    drawSmithChart();
  };
  document.getElementById('stubCompareCheck').checked = state.stubMatch.compareBoth;
  document.getElementById('stubCompareCheck').onchange = (e)=>{
    state.stubMatch.compareBoth = e.target.checked;
    document.getElementById('stubSolutionSelect').disabled = e.target.checked;
    drawSmithChart();
  };

  const stubD0Slider = document.getElementById('stubD0Slider');
  const stubD12Slider = document.getElementById('stubD12Slider');
  stubD0Slider.value = state.stubMatch.d0Frac*100;
  stubD12Slider.value = state.stubMatch.d12Frac*100;
  document.getElementById('stubD0Val').textContent = state.stubMatch.d0Frac.toFixed(2)+'λ';
  document.getElementById('stubD12Val').textContent = state.stubMatch.d12Frac.toFixed(3)+'λ';
  stubD0Slider.oninput = ()=>{
    state.stubMatch.d0Frac = +stubD0Slider.value/100;
    document.getElementById('stubD0Val').textContent = state.stubMatch.d0Frac.toFixed(2)+'λ';
    drawSmithChart();
  };
  stubD12Slider.oninput = ()=>{
    state.stubMatch.d12Frac = +stubD12Slider.value/100;
    document.getElementById('stubD12Val').textContent = state.stubMatch.d12Frac.toFixed(3)+'λ';
    drawSmithChart();
  };

  stubMatchCheck.onchange = ()=>{
    state.stubMatch.enabled = stubMatchCheck.checked;
    stubMatchFieldsEl.style.display = state.stubMatch.enabled ? 'block' : 'none';
    drawSmithChart();
  };

  // ---------- UI: carta de Smith — rejilla de admitancia / escalas auxiliares / modo impresión ----------
  const smithAdmToggle = document.getElementById('smithAdmToggle');
  smithAdmToggle.checked = state.smithShowAdmittance;
  smithAdmToggle.onchange = ()=>{
    state.smithShowAdmittance = smithAdmToggle.checked;
    drawSmithChart();
  };
  const smithScalesToggle = document.getElementById('smithScalesToggle');
  smithScalesToggle.checked = state.smithShowScales;
  smithScalesToggle.onchange = ()=>{
    state.smithShowScales = smithScalesToggle.checked;
    drawSmithChart();
  };
  const smithPrintToggle = document.getElementById('smithPrintToggle');
  smithPrintToggle.checked = state.smithPrintMode;
  smithPrintToggle.onchange = ()=>{
    state.smithPrintMode = smithPrintToggle.checked;
    drawSmithChart();
  };

