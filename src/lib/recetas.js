// Recetas cortas por reglas para cada comida del plan (módulo puro, sin DOM, sin IA).
//
// Una comida del plan es una lista de ítems { food_id, nombre, gramos, estado }. La receta se arma con plantillas:
//   1. por combinación de grupos (proteína + carbohidrato + verdura, bowl de yogur, tortilla, avena, tostadas, batido, snack de fruta…)
//   2. por técnica de cocción de la proteína (plancha, horno, salteado, guiso…), elegida de forma determinista
//      según los alimentos de la comida (la misma comida siempre da la misma receta, comidas distintas rotan de técnica).
// Resultado: { nombre, plantilla, tecnica, tiempo (min, aproximado), pasos [3 a 5], ingredientes [{ nombre, gramos, unidad, estado }], nota }.
// Los gramos son los del plan: peso crudo (o seco) del alimento, igual que en la lista de compras.
import { mapaCatalogo, macrosItem, totalComida } from './plan.js';
import { metodoConversion, crudoACocido, estadoDe, etiquetaPeso, textoEquivalenciaCrudo } from './estado.js';
import { rendDe } from './cooking.js';
import { norm } from './search.js';
import { esLiquido } from './unidad.js';

const PROT = new Set(['ave', 'vacuno', 'cerdo', 'pescado', 'marisco']);
const CARB = new Set(['cereal', 'tuberculo', 'pan', 'legumbre']);

// "Pollo pechuga sin piel" -> "pechuga de pollo"; "Salmón atlántico (cultivo)" -> "salmón"; "Carne molida de vacuno 10% grasa" -> "carne molida de vacuno".
export function nombreCorto(nombre) {
  let n = String(nombre || '').replace(/\([^)]*\)/g, ' ').replace(/\b\d+(?:[.,]\d+)?\s*%\s*(grasa)?/gi, ' ').replace(/\b(sin|con) piel\b/gi, ' ')
    .replace(/\b(atl[aá]ntico|coho|arco[ií]ris|entero|entera|hass|crudo|cocido|colorad[oa])\b/gi, ' ').replace(/\s+/g, ' ').trim().toLowerCase();
  const m = /^(pollo|pavo|cerdo|cordero) (.+)$/.exec(n);
  if (m) n = `${m[2]} de ${m[1]}`;
  return n || String(nombre || '').toLowerCase();
}

// Lista "a, b y c".
export const lista = (xs) => (xs.length <= 1 ? xs.join('') : `${xs.slice(0, -1).join(', ')} y ${xs[xs.length - 1]}`);
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const r5 = (x) => Math.max(5, Math.round(x / 5) * 5);

// Hash estable (FNV-1a) para elegir técnica sin azar.
export function hash(s) {
  let h = 2166136261;
  for (const c of String(s)) { h ^= c.codePointAt(0); h = Math.imul(h, 16777619) >>> 0; }
  return h >>> 0;
}
const elegir = (opciones, semilla) => opciones[hash(semilla) % opciones.length];

// ---- clasificación ----
const re = (r, n) => r.test(norm(n));
const esMolida = (n) => re(/\bmolid[ao]\b/, n);
const esHuevo = (f) => f.categoria === 'huevo';
const esYogur = (f) => f.categoria === 'lacteo' && re(/yogur|yogurt/, f.nombre);
const esLeche = (f) => f.categoria === 'lacteo' && re(/^leche|bebida/, f.nombre) && !re(/condensada|\bcrema\b/, f.nombre);
const esQueso = (f) => f.categoria === 'lacteo' && re(/queso|ricota|cottage|\bcrema\b/, f.nombre);
const esAvena = (f) => f.categoria === 'cereal' && re(/avena|cereal|granola|muesli/, f.nombre);
const esArroz = (f) => f.categoria === 'cereal' && re(/arroz|quinoa|cusc|bulgur|cebada|sarraceno|semola/, f.nombre);
const esPasta = (f) => f.categoria === 'cereal' && re(/fideo|pasta|tallar|espagueti|spag|lasa|ravioli/, f.nombre);
const esPan = (f) => f.categoria === 'pan';
const esProteinaPolvo = (f) => f.categoria === 'suplemento' && re(/prote|whey|barra/, f.nombre);
const esCruda = (f) => re(/lechuga|tomate|pepino|zanahoria|rabano|apio|repollo|cebolla|palta|choclo|betarraga|pimenton|pimiento|cilantro|perejil/, f.nombre);
const esAceite = (f) => f.categoria === 'grasa' && re(/aceite|mayonesa|margarina/, f.nombre);

