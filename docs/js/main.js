// Pepito Color · panel (texto e imagen). El diseño es el de Pepito (css/style.css); lo propio de la pantalla a color va en css/color.css.
import { dibujarPantalla, animacionDe, medirBloque, limitar, ANCHO, ALTO, ESTILOS } from './textoColor.js';
import { AJUSTES_IMAGEN_DEFECTO, cargarImagenOriginal, procesarImagen } from './imagenColor.js';
import { procesarGif, esGif, GIF_PESO_RECOMENDADO } from './gifColor.js';
import { ArchivoDemasiadoGrande, comprobarTamanoArchivo } from './gifDecodificar.js';
import { enviarPantalla, estadoTV, codigoValido, describirError } from './nube.js';

const $ = (id) => document.getElementById(id);
const COLORES = ['#FFFFFF', '#000000', '#4DD2FF', '#FFB020', '#3DDC84', '#FF5C5C', '#FFE14D'];

const estado = {
  texto: 'Hola mundo',
  fuente: 'sans',
  tamano: 3,
  alineacion: 'centro',
  alineacionV: 'centro',
  modoTexto: 'ajustar',   // ajustar | scroll
  direccion: 'h',         // con scroll: h (↔) o v (↕). En la interfaz, "scrollv" = scroll + v
  posicion: 'auto',       // auto (alineación) | manual (X/Y)
  manual: false,          // lo que lee textoColor.js (= posicion === 'manual')
  x: 0,
  y: 0,
  invertido: false,
  color: '#FFFFFF',
  fondo: '#000000'
};

// Pestaña Imagen: los ajustes van juntos en un objeto (así se pueden guardar con la imagen el día que haya galería).
let tipo = 'texto';                       // pestaña abierta: texto | imagen
const imagen = { ...AJUSTES_IMAGEN_DEFECTO };
let original = null;                      // { el, w, h } de la imagen elegida (no se recuerda al recargar)
let procesada = null;                     // { datos, ancho, alto, vista } de lo que se ve y se enviará (null mientras se recalcula)
let pintando = Promise.resolve();         // el cálculo de la imagen es asíncrono (codifica y decodifica el JPEG)
let turnoImagen = 0;
let gifFuente = null;                     // { buffer } del GIF elegido (se vuelve a convertir cuando cambia un ajuste)
let gifListo = null;                      // resultado de procesarGif(): { bytes, datos, cantidad, vista, ... }
let timerGif = 0;                         // reproduce la vista previa del GIF
const trabajo = document.createElement('canvas');

// Lo que se recuerda en este navegador: solo comodidades (el código de la TV y los últimos ajustes).
const guardar = (clave, valor) => { try { localStorage.setItem(clave, valor); } catch { /* sin almacenamiento */ } };
const leer = (clave) => { try { return localStorage.getItem(clave); } catch { return null; } };

let tvId = '';

// ---------- Vista previa ----------

const lienzo = $('pantalla');
const ctx = lienzo.getContext('2d');
let animacion = 0;

function detenerVistaGif() { clearTimeout(timerGif); timerGif = 0; }

function pintarGif() {
  const mio = ++turnoImagen;
  procesada = null; gifListo = null;
  detenerVistaGif();
  avisarImagen('Preparando el GIF…', '');
  // Convertir un GIF tarda un poco: se espera a que dejen de mover los controles.
  pintando = (async () => {
    await esperar(300);
    if (mio !== turnoImagen) return;
    try {
      const r = await procesarGif(gifFuente.buffer, imagen);
      if (mio !== turnoImagen) return;
      gifListo = r;
      const kb = Math.max(1, Math.round(r.bytes.length / 1024));
      let t = `GIF de ${r.cantidad} cuadros, ${kb} KB.`;
      if (r.recortado) t += ' Se usan solo los primeros 300 cuadros.';
      if (r.reducido) t += ' Se quitaron cuadros para que pese menos.';
      const pesado = r.bytes.length > GIF_PESO_RECOMENDADO;
      if (pesado) t += ' Es pesado, tardará un poco en llegar.';
      avisarImagen(t, pesado || r.reducido || r.recortado ? 'advertencia' : '');
      let i = 0;
      const paso = () => {
        if (mio !== turnoImagen || tipo !== 'imagen') return;
        const f = r.vista[i];
        ctx.putImageData(new ImageData(f.rgba, ANCHO, ALTO), 0, 0);   // lo que mostrará la pantalla
        i = (i + 1) % r.vista.length;
        timerGif = setTimeout(paso, f.ms);
      };
      paso();
    } catch (e) {
      if (mio !== turnoImagen) return;
      avisarImagen(e instanceof ArchivoDemasiadoGrande ? e.message : 'No se pudo leer ese GIF. Prueba con otro.', 'error');
    }
  })();
}

