/*
 * Simulador de líneas de transmisión — v1.18
 * Módulo: physics.js
 * Cálculo de parámetros primarios (L,C,R,G) por geometría, diseño inverso de geometría desde Z0 objetivo, álgebra compleja y parámetros secundarios (γ, Z0, vp).
 *
 * Este archivo se ejecuta como <script> clásico (no ES module) junto a los
 * demás módulos de /assets, en el orden indicado en index.html. Las variables
 * y funciones declaradas a nivel superior (let/const/function) se comparten
 * entre todos estos archivos porque el navegador las ejecuta en el mismo
 * ámbito léxico global — igual que el <script> único de la v1.17.
 */
  // ---------- PHYSICS ----------
  function skinDepth(f, sigma_c){
    const omega = 2*Math.PI*f;
    return Math.sqrt(2/(omega*MU0*sigma_c));
  }
  function sigmaDielectric(f, epsr, tand){
    const omega = 2*Math.PI*f;
    return omega*epsr*EPS0*tand;
  }

  function computeBifilar(a,d,sigma_c,epsr,tand,f){
    const omega = 2*Math.PI*f;
    const eps = epsr*EPS0;
    const skin = skinDepth(f, sigma_c);
    const sigma_d = sigmaDielectric(f, epsr, tand);
    const ratio = Math.max(d/(2*a), 1.0001);
    const coshInv = Math.acosh(ratio);
    const lowFreq = skin >= a;
    const C = Math.PI*eps/coshInv;
    const G = Math.PI*sigma_d/coshInv;
    let L, R;
    if(lowFreq){
      L = (MU0/Math.PI)*(0.25+coshInv);
      R = 2/(sigma_c*Math.PI*a*a);
    } else {
      L = (MU0/Math.PI)*coshInv;
      R = 1/(Math.PI*a*skin*sigma_c);
    }
    return {L,C,R,G,skin,lowFreq,refLength:a,refLabel:'radio a'};
  }

  function computeCoaxial(a,b,c,sigma_c,epsr,tand,f){
    const eps = epsr*EPS0;
    const skin = skinDepth(f, sigma_c);
    const sigma_d = sigmaDielectric(f, epsr, tand);
    const lnBA = Math.log(b/a);
    const lowFreq = skin >= a;
    const C = 2*Math.PI*eps/lnBA;
    const G = 2*Math.PI*sigma_d/lnBA;
    let L, R;
    if(lowFreq){
      L = (MU0/(2*Math.PI))*( lnBA + 0.25 + (1/(4*(c*c-b*b)))*( b*b - 3*c*c + (4*Math.pow(c,4)/(c*c-b*b))*Math.log(c/b) ) );
      R = (1/(sigma_c*Math.PI))*(1/(a*a) + 1/(c*c-b*b));
    } else {
      L = (MU0/(2*Math.PI))*lnBA;
      R = (1/(2*Math.PI*skin*sigma_c))*(1/a + 1/b);
    }
    return {L,C,R,G,skin,lowFreq,refLength:a,refLabel:'radio a'};
  }

  function computePlacas(a,b,sigma_c,epsr,tand,f){
    const eps = epsr*EPS0;
    const skin = skinDepth(f, sigma_c);
    const sigma_d = sigmaDielectric(f, epsr, tand);
    const L = MU0*a/b;
    const C = eps*b/a;
    const R = 2/(sigma_c*skin*b);
    const G = sigma_d*b/a;
    return {L,C,R,G,skin,lowFreq:false,refLength:a,refLabel:'separación a', onlyHigh:true};
  }

  // ---------- DISEÑO INVERSO: geometría a partir de un Z0 objetivo ----------
  // Se usa la fórmula ideal sin pérdidas Z0=√(L/C) (real, geométrica) — las mismas
  // fórmulas clásicas que ya usan computeBifilar/Coaxial/Placas en su forma de alta
  // frecuencia. El Z0 complejo con pérdidas que resulte más abajo puede diferir un
  // poco de este objetivo, sobre todo a frecuencias bajas (se avisa en la UI).
  function etaOf(epsr){ return Math.sqrt(MU0/(epsr*EPS0)); }

  function solveDimsForZ0(geo, dims, epsr, Z0target, solveKey){
    const eta = etaOf(epsr);
    const clamp = v => Math.max(0.005, Math.min(5000, v));
    const out = Object.assign({}, dims);
    if(geo==='bifilar'){
      // Z0 = (η/π)·acosh(d/2a)  →  d/2a = cosh(Z0·π/η)
      const ratio = Math.cosh(Z0target*Math.PI/eta);
      if(solveKey==='d') out.d = clamp(2*dims.a*ratio);
      else out.a = clamp(dims.d/(2*ratio));
    } else if(geo==='coaxial'){
      // Z0 = (η/2π)·ln(b/a)  →  b/a = e^(Z0·2π/η)
      const k = Math.exp(Z0target*2*Math.PI/eta);
      if(solveKey==='b') out.b = clamp(dims.a*k);
      else out.a = clamp(dims.b/k);
    } else {
      // placas: Z0 = η·(a/b), a=separación, b=ancho
      if(solveKey==='a') out.a = clamp(Z0target*dims.b/eta);
      else out.b = clamp(eta*dims.a/Z0target);
    }
    return out;
  }

  // recalcula la dimensión "bloqueada" y refleja el resultado en su slider (si está montado)
  function syncZ0Lock(){
    if(!state.z0Lock.enabled) return;
    const geo = state.geo;
    const diel = DIELECTRICS[state.dielIdx];
    const solveKey = state.z0Lock.solveFor[geo];
    const before = state.dims[geo];
    const after = solveDimsForZ0(geo, before, diel.epsr, state.z0Lock.target, solveKey);
    Object.assign(before, after); // mutar in-place: los sliders ya montados guardan una referencia a este objeto
    // refleja el valor calculado en su fila de slider, si existe, sin reconstruir el DOM
    const defsOrder = geo==='bifilar' ? ['a','d'] : geo==='coaxial' ? ['a','b','wall'] : ['a','b'];
    const idx = defsOrder.indexOf(solveKey);
    const row = dimFieldsEl && dimFieldsEl.children[idx];
    if(row){
      const input = row.querySelector('input');
      const valSpan = row.querySelector('.val');
      input.value = after[solveKey];
      valSpan.textContent = after[solveKey].toFixed(after[solveKey]<1?3:1)+' mm';
    }
  }

  // ---------- COMPLEX MATH ----------
  function cAdd(a,b){ return {re:a.re+b.re, im:a.im+b.im}; }
  function cSub(a,b){ return {re:a.re-b.re, im:a.im-b.im}; }
  function cMul(a,b){ return {re:a.re*b.re-a.im*b.im, im:a.re*b.im+a.im*b.re}; }
  function cDiv(a,b){ const d=b.re*b.re+b.im*b.im; return {re:(a.re*b.re+a.im*b.im)/d, im:(a.im*b.re-a.re*b.im)/d}; }
  function cAbs(a){ return Math.sqrt(a.re*a.re+a.im*a.im); }
  function cExpn(a){ const m=Math.exp(a.re); return {re:m*Math.cos(a.im), im:m*Math.sin(a.im)}; } // e^(a.re+j·a.im)
  function cCosh(a){ return {re:Math.cosh(a.re)*Math.cos(a.im), im:Math.sinh(a.re)*Math.sin(a.im)}; } // cosh(a+jb)=cosh a·cos b + j sinh a·sin b
  function cSinh(a){ return {re:Math.sinh(a.re)*Math.cos(a.im), im:Math.cosh(a.re)*Math.sin(a.im)}; } // sinh(a+jb)=sinh a·cos b + j cosh a·sin b
  function cSqrt(a){
    const r = cAbs(a);
    const re = Math.sqrt(Math.max(0,(r+a.re)/2));
    let im = Math.sqrt(Math.max(0,(r-a.re)/2));
    if(a.im<0) im = -im;
    return {re,im};
  }

  // gamma = alpha+jbeta, Z0 complejo, a partir de L,C,R,G y omega
  function secondaryParams(L,C,R,G,omega){
    const Z = {re:R, im:omega*L};
    const Y = {re:G, im:omega*C};
    const gamma = cSqrt(cMul(Z,Y));
    const Z0 = cSqrt(cDiv(Z,Y));
    return {
      alpha:gamma.re, beta:gamma.im, gammaMag:cAbs(gamma),
      Z0mag:cAbs(Z0), Z0phase:Math.atan2(Z0.im,Z0.re)*180/Math.PI,
      Z0re:Z0.re, Z0im:Z0.im
    };
  }

  function lengthFromSlider(v){ return Math.pow(10, 5*v/100); } // 1 m .. 100 km

  function computeAll(){
    const geo = state.geo;
    const cond = CONDUCTORS[state.condIdx];
    const diel = DIELECTRICS[state.dielIdx];
    const f = freqFromSlider(state.freqSliderVal);
    const d = state.dims[geo];
    let mm = x=>x/1000;
    let res;
    if(geo==='bifilar'){
      res = computeBifilar(mm(d.a), mm(d.d), cond.sigma, diel.epsr, diel.tand, f);
    } else if(geo==='coaxial'){
      const c = d.b + d.wall;
      res = computeCoaxial(mm(d.a), mm(d.b), mm(c), cond.sigma, diel.epsr, diel.tand, f);
    } else {
      res = computePlacas(mm(d.a), mm(d.b), cond.sigma, diel.epsr, diel.tand, f);
    }
    res.f = f; res.cond = cond; res.diel = diel;
    if(state.idealLine){ res.R = 0; res.G = 0; } // línea ideal: fuerza pérdidas a cero (σc/tanδ quedan visibles pero sin efecto)
    return res;
  }

  // variante de computeAll() que acepta una frecuencia explícita en vez de leerla del slider —
  // se usa para barrer f en la curva de resonancia (Etapa 10) sin tocar el estado global.
  function physAtFreq(f){
    const geo = state.geo;
    const cond = CONDUCTORS[state.condIdx];
    const diel = DIELECTRICS[state.dielIdx];
    const d = state.dims[geo];
    const mm = x=>x/1000;
    let r;
    if(geo==='bifilar') r = computeBifilar(mm(d.a),mm(d.d),cond.sigma,diel.epsr,diel.tand,f);
    else if(geo==='coaxial') r = computeCoaxial(mm(d.a),mm(d.b),mm(d.b+d.wall),cond.sigma,diel.epsr,diel.tand,f);
    else r = computePlacas(mm(d.a),mm(d.b),cond.sigma,diel.epsr,diel.tand,f);
    if(state.idealLine){ r.R=0; r.G=0; }
    const omega = 2*Math.PI*f;
    return secondaryParams(r.L, r.C, r.R, r.G, omega);
  }

