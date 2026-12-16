// Pepito Color · GIF. Toma un GIF cualquiera y devuelve OTRO GIF de 240x135 listo para la TV.
// Sigue la idea del original (gif-pro.js: decodificar, acomodar cada cuadro con las opciones de geometría y volver a empaquetar),
// pero en color y sin pérdida: la TV reproduce este GIF con AnimatedGIF y la vista previa muestra los mismos píxeles.
//   1. Decodifica el GIF (decodificador de Pepito) y acomoda cada cuadro a 240x135 con encuadre, giro, volteo, fondo, brillo y contraste.
//   2. Una paleta global de 255 colores para todos los cuadros (el índice 255 queda como "transparente").
//   3. Cada cuadro, salvo el primero, marca como transparente lo que no cambió respecto al anterior: así el GIF solo
//      "paga" por lo que se mueve y pesa varias veces menos.
//   4. Si pesa demasiado, se quitan cuadros (uno de cada dos) y se suman sus tiempos, hasta que quepa.
import { GIFEncoder, quantize, applyPalette } from './vendor/gifenc.esm.js';
import { ANCHO, ALTO } from './textoColor.js';
import { acomodarEnDestino, ajustarTono, aRgb565, deRgb565 } from './imagenColor.js';
import { decodificarGif, esGif } from './gifDecodificar.js';

export { esGif };

export const GIF_PESO_RECOMENDADO = 256 * 1024;   // como el original: hasta aquí llega en pocos segundos
export const GIF_PESO_MAXIMO = 1024 * 1024;       // más que esto se reduce solo (la TV guarda el GIF entero en su memoria)
const MAX_CUADROS_LEIDOS = 300;                   // de un GIF larguísimo solo se leen los primeros
const MAX_CUADROS = 150;                          // y se dejan, como mucho, estos
const MIN_CUADROS = 8;                            // nunca se reduce por debajo de esto
const RETARDO_MIN_MS = 20;
const TRANSPARENTE = 255;

/** Quita cuadros de forma pareja hasta dejar 'meta' y le suma a cada uno que se queda el tiempo de los que se van. */
function reducirCuadros(cuadros, meta) {
  if (cuadros.length <= meta) return cuadros;
  const paso = cuadros.length / meta;
  const salida = [];
  for (let k = 0; k < meta; k++) {
    const ini = Math.round(k * paso), fin = Math.round((k + 1) * paso);
    let ms = 0;
    for (let i = ini; i < Math.max(fin, ini + 1) && i < cuadros.length; i++) ms += cuadros[i].ms;
    salida.push({ rgba: cuadros[ini].rgba, ms });
  }
  return salida;
}

/** Los tiempos que se guardan en el GIF son centésimas: aquí se redondean igual para que la vista previa y la TV coincidan. */
const retardoGif = (ms) => Math.max(RETARDO_MIN_MS, Math.round(ms / 10) * 10);

function paletaGlobal(cuadros) {
  // Muestra de píxeles de todos los cuadros (no hace falta mirar todos para elegir los 255 colores).
  const total = cuadros.length * ANCHO * ALTO;
  const paso = Math.max(1, Math.floor(total / 300000));
  const muestra = new Uint8Array(Math.ceil(total / paso) * 4);
  let o = 0, n = 0;
  for (const c of cuadros) for (let p = 0; p < ANCHO * ALTO; p++, n++) {
    if (n % paso) continue;
    muestra[o++] = c.rgba[p * 4]; muestra[o++] = c.rgba[p * 4 + 1]; muestra[o++] = c.rgba[p * 4 + 2]; muestra[o++] = 255;
  }
  const pal = quantize(muestra.subarray(0, o), 255, { format: 'rgb565' });
  while (pal.length < 256) pal.push([0, 0, 0]);   // el 255 es el "transparente"; lo que sobre también
  return pal;
}

function codificar(cuadros, indices, paleta) {
  const gif = GIFEncoder();
  let previo = null;
  cuadros.forEach((c, i) => {
    let idx = indices[i];
    if (previo) {
      idx = idx.slice();
      for (let p = 0; p < idx.length; p++) if (idx[p] === previo[p]) idx[p] = TRANSPARENTE;
    }
    gif.writeFrame(idx, ANCHO, ALTO, {
      palette: i === 0 ? paleta : undefined,
      delay: retardoGif(c.ms), dispose: 1, repeat: 0,
      transparent: i > 0, transparentIndex: TRANSPARENTE
    });
    previo = indices[i];
  });
  gif.finish();
  return gif.bytes();
}

