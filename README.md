# Forja

PWA de nutrición para Chile, sin build: JavaScript vanilla con módulos ES, y Supabase como respaldo (más adelante). Fechas dd-mm-aaaa, "hoy" en America/Santiago, unidades métricas.

## Modo personal

Si `src/config.js` no tiene datos de Supabase, Forja funciona sola en el teléfono, sin cuenta ni servidor: diario, agua, alimentos y recetas propias, escáner de códigos, plan semanal y lista de compras, progreso (peso, medidas, fotos), entrenamiento y suplementos. No usa IA: el coach son reglas simples.

- **Los datos viven solo en el teléfono** (almacenamiento del navegador). Si borras los datos del sitio, cambias de teléfono o desinstalas la app, se pierden. Exporta el respaldo con frecuencia en **Perfil > Respaldo**.
- **Las fotos de progreso no van en el respaldo** (quedan en este dispositivo).
- Instalar en iPhone: abre la página en Safari, toca **Compartir** y luego **Añadir a pantalla de inicio** (en algunos iPhone dice **Agregar**). En Android (Chrome): menú de tres puntos y **Instalar app**.

## Productos del mercado

Al buscar un alimento (modo personal) aparecen, además del catálogo genérico, productos reales del mercado chileno: marca, contenido y macros por 100 g/ml y por porción. Salen de `data/productos_cl.json` (1.200 productos, unos 160 KB), que se carga una vez, queda en el caché del service worker y funciona sin conexión. Al agregar un producto se guarda solo como alimento propio (sin duplicar el mismo marca + nombre + contenido). Si no está, **Agregar desde la etiqueta** (por porción o por 100 g/ml) o **Escanear código**.

- **Fuentes y límites de los datos** (diciembre de 2026): fichas de producto de **Jumbo** (la mayoría, copiadas a mano), **All Nutrition** (suplementos) y **Open Food Facts** (unos 65 productos chilenos, con datos que aportan los usuarios y pueden tener errores). No es un catálogo completo ni se actualiza solo, y la ficha puede diferir de tu envase. La app lo avisa en cada producto: "Datos de la ficha de <tienda>; verifica tu envase." o, si viene de Open Food Facts, "Datos de Open Food Facts (aportados por usuarios); verifica tu envase." Open Food Facts casi no tiene datos de Chile, así que no se consulta por texto; solo por código de barras en el escáner.
- **Cómo se regenera:** `node scripts/build_productos.mjs ruta/productos.json` (lista de filas `n m q k p c g por liq f u estado nota`). Normaliza la tienda y asigna el estado por reglas a las filas que no lo traen. Formato compacto del JSON (columnas, prefijos de URL y unidades) documentado en `src/lib/productos.js`; el decodificador lee las columnas por nombre y acepta el formato anterior (v1, sin `estado`). Para agregar productos, sube la versión del service worker.
- Líquidos (`liquido`): se muestran y se ingresan en ml (1 ml = 1 g internamente) en búsqueda, diario, plan y lista de compras.

## Cortes de carnes, aves, pescados, mariscos y huevos

Al buscar "posta negra", "tapapecho", "pollo", "salmón crudo", "locos", "machas", "pulpo" o "huevo" aparece la sección **Carnes, aves y pescados** con cortes genéricos (sin marca ni precio); "jamón", "vienesa", "chorizo", "longaniza", "mortadela", "paté" o "tocino" muestran **Embutidos y fiambres** (🌭). Cada corte viene en dos entradas, **Crudo** y **Cocido**, con chip bien visible. Los datos salen de `data/cortes_cl.json` (184 cortes, unos 17 KB, también en el caché del service worker). La búsqueda entiende nombres chilenos: guachalomo, tapa pecho, trutro, chancho, locos, machas y almejas, choritos y mejillones, camarones y gambas, jibia y calamar, etc.

- Al agregar un corte se guarda como alimento propio (igual que los productos, sin duplicar). Los crudos se pueden pesar cocidos y la app los convierte a crudo con los rendimientos de `src/lib/yields.js` (documentados en `docs/estado-productos.md`).
- Cada detalle y la edición muestran "Valores de referencia USDA SR Legacy; el corte chileno puede variar." y el corte USDA equivalente.
- Cómo se regenera: `node scripts/build_cortes.mjs ruta/cortes.json`.

## Alimentos por comida, recetas y lista de compras

