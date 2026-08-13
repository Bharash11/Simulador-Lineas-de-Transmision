/*
 * Simulador de líneas de transmisión — v1.18
 * Módulo: core-data.js
 * Constantes físicas, tablas de materiales, estado global y utilidades de formato (frecuencia, notación ingenieril).
 *
 * Este archivo se ejecuta como <script> clásico (no ES module) junto a los
 * demás módulos de /assets, en el orden indicado en index.html. Las variables
 * y funciones declaradas a nivel superior (let/const/function) se comparten
 * entre todos estos archivos porque el navegador las ejecuta en el mismo
 * ámbito léxico global — igual que el <script> único de la v1.17.
 */
  const MU0 = 4*Math.PI*1e-7;
  const EPS0 = 8.8542e-12;
  const C_LIGHT = 3e8;

  const CONDUCTORS = [
    {name:'Fierro (hierro)', sigma:1.03e7},
    {name:'Níquel', sigma:1.45e7},
    {name:'Latón', sigma:1.50e7},
    {name:'Zinc', sigma:1.67e7},
    {name:'Tungsteno', sigma:1.82e7},
    {name:'Aluminio', sigma:3.82e7},
    {name:'Oro', sigma:4.10e7},
    {name:'Cobre', sigma:5.80e7},
    {name:'Plata', sigma:6.17e7},
  ];

  const DIELECTRICS = [
    {name:'Aire', epsr:1.0005, tand:0},
    {name:'Teflón', epsr:2.1, tand:0.30e-3},
    {name:'Polipropileno', epsr:2.25, tand:0.30e-3},
    {name:'Polietileno', epsr:2.26, tand:0.20e-3},
    {name:'Poliestireno', epsr:2.56, tand:0.05e-3},
    {name:'Hule', epsr:2.75, tand:2.00e-3},
    {name:'Papel', epsr:3.0, tand:8.00e-3},
    {name:'Nylon', epsr:3.5, tand:20.00e-3},
    {name:'Vidrio Pyrex', epsr:4.0, tand:0.60e-3},
    {name:'Baquelita', epsr:4.74, tand:22.00e-3},
    {name:'Mica', epsr:5.4, tand:0.60e-3},
    {name:'Porcelana', epsr:6.0, tand:14.00e-3},
  ];

  const state = {
    geo:'bifilar',
    condIdx:7,   // Cobre
    dielIdx:3,   // Polietileno
    freqSliderVal:11.06, // da f≈999.95 Hz ≈ 1 kHz (Ejercicio 2-2). Recalibrado en v1.19: el valor
    // anterior (20) databa de cuando FREQ_MAX_EXP correspondía a 900 GHz; al extender el techo a
    // 110 GHz (ver FREQ_MAX_EXP más abajo) el mapeo slider→frecuencia cambió y 20 pasó a significar
    // 6.43 kHz, no 1 kHz — con eso el estado por defecto quedaba en régimen de ALTA frecuencia en
    // vez de BAJA, usando la fórmula equivocada de L y R para reproducir el ejercicio del libro.
    lengthSliderVal:60, // maps to ~1000 m (1 km, como Ejercicio 2-4)
    waveAmplitude:5,   // V0 en volts
    animSpeedHz:0.4,   // ciclos visuales por segundo (desacelerado, no es la f real)
    animPlaying:true,
    loadMode:'matched', // 'matched' | 'short' | 'open' | 'custom'
    loadR:100,          // Ω, sólo usado en modo 'custom'
    loadX:0,            // Ω, sólo usado en modo 'custom'
    stubMode:'short',   // 'short' | 'open' — terminación del stub (Etapa 5)
    stubLenFrac:15,     // longitud del stub en centésimas de λ (15 -> 0.15λ)
    resonN:1,           // 1|3|5 — múltiplo impar de λ/4 elegido como resonador (Etapa 10)
    genVg:10,           // V, voltaje interno (Thevenin) del generador (Etapa 6)
    genMode:'matched',  // 'matched' | 'short' | 'open' | 'custom' — Zg (Etapa 6)
    genR:100,           // Ω, sólo usado en modo 'custom'
    genX:0,              // Ω, sólo usado en modo 'custom'
    abcdZFrac:50,        // % de la longitud l, posición explorada en V(z)/I(z) (Etapa 7)
    z0Lock:{
      enabled:false,
      target:50,            // Ω, Z0 objetivo (fórmula ideal sin pérdidas, Z0=√(L/C))
      solveFor:{bifilar:'d', coaxial:'b', placas:'a'}, // qué dimensión se despeja, por geometría
    },
    idealLine:false,   // fuerza R=G=0 (línea sin pérdidas) para comparar contra cálculos analíticos ideales
    smithShowAdmittance:true, // rejilla de admitancia (g,b) superpuesta en la carta de Smith
    smithShowScales:true,     // tira de escalas auxiliares (ROE, pérd. retorno, |Γ|, pérd. desadapt., transmisión) bajo la carta
    smithPrintMode:false,     // paleta clara para imprimir/exportar la carta de Smith
    stubMatch:{
      enabled:false,
      method:'stub',       // 'stub' (sec. 2.16.2 a 2.16.4) | 'quarter' (transformador λ/4, sec. 2.16.1)
      count:1,            // 1 | 2
      conn:'shunt',        // 'shunt' (paralelo, admitancia) | 'series' (impedancia)
      term:'short',        // 'short' | 'open' — terminación de TODOS los equilibradores
      solution:0,          // 0|1 — cuál de las 2 soluciones de 1 stub mostrar (si compareBoth=false)
      compareBoth:false,   // mostrar las 2 soluciones superpuestas para comparar
      d0Frac:0.1,          // λ, distancia carga→stub1 (2 stubs)
      d12Frac:0.125,       // λ, distancia entre stub1 y stub2 (2 stubs) — 0.125λ=λ/8, valor típico del libro
      q4Solution:0,        // 0|1 — cuál de los 2 puntos reales (0° ó 180°) usar para el transformador λ/4
    },
    dims:{
      bifilar:{a:1, d:10},        // mm
      coaxial:{a:1.5, b:4, wall:1}, // mm (c = b+wall)
      placas:{a:2, b:50},         // mm
    }
  };

  // Copia congelada del estado por defecto, tomada ACÁ (antes de que state-share.js
  // pueda mezclarle encima un estado leído de la URL) — usada por la suite de tests
  // (assets/tests.js, v1.21) para poder probar casos como el Ejercicio 2-2 sin importar
  // qué tenga puesto la persona en la app en ese momento, y para devolver el estado
  // exactamente como estaba al terminar de correr los tests.
  const DEFAULT_STATE_SNAPSHOT = JSON.parse(JSON.stringify(state));

  // física compartida, actualizada por updateAll() y leída cuadro a cuadro por la animación
  let phys = null;
  let loadPhys = null; // { ZL, rho, Z0c, Zi, rhoMag, rhoPhase, vswr, rhoExp }
  let animPhase = 0;
  let lastFrameTime = null;

  const FREQ_MIN_EXP = 2;                    // 100 Hz
  const FREQ_MAX_EXP = Math.log10(110e9);    // 110 GHz — límite práctico de conectores/líneas coaxiales reales
                                              // (p.ej. conectores de 1.0 mm); antes eran 900 GHz, donde λ₀≈0.33mm
                                              // queda MÁS CHICA que el propio radio/separación de la línea y el
                                              // modelo TEM cuasi-estático de este simulador deja de tener sentido.
  function freqFromSlider(v){ return Math.pow(10, FREQ_MIN_EXP + (FREQ_MAX_EXP-FREQ_MIN_EXP)*v/100); }
  function sliderFromFreq(f){ return (Math.log10(f)-FREQ_MIN_EXP)/(FREQ_MAX_EXP-FREQ_MIN_EXP)*100; }

  function engNotation(x){
    if(!isFinite(x)) return {mantissa:0, prefix:'', str:'—'};
    if(x===0) return {mantissa:0, prefix:'', str:'0'};
    const sign = x<0?-1:1; const ax=Math.abs(x);
    const prefixes = {'-15':'f','-12':'p','-9':'n','-6':'µ','-3':'m','0':'','3':'k','6':'M','9':'G','12':'T'};
    let e = Math.floor(Math.log10(ax)/3)*3;
    e = Math.max(-15, Math.min(12, e));
    const mantissa = sign*ax/Math.pow(10,e);
    return {mantissa, prefix:prefixes[String(e)] || '', str: mantissa.toFixed(2)+' '+(prefixes[String(e)]||'')};
  }

  function fmtFreq(f){
    const eng = engNotation(f);
    return eng.mantissa.toFixed(eng.mantissa>=100?0:2) + ' ' + eng.prefix + 'Hz';
  }

  function freqAxisLabels(){
    const arr=[];
    for(let g=0; g<=8; g++){
      const f = Math.pow(10, FREQ_MIN_EXP + (FREQ_MAX_EXP-FREQ_MIN_EXP)*g/8);
      const e = engNotation(f);
      arr.push(e.mantissa.toFixed(e.mantissa>=100?0:1)+e.prefix+'Hz');
    }
    return arr;
  }