function roles(items, mapa) {
  const r = { prot: [], huevos: [], legumbres: [], carbs: [], verduras: [], frutas: [], lacteos: [], grasas: [], otros: [], preparados: [] };
  for (const it of items || []) {
    const f = mapa.get(it && it.food_id);
    if (!f || !(it.gramos > 0)) continue;
    const x = { it, f, n: nombreCorto(f.nombre), g: Math.round(it.gramos) };
    if (PROT.has(f.categoria)) r.prot.push(x);
    else if (esHuevo(f)) r.huevos.push(x);
    else if (f.categoria === 'legumbre') r.legumbres.push(x);
    else if (CARB.has(f.categoria)) r.carbs.push(x);
    else if (f.categoria === 'verdura') r.verduras.push(x);
    else if (f.categoria === 'fruta') r.frutas.push(x);
    else if (f.categoria === 'lacteo') r.lacteos.push(x);
    else if (f.categoria === 'grasa') r.grasas.push(x);
    else if (f.categoria === 'preparacion') r.preparados.push(x);
    else r.otros.push(x);
  }
  return r;
}

const ing = (x) => ({ nombre: x.f.nombre, gramos: x.g, unidad: esLiquido(x.f) ? 'ml' : 'g', estado: x.it.estado === 'cocido' ? 'cocido' : 'crudo' });
const medida = (x) => `${x.g} ${esLiquido(x.f) ? 'ml' : 'g'}`;

// ---- técnicas de la proteína ----
// Cada técnica: nombre del plato ("a la plancha"), minutos y pasos. `x` = ítem de la proteína.
const TECNICAS = {
  plancha: { plato: 'a la plancha', min: 15, pasos: (x, c) => [
    `Seca ${x.n} (${x.g} g crudo) y sazona con sal, pimienta y limón.`,
    `Calienta una sartén antiadherente a fuego medio-alto y cocina ${c.lado} por lado, hasta que quede bien cocido por dentro.`] },
  horno: { plato: 'al horno', min: 35, pasos: (x, c) => [
    `Precalienta el horno a 200 °C. Pon ${x.n} (${x.g} g crudo) en una fuente con sal, pimienta y ajo en polvo.`,
    `Hornea ${c.horno} minutos, hasta que esté cocido y dorado.`] },
  salteado: { plato: 'salteado', min: 20, pasos: (x, c) => [
    `Corta ${x.n} (${x.g} g crudo) en tiras o cubos pequeños y sazona con sal, pimienta y ajo.`,
    `Saltea a fuego alto en una sartén ${c.salteado} minutos, moviendo seguido, hasta que esté cocido.`] },
  molida: { plato: 'salteada', min: 20, pasos: (x) => [
    `Calienta una sartén y dora ${x.n} (${x.g} g crudo) desmenuzándola, unos 8 minutos.`,
    'Sazona con sal, pimienta, comino y una pizca de orégano, y cocina 3 minutos más hasta que no quede rosada.'] },
  vapor: { plato: 'al vapor', min: 15, pasos: (x) => [
    `Sazona ${x.n} (${x.g} g crudo) con sal, limón y eneldo.`,
    'Cocina al vapor, o tapado en una sartén con un chorrito de agua, 8 a 10 minutos.'] },
};
const OPCIONES = {
  ave: ['plancha', 'horno', 'salteado'], cerdo: ['plancha', 'horno', 'salteado'], vacuno: ['plancha', 'salteado', 'horno'],
  pescado: ['plancha', 'horno', 'vapor'], marisco: ['salteado', 'plancha'],
};
const DETALLE = {
  ave: { lado: '6 a 7 minutos', horno: '25 a 30', salteado: '8 a 10' },
  cerdo: { lado: '5 a 6 minutos', horno: '25 a 30', salteado: '6 a 8' },
  vacuno: { lado: '3 a 4 minutos', horno: '25 a 35', salteado: '4 a 6' },
  pescado: { lado: '3 a 4 minutos', horno: '12 a 15', salteado: '5 a 6' },
  marisco: { lado: '2 a 3 minutos', horno: '10 a 12', salteado: '3 a 4' },
};
function tecnicaProteina(x, semilla) {
  if (esMolida(x.f.nombre)) return 'molida';
  const ops = OPCIONES[x.f.categoria] || ['plancha'];
  return elegir(ops, `${semilla}|${x.f.id}`);
}

