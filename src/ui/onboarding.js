// Onboarding y pantalla de perfil: mismo formulario, con metas calculadas y editables.
import { esc } from './html.js';
import { targets } from '../lib/nutrition.js';
import { tieneMetasNuevas, metasCalculadas } from '../lib/metas.js';
import { validarPerfil } from '../lib/validate.js';
import { todayCL } from '../lib/dates.js';

const CAMPOS = ['nombre', 'edad', 'estatura', 'peso', 'pesoMeta', 'dias', 'ajustePct', 'protGkg', 'aguaL'];
const METAS = ['k', 'p', 'c', 'g'];
const RANGO_METAS = { k: [800, 6000, 'Las kcal deben estar entre 800 y 6000'], p: [20, 400, 'La proteína debe estar entre 20 y 400 g'], c: [0, 900, 'Los carbohidratos deben estar entre 0 y 900 g'], g: [15, 300, 'La grasa debe estar entre 15 y 300 g'] };
const fmt = (n) => (n == null || Number.isNaN(n) ? '' : String(n));

function inicial(p) {
  if (!p) return { sexo: '', objetivo: '', ajustePct: 20, protGkg: 2, aguaL: 3 };
  return {
    nombre: p.nombre, sexo: p.sexo, edad: p.edad, estatura: p.estatura_cm, peso: p.peso_ini, pesoMeta: p.peso_meta,
    dias: p.dias, objetivo: p.objetivo, ajustePct: p.ajuste_pct ?? 20, protGkg: p.prot_gkg ?? 2, aguaL: p.agua_l ?? 3,
  };
}

function campo(id, label, v, attrs = '') {
  return `<div class="field"><label for="f-${id}">${label}</label>
    <input id="f-${id}" name="${id}" value="${esc(fmt(v))}" ${attrs}>
    <p class="err" id="e-${id}" role="alert"></p></div>`;
}
function radios(name, label, opts, actual) {
  return `<fieldset class="field"><legend>${label}</legend><div class="seg">${opts.map(([v, t]) =>
    `<label><input type="radio" name="${name}" value="${v}"${actual === v ? ' checked' : ''}><span>${t}</span></label>`).join('')}</div>
    <p class="err" id="e-${name}" role="alert"></p></fieldset>`;
}

export function onboardingView(profile, { local = false } = {}) {
  const v = inicial(profile);
  const metas = (profile && profile.metas) || {};
  const titulo = profile ? 'Tu perfil' : 'Cuéntanos de ti';
  const dec = 'inputmode="decimal" autocomplete="off"';
  const ent = 'inputmode="numeric" autocomplete="off"';
  return `<section class="onb"><h1>${titulo}</h1>
  <form id="form-perfil" novalidate>
    ${campo('nombre', 'Nombre', v.nombre, 'autocomplete="given-name"')}
    ${radios('sexo', 'Sexo', [['h', 'Hombre'], ['m', 'Mujer']], v.sexo)}
    ${campo('edad', 'Edad', v.edad, ent)}
    ${campo('estatura', 'Estatura (cm)', v.estatura, dec)}
    ${campo('peso', 'Peso actual (kg)', v.peso, dec)}
    ${campo('pesoMeta', 'Peso meta (kg)', v.pesoMeta, dec)}
    ${campo('dias', 'Días de gimnasio por semana (2 a 6)', v.dias, ent)}
    ${radios('objetivo', 'Objetivo', [['bajar', 'Bajar grasa'], ['mantener', 'Mantener'], ['subir', 'Ganar músculo']], v.objetivo)}
    <details><summary>Ajustes avanzados</summary>
      ${campo('ajustePct', 'Ajuste calórico para bajar (%)', v.ajustePct, ent)}
      ${campo('protGkg', 'Proteína (g por kg de peso meta)', v.protGkg, dec)}
      ${campo('aguaL', 'Agua (L por día)', v.aguaL, dec)}
    </details>
    <div class="card" id="preview" aria-live="polite"><h2>Tus metas diarias</h2>
      <p id="preview-txt" class="muted">Completa tus datos para calcularlas.</p>
      <div class="metas">
        ${[['k', 'kcal'], ['p', 'P (g)'], ['c', 'C (g)'], ['g', 'G (g)']].map(([k, t]) =>
          `<div class="field"><label for="t-${k}">${t}</label><input id="t-${k}" inputmode="numeric" autocomplete="off" value="${esc(fmt(metas[k]))}"><p class="err" id="e-t-${k}" role="alert"></p></div>`).join('')}
      </div>
    </div>
    <p class="err" id="e-form" role="alert"></p>
    <button class="btn primary" type="submit">Guardar</button>
    ${profile && !local ? '<button class="btn" id="salir" type="button">Cerrar sesión</button>' : ''}
  </form></section>`;
}

