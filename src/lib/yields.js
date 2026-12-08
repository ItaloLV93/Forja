// Factores de rendimiento por categoría y método (fuente única de verdad).
// rend = peso cocido / peso crudo (<1 pierde agua, >1 gana agua).
// grasaAbs = g de grasa absorbida por 100 g de peso cocido (fritura).
// Categorías sin cocción mapean a {}: solo 'crudo'.
// Valores iniciales: USDA Cooking Yields y referencias estándar; el catálogo puede refinarlos.
export const YIELDS = {
  ave: {
    hervido: { rend: 0.78 }, plancha: { rend: 0.75 }, horno: { rend: 0.72 },
    parrilla: { rend: 0.72 }, frito: { rend: 0.70, grasaAbs: 4 },
    apanado_frito: { rend: 0.80, grasaAbs: 10 }, guisado: { rend: 0.80 },
    microondas: { rend: 0.76 },
  },
  vacuno: {
    plancha: { rend: 0.72 }, horno: { rend: 0.70 }, parrilla: { rend: 0.70 },
    guisado: { rend: 0.65 }, hervido: { rend: 0.65 }, frito: { rend: 0.70, grasaAbs: 3 },
  },
  cerdo: {
    plancha: { rend: 0.72 }, horno: { rend: 0.70 }, parrilla: { rend: 0.70 },
    guisado: { rend: 0.68 }, frito: { rend: 0.70, grasaAbs: 3 },
  },
  pescado: {
    plancha: { rend: 0.80 }, horno: { rend: 0.80 }, vapor: { rend: 0.85 },
    hervido: { rend: 0.85 }, frito: { rend: 0.78, grasaAbs: 5 },
    apanado_frito: { rend: 0.85, grasaAbs: 10 },
  },
  // Mariscos (solo carne, sin concha): pérdida típica de 25 a 30 % al cocerlos. Cefalópodos y bivalvos grandes (pulpo, ostras)
  // pierden más, hasta la mitad: ver docs/estado-productos.md.
  marisco: {
    hervido: { rend: 0.75 }, vapor: { rend: 0.75 }, plancha: { rend: 0.70 }, horno: { rend: 0.70 },
    frito: { rend: 0.72, grasaAbs: 4 }, guisado: { rend: 0.80 },
  },
  huevo: {
    hervido: { rend: 1.0 }, plancha: { rend: 0.92 }, frito: { rend: 0.90, grasaAbs: 6 },
    microondas: { rend: 0.95 },
  },
  // Arroz 2.6, fideos 2.3, quinoa 2.7, avena 3.0: se sobrescriben con food.rend.
  cereal: { hervido: { rend: 2.6 } },
  legumbre: { hervido: { rend: 2.4 }, guisado: { rend: 2.6 } },
  tuberculo: {
    hervido: { rend: 1.0 }, vapor: { rend: 0.98 }, horno: { rend: 0.80 },
    frito: { rend: 0.55, grasaAbs: 14 }, microondas: { rend: 0.90 },
  },
  verdura: {
    hervido: { rend: 0.95 }, vapor: { rend: 0.95 }, salteado: { rend: 0.85 },
    horno: { rend: 0.75 }, plancha: { rend: 0.80 },
  },
  lacteo: {}, fruta: {}, grasa: {}, pan: {}, preparacion: {}, bebida: {}, snack: {}, suplemento: {},
};