// ---- acompañamientos ----
function pasoCarb(x) {
  const g = x.g;
  if (esArroz(x.f)) return `Lava ${g} g de ${x.n} (en seco) y cocínalo tapado en el doble de agua con sal, 15 a 18 minutos; deja reposar 5.`;
  if (esPasta(x.f)) return `Cuece ${g} g de ${x.n} (en seco) en agua hirviendo con sal, 9 a 11 minutos, y cuela.`;
  if (x.f.categoria === 'tuberculo') return `Lava ${g} g de ${x.n} y cuécelos con cáscara en agua con sal, 20 a 25 minutos (o al horno, 35).`;
  if (x.f.categoria === 'legumbre') return re(/lenteja/, x.f.nombre) ? `Cuece ${g} g de ${x.n} secas, sin remojo, en agua con laurel y sal durante 30 minutos.` : `Cuece ${g} g de ${x.n} secos (remojados desde la noche anterior) en agua con laurel y sal durante 60 minutos.`;
  if (esPan(x.f)) return `Calienta o tuesta ${g} g de ${x.n} y llévalo a la mesa.`;
  return `Prepara ${g} g de ${x.n} según el envase.`;
}
const minCarb = (x) => (x.f.categoria === 'legumbre' ? 35 : x.f.categoria === 'tuberculo' ? 25 : esPan(x.f) ? 5 : 18);

function pasoVerdura(vs, grasas) {
  const crudas = vs.filter((x) => esCruda(x.f));
  const cocidas = vs.filter((x) => !esCruda(x.f));
  const aceite = grasas.find((x) => esAceite(x.f));
  const out = [];
  if (crudas.length) out.push(`Lava y pica ${lista(crudas.map((x) => `${x.g} g de ${x.n}`))} para la ensalada; aliña con limón y sal${aceite ? ` y ${aceite.g} g de aceite medido` : ''}.`);
  if (cocidas.length) out.push(`Cocina ${lista(cocidas.map((x) => `${x.g} g de ${x.n}`))} al vapor o en agua con sal, 5 a 6 minutos, para que queden firmes.`);
  return out;
}
const nombreVerduras = (vs) => {
  if (!vs.length) return '';
  const crudas = vs.filter((x) => esCruda(x.f));
  if (crudas.length === vs.length) return `ensalada de ${lista(vs.map((x) => x.n))}`;
  return lista(vs.map((x) => x.n));
};

function armar(base) {
  const pasos = base.pasos.slice(0, 5);
  while (pasos.length < 3) pasos.push(pasos.length === 2 ? 'Sirve de inmediato.' : 'Revisa que todo esté bien cocido antes de servir.');
  return { ...base, pasos, tiempo: Math.max(5, Math.round(base.tiempo / 5) * 5) };
}
const NOTA_PESO = 'Los gramos son los del plan, en peso crudo (o seco) del alimento.';

