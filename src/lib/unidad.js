// Unidad de cantidad de un alimento: líquidos en ml, el resto en g. Internamente 1 ml = 1 g (solo cambia la etiqueta).
// Un alimento es líquido si lo marca `liquido: true`; si no dice nada, las bebidas se tratan como líquidas.
export function esLiquido(food) {
  if (!food || typeof food !== 'object') return false;
  if (typeof food.liquido === 'boolean') return food.liquido;
  return food.categoria === 'bebida';
}
export const unidadDe = (food) => (esLiquido(food) ? 'ml' : 'g');
