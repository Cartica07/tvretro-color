// Pepito Color · imagen. Encuadre, brillo/contraste y paso a RGB565 (lo que la pantalla muestra de verdad).
// Basado en imageProcessor.js del panel de Pepito (cargarImagenOriginal / acomodarEnDestino / codificarBase64):
// el envío sigue su lógica (bitmap crudo en base64 dentro de pantalla.imagen), pero en color:
// 2 bytes por píxel (RGB565, el byte alto primero) en vez de 1 bit.
import { ANCHO, ALTO } from './textoColor.js';

export const LIMITE_LADO_IMAGEN = 8000;
export const LIMITE_PIXELES_IMAGEN = 40_000_000;

export const AJUSTES_IMAGEN_DEFECTO = Object.freeze({
  escala: 'ajustar',   // ajustar | llenar | estirar | original
  fondo: '#000000',    // color de las franjas que sobran
  rotar: 0,            // 0 | 90 | 180 | 270 (sentido horario)
  volteoH: false,
  volteoV: false,
  brillo: 0,           // -100..100
  contraste: 0         // -100..100
});

/** Carga un archivo de imagen y devuelve la ORIGINAL (sin achicar), para reencuadrarla cuantas veces haga falta. */
export function cargarImagenOriginal(archivo) {
  return new Promise((resolve, reject) => {
    const src = URL.createObjectURL(archivo);
    const img = new Image();
    img.onload = () => {
      const w = img.naturalWidth || img.width, h = img.naturalHeight || img.height;
      if (!w || !h) { URL.revokeObjectURL(src); reject(new Error('imagen-invalida')); return; }
      if (w > LIMITE_LADO_IMAGEN || h > LIMITE_LADO_IMAGEN || w * h > LIMITE_PIXELES_IMAGEN) {
        URL.revokeObjectURL(src);
        const e = new Error('demasiado-grande'); e.name = 'ImagenDemasiadoGrande'; reject(e); return;
      }
      // Se copia a un canvas: así no depende del archivo y se puede soltar el enlace.
      const c = document.createElement('canvas'); c.width = w; c.height = h;
      c.getContext('2d').drawImage(img, 0, 0);
      URL.revokeObjectURL(src);
      resolve({ el: c, w, h });
    };
    img.onerror = () => { URL.revokeObjectURL(src); reject(new Error('imagen-invalida')); };
    img.src = src;
  });
}

/** Dibuja la imagen en el canvas destino (240x135) con escala, fondo, giro y volteo (acomodarEnDestino de Pepito). */
export function acomodarEnDestino(fuente, sw, sh, opciones, destino) {
  const o = Object.assign({}, AJUSTES_IMAGEN_DEFECTO, opciones || {});
  const W = destino.width, H = destino.height;
  const dctx = destino.getContext('2d', { willReadFrequently: true });
  const giro = o.rotar === 90 || o.rotar === 270;
  const rw = giro ? sh : sw, rh = giro ? sw : sh;
  const ratio = rw / rh, ratioDest = W / H;
  let dw, dh;
  if (o.escala === 'estirar') { dw = W; dh = H; }
  else if (o.escala === 'original') { dw = rw; dh = rh; }
  else if ((o.escala === 'llenar') === (ratio > ratioDest)) { dh = H; dw = Math.max(1, Math.round(H * ratio)); }
  else { dw = W; dh = Math.max(1, Math.round(W / ratio)); }
  const ox = Math.round((W - dw) / 2), oy = Math.round((H - dh) / 2);

  dctx.save();
  dctx.setTransform(1, 0, 0, 1, 0, 0);
  dctx.fillStyle = o.fondo;
  dctx.fillRect(0, 0, W, H);
  dctx.imageSmoothingEnabled = o.escala !== 'original';
  dctx.imageSmoothingQuality = 'high';
  if (o.rotar === 0 && !o.volteoH && !o.volteoV) {
    dctx.drawImage(fuente, ox, oy, dw, dh);
  } else {
    dctx.translate(ox + dw / 2, oy + dh / 2);
    dctx.scale(o.volteoH ? -1 : 1, o.volteoV ? -1 : 1);
    dctx.rotate(o.rotar * Math.PI / 180);
    const pw = giro ? dh : dw, ph = giro ? dw : dh;
    dctx.drawImage(fuente, -pw / 2, -ph / 2, pw, ph);
  }
  dctx.restore();
}

