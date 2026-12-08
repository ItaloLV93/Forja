import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { withIds } from '../../src/lib/local.js';
import { completarSemana, diasSemana, totalComida } from '../../src/lib/plan.js';
import { recetaDeComida, detalleComida, nombreCorto, textoTiempo, lista, hash } from '../../src/lib/recetas.js';
import { detalleHtml } from '../../src/ui/comida.js';

const seed = withIds(JSON.parse(fs.readFileSync(new URL('../../data/catalog/seed.json', import.meta.url), 'utf8')));
const it = (food_id, gramos, extra = {}) => ({ food_id, nombre: food_id, gramos, estado: 'crudo', ...extra });
const rec = (comida, items, semilla = '2026-12-07') => recetaDeComida({ comida, items, catalogo: seed, semilla });
const limpia = (r) => { assert.ok(r, 'hay receta'); assert.ok(r.nombre.length > 5 && /^[A-ZÁÉÍÓÚÑ]/.test(r.nombre), r.nombre);
  assert.ok(r.pasos.length >= 3 && r.pasos.length <= 5, `${r.nombre}: ${r.pasos.length} pasos`);
  assert.ok(r.tiempo >= 5 && r.tiempo % 5 === 0 && r.tiempo <= 120, `${r.nombre}: ${r.tiempo}`);
  for (const t of [r.nombre, ...r.pasos]) assert.ok(!/undefined|NaN|null|\[object/.test(t), t); };

test('nombreCorto y utilidades', () => {
  assert.equal(nombreCorto('Pollo pechuga sin piel'), 'pechuga de pollo');
  assert.equal(nombreCorto('Salmón atlántico (cultivo)'), 'salmón');
  assert.equal(nombreCorto('Carne molida de vacuno 10% grasa'), 'carne molida de vacuno');
  assert.equal(nombreCorto('Queso fresco'), 'queso fresco');
  assert.equal(lista(['a']), 'a'); assert.equal(lista(['a', 'b', 'c']), 'a, b y c');
  assert.equal(textoTiempo(25), '25 min'); assert.equal(textoTiempo(90), '1 h 30 min');
  assert.equal(hash('x'), hash('x'));
});

test('proteína + carbohidrato + verdura: nombre y pasos por técnica de cocción', () => {
  const r = rec('almuerzo', [it('pechuga-de-pollo-sin-piel', 150), it('arroz-blanco', 70), it('lechuga', 150), it('tomate', 100)]);
  limpia(r);
  assert.equal(r.plantilla, 'proteina-carb-verdura');
  assert.match(r.nombre, /^Pechuga de pollo (a la plancha|al horno|salteado) con arroz blanco y ensalada de lechuga y tomate$/);
  assert.ok(r.pasos.some((p) => /70 g de arroz blanco/.test(p)));
  assert.ok(r.pasos.some((p) => /150 g de lechuga/.test(p) && /ensalada/.test(p)));
  assert.ok(r.pasos[0].includes('150 g'));
  // determinista
  assert.deepEqual(rec('almuerzo', [it('pechuga-de-pollo-sin-piel', 150), it('arroz-blanco', 70), it('lechuga', 150), it('tomate', 100)]), r);
  // la técnica rota entre días con los mismos alimentos
  const tecnicas = new Set(diasSemana('2026-12-07').concat(diasSemana('2026-12-14')).map((d) => rec('cena', [it('pechuga-de-pollo-sin-piel', 150), it('papa', 200), it('brocoli', 150)], d).tecnica));
  assert.ok(tecnicas.size >= 2, [...tecnicas].join());
  // pescado: tiempos cortos; carne molida: salteada; verdura cocida va al vapor
  const p = rec('cena', [it('merluza', 200), it('brocoli', 200), it('arroz-blanco', 60)]);
  limpia(p); assert.ok(p.pasos.some((x) => /brócoli/.test(x) && /vapor|agua/.test(x)));
  const m = rec('almuerzo', [it('carne-molida-de-vacuno-10-grasa', 150), it('fideos-secos', 80), it('tomate', 100)]);
  limpia(m); assert.equal(m.tecnica, 'molida'); assert.match(m.nombre, /^Carne molida de vacuno salteada con fideos secos y ensalada de tomate$/);
  assert.ok(m.pasos.some((x) => /fideos secos/.test(x) && /(en seco)/.test(x)));
});

test('aceite medido solo aparece como aderezo de la ensalada', () => {
  const r = rec('almuerzo', [it('posta-rosada', 150), it('papa', 250), it('lechuga', 150), it('aceite-de-oliva', 10)]);
  limpia(r);
  assert.ok(r.pasos.some((p) => /10 g de aceite medido/.test(p)));
});

test('desayunos: bowl de yogur, tortilla, avena, tostadas y batido', () => {
  const bowl = rec('desayuno', [it('yogur-griego-natural', 150), it('avena', 40), it('platano', 100)]);
  limpia(bowl); assert.equal(bowl.plantilla, 'bowl-yogur'); assert.equal(bowl.nombre, 'Bowl de yogur griego natural con avena y plátano');
  const tor = rec('desayuno', [it('huevo-entero', 110), it('tomate', 80), it('marraqueta', 50)]);
  limpia(tor); assert.equal(tor.plantilla, 'tortilla'); assert.match(tor.nombre, /^(Tortilla|Huevos revueltos|Huevos duros) con ensalada de tomate y marraqueta$/);
  assert.ok(tor.pasos.some((p) => /2 huevos/.test(p)));
  const av = rec('desayuno', [it('avena', 50), it('leche-semidescremada', 250), it('platano', 100)]);
  limpia(av); assert.equal(av.plantilla, 'avena'); assert.equal(av.nombre, 'Avena cremosa con plátano');
  assert.ok(av.pasos[0].includes('250 ml de leche semidescremada'));
  const tos = rec('once', [it('marraqueta', 60), it('palta-hass', 40), it('queso-fresco', 50)]);
  limpia(tos); assert.equal(tos.plantilla, 'tostadas'); assert.equal(tos.nombre, 'Tostadas con palta y queso fresco');
  const bat = rec('desayuno', [it('proteina-whey-concentrada-generica', 30), it('leche-semidescremada', 300), it('platano', 100)]);
  limpia(bat); assert.equal(bat.plantilla, 'batido');
});

test('snack, plato preparado, legumbres y respaldo genérico', () => {
  const s = rec('snack', [it('yogur-natural', 120), it('nueces', 15)]);
  limpia(s); assert.equal(s.plantilla, 'snack'); assert.equal(s.nombre, 'Yogur con nueces');
  const f = rec('snack', [it('manzana', 150)]);
  limpia(f); assert.equal(f.nombre, 'Snack de manzana');
  const pr = rec('almuerzo', [it('pastel-de-choclo', 300), it('lechuga', 100)]);
  limpia(pr); assert.equal(pr.plantilla, 'plato-preparado'); assert.match(pr.nombre, /^Pastel de choclo con ensalada de lechuga$/);
  const lg = rec('almuerzo', [it('lentejas', 80), it('arroz-blanco', 50), it('zanahoria', 80)]);
  limpia(lg); assert.match(lg.nombre, /lentejas/i);
  const hu = rec('cena', [it('huevo-entero', 150), it('brocoli', 150)]);
  limpia(hu); assert.equal(hu.plantilla, 'tortilla');
  const g = rec('cena', [it('manzana', 150), it('nueces', 20)]);
  limpia(g);
  assert.equal(rec('cena', []), null);
  assert.equal(rec('cena', [it('no-existe', 100)]), null);
});

test('todas las comidas de un plan generado por comida tienen receta válida', () => {
  const PC = {
    desayuno: ['huevo-entero', 'yogur-griego-natural', 'avena', 'marraqueta', 'platano', 'palta-hass'],
    almuerzo: ['pechuga-de-pollo-sin-piel', 'posta-rosada', 'merluza', 'lentejas', 'arroz-blanco', 'papa', 'tomate', 'lechuga', 'brocoli', 'aceite-de-oliva'],
    once: ['marraqueta', 'queso-fresco', 'palta-hass', 'manzana'], cena: ['salmon', 'pechuga-de-pollo-sin-piel', 'huevo-entero', 'arroz-blanco', 'brocoli', 'zapallo-italiano'],
    snack: ['yogur-natural', 'manzana', 'nueces'],
  };
  const res = completarSemana({ fechas: diasSemana('2026-12-07'), metas: { k: 2300, p: 160 }, plan: {}, favoritos: [], usados: new Map(), catalogo: seed, prefs: { seleccion: {}, frecuencia: {}, excluidos: [], porComida: PC } });
  let n = 0;
  const nombres = new Set();
  for (const d of res.dias) for (const [comida, items] of Object.entries(d.comidas)) { const r = rec(comida, items, d.fecha); limpia(r); n++; nombres.add(r.nombre); assert.equal(r.ingredientes.length, items.length); }
  assert.equal(n, 35);
  assert.ok(nombres.size >= 8, `variedad de platos: ${nombres.size}`);
});

test('detalle: macros del total, peso crudo y equivalencia en cocido', () => {
  const items = [it('pechuga-de-pollo-sin-piel', 150, { metodo: 'plancha' }), it('arroz-blanco', 70, { metodo: 'hervido' }), it('brocoli', 150)];
  const d = detalleComida({ comida: 'almuerzo', items, catalogo: seed, semilla: 'x' });
  assert.deepEqual(d.total, totalComida(items, seed));
  assert.equal(d.items.length, 3);
  const arroz = d.items.find((i) => i.food_id === 'arroz-blanco');
  assert.match(arroz.equivalencia, /^70 g crudo ≈ 182 g cocido$/);
  assert.equal(arroz.estado, 'crudo');
  assert.ok(arroz.macros.k > 200);
  assert.ok(d.receta && d.receta.pasos.length >= 3);
  const h = detalleHtml({ comida: 'almuerzo', fecha: '2026-12-07', items, catalogo: seed });
  assert.ok(h.includes('Cómo prepararla') && h.includes('kcal') && h.includes('70 g') && h.includes('cd-pasos'));
  const mal = detalleHtml({ comida: 'cena', fecha: 'x', items: [{ ...it('huevo-entero', 100), nombre: '<img src=x onerror=1>' }], catalogo: seed });
  assert.ok(!/<img/.test(mal));
});
