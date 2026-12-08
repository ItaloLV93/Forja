// Plan semanal y lista de compras: lógica pura (sin DOM ni almacenamiento).
// Un plan es { 'aaaa-mm-dd': { desayuno|almuerzo|once|cena|snack: [item] } } y un item es
// { food_id, nombre, gramos, estado: 'crudo'|'cocido', metodo?, aceite? }.
import { entryMacros, methodsFor, esListo } from './cooking.js';
import { addDays } from './dates.js';
import { esLiquido } from './unidad.js';

export const COMIDAS_PLAN = [
  ['desayuno', 'Desayuno'], ['almuerzo', 'Almuerzo'], ['once', 'Once'], ['cena', 'Cena'], ['snack', 'Snack'],
];
export const IDS_COMIDA_PLAN = COMIDAS_PLAN.map(([id]) => id);

// El diario solo conoce desayuno/almuerzo/cena/snack: la once se registra como snack.
export const comidaDiario = (comida) => (comida === 'once' ? 'snack' : comida);

const r1 = (x) => Math.round(x * 10) / 10;
const r5 = (x) => Math.round(x / 5) * 5;
const num = (x) => (typeof x === 'number' && Number.isFinite(x) ? x : 0);

// Lunes de la semana de una fecha aaaa-mm-dd.
export function inicioSemana(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay(); // 0 = domingo
  return addDays(iso, -((dow + 6) % 7));
}
export const diasSemana = (inicio) => Array.from({ length: 7 }, (_, i) => addDays(inicio, i));

export function mapaCatalogo(catalogo) {
  if (catalogo instanceof Map) return catalogo;
  return new Map((catalogo || []).filter((f) => f && f.id != null).map((f) => [f.id, f]));
}

// Cómo se prepara y se pesa un ítem (método válido para el alimento, crudo/preparado).
export function preparacionItem(item, food) {
  if (!food || esListo(food)) return { metodo: 'crudo', pesadoComo: 'crudo' };
  const validos = methodsFor(food.categoria, food);
  let metodo = item.metodo && validos.includes(item.metodo) ? item.metodo : 'crudo';
  const cocido = item.estado === 'cocido';
  if (cocido && metodo === 'crudo') metodo = validos.find((m) => m !== 'crudo') || 'crudo';
  return { metodo, pesadoComo: cocido && metodo !== 'crudo' ? 'preparado' : 'crudo' };
}

// Macros de un ítem (entryMacros) o null si el alimento no existe o no se puede calcular.
export function macrosItem(item, food) {
  if (!item || !food || !food.per100) return null;
  const { metodo, pesadoComo } = preparacionItem(item, food);
  try {
    return { ...entryMacros({ food, metodo, pesadoComo, gramos: item.gramos, aceite: item.aceite || 'nada' }), metodo, pesadoComo };
  } catch { return null; }
}

function sumar(items, mapa) {
  const t = { k: 0, p: 0, c: 0, g: 0 };
  for (const it of items || []) {
    const m = macrosItem(it, mapa.get(it && it.food_id));
    if (!m) continue;
    for (const k of ['k', 'p', 'c', 'g']) t[k] += m[k];
  }
  return t;
}
const redondear = (t) => ({ k: Math.round(t.k), p: r1(t.p), c: r1(t.c), g: r1(t.g) });

export function totalComida(items, catalogo) { return redondear(sumar(items, mapaCatalogo(catalogo))); }

// Total de macros de un día del plan ({ comida: [item] }).
export function totalDia(dia, catalogo) {
  const mapa = mapaCatalogo(catalogo);
  const t = { k: 0, p: 0, c: 0, g: 0 };
  for (const items of Object.values(dia || {})) {
    const s = sumar(Array.isArray(items) ? items : [], mapa);
    for (const k of ['k', 'p', 'c', 'g']) t[k] += s[k];
  }
  return redondear(t);
}

