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