// ---- plantillas por comida ----
function principal(rl, semilla) {
  // Proteína (carne, ave, pescado, marisco) o, si no hay, huevo, legumbre o plato preparado.
  const p = rl.prot[0];
  const carb = rl.carbs.filter((x) => x.f.categoria !== 'legumbre');
  const legumbre = rl.legumbres[0];
  const verd = rl.verduras;
  const fruta = rl.frutas;
  const acomp = verd.length ? verd : fruta;

  if (rl.preparados.length && !p) {
    const x = rl.preparados[0];
    const ac = nombreVerduras(verd);
    const pasos = [`Calienta ${x.g} g de ${x.n} en el horno a 180 °C o en el microondas hasta que esté bien caliente.`, ...pasoVerdura(verd, rl.grasas), 'Sirve caliente. Las porciones de este plato ya vienen calculadas en el plan.'];
    return armar({ nombre: cap(`${x.n}${ac ? ` con ${ac}` : ''}`), plantilla: 'plato-preparado', tecnica: 'recalentar', tiempo: 15, pasos, nota: NOTA_PESO });
  }
  if (p) {
    const tecn = tecnicaProteina(p, semilla);
    const t = TECNICAS[tecn];
    const det = DETALLE[p.f.categoria] || DETALLE.ave;
    const pasos = [...t.pasos(p, det)];
    const comps = [...carb, ...(legumbre ? [legumbre] : [])];
    for (const c of comps.slice(0, 1)) pasos.push(pasoCarb(c));
    pasos.push(...pasoVerdura(verd, rl.grasas).slice(0, 1));
    const verdCocidas = verd.some((x) => !esCruda(x.f));
    if (verd.length > 1 || verdCocidas) pasos.splice(pasos.length, 0, ...pasoVerdura(verd, rl.grasas).slice(1));
    if (!verd.length && fruta.length) pasos.push(`Acompaña con ${lista(fruta.map((x) => `${x.g} g de ${x.n}`))}.`);
    pasos.push('Sirve todo junto, con los gramos del plan en el plato.');
    const partes = [];
    if (comps.length) partes.push(lista(comps.map((x) => (esArroz(x.f) || esPasta(x.f) ? x.n : x.n))));
    const av = nombreVerduras(acomp);
    if (av) partes.push(av);
    const nombre = cap(`${p.n} ${t.plato}${partes.length ? ` con ${lista(partes)}` : ''}`);
    const tiempo = 5 + Math.max(t.min, ...comps.map(minCarb), verd.length ? 10 : 0);
    return armar({ nombre, plantilla: 'proteina-carb-verdura', tecnica: tecn, tiempo, pasos, nota: NOTA_PESO });
  }
  if (rl.huevos.length) return tortilla(rl, semilla, true);
  if (legumbre) {
    const ac = nombreVerduras(acomp);
    const base = carb[0];
    const pasos = [
      `Remoja las ${legumbre.n} si son garbanzos o porotos; las lentejas no lo necesitan. Pesa ${legumbre.g} g en seco.`,
      `Cocínalas en agua con laurel, cebolla, sal y comino hasta que estén blandas (30 a 60 minutos).`,
      ...(base ? [pasoCarb(base)] : []), ...pasoVerdura(verd, rl.grasas).slice(0, 1), 'Sirve caliente, con las legumbres en su caldo.',
    ];
    return armar({ nombre: cap(`${legumbre.n} guisadas${base ? ` con ${base.n}` : ''}${ac ? ` y ${ac}` : ''}`), plantilla: 'legumbres-guiso', tecnica: 'guiso', tiempo: 50, pasos, nota: NOTA_PESO });
  }
  return null;
}

