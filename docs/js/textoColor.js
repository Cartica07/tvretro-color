/**textoColor
 * Texto con FreeSans / FreeSerif en la pantalla a color de 240×135.
 *
 * Es el mismo algoritmo de TV RETRO (fuentesTexto.js) con dos cambios:
 * la pantalla mide 240×135 y el texto lleva color y fondo. El firmware
 * (layout.cpp) hace exactamente lo mismo, por eso la vista previa sale
 * igual que la pantalla.
 *
 *  - Ancho de un texto = de la primera a la última columna con tinta.
 *  - Ajustar: párrafos por '\n', palabras por ' ', palabras largas por letra.
 *    Alto del bloque = ascenso + (líneas-1) × yAdvance + descenso.
 *  - Alineación vertical "arriba" pega la tinta arriba; si no, centra.
 *  - Scroll horizontal: una sola línea ('\n' -> espacio) que entra por la derecha.
 *  - Scroll vertical: las mismas líneas de Ajustar; si el bloque es más alto que
 *    la pantalla: 1 s quieto, sube a 12 px/s, 1 s quieto, y repite.
 *  - Posición manual: la esquina superior izquierda del bloque va en (x, y),
 *    limitada para que no se salga; las líneas quedan alineadas a la izquierda.
 *  - Invertir: intercambia el color de la letra y el del fondo.
 *  - La letra Clásica es la 5x7 de Adafruit_GFX (cada celda de 6N x 8N).
 *  - Un carácter que la fuente no tiene se dibuja como '?'.
 */

import { FUENTES_GFX, PT_POR_TAMANO } from './fuentesGfx.js';
import { TABLA_FUENTE, LATIN1_A_CP437 } from './fuenteClasica.js';

export const ANCHO = 240;
export const ALTO = 135;
export const VELOCIDAD_SCROLL = 60;    // scroll horizontal, px por segundo
export const VELOCIDAD_SCROLL_V = 12;  // scroll vertical, px por segundo
export const PAUSA_V_MS = 1000;        // quieto arriba y quieto abajo

export const ESTILOS = Object.freeze({
  sans: 'Sans',
  sansb: 'Sans negrita',
  serif: 'Serif',
  serifi: 'Serif cursiva',
  clasica: 'Clásica'
});

// ---------- Datos de las fuentes ----------

function b64ABytes(b) {
  const s = atob(b), u = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i);
  return u;
}

const cache = new Map();

/** Glifos y métricas de una fuente en un tamaño 1..5 (con caché). */
export function datosFuente(id, tamano) {
  if (id === 'clasica') {
    // Clásica: la base de cada línea es el borde superior de su celda (ascenso 0).
    const e = Math.min(5, Math.max(1, tamano | 0));
    return { clasica: true, e, asc: 0, desc: 8 * e, y: 8 * e };
  }
  const pt = PT_POR_TAMANO[tamano] || PT_POR_TAMANO[1];
  const k = id + '|' + pt;
  let d = cache.get(k);
  if (!d) {
    const f = FUENTES_GFX.fuentes[id].tamanos[pt];
    const t = b64ABytes(f.t), g = new Map();
    let asc = 0, desc = 0;
    FUENTES_GFX.codigos.forEach((c, i) => {
      const o = i * 7, w = t[o + 2], h = t[o + 3];
      const xo = (t[o + 5] << 24) >> 24, yo = (t[o + 6] << 24) >> 24;
      g.set(c, { off: t[o] | (t[o + 1] << 8), w, h, adv: t[o + 4], xo, yo });
      if (w > 0 && h > 0) { if (-yo > asc) asc = -yo; if (yo + h > desc) desc = yo + h; }
    });
    d = { g, b: b64ABytes(f.b), asc, desc, y: f.y };
    cache.set(k, d);
  }
  return d;
}

const glifo = (d, ch) => d.g.get(ch.codePointAt(0)) || d.g.get(63); // '?'

/** Posición de cada letra y ancho de tinta de una línea. */
export function medirLinea(d, texto) {
  if (d.clasica) {
    const pos = [];
    let n = 0;
    for (const _ of texto) pos.push(6 * d.e * n++);
    const ancho = n ? n * 6 * d.e - d.e : 0;
    return { pos, izq: 0, der: ancho, ancho };
  }
  let x = 0, izq = Infinity, der = -Infinity;
  const pos = [];
  for (const ch of texto) {
    const g = glifo(d, ch);
    pos.push(x);
    if (g.w > 0 && g.h > 0) { izq = Math.min(izq, x + g.xo); der = Math.max(der, x + g.xo + g.w); }
    x += g.adv;
  }
  if (izq === Infinity) { izq = 0; der = 0; }
  return { pos, izq, der, ancho: der - izq };
}

const anchoDe = (d, texto) => medirLinea(d, texto).ancho;

// ---------- Corte de líneas ----------

function dividirPalabraLarga(d, palabra, anchoMax) {
  const partes = [];
  let actual = '';
  for (const ch of palabra) {
    const candidata = actual + ch;
    if (anchoDe(d, candidata) <= anchoMax || actual.length === 0) actual = candidata;
    else { partes.push(actual); actual = ch; }
  }
  if (actual.length > 0) partes.push(actual);
  return partes;
}

