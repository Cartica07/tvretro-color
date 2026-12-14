// Pepito Color · panel (texto). El diseño es el de Pepito (css/style.css); lo propio de la pantalla a color va en css/color.css.
import { dibujarPantalla, animacionDe, medirBloque, limitar, ANCHO, ALTO, ESTILOS } from './textoColor.js';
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

// Lo que se recuerda en este navegador: solo comodidades (el código de la TV y los últimos ajustes).
const guardar = (clave, valor) => { try { localStorage.setItem(clave, valor); } catch { /* sin almacenamiento */ } };
const leer = (clave) => { try { return localStorage.getItem(clave); } catch { return null; } };

let tvId = '';

// ---------- Vista previa ----------

const lienzo = $('pantalla');
const ctx = lienzo.getContext('2d');
let animacion = 0;

function pintar() {
  cancelAnimationFrame(animacion);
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

function marcarControles() {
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
    const valor = estado[p.dataset.grupo].toUpperCase();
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
    for (const c of COLORES) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'muestra';
      b.dataset.valor = c;
      b.style.background = c;
      b.setAttribute('aria-label', `${campo === 'color' ? 'Letra' : 'Fondo'} ${c}`);
      b.addEventListener('click', () => cambiar(campo, c));
      p.appendChild(b);
    }
    const libre = document.createElement('input');
    libre.type = 'color';
    libre.setAttribute('aria-label', 'Otro color');
    libre.addEventListener('input', () => cambiar(campo, libre.value.toUpperCase()));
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
  if (!estado.texto.trim()) { marcarEstado('Escribe un mensaje.', 'error'); return; }
  const mio = ++turno;
  $('enviar').disabled = true;
  marcarEstado('Enviando…', 'tx');
  try {
    const version = await enviarPantalla(tvId, {
      tipo: 'texto',
      texto: estado.texto,
      config: {
        tamano: estado.tamano, fuente: estado.fuente, alineacion: estado.alineacion, alineacionV: estado.alineacionV,
        modoTexto: estado.modoTexto, direccion: estado.direccion,
        manual: estado.manual, x: estado.x, y: estado.y,
        invertido: estado.invertido, color: estado.color, fondo: estado.fondo
      }
    });
    if (mio !== turno) return;
    marcarEstado('Enviado. Esperando a Pepito…', 'tx');
    for (let i = 0; i < 20; i++) {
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