function pintarImagen() {
  detenerVistaGif();
  if (gifFuente) { pintarGif(); return; }
  const mio = ++turnoImagen;
  procesada = null;
  if (!original) {
    pintando = Promise.resolve();
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, ANCHO, ALTO);
    ctx.fillStyle = '#8896A6';
    ctx.font = '13px "Space Grotesk", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('Elige o pega una imagen', ANCHO / 2, ALTO / 2 + 4);
    ctx.textAlign = 'start';
    return;
  }
  pintando = (async () => {
    try {
      const r = await procesarImagen(original, imagen, trabajo);
      if (mio !== turnoImagen) return;   // llegó otro ajuste mientras tanto
      procesada = r;
      ctx.putImageData(new ImageData(r.vista, ANCHO, ALTO), 0, 0);   // lo que recibirá la pantalla: el JPEG ya decodificado, en RGB565
    } catch (e) {
      if (mio === turnoImagen) avisarImagen('No se pudo preparar la imagen. Prueba con otra.', 'error');
    }
  })();
}

function pintar() {
  cancelAnimationFrame(animacion);
  if (tipo === 'imagen') { pintarImagen(); return; }
  ajustarDeslizadores();
  const posicion = animacionDe(estado);
  if (!posicion) { dibujarPantalla(ctx, estado, 0); return; }
  const t0 = performance.now();
  let ultima = null;
  const cuadro = (t) => {
    const ms = t - t0;
    const p = posicion(ms);
    if (p !== ultima) { ultima = p; dibujarPantalla(ctx, estado, ms); }
    animacion = requestAnimationFrame(cuadro);
  };
  animacion = requestAnimationFrame(cuadro);
}

// ---------- Controles ----------

// "scrollv" solo existe en la interfaz: en los datos es modoTexto "scroll" + direccion "v".
const modoUi = () => (estado.modoTexto === 'scroll' && estado.direccion === 'v') ? 'scrollv' : estado.modoTexto;

function marcarGrupo(id, valor) {
  $(id).querySelectorAll('button[data-valor]').forEach((b) => b.classList.toggle('activo', b.dataset.valor === String(valor)));
}

const colorDe = (campo) => campo === 'fondoImagen' ? imagen.fondo : estado[campo];

function marcarImagen() {
  $('escalaImagen').value = imagen.escala;
  $('botonRotarImagen').classList.toggle('activo', imagen.rotar !== 0);
  $('botonRotarImagen').setAttribute('aria-label', `Rotar 90° (ahora ${imagen.rotar}°)`);
  $('botonVoltearHImagen').setAttribute('aria-pressed', String(imagen.volteoH));
  $('botonVoltearVImagen').setAttribute('aria-pressed', String(imagen.volteoV));
  $('brilloImagen').value = String(imagen.brillo);
  $('valorBrilloImagen').textContent = String(imagen.brillo);
  $('contrasteImagen').value = String(imagen.contraste);
  $('valorContrasteImagen').textContent = String(imagen.contraste);
}

