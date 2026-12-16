// Decodificador de GIF de Pepito (gif-pro.js: esGif / decodificarGif / lzwDescomprimir, sin cambios de lógica;
// viene del simulador de canciones CancionesMiniTV). Entrega cada cuadro ya compuesto (transparencia, entrelazado, disposal).
// Aquí solo se separó de la parte de 128x64 / blanco y negro, que no se usa en el color.

// Topes de lo que se acepta de un archivo del cliente (un archivo enorme congelaría
// la pestaña o cerraría el WebView). 1000 cuadros es también lo que admiten las
// reglas de Firebase para una animación guardada.
export const LIMITE_ARCHIVO_BYTES = 25 * 1024 * 1024;
export const LIMITE_GIF_LADO = 2048;
export const LIMITE_GIF_CUADROS = 1000;

/** Error con un mensaje ya listo para mostrar al cliente (con "tú"). */
export class ArchivoDemasiadoGrande extends Error {
  constructor(mensaje) {
    super(mensaje);
    this.name = 'ArchivoDemasiadoGrande';
  }
}

/** Lanza ArchivoDemasiadoGrande si el archivo pesa más de LIMITE_ARCHIVO_BYTES. */
export function comprobarTamanoArchivo(archivo) {
  if (archivo && archivo.size > LIMITE_ARCHIVO_BYTES) {
    throw new ArchivoDemasiadoGrande('Archivo muy pesado, prueba con uno más liviano');
  }
}

/** true si los primeros bytes son la firma de un GIF. */
export function esGif(buffer) {
  const d = new Uint8Array(buffer, 0, Math.min(6, buffer.byteLength));
  const cab = String.fromCharCode(...d);
  return cab === 'GIF87a' || cab === 'GIF89a';
}

/**
 * Recorre los cuadros del GIF ya compuestos (respeta transparencia,
 * entrelazado y "disposal"), llamando porCuadro(rgba, delayMs, i, W, H).
 */