function tortilla(rl, semilla, fuerte = false) {
  const h = rl.huevos[0];
  const verd = rl.verduras;
  const pan = rl.carbs.find((x) => esPan(x.f));
  const otros = rl.carbs.filter((x) => !esPan(x.f));
  const tec = elegir(['tortilla', 'revueltos', 'duros'], `${semilla}|${h.f.id}`);
  const n = Math.max(1, Math.round(h.g / 55));
  const plato = tec === 'tortilla' ? 'Tortilla' : tec === 'revueltos' ? 'Huevos revueltos' : 'Huevos duros';
  const pasos = [];
  if (tec === 'tortilla') pasos.push(`Bate ${n === 1 ? '1 huevo' : `${n} huevos`} (${h.g} g sin cáscara) con sal y pimienta.`, verd.length ? `Saltea ${lista(verd.map((x) => `${x.g} g de ${x.n}`))} picado 3 minutos en una sartén antiadherente.` : 'Calienta una sartén antiadherente a fuego medio.', 'Vierte el huevo, tapa y cocina 3 a 4 minutos por lado, hasta que cuaje.');
  else if (tec === 'revueltos') pasos.push(`Bate ${n === 1 ? '1 huevo' : `${n} huevos`} (${h.g} g sin cáscara) con sal.`, 'Cocínalos a fuego bajo moviendo con una espátula, 3 a 4 minutos, hasta que cuajen pero sigan cremosos.', ...(verd.length ? pasoVerdura(verd, rl.grasas).slice(0, 1) : []));
  else pasos.push(`Cuece ${n === 1 ? '1 huevo' : `${n} huevos`} en agua hirviendo 10 minutos y enfríalos en agua fría.`, 'Pélalos y córtalos; sazona con sal y pimienta.', ...(verd.length ? pasoVerdura(verd, rl.grasas).slice(0, 1) : []));
  for (const c of [...otros, ...(pan ? [pan] : [])].slice(0, 1)) pasos.push(pasoCarb(c));
  pasos.push('Sirve de inmediato.');
  const extras = [...otros, ...(pan ? [pan] : [])].map((x) => x.n);
  const av = nombreVerduras(verd);
  const con = [...(av && !fuerte ? [av] : av ? [av] : []), ...extras];
  return armar({ nombre: cap(`${plato}${con.length ? ` con ${lista(con)}` : ''}`), plantilla: 'tortilla', tecnica: tec, tiempo: tec === 'duros' ? 15 : 10, pasos, nota: NOTA_PESO });
}