// Entradas del diario (mismo formato que diary.add en Comer) para un día del plan.
export function entradasDePlan({ fecha, comida, dia, catalogo }) {
  const mapa = mapaCatalogo(catalogo);
  const entradas = [];
  let omitidas = 0;
  for (const id of IDS_COMIDA_PLAN) {
    if (comida && id !== comida) continue;
    for (const it of (dia && dia[id]) || []) {
      const food = mapa.get(it.food_id);
      const m = macrosItem(it, food);
      if (!m) { omitidas++; continue; }
      entradas.push({
        fecha, comida: comidaDiario(id), food_id: it.food_id, nombre: food.nombre || it.nombre, metodo: m.metodo, pesado_como: m.pesadoComo,
        gramos: it.gramos, aceite: it.aceite || 'nada', macros: { k: m.k, p: m.p, c: m.c, g: m.g }, origen: m.origen,
        ...(esLiquido(food) ? { unidad: 'ml' } : {}),
      });
    }
  }
  return { entradas, omitidas };
}

// ---- Grupos de variedad ----
// Único lugar donde se mapean las categorías del catálogo a los grupos que elige la persona.
export const GRUPOS = [
  ['carnes', 'Carnes y aves'], ['pescados', 'Pescados y mariscos'], ['lacteos', 'Lácteos'], ['huevos', 'Huevos'], ['legumbres', 'Legumbres'],
  ['granos', 'Granos y cereales'], ['verduras', 'Verduras'], ['frutas', 'Frutas'], ['grasas', 'Grasas y frutos secos'], ['otros', 'Otros'],
];
export const IDS_GRUPO = GRUPOS.map(([id]) => id);
export const NOMBRE_GRUPO = Object.fromEntries(GRUPOS);
export const GRUPO_DE_CATEGORIA = {
  ave: 'carnes', vacuno: 'carnes', cerdo: 'carnes', pescado: 'pescados', marisco: 'pescados', lacteo: 'lacteos', huevo: 'huevos', legumbre: 'legumbres',
  cereal: 'granos', tuberculo: 'granos', pan: 'granos', verdura: 'verduras', fruta: 'frutas', grasa: 'grasas',
  preparacion: 'otros', snack: 'otros', suplemento: 'otros', bebida: 'otros',
};
export const MAX_FRECUENCIA = 14;
export const grupoDe = (food) => (food && GRUPO_DE_CATEGORIA[food.categoria]) || 'otros';
const gruposDeCategorias = (cats) => [...new Set(cats.map((c) => GRUPO_DE_CATEGORIA[c]).filter(Boolean))];

export const prefsVacias = () => ({ seleccion: {}, frecuencia: {}, excluidos: [] });
// Alimentos elegidos por comida: { desayuno: [food_id], almuerzo: [...] }. Ver src/lib/seleccion.js.
export const porComidaDe = (prefs) => {
  const pc = prefs && prefs.porComida && typeof prefs.porComida === 'object' ? prefs.porComida : {};
  const out = {};
  for (const c of IDS_COMIDA_PLAN) if (Array.isArray(pc[c]) && pc[c].length) out[c] = new Set(pc[c]);
  return out;
};
// Cantidad de alimentos seleccionados y de grupos con al menos uno.
export function resumenPrefs(prefs) {
  const sel = (prefs && prefs.seleccion) || {};
  const grupos = IDS_GRUPO.filter((g) => Array.isArray(sel[g]) && sel[g].length);
  const alimentos = grupos.reduce((a, g) => a + sel[g].length, 0);
  return { alimentos, grupos: grupos.length };
}
// Alimentos distintos elegidos por comida y cuántas comidas tienen elección propia.
export function resumenComidas(prefs) {
  const pc = porComidaDe(prefs);
  return { alimentos: new Set([...Object.values(pc)].flatMap((x) => [...x])).size, comidas: Object.keys(pc).length };
}
export function textoResumenPrefs(prefs) {
  const { alimentos, grupos } = resumenPrefs(prefs);
  const pc = resumenComidas(prefs);
  if (pc.comidas) return `${pc.alimentos} ${pc.alimentos === 1 ? 'alimento elegido' : 'alimentos elegidos'} para ${pc.comidas} ${pc.comidas === 1 ? 'comida' : 'comidas'}`;
  if (!alimentos) return 'Sin selección: se usan tus favoritos y lo más usado.';
  return `${alimentos} ${alimentos === 1 ? 'alimento' : 'alimentos'} en ${grupos} ${grupos === 1 ? 'grupo' : 'grupos'}`;
}

