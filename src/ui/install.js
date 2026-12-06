// Instalación como app, banner sin conexión y registro del service worker.
import { esc, FLECHA_VOLVER } from './html.js';

export const OFFLINE_TEXT = 'Sin conexión: mostrando lo guardado';

// Controlador del banner. `win`/`doc` se inyectan para poder probarlo.
export function offlineBanner(win = window, doc = document) {
  let el = doc.querySelector('.offline-banner');
  if (!el) {
    el = doc.createElement('div');
    el.className = 'offline-banner';
    el.setAttribute('role', 'status');
    el.textContent = OFFLINE_TEXT;
    doc.body.prepend(el);
  }
  const set = (off) => { el.hidden = !off; };
  win.addEventListener('offline', () => set(true));
  win.addEventListener('online', () => set(false));
  set(win.navigator.onLine === false);
  return { el, set };
}

export function detectPlatform(ua = '', maxTouchPoints = 0) {
  const u = String(ua);
  if (/iPhone|iPad|iPod/i.test(u)) return 'ios';
  if (/Macintosh/i.test(u) && maxTouchPoints > 1) return 'ios'; // iPadOS se presenta como Mac
  if (/Android/i.test(u)) return 'android';
  return 'other';
}

export function isStandalone(win = window) {
  const mm = win.matchMedia && win.matchMedia('(display-mode: standalone)').matches;
  return Boolean(mm || win.navigator.standalone);
}

let deferred = null;
let onPrompt = null;
export function captureInstallPrompt(win = window) {
  win.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); deferred = e; if (onPrompt) onPrompt(); });
  win.addEventListener('appinstalled', () => { deferred = null; });
}

const PASOS = {
  ios: ['Abre Forja en <strong>Safari</strong> (no en Chrome).', 'Toca el botón <strong>Compartir</strong> (el cuadrado con una flecha hacia arriba).', 'Baja y toca <strong>Agregar a pantalla de inicio</strong>.', 'Toca <strong>Agregar</strong>. Listo: Forja aparece como una app más.'],
  android: ['Abre Forja en <strong>Chrome</strong>.', 'Toca el menú <strong>⋮</strong> (tres puntitos arriba a la derecha).', 'Toca <strong>Instalar app</strong> (o "Agregar a la pantalla principal").', 'Confirma con <strong>Instalar</strong>.'],
  other: ['En el celular, abre este mismo link.', 'iPhone: Safari, <strong>Compartir</strong>, <strong>Agregar a pantalla de inicio</strong>.', 'Android: Chrome, menú <strong>⋮</strong>, <strong>Instalar app</strong>.'],
};

export function installView({ platform = 'other', standalone = false, canPrompt = false } = {}) {
  if (standalone) return '<section class="instalar"><h1>Instalar Forja</h1><p class="ok-msg">Ya está instalada ✓</p></section>';
  const pasos = PASOS[platform] || PASOS.other;
  return `<section class="instalar"><h1>Instalar Forja</h1>
    <p class="muted">Así la abres como una app, a pantalla completa y con tus datos guardados.</p>
    ${canPrompt ? '<button class="btn primary" id="btn-instalar" type="button">Instalar</button>' : ''}
    <ol class="pasos">${pasos.map((p) => `<li>${p}</li>`).join('')}</ol>
    <p><a class="volver" href="#perfil">${FLECHA_VOLVER}<span>Volver al perfil</span></a></p></section>`;
}

export function mountInstalar(el, win = window) {
  onPrompt = () => { if (el.isConnected && el.querySelector('.instalar')) mountInstalar(el, win); };
  const state = {
    platform: detectPlatform(win.navigator.userAgent, win.navigator.maxTouchPoints),
    standalone: isStandalone(win),
    canPrompt: Boolean(deferred),
  };
  el.innerHTML = installView(state);
  const btn = el.querySelector('#btn-instalar');
  if (btn) btn.addEventListener('click', async () => {
    const p = deferred; deferred = null;
    if (!p) return;
    p.prompt();
    try { await p.userChoice; } catch (e) { /* ignorar */ }
    btn.hidden = true;
  });
}

export function linkInstalar() {
  return `<p class="instalar-link"><a class="btn" href="#instalar">${esc('Instalar en tu teléfono')}</a></p>`;
}

export function registerServiceWorker(nav = navigator) {
  if (!('serviceWorker' in nav)) return;
  nav.serviceWorker.register('./sw.js').catch((e) => console.error('SW no registrado:', e));
}
