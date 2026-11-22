// Estado en memoria compartido entre vistas (el router por hash no admite parámetros).
// dia: día elegido en Hoy (aaaa-mm-dd) o null = hoy.
// comer: { fecha, comida } fijado al tocar "Agregar" en una comida; se consume al montar #comer.
export const state = { dia: null, comer: null };