function marcarControles() {
  marcarImagen();
  marcarGrupo('grupoTamano', estado.tamano);
  marcarGrupo('grupoPosicion', estado.posicion);
  marcarGrupo('grupoAlineacion', estado.alineacion);
  marcarGrupo('grupoAlineacionV', estado.alineacionV);
  $('fuenteTexto').value = estado.fuente;
  $('invertido').checked = estado.invertido;
  document.querySelectorAll('input[name="modoTexto"]').forEach((r) => { r.checked = r.value === modoUi(); });
  $('filaAlineacionAuto').hidden = estado.posicion === 'manual';
  $('filaAlineacionManual').hidden = estado.posicion !== 'manual';
  document.querySelectorAll('.paleta').forEach((p) => {
    const valor = colorDe(p.dataset.grupo).toUpperCase();
    p.querySelectorAll('button.muestra').forEach((b) => b.classList.toggle('activo', b.dataset.valor === valor));
    const libre = p.querySelector('input[type="color"]');
    if (libre) libre.value = valor.toLowerCase();
  });
}

// Los deslizadores X/Y llegan hasta donde el bloque todavía cabe en la pantalla.
function ajustarDeslizadores() {
  if (estado.posicion !== 'manual') return;
  const b = medirBloque(estado);
  estado.x = limitar(estado.x, b.ancho, ANCHO);
  estado.y = limitar(estado.y, b.alto, ALTO);
  $('posicionX').max = String(Math.max(0, ANCHO - b.ancho));
  $('posicionY').max = String(Math.max(0, ALTO - b.alto));
  $('posicionX').value = String(estado.x);
  $('posicionY').value = String(estado.y);
  $('valorPosicionX').textContent = String(estado.x);
  $('valorPosicionY').textContent = String(estado.y);
  // En scroll ↔ la X la maneja el desplazamiento; en scroll ↕ con el bloque más alto que la pantalla, la Y.
  const h = estado.modoTexto === 'scroll' && estado.direccion !== 'v';
  const v = estado.modoTexto === 'scroll' && estado.direccion === 'v' && b.alto > ALTO;
  $('posicionX').disabled = h;
  $('posicionY').disabled = v;
}

function cambiar(campo, valor) {
  if (campo === 'modoTexto') {
    estado.direccion = valor === 'scrollv' ? 'v' : 'h';
    estado.modoTexto = valor === 'scrollv' ? 'scroll' : valor;
  } else if (campo === 'posicion') {
    if (valor === 'manual' && estado.posicion !== 'manual') {   // arranca donde ya estaba el texto: no salta
      const b = medirBloque(estado);
      estado.x = b.xAuto;
      estado.y = b.yAuto;
    }
    estado.posicion = valor;
    estado.manual = valor === 'manual';
  } else {
    estado[campo] = valor;
  }
  marcarControles();
  pintar();
  guardar('tvcolor.ajustes', JSON.stringify(estado));
}

function crearPaletas() {
  document.querySelectorAll('.paleta').forEach((p) => {
    const campo = p.dataset.grupo;
    const poner = (c) => (campo === 'fondoImagen' ? cambiarImagen('fondo', c) : cambiar(campo, c));
    for (const c of COLORES) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'muestra';
      b.dataset.valor = c;
      b.style.background = c;
      b.setAttribute('aria-label', `${campo === 'color' ? 'Letra' : 'Fondo'} ${c}`);
      b.addEventListener('click', () => poner(c));
      p.appendChild(b);
    }
    const libre = document.createElement('input');
    libre.type = 'color';
    libre.setAttribute('aria-label', 'Otro color');
    libre.addEventListener('input', () => poner(libre.value.toUpperCase()));
    p.appendChild(libre);
  });
}

function conectarControles() {
  const grupo = (id, campo, convertir = (v) => v) => {
    $(id).querySelectorAll('button[data-valor]').forEach((b) => b.addEventListener('click', () => cambiar(campo, convertir(b.dataset.valor))));
  };
  grupo('grupoTamano', 'tamano', Number);
  grupo('grupoPosicion', 'posicion');
  grupo('grupoAlineacion', 'alineacion');
  grupo('grupoAlineacionV', 'alineacionV');
  $('fuenteTexto').addEventListener('change', (e) => cambiar('fuente', e.target.value));
  document.querySelectorAll('input[name="modoTexto"]').forEach((r) => r.addEventListener('change', () => { if (r.checked) cambiar('modoTexto', r.value); }));
  $('invertido').addEventListener('change', (e) => cambiar('invertido', e.target.checked));
  $('posicionX').addEventListener('input', (e) => cambiar('x', Number(e.target.value)));
  $('posicionY').addEventListener('input', (e) => cambiar('y', Number(e.target.value)));
  $('texto').addEventListener('input', (e) => {
    $('contador').textContent = String(e.target.value.length);
    cambiar('texto', e.target.value);
  });
}

