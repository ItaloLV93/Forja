// Hoja "Escanear código": cámara (BarcodeDetector o ZXing) o ingreso manual, vista previa y guardado. Solo modo personal.
import { esc } from './html.js';
import { normalizarCodigo, buscarProducto, buscarPorCodigo } from '../lib/barcode.js';

export const ZXING_URL = 'https://esm.sh/@zxing/browser@0.1.5';
const FORMATOS = ['ean_13', 'ean_8', 'upc_a', 'upc_e'];
const fmtN = (n) => { const x = Number(n); return Number.isFinite(x) ? String(Math.round(x * 10) / 10).replace('.', ',') : '0'; };

// Devuelve { detener } para liberar la cámara al cerrar la hoja.
export function abrirEscaner(sheet, { api, catalogo = [], fetchFn, onAbrir, onCrear, onGuardado, onCerrar }) {
  const $ = (s) => sheet.querySelector(s);
  let detener = () => {};
  let ocupado = false;
  let cand = null;
  let vivo = true;

  sheet.innerHTML = `<div class="sheet-head"><h2 id="sheet-nombre" tabindex="-1">Escanear código</h2>
      <button type="button" class="btn icon" id="cerrar" aria-label="Cerrar">×</button></div>
    <div class="esc-cam" id="e-cam" hidden><video id="e-video" playsinline muted></video></div>
    <button type="button" class="btn" id="e-camara">Usar cámara</button>
    <div class="field"><label for="e-codigo">Código de barras</label>
      <input id="e-codigo" inputmode="numeric" pattern="[0-9]*" autocomplete="off" maxlength="20" placeholder="Ej: 7801234567895"></div>
    <button type="button" class="btn primary" id="e-buscar">Buscar producto</button>
    <p class="muted" id="e-estado" role="status" aria-live="polite"></p>
    <div id="e-resultado"></div>`;

  const estado = (t, error = false) => { const e = $('#e-estado'); if (e) { e.textContent = t; e.classList.toggle('err', error); } };
  const parar = () => { try { detener(); } catch (e) { console.error(e); } detener = () => {}; const c = $('#e-cam'); if (c) c.hidden = true; };
  const cerrar = () => { vivo = false; parar(); if (onCerrar) onCerrar(); };
  $('#cerrar').addEventListener('click', cerrar);

  function pintarPreview(a) {
    const sub = [a.marca, a.porcion ? `Porción: ${fmtN(a.porcion.g)} g` : ''].filter(Boolean).join(' · ');
    $('#e-resultado').innerHTML = `<div class="preview-box" id="e-preview"><p class="esc-nombre">${esc(a.nombre)}</p>
      ${sub ? `<p class="muted">${esc(sub)}</p>` : ''}
      <p class="preview">${esc(fmtN(a.kcal))} kcal · ${esc(fmtN(a.p))} g proteína · ${esc(fmtN(a.c))} g carb · ${esc(fmtN(a.g))} g grasa</p>
      <p class="origen muted">Por 100 g. Datos de Open Food Facts (código ${esc(a.codigo)}).</p></div>
      <p class="err" id="e-err" role="alert"></p>
      <button type="button" class="btn primary" id="e-guardar">Guardar y agregar</button>`;
    $('#e-guardar').addEventListener('click', guardar);
  }
  function pintarNoEncontrado(codigo, mensaje) {
    $('#e-resultado').innerHTML = `<p class="err" role="alert">${esc(mensaje)}</p>
      <button type="button" class="btn" id="e-crear">Crear alimento con este código</button>`;
    $('#e-crear').addEventListener('click', () => { parar(); if (onCrear) onCrear(codigo); });
  }

  async function guardar() {
    if (!cand || ocupado) return;
    ocupado = true;
    const btn = $('#e-guardar'); const err = $('#e-err');
    btn.disabled = true; err.textContent = '';
    try {
      const payload = {
        nombre: cand.nombre, categoria: 'snack', per100: { k: cand.kcal, p: cand.p, c: cand.c, g: cand.g },
        listo: true, seccion_compra: 'almacen', codigo: cand.codigo,
        porciones: cand.porcion ? [{ nombre: cand.porcion.nombre, g: cand.porcion.g, estado: 'cocido' }] : [],
      };
      if (cand.marca) payload.marca = cand.marca;
      const saved = await api.foods.createCustom(payload);
      ocupado = false;
      if (onGuardado) await onGuardado(saved);
    } catch (e) {
      ocupado = false;
      if (!sheet.isConnected || !vivo) return;
      btn.disabled = false;
      err.textContent = e && e.message ? e.message : 'No se pudo guardar. Intenta de nuevo.';
    }
  }

  // Punto único de entrada: código escaneado o escrito.
  async function procesar(texto) {
    if (ocupado || !vivo) return;
    const n = normalizarCodigo(texto);
    $('#e-resultado').innerHTML = '';
    cand = null;
    if (!n.ok) { estado(n.motivo, true); return; }
    ocupado = true;
    parar();
    $('#e-codigo').value = n.codigo;
    estado('Buscando producto…');
    try {
      const propio = buscarPorCodigo(catalogo, n.codigo);
      if (propio) { ocupado = false; if (vivo && onAbrir) onAbrir(propio); return; }
      const r = await buscarProducto(n.codigo, { fetchFn });
      if (!vivo || !sheet.isConnected) return;
      if (r.ok) { cand = r.alimento; estado(''); pintarPreview(r.alimento); }
      else if (r.motivo === 'no_encontrado' || r.motivo === 'sin_nutrientes') { estado(''); pintarNoEncontrado(n.codigo, r.mensaje); }
      else estado(r.mensaje, true);
    } finally { ocupado = false; }
  }
  $('#e-buscar').addEventListener('click', () => procesar($('#e-codigo').value));
  $('#e-codigo').addEventListener('keydown', (ev) => { if (ev.key === 'Enter') { ev.preventDefault(); procesar(ev.currentTarget.value); } });

  // ---- cámara ----
  async function iniciarCamara() {
    const btn = $('#e-camara');
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { estado('Este navegador no permite usar la cámara. Ingresa el código a mano.', true); return; }
    btn.disabled = true;
    estado('Abriendo cámara…');
    try {
      if (typeof window.BarcodeDetector === 'function') await conDetectorNativo();
      else await conZXing();
      if (!vivo) { parar(); return; }
      estado('Apunta al código de barras.');
    } catch (e) {
      parar();
      btn.disabled = false;
      const negado = e && (e.name === 'NotAllowedError' || e.name === 'SecurityError');
      estado(e && e.zxing ? 'No pudimos cargar el lector de códigos. Ingresa el código a mano.'
        : negado ? 'Sin permiso para la cámara. Ingresa el código a mano.'
          : 'No pudimos abrir la cámara. Ingresa el código a mano.', true);
    }
  }

  async function conDetectorNativo() {
    const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false });
    const video = $('#e-video');
    let activo = true;
    detener = () => { activo = false; stream.getTracks().forEach((t) => t.stop()); video.srcObject = null; };
    if (!vivo || !sheet.isConnected) { detener(); return; }
    video.srcObject = stream;
    $('#e-cam').hidden = false;
    await video.play();
    const det = new window.BarcodeDetector({ formats: FORMATOS });
    const ciclo = async () => {
      if (!activo || !sheet.isConnected) { detener(); return; }
      try {
        const res = await det.detect(video);
        const v = res && res.find((r) => r.rawValue && normalizarCodigo(r.rawValue).ok);
        if (v && activo) { procesar(v.rawValue); return; }
      } catch (e) { /* cuadro sin imagen: se reintenta */ }
      setTimeout(ciclo, 250);
    };
    ciclo();
  }

  async function conZXing() {
    let mod;
    try { mod = await import(/* @vite-ignore */ ZXING_URL); } catch (e) { const er = new Error('zxing'); er.zxing = true; throw er; }
    const Lector = mod.BrowserMultiFormatReader;
    if (typeof Lector !== 'function') { const er = new Error('zxing'); er.zxing = true; throw er; }
    if (!vivo || !sheet.isConnected) return;
    $('#e-cam').hidden = false;
    const lector = new Lector();
    const controles = await lector.decodeFromConstraints({ video: { facingMode: { ideal: 'environment' } }, audio: false }, $('#e-video'), (res) => {
      if (res && vivo) { const t = typeof res.getText === 'function' ? res.getText() : res.text; if (normalizarCodigo(t).ok) procesar(t); }
    });
    detener = () => { try { controles.stop(); } catch (e) { /* ya detenido */ } };
  }

  $('#e-camara').addEventListener('click', iniciarCamara);
  $('#e-codigo').focus();
  return { detener: () => { vivo = false; parar(); } };
}
