// Fotos de progreso: se guardan solo en IndexedDB de este dispositivo (no en localStorage ni en el respaldo).
const DB = 'forja-fotos';
const STORE = 'fotos';
export const MAX_PX = 1280;
export const CALIDAD = 0.8;
export const MAX_FOTOS = 300;
export const MAX_ORIGINAL = 40 * 1024 * 1024; // bytes de la foto original aceptada

// Tamaño final al reducir una imagen para que su lado mayor no pase de `max` (no agranda).
export function escalaMax(ancho, alto, max = MAX_PX) {
  const w = Number(ancho); const h = Number(alto);
  if (!(w > 0 && h > 0)) return null;
  const f = Math.min(1, max / Math.max(w, h));
  return { w: Math.max(1, Math.round(w * f)), h: Math.max(1, Math.round(h * f)) };
}

// Reduce la imagen a JPEG (máx. 1280 px, calidad 0,8). Usa APIs del navegador.
export async function redimensionar(blob, { max = MAX_PX, calidad = CALIDAD } = {}) {
  if (!blob || typeof blob.size !== 'number' || !/^image\//.test(blob.type || '')) throw new Error('Elige una imagen.');
  if (blob.size > MAX_ORIGINAL) throw new Error('La imagen es demasiado grande.');
  let bmp;
  try { bmp = await createImageBitmap(blob, { imageOrientation: 'from-image' }); } catch { throw new Error('No se pudo leer la imagen.'); }
  const t = escalaMax(bmp.width, bmp.height, max);
  if (!t) { if (bmp.close) bmp.close(); throw new Error('No se pudo leer la imagen.'); }
  const canvas = document.createElement('canvas');
  canvas.width = t.w; canvas.height = t.h;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#fff'; // fondo para PNG con transparencia
  ctx.fillRect(0, 0, t.w, t.h);
  ctx.drawImage(bmp, 0, 0, t.w, t.h);
  if (bmp.close) bmp.close();
  const out = await new Promise((res) => canvas.toBlob(res, 'image/jpeg', calidad));
  if (!out) throw new Error('No se pudo procesar la imagen.');
  return out;
}

const pedir = (req) => new Promise((res, rej) => { req.onsuccess = () => res(req.result); req.onerror = () => rej(req.error || new Error('Error de almacenamiento.')); });

export function crearFotos({ idb = typeof indexedDB !== 'undefined' ? indexedDB : null } = {}) {
  let dbp = null;
  const abrir = () => {
    if (!idb) return Promise.reject(new Error('Este navegador no permite guardar fotos.'));
    if (!dbp) {
      dbp = new Promise((res, rej) => {
        const r = idb.open(DB, 1);
        r.onupgradeneeded = () => { r.result.createObjectStore(STORE, { keyPath: 'id' }); };
        r.onsuccess = () => res(r.result);
        r.onerror = () => { dbp = null; rej(r.error || new Error('No se pudo abrir el almacenamiento de fotos.')); };
      });
    }
    return dbp;
  };
  const tx = async (modo) => (await abrir()).transaction(STORE, modo).objectStore(STORE);
  const hecho = (t) => new Promise((res, rej) => { t.oncomplete = () => res(); t.onerror = () => rej(t.error || new Error('Error de almacenamiento.')); t.onabort = () => rej(t.error || new Error('No hay espacio para guardar la foto.')); });

  return {
    // blob ya redimensionado; fecha aaaa-mm-dd.
    async guardar(blob, { fecha, now = Date.now() } = {}) {
      if (!blob || !/^\d{4}-\d{2}-\d{2}$/.test(String(fecha))) throw new Error('Foto no válida.');
      const total = await this.contar();
      if (total >= MAX_FOTOS) throw new Error('Llegaste al máximo de fotos guardadas. Borra alguna para agregar más.');
      const reg = { id: `p${now.toString(36)}${Math.random().toString(36).slice(2, 7)}`, fecha, blob, creado: now };
      const db = await abrir();
      const t = db.transaction(STORE, 'readwrite');
      t.objectStore(STORE).put(reg);
      await hecho(t);
      return reg;
    },
    // De la más reciente a la más antigua.
    async listar() {
      const rows = await pedir((await tx('readonly')).getAll());
      return rows.sort((a, b) => (a.fecha === b.fecha ? b.creado - a.creado : a.fecha < b.fecha ? 1 : -1));
    },
    async contar() { return pedir((await tx('readonly')).count()); },
    async borrar(id) {
      const db = await abrir();
      const t = db.transaction(STORE, 'readwrite');
      t.objectStore(STORE).delete(id);
      await hecho(t);
    },
  };
}

export const fotos = crearFotos();