// ---------- Pestañas e imagen ----------

function cambiarImagen(campo, valor) {
  imagen[campo] = valor;
  marcarControles();
  pintar();
}

function avisarImagen(texto, clase) {
  const a = $('avisoImagen');
  a.textContent = texto;
  a.className = 'aviso' + (clase ? ' ' + clase : '');
  a.hidden = !texto;
}

function cambiarTipo(nuevo) {
  tipo = nuevo;
  $('seccionTexto').hidden = nuevo !== 'texto';
  $('seccionImagen').hidden = nuevo !== 'imagen';
  $('filaInvertido').hidden = nuevo !== 'texto';   // "Invertir" es del texto
  $('grupoTipo').querySelectorAll('button[data-valor]').forEach((b) => b.classList.toggle('activo', b.dataset.valor === nuevo));
  marcarEstado('', null);
  pintar();
}

async function cargarArchivo(archivo) {
  if (!archivo) return;
  if (!archivo.type.startsWith('image/')) { avisarImagen('Ese archivo no es una imagen.', 'error'); return; }
  avisarImagen('Cargando imagen…', '');
  try {
    if (archivo.type === 'image/gif') {
      comprobarTamanoArchivo(archivo);
      const buf = await archivo.arrayBuffer();
      if (esGif(buf)) {
        gifFuente = { buffer: buf }; original = null;   // un GIF se convierte aparte: sigue siendo animación
        marcarEstado('', null);
        pintar();
        return;
      }
    }
    original = await cargarImagenOriginal(archivo);
    gifFuente = null; gifListo = null;
    marcarEstado('', null);
    avisarImagen('', '');
    pintar();
  } catch (e) {
    if (e instanceof ArchivoDemasiadoGrande) { avisarImagen(e.message, 'error'); return; }
    avisarImagen(e && e.name === 'ImagenDemasiadoGrande' ? 'Esa imagen es demasiado grande. Prueba con una más pequeña.' : 'No se pudo leer esa imagen.', 'error');
  }
}

async function pegarImagen() {
  if (!navigator.clipboard || typeof navigator.clipboard.read !== 'function') {
    avisarImagen('Este navegador no deja leer imágenes del portapapeles. Usa Ctrl+V o elige un archivo.', 'error');
    return;
  }
  try {
    for (const item of await navigator.clipboard.read()) {
      const t = item.types.find((x) => x.startsWith('image/'));
      if (t) { await cargarArchivo(await item.getType(t)); return; }
    }
    avisarImagen('El portapapeles no tiene imagen. Copia una imagen y vuelve a intentarlo.', 'error');
  } catch (e) {
    const negado = e && (e.name === 'NotAllowedError' || e.name === 'SecurityError');
    avisarImagen(negado ? 'Sin permiso para leer el portapapeles. Permíteselo al navegador.' : 'No se pudo leer el portapapeles.', 'error');
  }
}

// Ctrl+V con la pestaña Imagen abierta (no pide permiso). No interfiere si se escribe en un campo.
function alPegar(e) {
  if (tipo !== 'imagen') return;
  const d = e.target;
  if (d && (d.tagName === 'INPUT' || d.tagName === 'TEXTAREA' || d.isContentEditable)) return;
  const archivo = Array.from(e.clipboardData ? e.clipboardData.files : []).find((f) => f.type.startsWith('image/'));
  if (!archivo) return;
  e.preventDefault();
  cargarArchivo(archivo);
}

