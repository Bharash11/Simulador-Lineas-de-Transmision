/*
 * Simulador de líneas de transmisión — v1.20
 * Módulo: state-share.js
 * Estado de la simulación compartible por URL: codifica el objeto `state`
 * completo (geometría, dimensiones, material, frecuencia, carga, generador,
 * acoplamiento con stubs/transformador, opciones de la carta de Smith, etc.)
 * en un parámetro de query string, para poder mandar o guardar un link a una
 * configuración puntual — por ejemplo, "este caso de examen" o "el ejercicio
 * que vimos en clase" — sin depender de que la otra persona repita a mano
 * cada slider.
 *
 * IMPORTANTE sobre el orden de carga: este archivo se agrega en index.html
 * DESPUÉS de core-data.js (que es quien define `state`) y ANTES de
 * ui-core.js y el resto de los módulos de UI. La decodificación tiene que
 * ocurrir antes de que cualquier control lea `state` para fijar su valor
 * inicial (sliders, selects, tarjetas activas) — si se hiciera después,
 * la UI ya habría quedado dibujada con los valores por defecto y no con los
 * de la URL. Se ejecuta una sola vez, al final de este archivo.
 *
 * Este módulo no toca la carta de Smith ni ningún otro cálculo: sólo lee/
 * escribe el objeto `state` ya existente, de la misma forma en que ya lo
 * hacen los controles de UI.
 */
  const STATE_SHARE_PARAM = 's';

  function encodeStateForURL(){
    const json = JSON.stringify(state);
    // btoa trabaja sobre Latin1; el envoltorio encodeURIComponent/unescape
    // evita que un caracter fuera de ASCII rompa la codificación (hoy `state`
    // sólo tiene números/strings/booleans ASCII, pero esto lo deja a prueba
    // de futuros campos con acentos, por ejemplo un nombre de preset).
    return btoa(unescape(encodeURIComponent(json)));
  }

  function decodeStateFromURL(encoded){
    const json = decodeURIComponent(escape(atob(encoded)));
    return JSON.parse(json);
  }

  // Combina lo decodificado SOBRE el `state` por defecto, clave por clave.
  // Para los objetos anidados (dims, z0Lock, stubMatch) mezcla sus propias
  // claves en vez de reemplazar el objeto entero, así un link viejo generado
  // antes de agregarse un campo nuevo a alguno de esos objetos no lo deja
  // "undefined". Ignora en silencio cualquier clave que ya no exista en este
  // `state` (link de una versión distinta del simulador).
  function mergeStateFromURL(decoded){
    if(!decoded || typeof decoded!=='object') return;
    Object.keys(decoded).forEach(key=>{
      if(!(key in state)) return;
      const val = decoded[key];
      const cur = state[key];
      if(val && typeof val==='object' && !Array.isArray(val) && cur && typeof cur==='object'){
        Object.assign(cur, val);
      } else {
        state[key] = val;
      }
    });
  }

  function loadStateFromURLIfPresent(){
    try{
      const params = new URLSearchParams(location.search);
      const encoded = params.get(STATE_SHARE_PARAM);
      if(!encoded) return false;
      mergeStateFromURL(decodeStateFromURL(encoded));
      return true;
    } catch(e){
      // link corrupto o editado a mano: se ignora en silencio y arranca con
      // los valores por defecto, en vez de romper la carga de toda la app.
      console.warn('No se pudo leer la configuración de la URL, se usan los valores por defecto.', e);
      return false;
    }
  }

  function buildShareURL(){
    const url = new URL(location.href);
    url.search = '';
    url.searchParams.set(STATE_SHARE_PARAM, encodeStateForURL());
    return url.toString();
  }

  // Fallback sin Clipboard API (por ejemplo, algunos navegadores no la
  // exponen al abrir el archivo directo como file://): en vez de fallar en
  // silencio, muestra el link en un campo de texto ya seleccionado, listo
  // para copiar a mano con Ctrl/Cmd+C.
  function showShareLinkFallback(url){
    let box = document.getElementById('shareLinkFallback');
    if(!box){
      box = document.createElement('div');
      box.id = 'shareLinkFallback';
      box.className = 'share-link-fallback';
      box.innerHTML = `<input type="text" readonly id="shareLinkInput" aria-label="Link de esta configuración">`+
                       `<span>no se pudo copiar automáticamente — seleccioná el link y copiá con Ctrl/Cmd+C</span>`;
      const header = document.querySelector('.sim-header');
      header.insertAdjacentElement('afterend', box);
    }
    const input = document.getElementById('shareLinkInput');
    input.value = url;
    box.style.display = 'flex';
    input.focus();
    input.select();
  }

  // Wiring del botón "Copiar link" del header (el botón vive en index.html;
  // se conecta acá mismo para mantener junta toda la lógica de este módulo).
  function copyShareLink(btn){
    const url = buildShareURL();
    const original = btn.textContent;
    const flashSuccess = ()=>{
      btn.textContent = '✓ Link copiado';
      setTimeout(()=>{ btn.textContent = original; }, 1800);
    };
    if(navigator.clipboard && navigator.clipboard.writeText){
      navigator.clipboard.writeText(url).then(flashSuccess).catch(()=>showShareLinkFallback(url));
    } else {
      showShareLinkFallback(url);
    }
  }

  loadStateFromURLIfPresent();
