// Router por hash + montaje + puerta de sesión.
import { mountLogin } from './ui/login.js';
import { mountOnboarding } from './ui/onboarding.js';
import { mountMetas } from './ui/metas.js';
import { mountRespaldo } from './ui/respaldo.js';
import { mountSuplementosPerfil } from './ui/suplementos.js';
import { mountCreditos } from './ui/creditos.js';
import { mountHoy } from './ui/hoy.js';
import { mountProgreso } from './ui/progreso.js';
import { mountComer } from './ui/addfood.js';
import { mountPlan } from './ui/plan.js';
import { mountSeleccion } from './ui/seleccion.js';
import { state } from './ui/state.js';
import { mountEntreno } from './ui/entreno.js';
import { fakePermitido } from './lib/api.js';
import { todayCL } from './lib/dates.js';
import { offlineBanner, captureInstallPrompt, registerServiceWorker, mountInstalar, linkInstalar } from './ui/install.js';

const views = {
  hoy: (el, ctx) => mountHoy(el, ctx),
  comer: (el, ctx) => mountComer(el, ctx),
  semana: (el, ctx) => mountProgreso(el, ctx),
  plan: (el, ctx) => mountPlan(el, ctx),
  alimentos: (el, ctx) => mountSeleccion(el, ctx),
  entreno: (el, ctx) => mountEntreno(el, ctx),
  perfil: (el, ctx) => {
    mountOnboarding(el, {
      api: ctx.api, profile: ctx.profile,
      onSaved: (p) => { ctx.setProfile(p); },
    });
    if (ctx.api.local && ctx.profile) { mountMetas(el, { api: ctx.api, profile: ctx.profile, onSaved: (p) => { ctx.setProfile(p); } }); }
    if (ctx.api.local && ctx.profile) { mountSuplementosPerfil(el, { api: ctx.api }); mountRespaldo(el, { api: ctx.api }); }
    mountCreditos(el);
    el.insertAdjacentHTML('beforeend', linkInstalar());
  },
  instalar: (el) => mountInstalar(el),
};
const DEFAULT = 'hoy';
let api = null;
let profile; // undefined = sin cargar, null = sin perfil
let seq = 0;
let mounts = 0;
let diaRender = null; // día (Santiago) en que se pintó la vista; si cambia con la app abierta, se vuelve a pintar
let alSalir = []; // limpiezas de la vista montada (listeners, cámara, pantalla activa, URLs)

// ctx.alive() es falso cuando otra vista ya reemplazó a esta (para cargas asíncronas).
export function mount(viewFn, ctx) {
  const el = document.getElementById('app');
  const id = ++mounts;
  const previas = alSalir;
  alSalir = [];
  for (const f of previas) { try { f(); } catch (e) { console.error(e); } }
  const out = viewFn(el, { ...(ctx || { api }), alive: () => id === mounts, onLeave: (fn) => { if (id === mounts) alSalir.push(fn); else try { fn(); } catch (e) { console.error(e); } } });
  if (typeof out === 'string') el.innerHTML = out;
  return el;
}

export function navigate(hash) {
  const name = String(hash || '').replace(/^#/, '');
  if (location.hash !== '#' + name) { location.hash = name; return; }
  render();
}

function showNav(on) {
  const nav = document.querySelector('.nav');
  if (nav) nav.hidden = !on;
}

// Plan cuelga de Semana (no tiene entrada propia en el menú): mientras se usa, Semana queda marcada.
const NAV_DE = { plan: 'semana', alimentos: 'semana' };
function markNav(route) {
  route = NAV_DE[route] || route;
  document.querySelectorAll('.nav a').forEach((a) => {
    if (a.dataset.route === route) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  });
}

// Decide la ruta según sesión y perfil; sin sesión -> login, sin perfil -> onboarding.
async function render() {
  const mine = ++seq;
  diaRender = todayCL();
  const name = location.hash.replace(/^#/, '');
  let session = null;
  try {
    session = await api.auth.session();
    if (session && profile === undefined) profile = await api.profile.get();
  } catch (e) {
    if (mine !== seq) return;
    showNav(false);
    mount(() => '<div class="msg"><h1>Sin conexión</h1><p>No pudimos cargar tus datos. Revisa tu internet y recarga.</p></div>');
    return;
  }
  if (mine !== seq) return; // llegó otra navegación mientras esperábamos
  let route;
  if (!session) route = 'login';
  else if (!profile) route = 'onboarding';
  else route = Object.hasOwn(views, name) ? name : DEFAULT;
  if (name !== route) history.replaceState(null, '', '#' + route);
  const ctx = { api, session, profile, setProfile: (p) => { profile = p; } };
  if (route === 'login') { showNav(false); mount((el) => mountLogin(el, api), ctx); return; }
  if (route === 'onboarding') {
    showNav(false);
    mount((el) => mountOnboarding(el, { api, profile: null, onSaved: (p) => {
      profile = p;
      // Recién terminado el perfil (modo personal): se pregunta con qué alimentos armar el plan.
      if (api.local) { state.seleccion = { desde: 'onboarding', comida: 'desayuno' }; navigate('#alimentos'); } else navigate('#hoy');
    } }), ctx);
    return;
  }
  showNav(true);
  mount(views[route], ctx);
  markNav(route);
}

async function loadApi() {
  const fake = new URLSearchParams(location.search).get('fake') === '1' && fakePermitido(location.hostname);
  try {
    if (fake) return (await import('../tests/fake/api.js')).createApi();
    // Sin configuración de Supabase: modo personal, los datos quedan en este dispositivo.
    const cfg = await import('./config.js');
    if (!cfg.SUPABASE_URL || !cfg.SUPABASE_ANON) return (await import('./lib/local.js')).createLocalApi();
    return await (await import('./lib/api.js')).default();
  } catch (e) {
    if (fake) throw e;
    console.error('No se pudo cargar la API:', e);
    return null;
  }
}

async function start() {
  captureInstallPrompt();
  offlineBanner();
  registerServiceWorker();
  api = await loadApi();
  if (!api) {
    showNav(false);
    mount(() => '<div class="msg"><h1>Configuración pendiente</h1><p>La conexión con el servidor aún no está configurada.</p></div>');
    return;
  }
  // Semana (progreso y coach) y Entreno solo existen en el modo personal.
  if (!api.local) document.querySelectorAll('.nav [data-route="semana"], .nav [data-route="entreno"]').forEach((a) => a.remove());
  window.addEventListener('hashchange', render);
  // Si la app queda abierta pasada la medianoche, "Hoy" y las vistas con fechas se actualizan al volver.
  // Entreno se omite para no cortar una sesión guiada en curso (la sesión ya queda guardada).
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && diaRender && todayCL() !== diaRender && location.hash !== '#entreno') render();
  });
  let uid = null;
  api.auth.session().then((s) => { uid = s ? s.user.id : null; }).catch(() => {});
  api.auth.onChange((session) => {
    const id = session && session.user ? session.user.id : null;
    if (id === uid) return; // TOKEN_REFRESHED, INITIAL_SESSION, etc.: nada cambió
    uid = id;
    profile = id ? undefined : null;
    render();
  });
  render();
}

start();