/** Brillo y contraste (-100..100) sobre píxeles RGBA, en el sitio. Con 0 y 0 no toca nada. */
export function ajustarTono(rgba, brillo, contraste) {
  if (!brillo && !contraste) return;
  const c = contraste * 2.55;
  const f = (259 * (c + 255)) / (255 * (259 - c));
  const b = brillo * 2.55;
  const tabla = new Uint8Array(256);
  for (let v = 0; v < 256; v++) tabla[v] = Math.max(0, Math.min(255, Math.round(f * (v - 128) + 128 + b)));
  for (let i = 0; i < rgba.length; i += 4) { rgba[i] = tabla[rgba[i]]; rgba[i + 1] = tabla[rgba[i + 1]]; rgba[i + 2] = tabla[rgba[i + 2]]; }
}

/** RGBA → RGB565, 2 bytes por píxel con el byte alto primero. */
export function aRgb565(rgba) {
  const n = rgba.length / 4, out = new Uint8Array(n * 2);
  for (let i = 0, j = 0; i < n; i++, j += 2) {
    const r = rgba[i * 4], g = rgba[i * 4 + 1], b = rgba[i * 4 + 2];
    const v = ((r & 0xF8) << 8) | ((g & 0xFC) << 3) | (b >> 3);
    out[j] = v >> 8; out[j + 1] = v & 255;
  }
  return out;
}

/** RGB565 → RGBA con los 8 bits que la pantalla realmente muestra (se repiten los bits altos). */
export function deRgb565(bytes, rgba) {
  for (let i = 0, j = 0; j < bytes.length; i += 4, j += 2) {
    const v = (bytes[j] << 8) | bytes[j + 1];
    const r5 = v >> 11, g6 = (v >> 5) & 63, b5 = v & 31;
    rgba[i] = (r5 << 3) | (r5 >> 2); rgba[i + 1] = (g6 << 2) | (g6 >> 4); rgba[i + 2] = (b5 << 3) | (b5 >> 2); rgba[i + 3] = 255;
  }
}

/** Base64 estándar con relleno (el mismo codificarBase64 de Pepito). */
export function codificarBase64(data) {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  let r = '';
  for (let i = 0; i < data.length; i += 3) {
    const a = data[i], b = i + 1 < data.length ? data[i + 1] : 0, c = i + 2 < data.length ? data[i + 2] : 0;
    const n = (a << 16) | (b << 8) | c;
    r += chars[(n >> 18) & 63] + chars[(n >> 12) & 63] + chars[(n >> 6) & 63] + chars[n & 63];
  }
  if (data.length % 3 === 1) r = r.slice(0, -2) + '==';
  else if (data.length % 3 === 2) r = r.slice(0, -1) + '=';
  return r;
}

/**
 * Procesa la imagen original con los ajustes: devuelve los bytes RGB565 (lo que se envía) y su base64.
 * Si se pasa un canvas de trabajo se reutiliza.
 */
export function procesarImagen(original, ajustes, trabajo) {
  const canvas = trabajo || document.createElement('canvas');
  canvas.width = ANCHO; canvas.height = ALTO;
  acomodarEnDestino(original.el, original.w, original.h, ajustes, canvas);
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  const datos = ctx.getImageData(0, 0, ANCHO, ALTO);
  ajustarTono(datos.data, ajustes.brillo || 0, ajustes.contraste || 0);
  const bytes = aRgb565(datos.data);
  return { bytes, datos: codificarBase64(bytes), ancho: ANCHO, alto: ALTO };
}

/** Dibuja en la vista previa exactamente lo que mostrará la pantalla (ya pasado por RGB565). */
export function pintarRgb565(ctx, bytes) {
  const img = ctx.createImageData(ANCHO, ALTO);
  deRgb565(bytes, img.data);
  ctx.putImageData(img, 0, 0);
}