// Selección equilibrada por reglas: alimentos comunes y baratos en Chile, en este orden de preferencia, solo si existen en el catálogo.
const SUGERIDOS = {
  carnes: ['pechuga-de-pollo-sin-piel', 'trutro-corto-sin-piel', 'posta-rosada', 'carne-molida-de-vacuno-10-grasa', 'filete-de-cerdo'],
  pescados: ['merluza', 'salmon', 'atun-en-lata-al-agua', 'jurel', 'tilapia'],
  lacteos: ['leche-semidescremada', 'yogur-natural', 'queso-fresco', 'queso-cottage'],
  huevos: ['huevo-entero'],
  legumbres: ['lentejas', 'garbanzos', 'porotos-negros', 'porotos-hallados'],
  granos: ['arroz-blanco', 'avena', 'marraqueta', 'papa', 'fideos-secos'],
  verduras: ['tomate', 'zanahoria', 'lechuga', 'zapallo-italiano', 'brocoli'],
  frutas: ['platano', 'manzana', 'naranja', 'pera', 'mandarina'],
  grasas: ['aceite-de-oliva', 'palta-hass', 'nueces'],
};
export function sugerirSeleccion(catalogo) {
  const mapa = mapaCatalogo(catalogo);
  const seleccion = {};
  for (const [g, ids] of Object.entries(SUGERIDOS)) {
    const ok = ids.filter((id) => valido(mapa.get(id)) && grupoDe(mapa.get(id)) === g).slice(0, 5);
    if (ok.length) seleccion[g] = ok;
  }
  return seleccion;
}

// ---- Completar semana ----

export const TOLERANCIA = 0.05;
const PRINCIPALES = new Set(['ave', 'vacuno', 'cerdo', 'pescado', 'marisco', 'legumbre', 'preparacion']);
export const MAX_REPETICION_PRINCIPAL = 2;
// Límites y porción típica (g, en el peso en que se registra: crudo) por categoría.
export const PORCION = {
  ave: { min: 80, max: 300, tip: 150 }, vacuno: { min: 80, max: 300, tip: 150 }, cerdo: { min: 80, max: 300, tip: 150 },
  pescado: { min: 80, max: 300, tip: 150 }, marisco: { min: 60, max: 250, tip: 120 }, huevo: { min: 50, max: 200, tip: 100 }, legumbre: { min: 40, max: 120, tip: 70 },
  cereal: { min: 30, max: 140, tip: 70 }, tuberculo: { min: 100, max: 400, tip: 200 }, verdura: { min: 80, max: 300, tip: 150 },
  fruta: { min: 80, max: 300, tip: 150 }, lacteo: { min: 100, max: 300, tip: 200 }, pan: { min: 30, max: 150, tip: 60 },
  grasa: { min: 5, max: 80, tip: 20 }, snack: { min: 20, max: 80, tip: 40 }, preparacion: { min: 150, max: 500, tip: 300 },
  suplemento: { min: 20, max: 60, tip: 30 },
};
const METODO_DEF = { ave: 'plancha', vacuno: 'plancha', cerdo: 'plancha', pescado: 'plancha', marisco: 'plancha', huevo: 'hervido', cereal: 'hervido', legumbre: 'hervido', tuberculo: 'hervido' };
const PROT = ['ave', 'vacuno', 'cerdo', 'pescado', 'marisco', 'legumbre', 'preparacion'];
const CARBO = ['cereal', 'tuberculo', 'pan'];
const SLOTS = {
  desayuno: [['lacteo', 'huevo'], ['pan', 'cereal'], ['fruta']],
  almuerzo: [PROT, CARBO, ['verdura']],
  once: [['pan', 'cereal'], ['lacteo', 'grasa'], ['fruta']],
  cena: [PROT, ['verdura'], CARBO],
  snack: [['fruta', 'lacteo', 'snack', 'suplemento']],
};
// Cereales de desayuno (avena, granola…): solo van en desayuno y once; arroz y fideos, en almuerzo y cena.
const esCerealDesayuno = (f) => f.categoria === 'cereal' && /avena|cereal|granola|muesli/i.test(f.nombre || '');
const sirveEn = (comida, f) => {
  if (f.categoria !== 'cereal') return true;
  return (comida === 'desayuno' || comida === 'once') === esCerealDesayuno(f);
};
// Con una selección propia, el acompañamiento de almuerzo y cena es verdura y, si no hay, fruta o lácteo.
const ACOMP = ['verdura', 'fruta', 'lacteo'];
const SLOTS_SELECCION = { ...SLOTS, almuerzo: [PROT, CARBO, ACOMP], cena: [PROT, ACOMP, CARBO] };
// Con alimentos elegidos para una comida (porComida), los huecos se llenan con proteína primero y solo con lo elegido.
const PROT_PC = ['ave', 'vacuno', 'cerdo', 'pescado', 'marisco', 'huevo', 'legumbre', 'preparacion'];
const SLOTS_PC = {
  desayuno: [['huevo', 'ave', 'vacuno', 'cerdo', 'pescado', 'marisco'], ['lacteo', 'suplemento'], ['pan', 'cereal', 'tuberculo'], ['fruta'], ['grasa']],
  almuerzo: [PROT_PC, ['cereal', 'tuberculo', 'pan', 'legumbre'], ['verdura', 'fruta'], ['grasa']],
  once: [['pan', 'cereal', 'tuberculo'], ['lacteo', 'huevo', 'ave', 'suplemento'], ['fruta'], ['grasa']],
  cena: [PROT_PC, ['verdura', 'fruta'], ['cereal', 'tuberculo', 'pan', 'legumbre'], ['grasa']],
  snack: [['lacteo', 'suplemento', 'huevo', 'fruta', 'snack'], ['fruta', 'grasa', 'snack']],
};
const esAceite = (f) => /aceite|mayonesa|margarina/i.test(f.nombre || '');
// Los aceites y similares se usan como aderezo: nunca más de 15 g, y solo en almuerzo y cena.
const limDe = (f) => (esAceite(f) ? { ...PORCION[f.categoria], max: 15, tip: 10, min: 5 } : PORCION[f.categoria]);
const COMIDAS_AVISO = new Set(['desayuno', 'almuerzo', 'cena']); // solo estas avisan si falta un grupo
const COMPARTE = { desayuno: 0.2, almuerzo: 0.35, once: 0.15, cena: 0.25, snack: 0.05 };
const ORDEN_RELLENO = ['almuerzo', 'cena', 'desayuno', 'once', 'snack'];
const PASO = [25, 5];