function conectarImagen() {
  $('grupoTipo').querySelectorAll('button[data-valor]').forEach((b) => b.addEventListener('click', () => cambiarTipo(b.dataset.valor)));
  $('cargadorImagen').addEventListener('change', (e) => { const f = e.target.files[0]; e.target.value = ''; cargarArchivo(f); });
  $('botonPegarImagen').addEventListener('click', pegarImagen);
  document.addEventListener('paste', alPegar);
  $('escalaImagen').addEventListener('change', (e) => cambiarImagen('escala', e.target.value));
  $('botonRotarImagen').addEventListener('click', () => cambiarImagen('rotar', (imagen.rotar + 90) % 360));
  $('botonVoltearHImagen').addEventListener('click', () => cambiarImagen('volteoH', !imagen.volteoH));
  $('botonVoltearVImagen').addEventListener('click', () => cambiarImagen('volteoV', !imagen.volteoV));
  $('brilloImagen').addEventListener('input', (e) => cambiarImagen('brillo', Number(e.target.value)));
  $('contrasteImagen').addEventListener('input', (e) => cambiarImagen('contraste', Number(e.target.value)));
}

// ---------- Elegir la TV ----------

const pantallaTV = $('pantallaTV');

function abrirTV() {
  $('codigoTV').value = tvId;
  $('tvError').hidden = true;
  $('botonTVVolver').hidden = !tvId;   // sin código no se puede volver: hace falta uno
  pantallaTV.hidden = false;
  $('codigoTV').focus();
}

function conectarTV() {
  $('botonMiTV').addEventListener('click', abrirTV);
  $('botonTVVolver').addEventListener('click', () => { pantallaTV.hidden = true; });
  $('formTV').addEventListener('submit', (e) => {
    e.preventDefault();
    const codigo = $('codigoTV').value.trim();
    if (!codigoValido(codigo)) { $('tvError').hidden = false; return; }
    tvId = codigo;
    guardar('tvcolor.id', codigo);
    pantallaTV.hidden = true;
    marcarEstado('', null);
    consultarEstado();
  });
}

// ---------- Estado de la TV ----------

const EN_LINEA_MS = 25000;

function marcarConexion(texto, tipo, hace = '') {
  $('textoConexion').textContent = texto;
  $('ledConexion').classList.toggle('conectado', tipo === 'ok');
  $('ledConexion').classList.toggle('error', tipo === 'error');
  $('ultimaActualizacion').textContent = hace;
  $('ultimaActualizacion').hidden = !hace;
}

function haceTanto(seg) {
  if (seg < 60) return `hace ${seg} s`;
  if (seg < 3600) return `hace ${Math.round(seg / 60)} min`;
  if (seg < 86400) return `hace ${Math.round(seg / 3600)} h`;
  return `hace ${Math.round(seg / 86400)} d`;
}

async function consultarEstado() {
  if (!tvId) { marcarConexion('sin Pepito', null); return; }
  try {
    const { lastSeen } = await estadoTV(tvId);
    if (!lastSeen) { marcarConexion('Desconectado', 'error'); return; }
    const seg = Math.max(0, Math.round((Date.now() - lastSeen) / 1000));
    if (seg * 1000 < EN_LINEA_MS) marcarConexion('En línea', 'ok', haceTanto(seg));
    else marcarConexion('Desconectado', 'error', haceTanto(seg));
  } catch (e) {
    marcarConexion(String(e.message) === 'sin-permiso' ? 'Sin permiso' : 'Sin conexión', 'error');
  }
}

// ---------- Enviar ----------

// Resultado del último envío (debajo del estado, en la tarjeta de la pantalla).
function marcarEstado(texto, tipo) {
  $('estadoTexto').textContent = texto;
  $('estadoLinea').classList.toggle('ok', tipo === 'ok');
  $('estadoLinea').classList.toggle('error', tipo === 'error');
  $('ledEstado').classList.toggle('conectado', tipo === 'ok');
  $('ledEstado').classList.toggle('error', tipo === 'error');
  $('ledEstado').classList.toggle('tx-activo', tipo === 'tx');
}

let turno = 0;
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));