function desayuno(rl, semilla, comida) {
  const yogur = rl.lacteos.find((x) => esYogur(x.f));
  const leche = rl.lacteos.find((x) => esLeche(x.f));
  const queso = rl.lacteos.find((x) => esQueso(x.f));
  const avena = rl.carbs.find((x) => esAvena(x.f));
  const pan = rl.carbs.find((x) => esPan(x.f));
  const polvo = rl.otros.find((x) => esProteinaPolvo(x.f));
  const fruta = rl.frutas;
  const grasa = rl.grasas.filter((x) => !esAceite(x.f));
  const palta = grasa.find((x) => re(/palta/, x.f.nombre));
  const frutos = grasa.filter((x) => !re(/palta/, x.f.nombre));
  const huevos = rl.huevos.length > 0;
  const prot = rl.prot[0];

  if (polvo && (leche || fruta.length || yogur)) {
    const liq = leche ? `${medida(leche)} de ${leche.n}` : 'agua fría';
    return armar({ nombre: cap(`Batido de ${polvo.n}${fruta.length ? ` con ${lista(fruta.map((x) => x.n))}` : ''}`), plantilla: 'batido', tecnica: 'licuado', tiempo: 5,
      pasos: [`Pesa ${polvo.g} g de ${polvo.n}.`, `Licúalos 30 segundos con ${lista([liq, ...fruta.map((x) => `${x.g} g de ${x.n}`), ...(yogur ? [`${yogur.g} g de ${yogur.n}`] : [])])}.`, ...(rl.carbs.length ? [`Acompaña con ${lista(rl.carbs.map((x) => `${x.g} g de ${x.n}`))}.`] : []), 'Toma de inmediato.'], nota: NOTA_PESO });
  }
  if (huevos && !yogur) {
    const t = tortilla({ ...rl, carbs: rl.carbs }, semilla);
    const extras = [...fruta, ...(palta ? [palta] : []), ...(yogur ? [yogur] : [])];
    if (extras.length) { t.pasos = [...t.pasos.slice(0, -1), `Acompaña con ${lista(extras.map((x) => `${x.g} g de ${x.n}`))}.`, 'Sirve de inmediato.'].slice(0, 5); }
    return t;
  }
  if (yogur) {
    const toppings = [...avena ? [avena] : [], ...fruta, ...frutos, ...(pan ? [pan] : [])];
    const nombres = [...toppings.map((x) => x.n), ...(huevos ? ['huevo duro'] : [])];
    const nombre = cap(`Bowl de ${yogur.n}${nombres.length ? ` con ${lista(nombres)}` : ''}`);
    const pasos = [`Sirve ${yogur.g} g de ${yogur.n} en un bowl.`];
    if (avena) pasos.push(`Agrega ${avena.g} g de ${avena.n} (en seco; puedes tostarla 2 minutos en una sartén para más sabor).`);
    if (fruta.length) pasos.push(`Pica ${lista(fruta.map((x) => `${x.g} g de ${x.n}`))} y ponlo encima.`);
    if (frutos.length) pasos.push(`Termina con ${lista(frutos.map((x) => `${x.g} g de ${x.n}`))}.`);
    if (pan) pasos.push(`Acompaña con ${pan.g} g de ${pan.n}.`);
    if (huevos) pasos.push(`Cuece ${rl.huevos[0].g} g de huevo (10 minutos duros) para acompañar.`);
    if (pasos.length < 3) pasos.push('Mezcla y come de inmediato.');
    return armar({ nombre, plantilla: 'bowl-yogur', tecnica: huevos ? 'huevo duro' : 'sin cocción', tiempo: huevos ? 15 : 5, pasos, nota: NOTA_PESO });
  }
  if (avena) {
    const liq = leche ? `${medida(leche)} de ${leche.n}` : 'agua';
    const nombre = cap(`Avena cremosa${fruta.length ? ` con ${lista(fruta.map((x) => x.n))}` : ''}${frutos.length ? ` y ${lista(frutos.map((x) => x.n))}` : ''}`);
    return armar({ nombre, plantilla: 'avena', tecnica: 'hervido', tiempo: 10, nota: NOTA_PESO, pasos: [
      `Pon ${avena.g} g de ${avena.n} (en seco) con ${liq} en una olla.`, 'Cocina a fuego medio 5 minutos, revolviendo, hasta que espese.',
      ...(fruta.length ? [`Sirve con ${lista(fruta.map((x) => `${x.g} g de ${x.n}`))} picado${fruta.length > 1 ? 's' : ''}.`] : []),
      ...(frutos.length ? [`Agrega ${lista(frutos.map((x) => `${x.g} g de ${x.n}`))} por encima.`] : []), ...(queso ? [`Acompaña con ${queso.g} g de ${queso.n}.`] : []),
    ] });
  }
  if (pan) {
    const unta = [...(palta ? [palta] : []), ...(queso ? [queso] : []), ...(prot ? [prot] : [])];
    const nombre = cap(`Tostadas${unta.length + fruta.length ? ` con ${lista([...unta, ...fruta].map((x) => x.n))}` : ''}`);
    const pasos = [`Tuesta ${pan.g} g de ${pan.n} hasta que esté crujiente.`];
    if (palta) pasos.push(`Aplasta ${palta.g} g de palta con limón y sal y úntala encima.`);
    if (queso) pasos.push(`Agrega ${queso.g} g de ${queso.n}, en láminas o untado.`);
    if (prot) pasos.push(`Calienta ${prot.g} g de ${prot.n} y ponlo sobre la tostada.`);
    if (fruta.length) pasos.push(`Acompaña con ${lista(fruta.map((x) => `${x.g} g de ${x.n}`))}.`);
    if (leche) pasos.push(`Sirve con ${medida(leche)} de ${leche.n}.`);
    if (pasos.length < 3) pasos.push('Sirve de inmediato.');
    return armar({ nombre, plantilla: 'tostadas', tecnica: 'tostado', tiempo: 10, pasos, nota: NOTA_PESO });
  }
  return null;
}

function snack(rl) {
  const todo = [...rl.frutas, ...rl.lacteos, ...rl.grasas.filter((x) => !esAceite(x.f)), ...rl.otros, ...rl.carbs, ...rl.huevos];
  if (!todo.length) return null;
  const yogur = rl.lacteos.find((x) => esYogur(x.f));
  const nombre = yogur ? cap(`Yogur con ${lista(todo.filter((x) => x !== yogur).map((x) => x.n)) || 'fruta'}`) : cap(`Snack de ${lista(todo.map((x) => x.n))}`);
  const pasos = [`Pesa ${lista(todo.map((x) => `${x.g} ${esLiquido(x.f) ? 'ml' : 'g'} de ${x.n}`))}.`, rl.frutas.length ? 'Lava y corta la fruta.' : 'Sírvelo en un bowl o un plato pequeño.', 'Combina o come por separado, sin apuro.'];
  return armar({ nombre, plantilla: 'snack', tecnica: 'sin cocción', tiempo: 5, pasos, nota: NOTA_PESO });
}

