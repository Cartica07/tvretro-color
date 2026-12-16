// Único módulo que habla con Firebase (API REST, sin librerías ni cuentas).
// Todo vive en  tvcolor/<código de la TV>/ :
//   version   número que sube en cada envío (la TV pregunta por él)
//   pantalla  lo que debe mostrar
//   archivo   solo con contenido pesado (GIF): { version, datos en base64 }
//   lastSeen  lo escribe la TV cada 10 s (hora del servidor, en ms)
//   mostrada  la última versión que la TV ya mostró

import { DB_URL } from './config.js';

const url = (id, ruta = '') => `${DB_URL}/tvcolor/${encodeURIComponent(id)}${ruta ? '/' + ruta : ''}.json`;

async function pedir(u, opciones = {}, tope = 12000) {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), tope);
  try {
    const r = await fetch(u, { ...opciones, signal: ctl.signal, cache: 'no-store' });
    if (!r.ok) throw new Error(r.status === 401 || r.status === 403 ? 'sin-permiso' : 'http-' + r.status);
    return await r.json();
  } catch (e) {
    if (e.name === 'AbortError') throw new Error('lenta');
    throw e;
  } finally {
    clearTimeout(timer);
  }
}

export const codigoValido = (id) => /^[A-Za-z0-9_-]{8,40}$/.test(id);

let ultimaVersion = 0;

/** Manda una pantalla a la TV y devuelve el número de versión del envío. */
export async function enviarPantalla(id, pantalla, tope, archivo) {
  // Segundos desde 1970 (cabe en 32 bits hasta 2038); si hay dos envíos en el mismo segundo, sube de a uno.
  const version = Math.max(Math.floor(Date.now() / 1000), ultimaVersion + 1);
  await pedir(url(id), {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    // 'archivo' es el contenido pesado (un GIF en base64), como en Pepito: aparte de 'pantalla' y con la misma versión.
    // Sin archivo se manda null para no dejar guardado el GIF anterior.
    body: JSON.stringify({ version, pantalla, archivo: archivo ? { version, datos: archivo } : null })
  }, tope);
  ultimaVersion = version;
  return version;
}

/** { lastSeen, mostrada } de la TV (null si nunca escribió). */
export async function estadoTV(id) {
  const [lastSeen, mostrada] = await Promise.all([pedir(url(id, 'lastSeen')), pedir(url(id, 'mostrada'))]);
  return { lastSeen, mostrada };
}

/** Texto amable para un error de red. */
export function describirError(e) {
  const m = String(e && e.message || e);
  if (m === 'sin-permiso') return 'Sin permiso. Revisa las reglas de Firebase y el código de la TV.';
  if (m === 'lenta') return 'La conexión está lenta. Vuelve a intentarlo.';
  return 'No se pudo enviar. Revisa tu conexión.';
}