const aMapaUsados = (u) => {
  if (u instanceof Map) return u;
  if (Array.isArray(u)) return new Map(u.map((id) => [id, 1]));
  return new Map(Object.entries(u || {}));
};

export function alimentoValido(f) { return valido(f); }
function valido(f) {
  const p = f && f.per100;
  return !!(p && num(p.k) > 0 && PORCION[f.categoria]);
}

function nuevoItem(food) {
  const m = METODO_DEF[food.categoria];
  const item = { food_id: food.id, nombre: food.nombre, gramos: limDe(food).tip, estado: 'crudo' };
  if (m && !esListo(food) && methodsFor(food.categoria, food).includes(m)) item.metodo = m;
  return item;
}

// Propone, por reglas deterministas, llenar las comidas vacías de cada día para acercarse a las metas.
// No modifica nada: devuelve { dias: [{ fecha, comidas, antes, total, cumple, agregados }], avisos }.
// `prefs` ({ seleccion, frecuencia, excluidos }, ver prefsVacias) es opcional: sin él, el comportamiento es el de siempre.
// Con selección, los candidatos salen solo de esos alimentos y nunca se inventan otros; `frecuencia[grupo]` es el máximo
// de veces por semana del grupo (y, en las proteínas principales, también lo que se busca alcanzar). Los excluidos jamás se usan.
export function completarSemana({ fechas, metas, plan, favoritos, usados, catalogo, prefs } = {}) {
  const mapa = mapaCatalogo(catalogo);
  const K = num(metas && metas.k);
  const P = num(metas && metas.p);
  const uso = new Map(); // food_id -> veces en la semana (plan existente + propuesta)
  const dias = [];
  const avisos = [];
  const lista = [...new Set(fechas || [])].sort();
  const cuenta = (id) => uso.get(id) || 0;
  const excluidos = new Set((prefs && Array.isArray(prefs.excluidos) && prefs.excluidos) || []);
  const frec = (prefs && prefs.frecuencia && typeof prefs.frecuencia === 'object') ? prefs.frecuencia : {};
  const tope = (g) => (Number.isInteger(frec[g]) && frec[g] >= 0 ? frec[g] : null);
  const gUso = new Map(); // grupo -> veces en la semana
  const cuentaG = (g) => gUso.get(g) || 0;
  const sumaUso = (id) => { uso.set(id, cuenta(id) + 1); const f = mapa.get(id); if (f) gUso.set(grupoDe(f), cuentaG(grupoDe(f)) + 1); };
  const seleccion = (prefs && prefs.seleccion && typeof prefs.seleccion === 'object') ? prefs.seleccion : {};
  const idsSel = new Set(IDS_GRUPO.flatMap((g) => (Array.isArray(seleccion[g]) ? seleccion[g] : [])));
  const pc = porComidaDe(prefs); // alimentos elegidos por comida (opcional)
  const idsPC = new Set([...Object.values(pc)].flatMap((x) => [...x]));
  const modoSeleccion = idsSel.size > 0 || idsPC.size > 0;
  const slotsDe = (comida) => (pc[comida] ? SLOTS_PC[comida] : idsSel.size > 0 ? SLOTS_SELECCION[comida] : SLOTS[comida]);
  const faltan = new Set();
  let procesado = false;
  // `plan` trae la semana completa: lo ya planeado (incluso en días que no se completan) cuenta para el tope.
  for (const dia of Object.values(plan || {})) {
    for (const items of Object.values(dia || {})) for (const it of items || []) sumaUso(it.food_id);
  }

  // Candidatos: la selección (si hay) o favoritos y usados recientes (favoritos primero, luego por frecuencia, luego por id).
  const usadosM = aMapaUsados(usados);
  const favs = new Set(favoritos || []);
  const idsBase = idsSel.size > 0 ? [...idsSel] : [...new Set([...favs, ...usadosM.keys()])]; // las comidas sin elección propia usan esto
  const idsBaseSet = new Set(idsBase);
  const idsTodos = [...new Set([...idsBase, ...idsPC])];
  const candidatos = idsTodos.filter((id) => !excluidos.has(id)).map((id) => mapa.get(id)).filter(valido)
    .sort((a, b) => (favs.has(b.id) ? 1 : 0) - (favs.has(a.id) ? 1 : 0) || num(usadosM.get(b.id)) - num(usadosM.get(a.id)) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  if (!candidatos.length) avisos.push(idsSel.size > 0 || idsPC.size > 0 ? 'Ninguno de los alimentos seleccionados está disponible (revisa la selección y los excluidos).' : 'No hay alimentos favoritos ni usados recientes para armar una propuesta.');
  let topeAlcanzado = false;
  let repiteForzado = false;

  const dentro = (t) => Math.abs(t.k - K) <= K * TOLERANCIA && Math.abs(t.p - P) <= P * TOLERANCIA;

  for (const [iDia, fecha] of lista.entries()) {
    const dia = (plan && plan[fecha]) || {};
    const antes = totalDia(dia, mapa);
    const vacio = { fecha, comidas: {}, antes, total: antes, cumple: K > 0 && P > 0 && dentro(antes), agregados: 0 };
    const falta = K - antes.k;
    if (!(K > 0) || !candidatos.length || falta < 150) { dias.push(vacio); continue; }

    // Comidas vacías con su parte del presupuesto (se descartan las que quedan con menos de 100 kcal).
    let vacias = ORDEN_RELLENO.filter((c) => !(dia[c] && dia[c].length));
    const reparto = (lst) => { const s = lst.reduce((a, c) => a + COMPARTE[c], 0); return Object.fromEntries(lst.map((c) => [c, (falta * COMPARTE[c]) / s])); };
    let presup = vacias.length ? reparto(vacias) : {};
    vacias = vacias.filter((c) => presup[c] >= 100);
    if (vacias.length) presup = reparto(vacias);
    if (!vacias.length) { dias.push(vacio); continue; }

    procesado = true;
    const agregados = {}; // comida -> items
    const gHoy = new Map(); // grupo -> veces en proteínas principales de este día
    const todos = [];
    for (const comida of vacias) {
      const enComida = new Set();
      const items = [];
      const propia = !!pc[comida];
      const candC = candidatos.filter((f) => (propia ? pc[comida].has(f.id) : idsBaseSet.has(f.id)));
      const sirve = (f) => (propia ? !(esAceite(f) && (comida === 'desayuno' || comida === 'once' || comida === 'snack')) : sirveEn(comida, f));
      for (const cats of slotsDe(comida)) {
        const principal = cats.some((c) => PRINCIPALES.has(c));
        const baseOp = candC.filter((f) => cats.includes(f.categoria) && sirve(f) && !enComida.has(f.id)
          && !(tope(grupoDe(f)) !== null && cuentaG(grupoDe(f)) >= tope(grupoDe(f))));
        let opciones = baseOp.filter((f) => !(PRINCIPALES.has(f.categoria) && cuenta(f.id) >= MAX_REPETICION_PRINCIPAL));
        // Con alimentos elegidos para la comida, mejor repetir una proteína (la menos usada) que dejar la comida sin ella.
        if (!opciones.length && propia && principal && baseOp.length) { opciones = baseOp; repiteForzado = true; }
        if (!opciones.length) {
          if (principal && candC.some((f) => cats.includes(f.categoria))) topeAlcanzado = true;
          else if (modoSeleccion && COMIDAS_AVISO.has(comida) && !candC.some((f) => cats.includes(f.categoria)) && !(propia && slotsDe(comida).indexOf(cats) > 1)) {
            const nombres = gruposDeCategorias(cats).map((g) => NOMBRE_GRUPO[g]);
            faltan.add(`Falta elegir alimentos de ${nombres.join(' o ')} para armar ${comida === 'desayuno' ? 'el desayuno' : comida === 'almuerzo' ? 'el almuerzo' : 'la cena'}.`);
          }
          continue;
        }
        // Menos usado en la semana primero; en las comidas fuertes, más proteína por kcal; luego el orden de candidatos.
        const dens = (f) => (principal ? f.per100.p / f.per100.k : 0);
        // Con prefs: en la proteína principal se va al ritmo de la frecuencia pedida y se evita repetir grupo en el día;
        // en el acompañamiento se prefiere la verdura.
        const ritmo = (f) => { const t = tope(grupoDe(f)); return principal && prefs && t !== null ? t * ((iDia + 1) / lista.length) - cuentaG(grupoDe(f)) : 0; };
        const hoyG = (f) => (principal && prefs ? gHoy.get(grupoDe(f)) || 0 : 0);
        const verd = (f) => (modoSeleccion && cats === ACOMP && f.categoria !== 'verdura' ? 1 : 0);
        const elegido = opciones.map((f, i) => ({ f, i })).sort((a, b) => verd(a.f) - verd(b.f) || hoyG(a.f) - hoyG(b.f) || ritmo(b.f) - ritmo(a.f)
          || cuenta(a.f.id) - cuenta(b.f.id) || dens(b.f) - dens(a.f) || a.i - b.i)[0].f;
        enComida.add(elegido.id);
        sumaUso(elegido.id);
        if (principal) gHoy.set(grupoDe(elegido), (gHoy.get(grupoDe(elegido)) || 0) + 1);
        items.push(nuevoItem(elegido));
      }
      if (!items.length) continue;
      // Escala la comida a su presupuesto antes del ajuste fino.
      const k0 = sumar(items, mapa).k;
      if (k0 > 0) {
        const esc = Math.min(2, Math.max(0.5, presup[comida] / k0));
        for (const it of items) { const l = limDe(mapa.get(it.food_id)); it.gramos = Math.min(l.max, Math.max(l.min, r5(it.gramos * esc))); }
      }
      agregados[comida] = items;
      todos.push(...items);
    }
    if (!todos.length) { dias.push(vacio); continue; }

    // Ajuste fino por pasos de 25 y 5 g dentro de los límites de cada categoría.
    const por1000 = todos.map((it) => { const m = macrosItem({ ...it, gramos: 1000 }, mapa.get(it.food_id)); return { k: m.k / 1000, p: m.p / 1000 }; });
    const lim = todos.map((it) => limDe(mapa.get(it.food_id)));
    const err = (k, p) => Math.abs(k - K) / K + (P > 0 ? (p < P ? (P - p) / P : 0.6 * ((p - P) / P)) : 0);
    let k = antes.k; let p = antes.p;
    todos.forEach((it, i) => { k += por1000[i].k * it.gramos; p += por1000[i].p * it.gramos; });
    for (const paso of PASO) {
      for (let n = 0; n < 400; n++) {
        let mejor = null; let eMejor = err(k, p) - 1e-9;
        for (let i = 0; i < todos.length; i++) {
          for (const dir of [1, -1]) {
            const g = todos[i].gramos + dir * paso;
            if (g < lim[i].min || g > lim[i].max || g % 5 !== 0) continue;
            const e = err(k + por1000[i].k * dir * paso, p + por1000[i].p * dir * paso);
            if (e < eMejor) { eMejor = e; mejor = { i, g, dk: por1000[i].k * dir * paso, dp: por1000[i].p * dir * paso }; }
          }
        }
        if (!mejor) break;
        todos[mejor.i].gramos = mejor.g; k += mejor.dk; p += mejor.dp;
      }
    }
    const total = totalDia({ ...dia, ...agregados }, mapa);
    dias.push({ fecha, comidas: agregados, antes, total, cumple: dentro(total), agregados: todos.length });
  }
  if (repiteForzado) avisos.push('Con los alimentos elegidos, algunas proteínas se repiten más de 2 veces en la semana. Agrega más proteínas distintas a Almuerzo y Cena para tener más variedad.');
  if (topeAlcanzado) {
    avisos.push(modoSeleccion
      ? 'Faltan alimentos principales distintos: ninguno se repite más de 2 veces en la semana. Agrega más alimentos a Carnes y aves, Pescados y mariscos o Legumbres.'
      : 'Faltan alimentos principales distintos: ninguno se repite más de 2 veces en la semana. Agrega más favoritos.');
  }
  if (modoSeleccion && procesado) {
    avisos.push(...faltan);
    for (const g of IDS_GRUPO) {
      const t = tope(g);
      if (t !== null && t > 0 && candidatos.some((f) => grupoDe(f) === g) && cuentaG(g) < t) {
        avisos.push(`${NOMBRE_GRUPO[g]}: pediste ${t} ${t === 1 ? 'vez' : 'veces'} por semana y quedó en ${cuentaG(g)}. Agrega más alimentos a ese grupo o baja la frecuencia.`);
      }
    }
    const fuera = dias.filter((d) => d.agregados > 0 && !d.cumple).length;
    if (fuera) avisos.push(`Con tu selección, ${fuera} ${fuera === 1 ? 'día no llega' : 'días no llegan'} a ±5 % de tus metas de calorías y proteína. Agrega más alimentos o revisa los excluidos.`);
  }
  return { dias, avisos };
}

// ---- Lista de compras ----

export const SECCIONES_COMPRA = [
  ['feria', 'Feria'], ['carniceria', 'Carnicería'], ['pescaderia', 'Pescadería'], ['lacteos', 'Lácteos'], ['panaderia', 'Panadería'],
  ['almacen', 'Almacén'], ['bebidas', 'Bebidas'], ['comida_preparada', 'Comida preparada'], ['suplementos', 'Suplementos'], ['otros', 'Otros'],
];
const NOMBRE_SECCION = Object.fromEntries(SECCIONES_COMPRA);
const MAX_ANIDACION = 3;

export const claveCompra = (desde, foodId) => `${desde}|${foodId}`;

// Gramos crudos por alimento de un conjunto de ítems; las recetas se expanden a sus ingredientes.
function acumular(item, mapa, acum, prof) {
  const food = mapa.get(item.food_id);
  const gramos = num(item.gramos);
  if (!(gramos > 0)) return;
  if (food && food.receta && Array.isArray(food.receta.ingredientes) && prof < MAX_ANIDACION) {
    const ings = food.receta.ingredientes;
    const base = num(food.receta.pesoFinal) > 0 ? food.receta.pesoFinal : ings.reduce((a, i) => a + num(i.gramos), 0);
    if (base > 0) {
      for (const ing of ings) acumular({ food_id: ing.food_id, nombre: ing.nombre, gramos: (num(ing.gramos) * gramos) / base, estado: 'crudo' }, mapa, acum, prof + 1);
      return;
    }
  }
  const m = food ? macrosItem(item, food) : null;
  const crudo = m && num(m.gramosCrudoEq) > 0 ? m.gramosCrudoEq : gramos;
  const prev = acum.get(item.food_id) || { food_id: item.food_id, nombre: (food && food.nombre) || item.nombre || item.food_id, seccion: (food && food.seccion_compra) || 'almacen', gramos: 0, liquido: esLiquido(food) };
  prev.gramos += crudo;
  acum.set(item.food_id, prev);
}

const aCLP = (n) => String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
export const fmtCLP = (n) => `$${aCLP(n)}`;
export function fmtCantidad(g, liquido = false) {
  if (g >= 1000) return `${String(Math.round((g / 1000) * 100) / 100).replace('.', ',')} ${liquido ? 'L' : 'kg'}`;
  return `${Math.round(g)} ${liquido ? 'ml' : 'g'}`;
}

// -> { secciones: [{ id, nombre, items: [{ food_id, nombre, gramos, clave, precio?, costo? }] }], total: CLP|null, sinPrecio, desde, hasta }
export function listaCompras({ plan, catalogo, desde, hasta, precios } = {}) {
  const mapa = mapaCatalogo(catalogo);
  const acum = new Map();
  for (const fecha of Object.keys(plan || {}).sort()) {
    if ((desde && fecha < desde) || (hasta && fecha > hasta)) continue;
    for (const id of IDS_COMIDA_PLAN) for (const it of (plan[fecha] && plan[fecha][id]) || []) if (it && typeof it.food_id === 'string') acumular(it, mapa, acum, 0);
  }
  const pr = precios || {};
  const porSeccion = new Map();
  let total = 0; let conPrecio = 0; let sinPrecio = 0;
  for (const a of acum.values()) {
    const gramos = Math.max(10, Math.round(a.gramos / 10) * 10);
    const item = { food_id: a.food_id, nombre: a.nombre, gramos, clave: claveCompra(desde || '', a.food_id), ...(a.liquido ? { liquido: true } : {}) };
    const precio = Object.hasOwn(pr, a.food_id) ? num(pr[a.food_id]) : 0;
    if (precio > 0) { item.precio = precio; item.costo = Math.round((gramos / 1000) * precio); total += item.costo; conPrecio++; } else sinPrecio++;
    const sec = NOMBRE_SECCION[a.seccion] ? a.seccion : 'otros';
    if (!porSeccion.has(sec)) porSeccion.set(sec, []);
    porSeccion.get(sec).push(item);
  }
  const secciones = SECCIONES_COMPRA.filter(([id]) => porSeccion.has(id)).map(([id, nombre]) => ({
    id, nombre, items: porSeccion.get(id).sort((a, b) => a.nombre.localeCompare(b.nombre, 'es') || (a.food_id < b.food_id ? -1 : 1)),
  }));
  return { secciones, total: conPrecio ? total : null, sinPrecio, desde, hasta };
}

// Texto para copiar o compartir.
export function listaComprasTexto(lista, { titulo = 'Lista de compras', rango = '' } = {}) {
  const l = [`${titulo}${rango ? ` (${rango})` : ''}`];
  if (!lista || !lista.secciones.length) { l.push('', 'No hay nada por comprar.'); return l.join('\n'); }
  for (const s of lista.secciones) {
    l.push('', s.nombre.toUpperCase());
    for (const it of s.items) l.push(`- ${it.nombre}: ${fmtCantidad(it.gramos, it.liquido)}${it.costo ? ` (${fmtCLP(it.costo)})` : ''}`);
  }
  if (lista.total != null) l.push('', `Total estimado: ${fmtCLP(lista.total)}${lista.sinPrecio ? ` (${lista.sinPrecio} sin precio)` : ''}`);
  return l.join('\n');
}
