// Sección "Metas" del Perfil (modo personal): proteína primero, overrides manuales y día de recarga.
import { esc } from './html.js';
import { validarMetas, metasCalculadas, metasRecarga, resumenSemanal, RECARGA_PCT_DEFECTO } from '../lib/metas.js';
import { G_PROT_KG, DEFICIT_DEFECTO } from '../lib/nutrition.js';
import { todayCL } from '../lib/dates.js';

const DIAS = [[1, 'Lun'], [2, 'Mar'], [3, 'Mié'], [4, 'Jue'], [5, 'Vie'], [6, 'Sáb'], [0, 'Dom']];
const fmt = (n) => (n == null || Number.isNaN(n) ? '' : String(n).replace('.', ','));
const nf = (n) => String(n).replace('.', ',');

function campo(id, label, v, extra = '', ayuda = '') {
  return `<div class="field"><label for="m-${id}">${label}</label>
    <input id="m-${id}" name="${id}" inputmode="decimal" autocomplete="off" value="${esc(fmt(v))}">
    ${ayuda ? `<p class="muted" id="a-${id}">${ayuda}</p>` : ''}${extra}
    <p class="err" id="em-${id}" role="alert"></p></div>`;
}

export function metasView(p) {
  const r = (p && p.recarga) || {};
  const dias = new Set(Array.isArray(r.dias) ? r.dias : []);
  return `<section class="card metas-sec" id="metas"><h2>Metas</h2>
  <p class="muted">Calcula tus metas con proteína primero, o fíjalas a mano. Son estimaciones: el mantenimiento se corrige con tu peso real en Semana.</p>
  <form id="form-metas" novalidate>
    ${campo('pesoObjetivo', 'Peso objetivo (kg)', p && p.pesoObjetivo, '', 'Si lo dejas vacío se usa tu peso actual.')}
    ${campo('deficitPct', 'Déficit (%)', p && p.deficitPct != null ? p.deficitPct : DEFICIT_DEFECTO, '', 'Entre 0 y 30 %. Por defecto 15 %.')}
    ${campo('factorActividad', 'Factor de actividad', p && p.factorActividad, '', '1,375 = 2 a 3 días de gimnasio; 1,55 = 4 días. Vacío: se deriva de tus días de gimnasio.')}
    ${campo('proteinaGramos', 'Proteína (g)', p && p.proteinaGramos, '<button class="btn" id="m-sugerida" type="button">Usar sugerida</button>', '<span id="m-sug-txt"></span>')}
    ${campo('grasaGramos', 'Grasa (g)', p && p.grasaGramos, '', 'Vacío: 0,9 g por kg del peso objetivo.')}
    ${campo('kcalManual', 'Calorías manuales (kcal, opcional)', p && p.kcalManual, '', 'Si las fijas, reemplazan al déficit.')}
    <fieldset class="field"><legend>Día de recarga</legend>
      <label class="seg"><input type="checkbox" id="m-recarga" ${r.activa ? 'checked' : ''}><span>Activar día de recarga</span></label>
      <div id="m-recarga-box" ${r.activa ? '' : 'hidden'}>
        <div class="seg" id="m-dias" style="flex-wrap:wrap">${DIAS.map(([n, t]) =>
          `<label style="flex:1 0 20%"><input type="checkbox" name="dia" value="${n}"${dias.has(n) ? ' checked' : ''}><span>${t}</span></label>`).join('')}</div>
        <p class="err" id="em-recargaDias" role="alert"></p>
        ${campo('recargaPct', 'Sobre mantenimiento (%)', r.sobreMantenimientoPct != null ? r.sobreMantenimientoPct : RECARGA_PCT_DEFECTO)}
        ${campo('rProt', 'Proteína de recarga (g, opcional)', r.proteinaGramos, '', 'Vacío: 0,8 veces la de un día normal.')}
        ${campo('rGrasa', 'Grasa de recarga (g, opcional)', r.grasaGramos, '', 'Vacío: 0,8 veces la de un día normal.')}
      </div>
    </fieldset>
    <div class="card" aria-live="polite"><h3>Vista previa</h3>
      <p id="mv-aviso" class="err" role="status"></p>
      <p id="mv-normal" class="muted"></p><p id="mv-recarga" class="muted"></p><p id="mv-semana" class="muted"></p>
    </div>
    <p class="err" id="em-form" role="alert"></p>
    <button class="btn primary" id="m-guardar" type="submit">Guardar metas</button>
    <button class="btn" id="m-reset" type="button">Restablecer a calculadas</button>
  </form></section>`;
}

const linea = (m) => `${m.k} kcal · P ${m.p} g · C ${m.c} g · G ${m.g} g`;