- **Alimentos de mi plan** (`#alimentos`): al terminar el perfil, y desde Plan, eliges con qué alimentos armar cada comida (desayuno, almuerzo, once, cena, snack). Chips con emoji por grupo (Proteínas, Carbs, Grasas, Lácteos, Frutas, Verduras, Platos y snacks), **Seleccionar todo** por grupo y buscador. Incluye el catálogo base, cortes (posta negra, pollo, salmón, mariscos…), productos populares del mercado (el resto sale al buscar) y tus alimentos propios. Se guarda en `planPrefs.porComida` (ids de alimento; cortes y productos elegidos pasan a ser alimentos propios). Respaldos anteriores sin ese dato se importan igual y el plan se genera como siempre. Lógica en `src/lib/seleccion.js`.
- **Plan**: "Completar semana" usa solo lo elegido para cada comida, con proteína primero, metas de calorías y proteína, gramos en múltiplos de 5 y variedad entre días (si hay pocas proteínas se repiten y la app avisa). Cada comida muestra una **receta** corta por reglas (`src/lib/recetas.js`: plantillas por técnica y combinación de grupos, 3 a 5 pasos, tiempo aproximado), calculada a partir de los ítems; **Receta y macros** abre el detalle con peso crudo/cocido.
- **Lista de compras**: se calcula sola desde el plan (`src/lib/compras.js`): huevos en docenas, fruta y verdura por unidad, kg/g y L/ml, por sección de supermercado, con casillas grandes persistentes, progreso y total estimado (también por sección). Los precios nunca se escriben ni aparecen al buscar o agregar alimentos.
- **Precios referenciales** (`src/lib/precios.js`, `data/precios_cl.json`, 90 líneas de Jumbo y Lider de 2026-12-08; los fiambres y embutidos son copias guardadas de octubre, anotado en `q`): lista de `{k,n,clp,u,q,f,url,fecha,g?}` con `clp` por kg, litro o unidad. El mapeo alimento -> clave es por palabras clave (`REGLAS_PRECIO`, documentado en el archivo). Sin precio, la línea queda sin estimado y el total es "parcial". Son referenciales y pueden variar; en despensa y suplementos el estimado es proporcional al consumo de la semana. Los precios que se escribían a mano en versiones anteriores quedan en el respaldo pero ya no se usan.
- **Suplementos y vitaminas**: la dosis con número y unidad (5 g, 1 cápsula) y "veces al día" dan la cantidad de la semana en la lista. Se pueden agregar multivitamínico, vitamina D, omega 3 y magnesio con 1 unidad diaria como valor neutral, editable. Confirma la dosis con tu médico o la etiqueta.

## Créditos y fuentes de datos

También están en la app, en **Perfil > Créditos y fuentes de datos**.

- **Jumbo** y **All Nutrition**: fichas de producto copiadas a mano.
- **Open Food Facts**: datos aportados por usuarios, con licencia ODbL (solo por código de barras).
- **USDA FoodData Central (SR Legacy)**: valores de referencia y rendimientos de cocción de los cortes genéricos.
- **tempo-food-db**, de **TempoLife** (CC-BY-4.0, derivada de USDA): base abierta de la que se tomaron los valores de los cortes. Atribución: "tempo-food-db, TempoLife, CC-BY-4.0". Se cambió el formato a un JSON compacto y se agregaron nombres y alias chilenos.

## Crudo y cocido

Las etiquetas de pasta, arroz, legumbres, avena y harinas son del producto **seco**, tal como viene en el paquete. Cada alimento tiene `estado`: `crudo` (seco o sin cocer), `cocido` (listo para comer) o vacío (no aplica). Las reglas con que se asigna están en `docs/estado-productos.md`.

- Se ve como chip en resultados, hoja de agregar, diario y plan: **En crudo (seco)**, **Crudo** o **Cocido**; en secos aparece además "Valores del producto seco, tal como viene en el paquete."
- En alimentos crudos con rendimiento conocido, la hoja de agregar pregunta **Pesado: crudo / cocido**. Si pesaste cocido, la app convierte a gramos crudos con el factor de rendimiento y lo muestra ("150 g cocido ≈ 65 g crudo"); los macros salen del peso crudo. Factores: `src/lib/yields.js` (carnes, huevos, legumbres 2,4) y, en productos secos, pasta 2,3, arroz 2,6, quinoa 2,7 y cuscús 3,3 (los mismos del catálogo base). Avena, harinas, almidón, lasaña y ravioli no tienen factor: se registran por su peso seco.
- El buscador acepta una palabra de estado: `pollo crudo`, `cocido`, `seco lentejas` filtran por estado sin perder la búsqueda por texto.
- Al crear un alimento, **Agregar desde la etiqueta** y **Editar** hay un selector de estado. Respaldos y alimentos guardados antes de este cambio no traen `estado`: se deduce al mostrarlos (sin cocer y con cocción posible = crudo) y las entradas antiguas del diario siguen igual, sin chip.
- Límite: en modo con cuenta (Supabase) el estado de los alimentos del catálogo base se deduce en la app; la tabla `foods` no tiene la columna.

## Ejecutar

Los módulos no cargan desde `file://`; sirve la carpeta:

    python3 -m http.server 8000

Abre `http://localhost:8000/index.html?fake=1` para usar la API falsa (sin Supabase). `?fake=1` solo funciona en `localhost` o `127.0.0.1`; en el sitio publicado se ignora.

## Pruebas

    node --test "tests/unit/*.test.mjs"   # unitarias (Node 22)
    python3 -m pytest tests/e2e -q        # E2E con Playwright (Chromium y WebKit)

Las E2E levantan su propio servidor y bloquean fuentes, esm.sh y Supabase. Si WebKit no está instalado, esos casos se omiten (`python3 -m playwright install webkit`).

## Antes de cada despliegue

    node scripts/bump_sw_version.mjs      # VERSION de sw.js = marca de tiempo (fuerza a los celulares a tomar el shell nuevo)
    node scripts/validate_catalog.mjs --merge > supabase/seed.sql   # solo si cambió el catálogo

Luego haz commit de `sw.js` junto con los cambios y súbelos.