function dividirParrafo(d, parrafo, anchoMax) {
  if (parrafo.length === 0) return [''];
  const lineas = [];
  let actual = '';
  for (const palabra of parrafo.split(' ')) {
    if (anchoDe(d, palabra) > anchoMax) {
      if (actual.length > 0) { lineas.push(actual); actual = ''; }
      const partes = dividirPalabraLarga(d, palabra, anchoMax);
      for (let i = 0; i < partes.length - 1; i++) lineas.push(partes[i]);
      actual = partes.length ? partes[partes.length - 1] : '';
      continue;
    }
    const candidata = actual.length === 0 ? palabra : actual + ' ' + palabra;
    if (anchoDe(d, candidata) <= anchoMax || actual.length === 0) actual = candidata;
    else { lineas.push(actual); actual = palabra; }
  }
  if (actual.length > 0) lineas.push(actual);
  return lineas;
}

export function dividirEnLineas(d, texto, anchoMax = ANCHO) {
  let lineas = [];
  for (const p of texto.split('\n')) lineas = lineas.concat(dividirParrafo(d, p, anchoMax));
  if (lineas.length === 0) lineas.push('');
  return lineas;
}

// ---------- Posiciones ----------

const esScrollV = (e) => e.modoTexto === 'scroll' && e.direccion === 'v';
const esScrollH = (e) => e.modoTexto === 'scroll' && e.direccion !== 'v';

function yTop(alturaTinta, alineacionV) {
  const y = (alineacionV === 'arriba') ? 0 : Math.round((ALTO - alturaTinta) / 2);
  return Math.max(0, y);
}

function xTinta(ancho, alineacion) {
  let x = 0;
  if (alineacion === 'centro') x = (ANCHO - ancho) / 2;
  else if (alineacion === 'derecha') x = ANCHO - ancho;
  return Math.max(0, Math.round(x));
}

/** Posición manual: el bloque entero tiene que quedar dentro de la pantalla. */
export function limitar(valor, tamanoBloque, maximo) {
  const v = Math.round(Number(valor) || 0);
  return Math.max(0, Math.min(v, maximo - tamanoBloque));
}

/**
 * Cuánto ha subido el bloque a los ms dados (scroll vertical): 1 s quieto, sube a
 * 12 px/s hasta mostrar la última línea, 1 s quieto, y vuelve a empezar.
 */
export function desplazamientoV(distancia, ms) {
  if (distancia <= 0) return 0;
  const recorrido = distancia / VELOCIDAD_SCROLL_V * 1000;
  const ciclo = PAUSA_V_MS + recorrido + PAUSA_V_MS;
  const t = ms % ciclo;
  if (!(t > PAUSA_V_MS)) return 0;
  return Math.min(distancia, Math.floor(distancia * (t - PAUSA_V_MS) / recorrido));
}

/**
 * Líneas con su posición (Ajustar y scroll vertical):
 * { lineas: [{ texto, cursorX, base }], asc, desc, alto, ancho, top, distancia }.
 * distancia > 0 solo si es scroll vertical y el bloque no cabe; ms solo cuenta ahí.
 */
export function layoutAjustar(estado, ms = 0) {
  const d = datosFuente(estado.fuente, estado.tamano);
  const lineas = dividirEnLineas(d, String(estado.texto || ''));
  const medidas = lineas.map((t) => medirLinea(d, t));
  const alto = d.asc + (lineas.length - 1) * d.y + d.desc;
  const ancho = Math.max(0, ...medidas.map((m) => m.ancho));
  const distancia = (esScrollV(estado) && alto > ALTO) ? alto - ALTO : 0;
  let top;
  if (distancia > 0) top = -desplazamientoV(distancia, ms);
  else top = estado.manual ? limitar(estado.y, alto, ALTO) : yTop(alto, estado.alineacionV);
  const x0 = estado.manual ? limitar(estado.x, ancho, ANCHO) : 0;
  return {
    asc: d.asc, desc: d.desc, alto, ancho, top, distancia,
    lineas: lineas.map((texto, i) => {
      const m = medidas[i];
      const x = estado.manual ? x0 : xTinta(m.ancho, estado.alineacion);
      return { texto, cursorX: Math.round(x - m.izq), base: top + d.asc + i * d.y };
    })
  };
}

/** Texto de una sola línea para el scroll horizontal. */
export const textoScroll = (texto) => String(texto || '').replace(/\n/g, ' ');

export function layoutScroll(estado) {
  const d = datosFuente(estado.fuente, estado.tamano);
  const texto = textoScroll(estado.texto);
  const m = medirLinea(d, texto);
  const alto = d.asc + d.desc;
  const top = estado.manual ? limitar(estado.y, alto, ALTO) : yTop(alto, estado.alineacionV);
  return { texto, ancho: m.ancho, izq: m.izq, asc: d.asc, alto, top };
}

/** Posición X (inicio de la tinta) del scroll horizontal a los ms dados. */
export function scrollX(anchoTexto, ms) {
  const periodo = ANCHO + anchoTexto;
  return Math.round(ANCHO - ((ms * VELOCIDAD_SCROLL / 1000) % periodo));
}

