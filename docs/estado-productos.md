# Estado crudo / cocido de los productos

`estado` dice a qué se refieren los valores por 100 g (o 100 ml) de un alimento:

- `crudo`: producto crudo o seco, como viene en el paquete (pasta, arroz, legumbres, avena, harinas, carnes, pescados y huevos sin cocer).
- `cocido`: producto ya cocido o preparado, listo para comer (conservas, fiambres, precocinados).
- `""`: no aplica o no se sabe (pan, lácteos, snacks, bebidas, ahumados y curados, verduras congeladas).

## Reglas de asignación (`scripts/build_productos.mjs`)

Se aplican sobre el nombre sin tildes ni mayúsculas, en este orden, solo a las filas que no traen estado de origen (las 59 filas nuevas que ya lo traen conservan el suyo):

1. `cocido`: contiene cocido/cocida, listo, drenado, asado, jamón, fiambre, mortadela, salchicha, vienesa, paté, atún, sardinas, jurel, machas, choritos, empanada, lasagna bolognesa, nuggets, prefritas, duquesas, o empieza con "pizza".
2. `""`: contiene ahumado o salame (se comen tal cual).
3. `crudo` (secos): empieza con pasta (salvo "pasta de …"), fideos, spaghetti, espirales, tallarín, rigati, mariposas, lasaña, ravioli, cous cous, arroz, lentejas, poroto, garbanzos, arvejas verdes/secas, harina, quinoa, sémola, avena, almidón, proteína vegetal de soya.
4. `crudo` (frescos o congelados sin cocer): empieza con pechuga, filetillos, cubitos, carne molida, bistec, pulpa, lomo centro, tártaro, chuleta, hamburguesa, huevos, salmón filete/congelado, merluza, reineta, trucha, longaniza.
5. Todo lo demás: `""`.

Revisión manual de casos dudosos (hay pruebas en `tests/unit/estado.test.mjs`):

- "Garbanzos Cocidos", "Porotos … listos / drenado" y conservas: `cocido`, aunque empiecen con una palabra de seco.
- "Salsa de Tomate Pizza" no es pizza; "Pasta de Maní", "Bebida Vegetal Avena", "Yogurt con Avena", "Cereal … Avena" y "Pan de Hamburguesa" quedan en `""`.
- Cereales de desayuno, granolas y barras: `""` (se comen tal cual). Arvejas, choclo, brócoli y otras verduras congeladas: `""`.
- Hamburguesas, nuggets, pizza, empanadas y papas prefritas: las hamburguesas y carnes molidas son `crudo`; lo precocinado (nuggets, pizza, empanadas, papas prefritas, lasaña Sadia) es `cocido`.

## Qué cambia en la app

- Crudo con rendimiento conocido (pasta 2,3, arroz 2,6, legumbres 2,4, quinoa 2,7, cuscús 3,3; carnes, pescados y huevos por método en `yields.js`): el alimento queda con `listo: false` y se ofrece cocinar y pesar cocido.
- Crudo sin factor (avena, harinas, almidón, lasaña, ravioli, proteína de soya): `listo: true`; solo se muestra el chip "En crudo (seco)" y el aviso del paquete.
- `cocido` y `""`: `listo: true` (se registran tal cual).
- Alimentos sin campo `estado` (respaldos anteriores, catálogo base): `estadoDe()` lo deduce; harinas/maicena/sémola son crudo seco; los no listos de categorías con cocción (ave, vacuno, cerdo, pescado, huevo, cereal, legumbre, tubérculo, verdura) son crudo.

## Cortes genéricos (carnes, aves, pescados, mariscos y huevos)

`data/cortes_cl.json` (184 filas, unos 17 KB) trae cortes sin marca ni precio, por 100 g, con la misma idea de `estado`: cada corte tiene una entrada **crudo** y otra **cocido** (cocido = asado, hervido o a la plancha, sin aceite agregado). Los valores son de referencia USDA SR Legacy (mediana de las muestras del corte equivalente), tomados de la base abierta `tempo-food-db` (CC-BY-4.0, TempoLife, derivada de USDA). El corte chileno puede variar: en cada detalle se muestra "Valores de referencia USDA SR Legacy; el corte chileno puede variar." y el corte USDA equivalente con su número de muestras (por ejemplo, posta negra = *bottom round*). Se regenera con `node scripts/build_cortes.mjs ruta/cortes.json [extra.json ...]` (la entrada puede ser el propio `data/cortes_cl.json`; los archivos extra, como `scripts/embutidos_usda.json`, agregan o reemplazan filas por nombre y estado).

- Grupos y orden en la búsqueda (sección "Carnes, aves y pescados"): vacuno, cerdo, cordero, aves, pescados, mariscos, huevos. Después va la sección "Embutidos y fiambres" (🌭, grupo `embutidos`): jamón cocido, jamón de pavo, pechuga de pavo fileteada, pollo fileteado, vienesa, mortadela, salame, paté y tocino ahumado como `cocido` (listos para comer; el salame es curado), y chorizo y longaniza como `crudo`. Cada fila trae la fila USDA equivalente en la nota (longaniza = *pork sausage, link/patty, unprepared*, aproximada); porción de 40 g, categoría `cerdo` (sin rendimiento propio) y sección de compra Carnicería. Sin fila USDA con los cuatro valores no se agrega: no hay filas para pepperoni ni jamón serrano/crudo en esta tabla.
- Al agregar un corte se guarda como alimento propio (`c-…`, `origen: 'corte'`, con `nota`, `grupo` y los alias en `sinonimos`); si el mismo corte y estado ya existe, se reutiliza. Un corte crudo queda con `listo: false` (se cocina y se puede pesar cocido); uno cocido, `listo: true`.
- El cordero usa la categoría `vacuno` (mismos factores que las carnes rojas). Los mariscos tienen categoría propia, `marisco`.

### Rendimiento de cocción (peso cocido / peso crudo)

Fuente única: `src/lib/yields.js` (referencias USDA Cooking Yields y valores típicos de cocina). Con el factor, "150 g cocido" se convierte a gramos crudos (150 / rendimiento) y los macros salen del peso crudo.

| Categoría | Hervido / guisado | Vapor | Plancha | Horno / parrilla | Frito (grasa absorbida por 100 g cocido) |
|---|---|---|---|---|---|
| Vacuno (y cordero) | 0,65 / 0,65 | | 0,72 | 0,70 | 0,70 (3 g) |
| Cerdo | – / 0,68 | | 0,72 | 0,70 | 0,70 (3 g) |
| Ave (pollo, pavo, pato) | 0,78 / 0,80 | | 0,75 | 0,72 | 0,70 (4 g); apanado 0,80 (10 g) |
| Pescado | 0,85 / – | 0,85 | 0,80 | 0,80 | 0,78 (5 g); apanado 0,85 (10 g) |
| Marisco (solo carne, sin concha) | 0,75 / 0,80 | 0,75 | 0,70 | 0,70 | 0,72 (4 g) |
| Huevo | 1,00 | | 0,92 | | 0,90 (6 g) |

Límites: el factor es por categoría, no por corte. Cefalópodos y bivalvos grandes (pulpo, ostras, ostiones, choritos) pierden bastante más que 25 a 30 %, y los cortes con mucha grasa (costillar, panceta) también; si pesas siempre cocido y necesitas más precisión, usa la entrada **cocido** del corte, que no se convierte.