export function mountMetas(el, { api, profile, onSaved }) {
  if (!api.local || !profile) return;
  el.insertAdjacentHTML('beforeend', metasView(profile));
  const $ = (s) => el.querySelector('#metas ' + s);
  const form = $('#form-metas');
  const leer = () => {
    const rec = {
      activa: $('#m-recarga').checked,
      dias: [...form.querySelectorAll('input[name=dia]:checked')].map((i) => Number(i.value)),
      sobreMantenimientoPct: $('#m-recargaPct').value, proteinaGramos: $('#m-rProt').value, grasaGramos: $('#m-rGrasa').value,
    };
    const f = { recarga: rec };
    for (const k of ['pesoObjetivo', 'deficitPct', 'factorActividad', 'proteinaGramos', 'grasaGramos', 'kcalManual']) f[k] = $('#m-' + k).value;
    return f;
  };
  const perfilCon = (valores) => ({ ...profile, ...valores });

  function preview() {
    $('#m-recarga-box').hidden = !$('#m-recarga').checked;
    const r = validarMetas(leer());
    $('#mv-aviso').textContent = '';
    const kgRef = Number((r.valores && r.valores.pesoObjetivo) || profile.pesoObjetivo || profile.peso_ini) || 0;
    $('#m-sug-txt').textContent = kgRef ? `1,7 g/kg del peso objetivo = ${Math.round((G_PROT_KG * kgRef) / 5) * 5} g` : '';
    if (!r.valores) { for (const id of ['mv-normal', 'mv-recarga', 'mv-semana']) $('#' + id).textContent = id === 'mv-normal' ? 'Corrige los campos marcados para ver la vista previa.' : ''; return; }
    const p = perfilCon({ ...r.valores, deficitPct: r.valores.deficitPct ?? DEFICIT_DEFECTO });
    let n;
    try { n = metasCalculadas(p); } catch { return; }
    $('#mv-normal').textContent = `Día normal: ${linea(n)}`;
    if (n.aviso) $('#mv-aviso').textContent = n.aviso;
    const rec = metasRecarga(p, n);
    $('#mv-recarga').textContent = rec ? `Día de recarga: ${linea(rec)}` : '';
    const s = resumenSemanal(p, n, rec);
    const signo = s.deficitDiario >= 0 ? 'déficit' : 'superávit';
    $('#mv-semana').textContent = `Promedio semanal: ${s.promedio} kcal al día (mantenimiento estimado ${s.mantenimiento}). ${signo[0].toUpperCase()}${signo.slice(1)} diario estimado ${Math.abs(s.deficitDiario)} kcal, unos ${nf(Math.abs(s.kgPorSemana))} kg por semana (7700 kcal por kg).`;
  }
  form.addEventListener('input', preview);
  form.addEventListener('change', preview);
  $('#m-sugerida').addEventListener('click', () => {
    const r = validarMetas({ pesoObjetivo: $('#m-pesoObjetivo').value });
    const kg = Number((r.valores && r.valores.pesoObjetivo) || profile.peso_ini) || 0;
    if (kg) { $('#m-proteinaGramos').value = String(Math.round((G_PROT_KG * kg) / 5) * 5); preview(); }
  });
  $('#m-reset').addEventListener('click', () => {
    for (const id of ['proteinaGramos', 'grasaGramos', 'kcalManual', 'rProt', 'rGrasa']) $('#m-' + id).value = '';
    $('#m-deficitPct').value = String(DEFICIT_DEFECTO);
    $('#m-recargaPct').value = String(RECARGA_PCT_DEFECTO);
    preview();
  });
  preview();

  form.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    el.querySelectorAll('#metas .err').forEach((x) => { x.textContent = ''; x.classList.remove('ok'); });
    const r = validarMetas(leer());
    if (!r.valores) {
      const mapa = { recarga_proteinaGramos: 'rProt', recarga_grasaGramos: 'rGrasa', recargaPct: 'recargaPct', recargaDias: 'recargaDias', recarga: 'form' };
      for (const [k, m] of Object.entries(r.errores)) { const x = $('#em-' + (mapa[k] || k)); if (x) x.textContent = m; }
      const first = el.querySelector('#metas .err:not(:empty)');
      if (first) first.scrollIntoView({ block: 'center' });
      return;
    }
    const v = { ...r.valores, deficitPct: r.valores.deficitPct ?? DEFICIT_DEFECTO };
    const n = metasCalculadas(perfilCon(v));
    const btn = $('#m-guardar');
    btn.disabled = true;
    try {
      const saved = await api.profile.save({ ...v, metas: { k: n.k, p: n.p, c: n.c, g: n.g }, metas_fecha: todayCL() });
      onSaved(saved);
      Object.assign(profile, saved);
      for (const k of ['k', 'p', 'c', 'g']) { const i = el.querySelector('#t-' + k); if (i) i.value = String(n[k]); }
      const ok = $('#em-form'); ok.classList.add('ok'); ok.textContent = 'Metas guardadas.';
    } catch (e) {
      $('#em-form').textContent = e && e.message ? e.message : 'Algo falló, intenta de nuevo.';
    }
    btn.disabled = false;
  });
}
