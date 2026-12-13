// TV RETRO Color · panel (Paso 1: texto)
import { dibujarPantalla, layoutScroll, scrollX, ESTILOS } from './textoColor.js';
import { enviarPantalla, estadoTV, codigoValido, describirError } from './nube.js';

const $ = (id) => document.getElementById(id);
const COLORES = ['#FFFFFF', '#000000', '#4DD2FF', '#FFB020', '#3DDC84', '#FF5C5C', '#FF4FD8', '#3B82F6', '#FFE14D'];

const estado = {
  texto: 'Hola mundo',
  fuente: 'sans',
  tamano: 2,
  alineacion: 'centro',
  alineacionV: 'centro',
  modoTexto: 'ajustar',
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
  if (estado.modoTexto !== 'scroll') { dibujarPantalla(ctx, estado, 0); return; }
  const ancho = layoutScroll(estado).ancho;
  const t0 = performance.now();
  let ultimoX = null;
  const cuadro = (t) => {
    const ms = t - t0;
    const x = scrollX(ancho, ms);
    if (x !== ultimoX) { ultimoX = x; dibujarPantalla(ctx, estado, ms); }
    animacion = requestAnimationFrame(cuadro);
  };
  animacion = requestAnimationFrame(cuadro);
}

// ---------- Controles ----------

function marcarSegmentos() {
  document.querySelectorAll('.seg').forEach((seg) => {
    const valor = estado[seg.dataset.grupo];
    seg.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.valor === valor)));
  });
  document.querySelectorAll('.paleta').forEach((p) => {
    const valor = estado[p.dataset.grupo].toUpperCase();
    p.querySelectorAll('button.muestra').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.valor === valor)));
    const libre = p.querySelector('input[type="color"]');
    if (libre) libre.value = valor.toLowerCase();
  });
}

function cambiar(campo, valor) {
  estado[campo] = valor;
  marcarSegmentos();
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
      b.setAttribute('aria-label', c);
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
  document.querySelectorAll('.seg').forEach((seg) => {
    seg.querySelectorAll('button').forEach((b) => b.addEventListener('click', () => cambiar(seg.dataset.grupo, b.dataset.valor)));
  });
  $('tamano').addEventListener('input', (e) => {
    $('valorTamano').textContent = e.target.value;
    cambiar('tamano', Number(e.target.value));
  });
  $('texto').addEventListener('input', (e) => {
    $('contador').textContent = `${e.target.value.length}/200`;
    cambiar('texto', e.target.value);
  });
}

function aplicarEstadoAControles() {
  $('texto').value = estado.texto;
  $('contador').textContent = `${estado.texto.length}/200`;
  $('tamano').value = estado.tamano;
  $('valorTamano').textContent = estado.tamano;
  marcarSegmentos();
}

// ---------- Elegir la TV ----------

const dialogo = $('dlgTV');

function abrirDialogo() {
  $('codigoTV').value = tvId;
  $('errorTV').hidden = true;
  if (!dialogo.open) dialogo.showModal();
  $('codigoTV').focus();
}

function conectarDialogo() {
  $('btnTV').addEventListener('click', abrirDialogo);
  $('cancelarTV').addEventListener('click', () => dialogo.close());
  $('formTV').addEventListener('submit', (e) => {
    const codigo = $('codigoTV').value.trim();
    if (!codigoValido(codigo)) { e.preventDefault(); $('errorTV').hidden = false; return; }
    tvId = codigo;
    guardar('tvcolor.id', codigo);
    consultarEstado();
  });
}

// ---------- Estado de la TV ----------

const EN_LINEA_MS = 25000;

function mostrarConexion(clase, texto) {
  $('btnTV').className = 'estado ' + clase;
  $('textoConexion').textContent = texto;
}

async function consultarEstado() {
  if (!tvId) { mostrarConexion('', 'sin TV'); return; }
  try {
    const { lastSeen } = await estadoTV(tvId);
    if (!lastSeen) { mostrarConexion('sin-senal', 'sin señal'); return; }
    const hace = Math.max(0, Math.round((Date.now() - lastSeen) / 1000));
    if (hace * 1000 < EN_LINEA_MS) mostrarConexion('en-linea', `En línea · hace ${hace} s`);
    else mostrarConexion('sin-senal', 'sin señal');
  } catch (e) {
    mostrarConexion('sin-senal', String(e.message) === 'sin-permiso' ? 'sin permiso' : 'sin conexión');
  }
}

// ---------- Enviar ----------

let turno = 0;
const aviso = (texto, clase = '') => { const r = $('resultado'); r.textContent = texto; r.className = clase; };
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));

async function enviar() {
  if (!tvId) { abrirDialogo(); return; }
  if (!estado.texto.trim()) { aviso('Escribe un mensaje.', 'error'); return; }
  const mio = ++turno;
  $('enviar').disabled = true;
  aviso('Enviando…');
  try {
    const version = await enviarPantalla(tvId, {
      tipo: 'texto',
      texto: estado.texto,
      config: {
        tamano: estado.tamano, fuente: estado.fuente, alineacion: estado.alineacion, alineacionV: estado.alineacionV,
        modoTexto: estado.modoTexto, color: estado.color, fondo: estado.fondo
      }
    });
    if (mio !== turno) return;
    aviso('Enviado. Esperando a la TV…');
    for (let i = 0; i < 20; i++) {
      await esperar(1000);
      if (mio !== turno) return;
      const { mostrada } = await estadoTV(tvId).catch(() => ({}));
      if (mostrada >= version) { aviso('Ya está en la TV ✅', 'ok'); return; }
    }
    aviso('Enviado. La TV lo mostrará cuando se conecte.');
  } catch (e) {
    if (mio === turno) aviso(describirError(e), 'error');
  } finally {
    if (mio === turno) { $('enviar').disabled = false; consultarEstado(); }
  }
}

// ---------- Arranque ----------

function iniciar() {
  try { Object.assign(estado, JSON.parse(leer('tvcolor.ajustes') || '{}')); } catch { /* ajustes dañados: se ignoran */ }
  if (!ESTILOS[estado.fuente]) estado.fuente = 'sans';
  estado.tamano = Math.min(5, Math.max(1, Math.round(Number(estado.tamano)) || 2));
  if (typeof estado.texto !== 'string') estado.texto = '';
  const delEnlace = new URLSearchParams(location.hash.slice(1)).get('tv');
  tvId = (delEnlace && codigoValido(delEnlace)) ? delEnlace : (leer('tvcolor.id') || '');
  if (delEnlace && tvId === delEnlace) guardar('tvcolor.id', tvId);

  crearPaletas();
  conectarControles();
  conectarDialogo();
  aplicarEstadoAControles();
  pintar();
  $('enviar').addEventListener('click', enviar);

  if (!tvId) abrirDialogo();
  consultarEstado();
  setInterval(() => { if (!document.hidden) consultarEstado(); }, 5000);
}

iniciar();