/**
 * Tamaño del bloque y dónde caería con la alineación automática:
 * { ancho, alto, xAuto, yAuto }. Sirve para que el texto no salte al pasar a manual
 * y para limitar los deslizadores X/Y.
 */
export function medirBloque(estado) {
  const d = datosFuente(estado.fuente, estado.tamano);
  if (esScrollH(estado)) {
    const alto = d.asc + d.desc;
    return { ancho: anchoDe(d, textoScroll(estado.texto)), alto, xAuto: 0, yAuto: yTop(alto, estado.alineacionV) };
  }
  const lineas = dividirEnLineas(d, String(estado.texto || ''));
  const anchos = lineas.map((l) => anchoDe(d, l));
  const alto = d.asc + (lineas.length - 1) * d.y + d.desc;
  return {
    ancho: Math.max(0, ...anchos), alto,
    xAuto: Math.min(...anchos.map((a) => xTinta(a, estado.alineacion))),
    yAuto: yTop(alto, estado.alineacionV)
  };
}

/**
 * Si el texto se mueve: una función (ms) -> posición entera (X del scroll horizontal o
 * cuánto subió el bloque). La vista previa se vuelve a dibujar cuando cambia. Si está quieto: null.
 */
export function animacionDe(estado) {
  if (esScrollH(estado)) {
    const ancho = layoutScroll(estado).ancho;
    return (ms) => scrollX(ancho, ms);
  }
  if (esScrollV(estado)) {
    const distancia = layoutAjustar(estado, 0).distancia;
    if (distancia > 0) return (ms) => desplazamientoV(distancia, ms);
  }
  return null;
}

// ---------- Color ----------

/** Pasa "#RRGGBB" a RGB565 y de vuelta, como lo ve la pantalla (5-6-5 bits). */
export function comoLoVeLaPantalla(hex) {
  const n = parseInt(String(hex).slice(1), 16) || 0;
  const r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
  const r5 = r >> 3, g6 = g >> 2, b5 = b >> 3;
  const r8 = (r5 << 3) | (r5 >> 2), g8 = (g6 << 2) | (g6 >> 4), b8 = (b5 << 3) | (b5 >> 2);
  return `rgb(${r8},${g8},${b8})`;
}

/** Colores con "Invertir" aplicado: { letra, fondo }. */
export function coloresDe(estado) {
  return estado.invertido ? { letra: estado.fondo, fondo: estado.color } : { letra: estado.color, fondo: estado.fondo };
}

// ---------- Dibujo ----------

function dibujarLineaClasica(ctx, d, texto, cursorX, base) {
  const m = medirLinea(d, texto);
  let i = 0;
  for (const ch of texto) {
    let cod = ch.codePointAt(0);
    if (cod > 255) cod = 63;
    else if (cod >= 0x80) cod = LATIN1_A_CP437[cod - 0x80];
    const px = cursorX + m.pos[i++];
    for (let col = 0; col < 5; col++) {
      const bits = TABLA_FUENTE[cod * 5 + col];
      for (let fila = 0; fila < 7; fila++) {
        if (bits & (1 << fila)) ctx.fillRect(px + col * d.e, base + fila * d.e, d.e, d.e);
      }
    }
  }
}

function dibujarLinea(ctx, d, texto, cursorX, base) {
  if (d.clasica) { dibujarLineaClasica(ctx, d, texto, cursorX, base); return; }
  const m = medirLinea(d, texto);
  let i = 0;
  for (const ch of texto) {
    const g = glifo(d, ch), px = cursorX + m.pos[i++];
    if (!(g.w > 0 && g.h > 0)) continue;
    let bo = g.off, bit = 0, cur = 0;
    for (let yy = 0; yy < g.h; yy++) {
      for (let xx = 0; xx < g.w; xx++) {
        if ((bit++ & 7) === 0) cur = d.b[bo++];
        if (cur & 0x80) ctx.fillRect(px + g.xo + xx, base + g.yo + yy, 1, 1);
        cur = (cur << 1) & 0xFF;
      }
    }
  }
}

/**
 * Dibuja la pantalla completa. ms solo cuenta si el texto se mueve.
 * estado: { texto, fuente, tamano, alineacion, alineacionV, modoTexto, direccion,
 *           manual, x, y, invertido, color, fondo }
 */
export function dibujarPantalla(ctx, estado, ms = 0) {
  const c = coloresDe(estado);
  ctx.fillStyle = comoLoVeLaPantalla(c.fondo);
  ctx.fillRect(0, 0, ANCHO, ALTO);
  ctx.fillStyle = comoLoVeLaPantalla(c.letra);
  const d = datosFuente(estado.fuente, estado.tamano);

  if (esScrollH(estado)) {
    const s = layoutScroll(estado);
    const x = scrollX(s.ancho, ms);
    dibujarLinea(ctx, d, s.texto, x - s.izq, s.top + s.asc);
    return;
  }
  for (const l of layoutAjustar(estado, ms).lineas) dibujarLinea(ctx, d, l.texto, l.cursorX, l.base);
}