function aBase64(bytes) {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

/** Lo que mostrará la pantalla: cada cuadro ya con los colores de la paleta pasados a RGB565. */
function vistaDe(indices, paleta, cuadros) {
  const pal565 = new Uint8Array(256 * 3);
  const rgba = new Uint8ClampedArray(256 * 4), bytes = new Uint8Array(256 * 2);
  paleta.forEach((c, i) => { rgba[i * 4] = c[0]; rgba[i * 4 + 1] = c[1]; rgba[i * 4 + 2] = c[2]; rgba[i * 4 + 3] = 255; });
  const exp = new Uint8ClampedArray(256 * 4);
  deRgb565(aRgb565(rgba), exp);
  for (let i = 0; i < 256; i++) { pal565[i * 3] = exp[i * 4]; pal565[i * 3 + 1] = exp[i * 4 + 1]; pal565[i * 3 + 2] = exp[i * 4 + 2]; }
  return indices.map((idx, i) => {
    const px = new Uint8ClampedArray(ANCHO * ALTO * 4);
    for (let p = 0; p < idx.length; p++) {
      px[p * 4] = pal565[idx[p] * 3]; px[p * 4 + 1] = pal565[idx[p] * 3 + 1]; px[p * 4 + 2] = pal565[idx[p] * 3 + 2]; px[p * 4 + 3] = 255;
    }
    return { rgba: px, ms: retardoGif(cuadros[i].ms) };
  });
}

/**
 * Convierte un GIF (ArrayBuffer) a un GIF de 240x135 con los ajustes de la pestaña Imagen.
 * @returns {{bytes: Uint8Array, datos: string, ancho, alto, cantidad, vista: {rgba, ms}[], leidos: number, recortado: boolean, reducido: boolean}}
 */
export async function procesarGif(buffer, ajustes, { alProgreso } = {}) {
  const origen = document.createElement('canvas');
  const dest = document.createElement('canvas');
  dest.width = ANCHO; dest.height = ALTO;
  const dctx = dest.getContext('2d', { willReadFrequently: true });
  let octx = null;
  let cuadros = [], leidos = 0, recortado = false;

  decodificarGif(buffer, (rgba, ms, i, W, H) => {
    leidos = i + 1;
    if (i >= MAX_CUADROS_LEIDOS) { recortado = true; return; }
    if (!octx || origen.width !== W || origen.height !== H) {
      origen.width = W; origen.height = H;
      octx = origen.getContext('2d', { willReadFrequently: true });
    }
    octx.putImageData(new ImageData(rgba, W, H), 0, 0);
    acomodarEnDestino(origen, W, H, ajustes, dest);
    const datos = dctx.getImageData(0, 0, ANCHO, ALTO);
    ajustarTono(datos.data, ajustes.brillo || 0, ajustes.contraste || 0);
    cuadros.push({ rgba: datos.data, ms });
  });
  if (alProgreso) alProgreso('Convirtiendo GIF…');
  await new Promise((r) => setTimeout(r, 0));   // deja respirar a la página

  let reducido = false;
  if (cuadros.length > MAX_CUADROS) { cuadros = reducirCuadros(cuadros, MAX_CUADROS); reducido = true; }

  const paleta = paletaGlobal(cuadros);
  // Al elegir colores se mira solo hasta el 254: el 255 está reservado para "transparente" y nunca debe salir de aquí.
  const colores = paleta.slice(0, 255);
  const indexar = (lista) => lista.map((c) => applyPalette(c.rgba, colores, 'rgb565'));
  let usados = cuadros, indices = indexar(usados), bytes = codificar(usados, indices, paleta);
  while (bytes.length > GIF_PESO_MAXIMO && usados.length > MIN_CUADROS) {
    const meta = Math.max(MIN_CUADROS, Math.floor(usados.length / 2));
    usados = reducirCuadros(usados, meta);
    indices = indexar(usados);
    bytes = codificar(usados, indices, paleta);
    reducido = true;
  }
  return {
    bytes, datos: aBase64(bytes), ancho: ANCHO, alto: ALTO, cantidad: usados.length,
    vista: vistaDe(indices, paleta, usados), leidos, recortado, reducido
  };
}