export function mountOnboarding(el, { api, profile, onSaved }) {
  el.innerHTML = onboardingView(profile, { local: !!api.local });
  const form = el.querySelector('#form-perfil');
  const $ = (id) => el.querySelector(id);
  const leer = () => {
    const f = {};
    for (const c of CAMPOS) f[c] = $('#f-' + c).value;
    for (const n of ['sexo', 'objetivo']) { const r = form.querySelector(`input[name=${n}]:checked`); f[n] = r ? r.value : ''; }
    return f;
  };
  const dirty = new Set();
  const calc = (v) => tieneMetasNuevas(profile)
    ? metasCalculadas({ ...profile, sexo: v.sexo, edad: v.edad, estatura_cm: v.estatura, peso_ini: v.peso, peso_meta: v.pesoMeta, dias: v.dias, objetivo: v.objetivo })
    : targets({ sexo: v.sexo, kg: v.peso, cm: v.estatura, edad: v.edad, dias: v.dias, objetivo: v.objetivo, pesoMeta: v.pesoMeta, protGkg: v.protGkg, ajustePct: v.ajustePct, mantenimiento: profile && profile.mantenimientoManual ? profile.mantenimientoManual.kcal : null });

  // Perfil guardado: conserva como "editadas" solo las metas que difieren del cálculo.
  if (profile && profile.metas) {
    const r = validarPerfil(leer());
    const t = r.valores ? calc(r.valores) : null;
    for (const k of METAS) if (!t || Number(profile.metas[k]) !== t[k]) dirty.add(k);
  }

  function preview() {
    const r = validarPerfil(leer());
    const txt = $('#preview-txt');
    if (!r.valores) { txt.textContent = 'Completa tus datos para calcularlas.'; return; }
    const t = calc(r.valores);
    for (const k of METAS) if (!dirty.has(k)) $('#t-' + k).value = String(t[k]);
    txt.textContent = `${$('#t-k').value} kcal · P ${$('#t-p').value} g · C ${$('#t-c').value} g · G ${$('#t-g').value} g`;
    txt.classList.remove('muted');
  }
  for (const k of METAS) $('#t-' + k).addEventListener('input', () => { dirty.add(k); preview(); });
  form.addEventListener('input', (ev) => { if (!ev.target.id.startsWith('t-')) preview(); });
  form.addEventListener('change', preview);
  preview();

  const limpiar = () => el.querySelectorAll('.err').forEach((p) => { p.textContent = ''; p.classList.remove('ok'); });
  form.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    limpiar();
    const r = validarPerfil(leer());
    if (!r.valores) {
      for (const [k, m] of Object.entries(r.errores)) { const p = $('#e-' + k); if (p) p.textContent = m; }
      if (['ajustePct', 'protGkg', 'aguaL'].some((k) => r.errores[k])) $('details').open = true;
      const first = el.querySelector('.err:not(:empty)');
      if (first) first.scrollIntoView({ block: 'center' });
      return;
    }
    const v = r.valores;
    const auto = calc(v);
    const metas = {};
    let metasOk = true;
    for (const k of METAS) {
      const raw = $('#t-' + k).value.trim();
      const n = raw === '' ? auto[k] : Number(raw);
      const [min, max, msg] = RANGO_METAS[k];
      if (!Number.isFinite(n) || n < min || n > max) { $('#e-t-' + k).textContent = msg; metasOk = false; }
      metas[k] = Math.round(n);
    }
    if (!metasOk) { el.querySelector('.err:not(:empty)').scrollIntoView({ block: 'center' }); return; }
    const btn = form.querySelector('button[type=submit]');
    btn.disabled = true;
    try {
      const saved = await api.profile.save({
        nombre: v.nombre, sexo: v.sexo, edad: v.edad, estatura_cm: v.estatura, peso_ini: v.peso, peso_meta: v.pesoMeta,
        dias: v.dias, objetivo: v.objetivo, ajuste_pct: v.ajustePct, prot_gkg: v.protGkg, agua_l: v.aguaL,
        metas, metas_fecha: todayCL(), pesado_pref: (profile && profile.pesado_pref) || {},
      });
      onSaved(saved);
      btn.disabled = false;
      if (profile) { const ok = $('#e-form'); ok.classList.add('ok'); ok.textContent = 'Guardado ✓'; }
    } catch (e) {
      btn.disabled = false;
      $('#e-form').textContent = e && e.code === 'offline' ? 'Sin conexión. Revisa tu internet.' : e && e.code === 'quota' ? e.message : 'Algo falló, intenta de nuevo.';
    }
  });
  const salir = $('#salir');
  if (salir) salir.addEventListener('click', async () => {
    limpiar();
    salir.disabled = true;
    try {
      await api.auth.signOut(); // el cambio de sesión lleva al login
    } catch (e) {
      console.error('No se pudo cerrar sesión:', e);
      if (!salir.isConnected) return;
      salir.disabled = false;
      $('#e-form').textContent = 'No se pudo cerrar sesión. Revisa tu conexión.';
    }
  });
}