function generica(rl) {
  const todo = [...rl.prot, ...rl.huevos, ...rl.legumbres, ...rl.carbs, ...rl.verduras, ...rl.frutas, ...rl.lacteos, ...rl.grasas, ...rl.otros, ...rl.preparados];
  if (!todo.length) return null;
  return armar({ nombre: cap(`Plato de ${lista(todo.slice(0, 4).map((x) => x.n))}`), plantilla: 'generica', tecnica: 'simple', tiempo: 15, nota: NOTA_PESO,
    pasos: [`Pesa ${lista(todo.map((x) => `${x.g} ${esLiquido(x.f) ? 'ml' : 'g'} de ${x.n}`))}.`, 'Cocina lo que lo necesite (plancha, hervido o vapor) hasta que esté bien cocido.', 'Sirve todo junto.'] });
}

// Receta de una comida. `semilla` (p. ej. la fecha) hace rotar la técnica entre días con los mismos alimentos.
// Devuelve null si la comida no tiene ítems calculables.
export function recetaDeComida({ comida, items, catalogo, semilla = '' } = {}) {
  const mapa = mapaCatalogo(catalogo);
  const rl = roles(items, mapa);
  const todos = [...rl.prot, ...rl.huevos, ...rl.legumbres, ...rl.carbs, ...rl.verduras, ...rl.frutas, ...rl.lacteos, ...rl.grasas, ...rl.otros, ...rl.preparados];
  if (!todos.length) return null;
  const sem = `${comida}|${semilla}`;
  let r = null;
  if (comida === 'almuerzo' || comida === 'cena') r = principal(rl, sem);
  else if (comida === 'desayuno' || comida === 'once') r = desayuno(rl, sem, comida) || principal(rl, sem);
  else r = snack(rl);
  if (!r && (comida === 'desayuno' || comida === 'once')) r = snack(rl);
  if (!r) r = generica(rl);
  if (!r) return null;
  return { ...r, ingredientes: todos.map(ing) };
}

export const textoTiempo = (min) => (min >= 60 ? `${Math.floor(min / 60)} h${min % 60 ? ` ${min % 60} min` : ''}` : `${min} min`);

// Detalle de una comida para la pantalla: receta, macros totales y, por ítem, gramos, estado (crudo/cocido) y macros.
// Cada ítem trae `equivalencia` ("150 g crudo ≈ 115 g cocido") cuando el alimento tiene rendimiento de cocción conocido.
export function detalleComida({ comida, items, catalogo, semilla = '' } = {}) {
  const mapa = mapaCatalogo(catalogo);
  const filas = [];
  for (const it of items || []) {
    const f = mapa.get(it && it.food_id);
    if (!f) continue;
    const m = macrosItem(it, f);
    const pesado = it.estado === 'cocido' ? 'cocido' : 'crudo';
    const metodo = m ? m.metodo : 'crudo';
    const conv = metodoConversion(f, metodo !== 'crudo' ? metodo : undefined);
    const rend = conv ? rendDe(f, conv) : null;
    const unidad = esLiquido(f) ? 'ml' : 'g';
    filas.push({
      food_id: it.food_id, nombre: f.nombre, gramos: it.gramos, unidad, estado: pesado, etiqueta: estadoDe(f) ? etiquetaPeso(f, pesado) : '', metodo,
      equivalencia: rend && pesado === 'crudo' ? textoEquivalenciaCrudo(it.gramos, crudoACocido(it.gramos, rend), unidad) : '',
      macros: m ? { k: m.k, p: m.p, c: m.c, g: m.g } : null,
    });
  }
  return { comida, items: filas, total: totalComida(items, mapa), receta: recetaDeComida({ comida, items, catalogo: mapa, semilla }) };
}
