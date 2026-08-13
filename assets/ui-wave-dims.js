/*
 * Simulador de líneas de transmisión — v1.18
 * Módulo: ui-wave-dims.js
 * UI de animación de onda (Etapa 3), campos de dimensiones y bloqueo de Z0 objetivo, además del diagrama de sección transversal y fórmulas.
 *
 * Este archivo se ejecuta como <script> clásico (no ES module) junto a los
 * demás módulos de /assets, en el orden indicado en index.html. Las variables
 * y funciones declaradas a nivel superior (let/const/function) se comparten
 * entre todos estos archivos porque el navegador las ejecuta en el mismo
 * ámbito léxico global — igual que el <script> único de la v1.17.
 */
  // ---------- UI: ONDA (amplitud, velocidad, play/pause) ----------
  const ampSlider = document.getElementById('ampSlider');
  ampSlider.value = state.waveAmplitude;
  const ampValEl = document.getElementById('ampVal');
  ampValEl.textContent = state.waveAmplitude.toFixed(1)+' V';
  ampSlider.oninput = ()=>{
    state.waveAmplitude = +ampSlider.value;
    ampValEl.textContent = state.waveAmplitude.toFixed(1)+' V';
  };

  const speedSlider = document.getElementById('speedSlider');
  speedSlider.value = state.animSpeedHz;
  const speedValEl = document.getElementById('speedVal');
  speedValEl.textContent = state.animSpeedHz.toFixed(1)+' Hz (visual)';
  speedSlider.oninput = ()=>{
    state.animSpeedHz = +speedSlider.value;
    speedValEl.textContent = state.animSpeedHz.toFixed(1)+' Hz (visual)';
  };

  const playBtn = document.getElementById('playBtn');
  playBtn.onclick = ()=>{
    state.animPlaying = !state.animPlaying;
    playBtn.textContent = state.animPlaying ? '⏸ Pausar' : '▶ Reanudar';
    playBtn.classList.toggle('paused', !state.animPlaying);
    if(state.animPlaying) lastFrameTime = null; // evita salto grande al reanudar
  };

  // ---------- UI: DIMENSION FIELDS ----------
  const dimFieldsEl = document.getElementById('dimFields');
  function buildDimFields(){
    dimFieldsEl.innerHTML='';
    const geo = state.geo;
    const d = state.dims[geo];
    const defs = geo==='bifilar' ? [
        {key:'a', label:'Radio del conductor a', min:0.2, max:8, step:0.1, unit:'mm'},
        {key:'d', label:'Separación entre centros d', min:2, max:100, step:0.5, unit:'mm'},
      ] : geo==='coaxial' ? [
        {key:'a', label:'Radio conductor interno a', min:0.2, max:8, step:0.1, unit:'mm'},
        {key:'b', label:'Radio interno del externo b', min:1, max:30, step:0.1, unit:'mm'},
        {key:'wall', label:'Espesor pared externa (c−b)', min:0.2, max:5, step:0.1, unit:'mm'},
      ] : [
        {key:'a', label:'Separación entre placas a', min:0.2, max:10, step:0.1, unit:'mm'},
        {key:'b', label:'Ancho de placa b', min:5, max:100, step:1, unit:'mm'},
      ];
    defs.forEach(def=>{
      const row = document.createElement('div');
      row.className='field-row';
      const locked = state.z0Lock.enabled && state.z0Lock.solveFor[geo]===def.key;
      row.innerHTML = `<label><span>${def.label}${locked?' <span class="tag">calculada</span>':''}</span> <span class="val">${d[def.key].toFixed(1)} ${def.unit}</span></label>
        <input type="range" min="${def.min}" max="${def.max}" step="${def.step}" value="${d[def.key]}" ${locked?'disabled':''}>`;
      const input = row.querySelector('input');
      const valSpan = row.querySelector('.val');
      input.oninput = ()=>{
        if(locked) return; // esta dimensión la despeja syncZ0Lock() a partir del Z0 objetivo
        d[def.key] = +input.value;
        // ajustes de consistencia geométrica, reflejados también en sus propios sliders si están montados
        if(geo==='bifilar' && def.key==='a' && d.d <= 2*d.a){
          d.d = 2*d.a+0.5;
          const dRow = dimFieldsEl.children[1];
          if(dRow){ dRow.querySelector('input').value = d.d; dRow.querySelector('.val').textContent = d.d.toFixed(1)+' mm'; }
        }
        if(geo==='coaxial' && def.key==='a' && d.b <= d.a*1.1){
          d.b = d.a*1.2;
          const bRow = dimFieldsEl.children[1];
          if(bRow){ bRow.querySelector('input').value = d.b; bRow.querySelector('.val').textContent = d.b.toFixed(1)+' mm'; }
        }
        valSpan.textContent = d[def.key].toFixed(1)+' '+def.unit;
        updateAll(); // NUNCA reconstruir los sliders aquí: destruiría el arrastre en curso
      };
      dimFieldsEl.appendChild(row);
    });
  }

  // ---------- UI: FIJAR Z0 OBJETIVO (diseño inverso de geometría) ----------
  const Z0_SOLVE_OPTIONS = {
    bifilar: [ {v:'d', l:'d — separación entre centros'}, {v:'a', l:'a — radio del conductor'} ],
    coaxial: [ {v:'b', l:'b — radio interno del externo'}, {v:'a', l:'a — radio del conductor interno'} ],
    placas:  [ {v:'a', l:'a — separación entre placas'},   {v:'b', l:'b — ancho de placa'} ],
  };
  const z0LockCheck = document.getElementById('z0LockCheck');
  const z0LockFieldsEl = document.getElementById('z0LockFields');
  const z0TargetSlider = document.getElementById('z0TargetSlider');
  const z0TargetValEl = document.getElementById('z0TargetVal');
  const z0SolveSelect = document.getElementById('z0SolveSelect');

  function refreshZ0SolveOptions(){
    const geo = state.geo;
    z0SolveSelect.innerHTML = Z0_SOLVE_OPTIONS[geo].map(o=>`<option value="${o.v}">${o.l}</option>`).join('');
    z0SolveSelect.value = state.z0Lock.solveFor[geo];
  }
  refreshZ0SolveOptions();
  z0TargetSlider.value = state.z0Lock.target;
  z0TargetValEl.textContent = state.z0Lock.target.toFixed(0)+' Ω';

  const idealLineCheck = document.getElementById('idealLineCheck');
  idealLineCheck.checked = state.idealLine;
  idealLineCheck.onchange = ()=>{
    state.idealLine = idealLineCheck.checked;
    updateAll();
  };

  z0LockCheck.onchange = ()=>{
    state.z0Lock.enabled = z0LockCheck.checked;
    z0LockFieldsEl.style.display = state.z0Lock.enabled ? 'block' : 'none';
    buildDimFields(); // para bloquear/desbloquear el slider correspondiente
    updateAll();
  };
  z0TargetSlider.oninput = ()=>{
    state.z0Lock.target = +z0TargetSlider.value;
    z0TargetValEl.textContent = state.z0Lock.target.toFixed(0)+' Ω';
    updateAll();
  };
  z0SolveSelect.onchange = ()=>{
    state.z0Lock.solveFor[state.geo] = z0SolveSelect.value;
    buildDimFields();
    updateAll();
  };

  function updateZ0LockNote(res){
    const note = document.getElementById('z0LockNote');
    if(!state.z0Lock.enabled){ note.textContent=''; return; }
    const diff = res.Z0mag - state.z0Lock.target;
    const pct = Math.abs(diff)/state.z0Lock.target*100;
    if(pct<0.5){
      note.innerHTML = `Z₀ resultante = <b>${res.Z0mag.toFixed(2)} Ω</b> ✓ prácticamente igual al objetivo.`;
    } else {
      // la magnitud de "cuánto mueven R y G el Z0 real" se describe en proporción al % real,
      // en vez de un "un poco" fijo que subestimaba diferencias grandes (ej. 9.4% en bifilar a
      // baja frecuencia) tanto como las chicas (ej. 1.9% en coaxial) — ver Changelog.
      const magWord = pct<2 ? 'apenas' : pct<5 ? 'un poco' : 'de forma apreciable';
      const hint = pct>=5 ? ' Subir la frecuencia (Etapa 2) acerca el Z₀ real al ideal — cuanto menor el peso de R y G frente a ωL y ωC, menor esta diferencia.' : '';
      note.innerHTML = `Z₀ resultante = <b>${res.Z0mag.toFixed(2)} Ω</b> (objetivo: ${state.z0Lock.target} Ω, ${pct.toFixed(1)}% de diferencia) — `+
        `la geometría se calcula con la fórmula ideal sin pérdidas; a esta frecuencia R y G alcanzan a mover ${magWord} el Z₀ complejo real.${hint}`;
    }
  }

  // ---------- DIAGRAM ----------
  function drawDiagram(res){
    const svg = document.getElementById('crossSection');
    const geo = state.geo;
    const d = state.dims[geo];
    const W=280,H=240,cx=W/2,cy=H/2;
    let content='';
    const fieldArcs=(cx0,cy0,r0)=>{
      let s='';
      for(let i=0;i<3;i++){
        const rr=r0+10+i*9;
        s+=`<circle cx="${cx0}" cy="${cy0}" r="${rr}" fill="none" stroke="var(--field-h)" stroke-width="1" stroke-dasharray="3,3" opacity="${0.5-i*0.12}"/>`;
      }
      return s;
    };

    if(geo==='bifilar'){
      const scale = Math.min(100/d.d, 40/d.a);
      const a = d.a*scale, sep=d.d*scale;
      const x1=cx-sep/2, x2=cx+sep/2;
      content += `<line x1="${x1}" y1="${cy}" x2="${x2}" y2="${cy}" stroke="var(--field-e)" stroke-width="1.2" marker-end="url(#arrowE)"/>`;
      content += fieldArcs(x1,cy,a) + fieldArcs(x2,cy,a);
      content += `<circle cx="${x1}" cy="${cy}" r="${a}" fill="var(--copper)" stroke="var(--copper-bright)" stroke-width="1.5"/>`;
      content += `<circle cx="${x2}" cy="${cy}" r="${a}" fill="var(--copper)" stroke="var(--copper-bright)" stroke-width="1.5"/>`;
      content += `<text x="${x1}" y="${cy+a+18}" fill="var(--text-dim)" font-size="9" text-anchor="middle" font-family="JetBrains Mono">a=${d.a}mm</text>`;
      content += `<text x="${cx}" y="${cy-10}" fill="var(--text-dim)" font-size="9" text-anchor="middle" font-family="JetBrains Mono">d=${d.d}mm</text>`;
    } else if(geo==='coaxial'){
      const c = d.b+d.wall;
      const scale = 95/c;
      const ra=d.a*scale, rb=d.b*scale, rc=c*scale;
      content += `<circle cx="${cx}" cy="${cy}" r="${rc}" fill="none" stroke="var(--copper)" stroke-width="${Math.max(2,(rc-rb))}"/>`;
      content += `<circle cx="${cx}" cy="${cy}" r="${(rb+ra)/2}" fill="none" stroke="var(--dielectric)" stroke-width="${rb-ra}" opacity="0.35"/>`;
      // radial E lines
      for(let ang=0; ang<360; ang+=30){
        const rad=ang*Math.PI/180;
        const x1=cx+ra*Math.cos(rad), y1=cy+ra*Math.sin(rad);
        const x2=cx+rb*Math.cos(rad), y2=cy+rb*Math.sin(rad);
        content += `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="var(--field-e)" stroke-width="1"/>`;
      }
      content += `<circle cx="${cx}" cy="${cy}" r="${rb}" fill="none" stroke="var(--field-h)" stroke-width="1" stroke-dasharray="3,3"/>`;
      content += `<circle cx="${cx}" cy="${cy}" r="${ra}" fill="var(--copper)" stroke="var(--copper-bright)" stroke-width="1.5"/>`;
      content += `<text x="${cx}" y="${cy+rc+16}" fill="var(--text-dim)" font-size="9" text-anchor="middle" font-family="JetBrains Mono">a=${d.a} b=${d.b} c=${c.toFixed(1)}mm</text>`;
    } else {
      const scale = Math.min(180/d.b, 60/d.a);
      const w=d.b*scale, sep=d.a*scale;
      const x1=cx-w/2, x2=cx+w/2;
      const yTop=cy-sep/2, yBot=cy+sep/2;
      content += `<rect x="${x1}" y="${yTop-8}" width="${w}" height="8" fill="var(--copper)" stroke="var(--copper-bright)"/>`;
      content += `<rect x="${x1}" y="${yBot}" width="${w}" height="8" fill="var(--copper)" stroke="var(--copper-bright)"/>`;
      content += `<rect x="${x1}" y="${yTop}" width="${w}" height="${sep}" fill="var(--dielectric)" opacity="0.25"/>`;
      for(let i=1;i<8;i++){
        const xx=x1+i*w/8;
        content += `<line x1="${xx}" y1="${yTop}" x2="${xx}" y2="${yBot}" stroke="var(--field-e)" stroke-width="1"/>`;
      }
      content += `<line x1="${x1}" y1="${cy}" x2="${x2}" y2="${cy}" stroke="var(--field-h)" stroke-width="1" stroke-dasharray="3,3"/>`;
      content += `<text x="${cx}" y="${yBot+22}" fill="var(--text-dim)" font-size="9" text-anchor="middle" font-family="JetBrains Mono">a=${d.a}mm  b=${d.b}mm</text>`;
    }

    svg.innerHTML = `<defs>
        <marker id="arrowE" markerWidth="6" markerHeight="6" refX="5" refY="3" orient="auto"><path d="M0,0 L6,3 L0,6 z" fill="var(--field-e)"/></marker>
      </defs>${content}`;
  }

