// Detalle de una comida del plan (hoja inferior): receta corta, tiempo, macros totales y cada alimento con su peso y estado.
import { esc } from './html.js';
import { iconoComida } from './iconos.js';
import { detalleComida, textoTiempo } from '../lib/recetas.js';

const r0 = (x) => Math.round(Number(x) || 0);
const g1 = (x) => String(Math.round((Number(x) || 0) * 10) / 10).replace('.', ',');
const NOMBRE = { desayuno: 'Desayuno', almuerzo: 'Almuerzo', once: 'Once', cena: 'Cena', snack: 'Snack' };

export function macrosHtml(t, metas) {
  const cel = (cls, etiqueta, v, meta) => `<div class="cd-macro ${cls}"><b>${esc(v)}</b><span>${etiqueta}</span></div>`;
  return `<div class="cd-macros" role="group" aria-label="Macros de la comida">
    ${cel('', 'kcal', r0(t.k))}${cel('mp', 'Proteína', `${g1(t.p)} g`)}${cel('mc', 'Carbos', `${g1(t.c)} g`)}${cel('mg', 'Grasa', `${g1(t.g)} g`)}</div>`;
}

export function detalleHtml({ comida, fecha, items, catalogo, semilla, titulo }) {
  const d = detalleComida({ comida, items, catalogo, semilla: semilla || fecha });
  const r = d.receta;
  const filas = d.items.map((i) => `<li class="cd-item"><div class="cd-item-t"><span class="cd-item-n">${esc(i.nombre)}</span>
      <span class="cd-item-g">${esc(g1(i.gramos))} ${i.unidad}${i.etiqueta ? ` · <span class="chip-sm estado" data-estado="${i.estado}">${esc(i.etiqueta)}</span>` : ''}</span></div>
      ${i.equivalencia ? `<p class="muted cd-eq">${esc(i.equivalencia)}</p>` : ''}
      ${i.macros ? `<p class="muted cd-mi">${r0(i.macros.k)} kcal · P ${g1(i.macros.p)} · C ${g1(i.macros.c)} · G ${g1(i.macros.g)}</p>` : ''}</li>`).join('');
  return `<div class="sheet-head"><h2 id="cd-titulo" tabindex="-1"><span class="comida-ico c-${esc(comida)}" aria-hidden="true">${iconoComida(comida)}</span> ${esc(titulo || NOMBRE[comida] || comida)}</h2>
      <button type="button" class="btn icon" id="cd-x" aria-label="Cerrar">×</button></div>
    ${r ? `<p class="cd-receta-n">${esc(r.nombre)}</p><p class="muted">Receta de unos ${esc(textoTiempo(r.tiempo))} · ${esc(r.tecnica)}</p>` : ''}
    ${macrosHtml(d.total)}
    <h3>Alimentos</h3><ul class="cd-items">${filas || '<li class="muted">Esta comida no tiene alimentos calculables.</li>'}</ul>
    ${r ? `<h3>Cómo prepararla</h3><ol class="cd-pasos">${r.pasos.map((p) => `<li>${esc(p)}</li>`).join('')}</ol><p class="muted cd-nota">${esc(r.nota)}</p>` : ''}`;
}

export function abrirDetalleComida({ el, comida, fecha, items, catalogo, titulo }) {
  const cont = document.createElement('div');
  cont.id = 'cd-raiz';
  cont.innerHTML = `<div class="backdrop" id="cd-backdrop"></div><aside class="sheet cd-sheet" id="cd-sheet" role="dialog" aria-modal="true" aria-labelledby="cd-titulo">${detalleHtml({ comida, fecha, items, catalogo, titulo })}
    <div class="sheet-acciones"><button type="button" class="btn primary" id="cd-cerrar">Listo</button></div></aside>`;
  el.appendChild(cont);
  const cerrar = () => cont.remove();
  cont.addEventListener('click', (ev) => { if (ev.target.id === 'cd-backdrop' || ev.target.closest('#cd-x, #cd-cerrar')) cerrar(); });
  cont.addEventListener('keydown', (ev) => { if (ev.key === 'Escape') cerrar(); });
  const h = cont.querySelector('#cd-titulo'); if (h) h.focus();
  return cerrar;
}
