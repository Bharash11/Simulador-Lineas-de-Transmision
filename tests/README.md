# Regresión automatizada

Agregado en v1.20. Antes de esta versión, cada corrección se validaba a mano
contra el libro o con un script aparte que no quedaba guardado en el
repositorio — nada evitaba que un cambio futuro rompiera en silencio un
ejercicio ya resuelto y verificado en una sesión anterior.

`regression.mjs` abre `index.html` real en Chromium headless (vía
Playwright) y llama a las mismas funciones globales que usa la interfaz
(`render()`, `computeAll()`, `matchSingleStub()`, etc.), para chequear:

- Ejercicio 2-2 (estado por defecto): 1 kHz, régimen de baja frecuencia.
- Las 6 correcciones documentadas para v1.19 en `Changelog.txt` (signo del
  stub abierto en l=0, potencia disponible con Z0 complejo, guarda de
  overflow en αl extremo, etc.).
- Identidad Zᵢ,corto·Zᵢ,abierto = Z0² en resonancia (Etapa 10), para n=1,3,5.
- Autochequeo interno de la Etapa 7 (ABCD) en varias cargas.
- Ejercicio 2-30 (transformador λ/4) y Ejercicio 2-36 (stub simple).
- La leyenda "● L / ● E / ● i" de la carta de Smith y el estado compartible
  por URL, agregados en v1.20.
- Que no haya errores de consola navegando las 9 pestañas.

No reemplaza la revisión conceptual de un ejercicio nuevo — es un chequeo de
"esto que ya sabíamos que estaba bien, ¿lo sigue estando?".

## Cómo correrlo

```bash
cd tests
npm install                        # una sola vez, instala Playwright
npx playwright install chromium    # una sola vez, baja el navegador
node regression.mjs
```

Termina con código de salida `0` si todo pasó, `1` si algo falló (se puede
enganchar en un pre-commit o CI si en algún momento se quiere).

## Si se agrega un ejercicio o una corrección nueva

Sumar un bloque `TEST N` más al archivo, siguiendo el mismo patrón: abrir una
página fresca con `freshPage(browser)`, mutar `state` y llamar `render()` (o
llamar directamente a la función pura correspondiente, como se hace con
`matchQuarterWave`/`matchSingleStub`), leer el resultado con
`page.evaluate()`, y comparar con `record(nombre, pass, detalle)`.
