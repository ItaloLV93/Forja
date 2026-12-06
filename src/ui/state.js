// Estado en memoria compartido entre vistas (el router por hash no admite parámetros).
// dia: día elegido en Hoy (aaaa-mm-dd) o null = hoy.
// comer: { fecha, comida, plan? } fijado al tocar "Agregar" en una comida; se consume al montar #comer.
// plan: { inicio } lunes de la semana abierta en Plan (se conserva al ir y volver de Comer).
export const state = { dia: null, comer: null, plan: null };