async function enviar() {
  if (!tvId) { abrirTV(); return; }
  let pantalla, tope, archivo = null;
  if (tipo === 'imagen' && gifFuente) {
    marcarEstado('Preparando el GIF…', 'tx');
    await pintando;
    if (!gifListo) { marcarEstado('No se pudo preparar el GIF.', 'error'); return; }
    pantalla = { tipo: 'animacion', animacion: { formato: 'gif', ancho: gifListo.ancho, alto: gifListo.alto, cantidad: gifListo.cantidad, bytes: gifListo.bytes.length } };
    archivo = gifListo.datos;
    tope = 120000;   // puede pesar hasta ~1,4 MB en base64
  } else if (tipo === 'imagen') {
    if (!original) { marcarEstado('Elige una imagen.', 'error'); return; }
    await pintando;
    if (!procesada) { marcarEstado('No se pudo preparar la imagen.', 'error'); return; }
    pantalla = { tipo: 'imagen', imagen: { formato: 'jpeg', ancho: procesada.ancho, alto: procesada.alto, datos: procesada.datos } };
    tope = 30000;   // un JPEG pesa unos 10-30 KB; con datos del celular puede tardar más que un texto
  } else {
    if (!estado.texto.trim()) { marcarEstado('Escribe un mensaje.', 'error'); return; }
    pantalla = {
      tipo: 'texto',
      texto: estado.texto,
      config: {
        tamano: estado.tamano, fuente: estado.fuente, alineacion: estado.alineacion, alineacionV: estado.alineacionV,
        modoTexto: estado.modoTexto, direccion: estado.direccion,
        manual: estado.manual, x: estado.x, y: estado.y,
        invertido: estado.invertido, color: estado.color, fondo: estado.fondo
      }
    };
  }
  const mio = ++turno;
  $('enviar').disabled = true;
  marcarEstado('Enviando…', 'tx');
  try {
    const version = await enviarPantalla(tvId, pantalla, tope, archivo);
    if (mio !== turno) return;
    marcarEstado('Enviado. Esperando a Pepito…', 'tx');
    for (let i = 0; i < (archivo ? 90 : 20); i++) {   // un GIF tarda más en bajar a la TV
      await esperar(1000);
      if (mio !== turno) return;
      const { mostrada } = await estadoTV(tvId).catch(() => ({}));
      if (mostrada >= version) { marcarEstado('Ya está en Pepito ✅', 'ok'); return; }
    }
    marcarEstado('Enviado. Pepito lo mostrará cuando se conecte.', null);
  } catch (e) {
    if (mio === turno) marcarEstado(describirError(e), 'error');
  } finally {
    if (mio === turno) { $('enviar').disabled = false; consultarEstado(); }
  }
}

// ---------- Arranque ----------

function iniciar() {
  try { Object.assign(estado, JSON.parse(leer('tvcolor.ajustes') || '{}')); } catch { /* ajustes dañados: se ignoran */ }
  if (!ESTILOS[estado.fuente]) estado.fuente = 'sans';
  estado.tamano = Math.min(5, Math.max(1, Math.round(Number(estado.tamano)) || 3));
  if (typeof estado.texto !== 'string') estado.texto = '';
  if (estado.modoTexto !== 'scroll') estado.modoTexto = 'ajustar';
  estado.direccion = estado.direccion === 'v' ? 'v' : 'h';
  estado.posicion = estado.posicion === 'manual' ? 'manual' : 'auto';
  estado.manual = estado.posicion === 'manual';
  estado.x = Math.max(0, Math.round(Number(estado.x)) || 0);
  estado.y = Math.max(0, Math.round(Number(estado.y)) || 0);
  estado.invertido = estado.invertido === true;
  const delEnlace = new URLSearchParams(location.hash.slice(1)).get('tv');
  tvId = (delEnlace && codigoValido(delEnlace)) ? delEnlace : (leer('tvcolor.id') || '');
  if (delEnlace && tvId === delEnlace) guardar('tvcolor.id', tvId);

  crearPaletas();
  conectarControles();
  conectarTV();
  conectarImagen();
  $('texto').value = estado.texto;
  $('contador').textContent = String(estado.texto.length);
  marcarControles();
  pintar();
  $('enviar').addEventListener('click', enviar);

  if (!tvId) abrirTV();
  consultarEstado();
  setInterval(() => { if (!document.hidden) consultarEstado(); }, 5000);
}

iniciar();
