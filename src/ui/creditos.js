// Sección "Créditos y fuentes de datos" del Perfil: de dónde salen los datos de alimentos y bajo qué licencia.
import { esc } from './html.js';

export const CREDITOS = [
  ['Jumbo', 'fichas de producto de jumbo.cl (datos copiados a mano; verifica tu envase).'],
  ['All Nutrition', 'fichas de suplementos de allnutrition.cl.'],
  ['Open Food Facts', 'base abierta y colaborativa (ODbL), solo por código de barras; los datos los aportan usuarios.'],
  ['USDA FoodData Central (SR Legacy)', 'valores de referencia de los cortes de carnes, aves, pescados, mariscos y huevos, y rendimientos de cocción; el corte chileno puede variar.'],
  ['tempo-food-db, de TempoLife', 'base abierta (CC-BY-4.0), derivada de USDA, de la que se tomaron los valores de los cortes genéricos.'],
];

export function creditosView() {
  return `<section class="card creditos" id="creditos"><h2>Créditos y fuentes de datos</h2>
    <p class="muted">Los valores de alimentos son de referencia: pueden diferir de lo que compras.</p>
    <ul class="creditos-lista">${CREDITOS.map(([n, t]) => `<li><strong>${esc(n)}</strong>: ${esc(t)}</li>`).join('')}</ul></section>`;
}

export function mountCreditos(el) {
  el.insertAdjacentHTML('beforeend', creditosView());
}
