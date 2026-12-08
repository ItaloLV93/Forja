// Estado en memoria compartido entre vistas (el router por hash no admite parámetros).
// dia: día elegido en Hoy (aaaa-mm-dd) o null = hoy.
// comer: { fecha, comida, plan? } fijado al tocar "Agregar" en una comida; se consume al montar #comer.
// plan: { inicio } lunes de la semana abierta en Plan (se conserva al ir y volver de Comer).
// seleccion: { desde: 'onboarding'|'plan', comida } al abrir #alimentos. autogenerar: al llegar a Plan, arma la propuesta de la semana.
export const state = { dia: null, comer: null, plan: null, seleccion: null, autogenerar: false };