export function decodificarGif(buffer, porCuadro) {
  const d = new Uint8Array(buffer); let p = 0;
  const leer16 = () => { const v = d[p] | (d[p + 1] << 8); p += 2; return v; };
  const cab = String.fromCharCode(d[0], d[1], d[2], d[3], d[4], d[5]);
  if (cab !== 'GIF87a' && cab !== 'GIF89a') throw new Error('el archivo no es un GIF');
  p = 6;
  const W = leer16(), H = leer16(), banderas = d[p++]; p += 2; // color de fondo + relación de aspecto: no se usan
  if (!W || !H) throw new Error('GIF con tamaño 0');
  if (W > LIMITE_GIF_LADO || H > LIMITE_GIF_LADO) throw new ArchivoDemasiadoGrande('Ese GIF es demasiado grande. Prueba con uno más pequeño.');
  let paletaGlobal = null;
  if (banderas & 0x80) { const n = 2 << (banderas & 7); paletaGlobal = d.subarray(p, p + n * 3); p += n * 3; }
  const lienzo = new Uint8ClampedArray(W * H * 4);   // transparente al inicio
  let guardado = null, anterior = null, gce = null, n = 0;
  const saltarSub = () => { while (p < d.length) { const t = d[p++]; if (t === 0) break; p += t; } };

  while (p < d.length) {
    const b = d[p++];
    if (b === 0x3B) break;                              // fin del archivo
    if (b === 0x21) {                                   // extensión
      const etiqueta = d[p++];
      if (etiqueta === 0xF9) {                          // control gráfico: duración, transparencia, disposal
        const tam = d[p++], pf = d[p];
        gce = { disposal: (pf >> 2) & 7, transp: (pf & 1) ? d[p + 3] : -1, delay: (d[p + 1] | (d[p + 2] << 8)) * 10 };
        p += tam; p++;                                  // + terminador
      } else saltarSub();
      continue;
    }
    if (b !== 0x2C) continue;                           // byte raro: se ignora
    if (n >= LIMITE_GIF_CUADROS) throw new ArchivoDemasiadoGrande('Ese GIF es demasiado largo. Prueba con uno más corto.');
    const fx = leer16(), fy = leer16(), fw = leer16(), fh = leer16(), fl = d[p++];
    let paleta = paletaGlobal;
    if (fl & 0x80) { const nn = 2 << (fl & 7); paleta = d.subarray(p, p + nn * 3); p += nn * 3; }
    if (!paleta) throw new Error('GIF sin paleta de colores');
    const entrelazado = !!(fl & 0x40), minCod = d[p++];
    const trozos = []; let total = 0;
    while (p < d.length) { const t = d[p++]; if (t === 0) break; trozos.push(d.subarray(p, p + t)); total += t; p += t; }
    const datos = new Uint8Array(total); let o = 0; trozos.forEach(t => { datos.set(t, o); o += t.length; });
    const indices = lzwDescomprimir(minCod, datos, fw * fh);

    // disposal del cuadro anterior
    if (anterior) {
      if (anterior.disposal === 2) {
        for (let y = 0; y < anterior.h; y++) for (let x = 0; x < anterior.w; x++) {
          const X = anterior.x + x, Y = anterior.y + y;
          if (X < W && Y < H) lienzo.fill(0, (Y * W + X) * 4, (Y * W + X) * 4 + 4);
        }
      } else if (anterior.disposal === 3 && guardado) lienzo.set(guardado);
    }
    const disposal = gce ? gce.disposal : 0;
    guardado = disposal === 3 ? lienzo.slice() : null;

    let filas = null;
    if (entrelazado) {
      filas = new Int32Array(fh); let i = 0;
      [[0, 8], [4, 8], [2, 4], [1, 2]].forEach(([ini, paso]) => { for (let y = ini; y < fh; y += paso) filas[i++] = y; });
    }
    const transp = gce ? gce.transp : -1;
    for (let i = 0; i < fh; i++) {
      const y = fy + (filas ? filas[i] : i); if (y >= H) continue;
      for (let x = 0; x < fw; x++) {
        const X = fx + x; if (X >= W) continue;
        const idx = indices[i * fw + x];
        if (idx === transp) continue;
        const dst = (y * W + X) * 4, src = idx * 3;
        lienzo[dst] = paleta[src]; lienzo[dst + 1] = paleta[src + 1]; lienzo[dst + 2] = paleta[src + 2]; lienzo[dst + 3] = 255;
      }
    }
    let delay = gce ? gce.delay : 100;
    if (delay <= 10) delay = 100;                       // igual que los navegadores: 0 o 1 centésima = 100 ms
    porCuadro(lienzo, delay, n++, W, H);
    anterior = { disposal, x: fx, y: fy, w: fw, h: fh };
    gce = null;
  }
  if (n === 0) throw new Error('el GIF no tiene cuadros');
  return { ancho: W, alto: H, cuadros: n };
}

/** Descompresor LZW de GIF (devuelve índices de paleta). */
export function lzwDescomprimir(minCod, datos, npix) {
  const clear = 1 << minCod, eoi = clear + 1;
  let tam = minCod + 1, mask = (1 << tam) - 1, sig = eoi + 1;
  const prefijo = new Uint16Array(4096), sufijo = new Uint8Array(4096), pila = new Uint8Array(4097);
  const out = new Uint8Array(npix);
  let op = 0, bits = 0, nbits = 0, ip = 0, viejo = -1, primero = 0;
  while (op < npix) {
    while (nbits < tam) { if (ip >= datos.length) return out; bits |= datos[ip++] << nbits; nbits += 8; }
    let codigo = bits & mask; bits >>= tam; nbits -= tam;
    if (codigo === clear) { tam = minCod + 1; mask = (1 << tam) - 1; sig = eoi + 1; viejo = -1; continue; }
    if (codigo === eoi) break;
    if (viejo === -1) { out[op++] = codigo; viejo = codigo; primero = codigo; continue; }
    const entrante = codigo; let sp = 0;
    if (codigo >= sig) { pila[sp++] = primero; codigo = viejo; }      // caso KwKwK
    while (codigo >= clear) { pila[sp++] = sufijo[codigo]; codigo = prefijo[codigo]; }
    primero = codigo; pila[sp++] = primero;
    if (sig < 4096) {
      prefijo[sig] = viejo; sufijo[sig] = primero; sig++;
      if ((sig & mask) === 0 && sig < 4096) { tam++; mask = (1 << tam) - 1; }
    }
    viejo = entrante;
    while (sp > 0 && op < npix) out[op++] = pila[--sp];
  }
  return out;
}
