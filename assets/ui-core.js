/*
 * Simulador de líneas de transmisión — v1.18
 * Módulo: ui-core.js
 * UI de geometría, materiales, slider de frecuencia y control de carga Z_L (Etapa 4).
 *
 * Este archivo se ejecuta como <script> clásico (no ES module) junto a los
 * demás módulos de /assets, en el orden indicado en index.html. Las variables
 * y funciones declaradas a nivel superior (let/const/function) se comparten
 * entre todos estos archivos porque el navegador las ejecuta en el mismo
 * ámbito léxico global — igual que el <script> único de la v1.17.
 */
  // ---------- UI: GEO CARDS ----------
  const geoDefs = [
    {key:'bifilar', label:'Bifilar', icon:`<circle cx="10" cy="20" r="6" fill="none" stroke="var(--copper)" stroke-width="2"/><circle cx="34" cy="20" r="6" fill="none" stroke="var(--copper)" stroke-width="2"/>`},
    {key:'coaxial', label:'Coaxial', icon:`<circle cx="22" cy="20" r="13" fill="none" stroke="var(--copper)" stroke-width="2"/><circle cx="22" cy="20" r="4" fill="var(--copper)"/>`},
    {key:'placas', label:'Placas paralelas', icon:`<rect x="6" y="12" width="32" height="4" fill="var(--copper)"/><rect x="6" y="26" width="32" height="4" fill="var(--copper)"/>`},
  ];
  const geoCardsEl = document.getElementById('geoCards');
  geoDefs.forEach(g=>{
    const div = document.createElement('div');
    div.className='geo-card'+(state.geo===g.key?' active':'');
    div.dataset.geo=g.key;
    div.tabIndex=0;
    div.setAttribute('role','button');
    div.innerHTML = `<svg width="44" height="40" viewBox="0 0 44 40">${g.icon}</svg><div class="geo-card-label">${g.label}</div>`;
    div.onclick = ()=>{ state.geo=g.key; render(); };
    geoCardsEl.appendChild(div);
  });

  // accesibilidad: Enter/Espacio activan cualquier tarjeta clickeable (geo-card, load-card)
  document.addEventListener('keydown', (e)=>{
    if((e.key==='Enter' || e.key===' ') && document.activeElement){
      const el = document.activeElement;
      if(el.classList.contains('geo-card') || el.classList.contains('load-card')){
        e.preventDefault();
        el.click();
      }
    }
  });

  // ---------- UI: MATERIAL SELECTS ----------
  const condSel = document.getElementById('condSel');
  CONDUCTORS.forEach((c,i)=>{
    const o=document.createElement('option'); o.value=i; o.textContent=c.name; condSel.appendChild(o);
  });
  condSel.value = state.condIdx;
  condSel.onchange = ()=>{ state.condIdx=+condSel.value; updateAll(); };

  const dielSel = document.getElementById('dielSel');
  DIELECTRICS.forEach((d,i)=>{
    const o=document.createElement('option'); o.value=i; o.textContent=d.name; dielSel.appendChild(o);
  });
  dielSel.value = state.dielIdx;
  dielSel.onchange = ()=>{ state.dielIdx=+dielSel.value; updateAll(); };

  // ---------- UI: FREQ SLIDER ----------
  const freqSlider = document.getElementById('freqSlider');
  freqSlider.value = state.freqSliderVal;
  freqSlider.oninput = ()=>{ state.freqSliderVal=+freqSlider.value; updateAll(); };

  const lengthSlider = document.getElementById('lengthSlider');
  lengthSlider.value = state.lengthSliderVal;
  lengthSlider.oninput = ()=>{ state.lengthSliderVal=+lengthSlider.value; updateAll(); };

  // ---------- UI: CARGA Z_L (Etapa 4) ----------
  const loadCardsEl = document.getElementById('loadCards');
  const customLoadFieldsEl = document.getElementById('customLoadFields');

  function buildCustomLoadFields(){
    customLoadFieldsEl.innerHTML='';
    if(state.loadMode!=='custom') return;
    const defs = [
      {key:'loadR', label:'R_L (parte resistiva)', min:0, max:500, step:1, unit:'Ω'},
      {key:'loadX', label:'X_L (parte reactiva, + inductiva / − capacitiva)', min:-300, max:300, step:1, unit:'Ω'},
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
        refreshLoad();
        refreshGen(); // el factor de rebote depende de loadPhys.rhoExp: hay que recalcularlo también acá
      };
      customLoadFieldsEl.appendChild(row);
    });
  }

  loadCardsEl.querySelectorAll('.load-card').forEach(card=>{
    card.onclick = ()=>{
      state.loadMode = card.dataset.mode;
      loadCardsEl.querySelectorAll('.load-card').forEach(c=>c.classList.toggle('active', c===card));
      buildCustomLoadFields();
      refreshLoad();
      refreshGen(); // idem: cambiar de carga sin esto dejaba el tren de ecos con datos viejos
    };
  });
  loadCardsEl.querySelector(`[data-mode="${state.loadMode}"]`).classList.add('active');
  buildCustomLoadFields();

  function refreshLoad(){
    if(!phys) return;
    const Z0c = { re: phys.Z0mag*Math.cos(phys.Z0phase), im: phys.Z0mag*Math.sin(phys.Z0phase) };
    let ZL, rho;
    if(state.loadMode==='matched'){
      ZL = Z0c; rho = {re:0, im:0};
    } else if(state.loadMode==='short'){
      ZL = {re:0, im:0}; rho = {re:-1, im:0};
    } else if(state.loadMode==='open'){
      ZL = {re:1e9, im:0}; rho = {re:1, im:0};
    } else {
      ZL = {re:state.loadR, im:state.loadX};
      rho = cDiv(cSub(ZL,Z0c), cAdd(ZL,Z0c));
    }
    // e^{-2γl}, luego Zi = Z0·(1+ρ·e^{-2γl})/(1-ρ·e^{-2γl})  (ec. 2-34)
    const expTerm = cExpn({re:-2*phys.alpha*phys.length, im:-2*phys.beta*phys.length});
    const rhoExp = cMul(rho, expTerm);
    const Zi = cMul(Z0c, cDiv(cAdd({re:1,im:0},rhoExp), cSub({re:1,im:0},rhoExp)));
    const rhoMag = cAbs(rho);
    const vswr = rhoMag<0.999999 ? (1+rhoMag)/(1-rhoMag) : Infinity;
    loadPhys = {
      ZL, rho, Z0c, Zi, rhoExp,
      rhoMag, rhoPhase: Math.atan2(rho.im,rho.re)*180/Math.PI, vswr
    };
    updateLoadDOM();
    drawSmithChart(); // depende sólo de loadPhys/phys: se encadena acá para no repetir el bug de la Etapa 6
  }

  function updateLoadDOM(){
    if(!loadPhys) return;
    document.getElementById('valRhoMag').textContent = loadPhys.rhoMag.toFixed(3);
    document.getElementById('valRhoPhase').textContent = loadPhys.rhoPhase.toFixed(1);
    document.getElementById('valVSWR').textContent = isFinite(loadPhys.vswr) ? loadPhys.vswr.toFixed(2) : '∞';
    document.getElementById('valZL').textContent =
      state.loadMode==='open' ? '∞ (abierto)' :
      state.loadMode==='short' ? '0 (corto)' :
      `${loadPhys.ZL.re.toFixed(1)} ${loadPhys.ZL.im>=0?'+':'−'} j${Math.abs(loadPhys.ZL.im).toFixed(1)}`;
    document.getElementById('valZiMag').textContent = cAbs(loadPhys.Zi).toFixed(2);
    document.getElementById('valZiPhase').textContent = (Math.atan2(loadPhys.Zi.im,loadPhys.Zi.re)*180/Math.PI).toFixed(2);
    document.getElementById('valZiRe').textContent = loadPhys.Zi.re.toFixed(2);
    document.getElementById('valZiIm').textContent = loadPhys.Zi.im.toFixed(2);
    // |ρ| puede superar 1 cuando Z0 es complejo (línea con pérdidas) — física real, no un error;
    // se avisa acá para que no se lea como un bug del simulador (ver también Etapa 9, RL).
    const rhoNote = document.getElementById('rhoOverOneNote');
    if(loadPhys.rhoMag>=1){
      rhoNote.style.display = 'block';
      rhoNote.innerHTML = `<b>Nota:</b> |ρ|=${loadPhys.rhoMag.toFixed(3)} es mayor que 1. Con Z₀ real esto sería imposible para una carga pasiva, pero acá Z₀ es <i>complejo</i> `+
        `(la línea tiene pérdidas) y eso permite que |ρ|>1 sin violar la conservación de energía — el "exceso" no es potencia extra reflejada hacia el generador, se compensa con las pérdidas propias de la línea. `+
        `Por eso el ROE de arriba se muestra como "∞": la fórmula clásica (1+|ρ|)/(1−|ρ|) asume |ρ|≤1 y da negativa si no.`;
    } else {
      rhoNote.style.display = 'none';
    }
  }

