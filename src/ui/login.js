// Pantalla de ingreso: Google o código por correo (6 dígitos; se aceptan hasta 10 por si el proyecto usa otro largo).
import { esc } from './html.js';

const MENSAJES = {
  auth: 'Código incorrecto o vencido',
  offline: 'Sin conexión. Revisa tu internet.',
  server: 'Algo falló, intenta de nuevo.',
};
export const mensajeError = (e) => MENSAJES[e && e.code] || MENSAJES.server;

export const MSG_ESPERA = 'Espera un minuto antes de pedir otro código.';
export const MSG_USA_GOOGLE = 'Por ahora entra con Google (el correo aún no está habilitado).';
const txt = (e) => `${(e && e.reason) || ''} ${(e && e.message) || ''}`;
const esLimite = (e) => !!e && (e.status === 429 || /rate.?limit/i.test(txt(e)));
// SMTP integrado de Supabase: solo entrega a miembros del equipo ("Email address not authorized")
// o el envío falla ("Error sending magic link email").
const esCorreoNoHabilitado = (e) => !!e && /not.?authori[sz]ed|error sending|sending .*email|smtp/i.test(txt(e));

// Al enviar el código o entrar con Google, un error 'auth' no es "código incorrecto".
export function mensajeErrorEnvio(e) {
  if (e && e.code === 'offline') return MENSAJES.offline;
  if (esLimite(e)) return MSG_ESPERA;
  if (esCorreoNoHabilitado(e)) return MSG_USA_GOOGLE;
  return e && e.code === 'auth' ? MENSAJES.server : mensajeError(e);
}
export function mensajeErrorCodigo(e) {
  if (e && e.code === 'offline') return MENSAJES.offline;
  if (esLimite(e)) return MSG_ESPERA;
  return mensajeError(e);
}
export const CODIGO_MIN = 6;
export const CODIGO_MAX = 10;

export function loginView(state = {}) {
  const email = state.email || '';
  const err = state.error ? `<p class="err" role="alert">${esc(state.error)}</p>` : '';
  const head = '<h1>Entra a Forja</h1>';
  if (state.step === 'codigo') {
    return `<section class="auth">${head}
      <p>Te enviamos un código a tu correo</p>
      <p class="muted">${esc(email)}</p>
      <form id="form-codigo" novalidate>
        <input id="codigo" class="code" type="text" inputmode="numeric" autocomplete="one-time-code" maxlength="${CODIGO_MAX}" pattern="[0-9]*" aria-label="Código del correo" value="${esc(state.code || '')}">
        ${err}
        <button class="btn primary" type="submit">Entrar</button>
      </form>
      <button class="link" id="otro-correo" type="button">Usar otro correo</button>
    </section>`;
  }
  return `<section class="auth">${head}
    <button class="btn" id="google" type="button">Continuar con Google</button>
    <p class="divider"><span>o con tu correo</span></p>
    <form id="form-correo" novalidate>
      <input id="email" type="email" autocomplete="email" inputmode="email" placeholder="tu@correo.cl" aria-label="Correo" value="${esc(email)}">
      ${err}
      <button class="btn primary" type="submit">Enviar código</button>
    </form>
  </section>`;
}

// Monta la vista, maneja los pasos y delega el resultado en la puerta de sesión (api.auth.onChange).
export function mountLogin(el, api) {
  let state = { step: 'correo', email: '', error: '' };
  const busy = (form, on) => form && form.querySelectorAll('button').forEach((b) => { b.disabled = on; });
  const draw = (patch) => { state = { ...state, ...patch }; el.innerHTML = loginView(state); bind(); };
  function bind() {
    const g = el.querySelector('#google');
    if (g) g.addEventListener('click', async () => {
      try { await api.auth.google(); } catch (e) { draw({ error: mensajeErrorGoogle(e) }); }
    });
    const fc = el.querySelector('#form-correo');
    if (fc) fc.addEventListener('submit', async (ev) => {
      ev.preventDefault();
      const email = el.querySelector('#email').value.trim();
      if (!email || !el.querySelector('#email').checkValidity()) { draw({ email, error: 'Ingresa un correo válido' }); return; }
      busy(fc, true);
      try { await api.auth.sendCode(email); draw({ step: 'codigo', email, error: '', code: '' }); }
      catch (e) { draw({ email, error: mensajeErrorEnvio(e) }); }
    });
    const fk = el.querySelector('#form-codigo');
    if (fk) fk.addEventListener('submit', async (ev) => {
      ev.preventDefault();
      const code = el.querySelector('#codigo').value.replace(/\D/g, '');
      if (code.length < CODIGO_MIN || code.length > CODIGO_MAX) { draw({ code, error: 'Ingresa el código completo (al menos 6 dígitos)' }); return; }
      busy(fk, true);
      try { await api.auth.verifyCode(state.email, code); }
      catch (e) { draw({ code, error: mensajeErrorCodigo(e) }); }
    });
    const ot = el.querySelector('#otro-correo');
    if (ot) ot.addEventListener('click', () => draw({ step: 'correo', error: '', code: '' }));
  }
  draw({});
}

const mensajeErrorGoogle = (e) => (e && e.code === 'auth' ? MENSAJES.server : mensajeError(e));
