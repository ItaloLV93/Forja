# Forja

PWA de nutrición para Chile, sin build: JavaScript vanilla con módulos ES, y Supabase como respaldo (más adelante). Fechas dd-mm-aaaa, "hoy" en America/Santiago, unidades métricas.

## Modo personal

Si `src/config.js` no tiene datos de Supabase, Forja funciona sola en el teléfono, sin cuenta ni servidor: diario, agua, alimentos y recetas propias, escáner de códigos, plan semanal y lista de compras, progreso (peso, medidas, fotos), entrenamiento y suplementos. No usa IA: el coach son reglas simples.

- **Los datos viven solo en el teléfono** (almacenamiento del navegador). Si borras los datos del sitio, cambias de teléfono o desinstalas la app, se pierden. Exporta el respaldo con frecuencia en **Perfil > Respaldo**.
- **Las fotos de progreso no van en el respaldo** (quedan en este dispositivo).
- Instalar en iPhone: abre la página en Safari, toca **Compartir** y luego **Añadir a pantalla de inicio** (en algunos iPhone dice **Agregar**). En Android (Chrome): menú de tres puntos y **Instalar app**.

## Productos del mercado

Al buscar un alimento (modo personal) aparecen, además del catálogo genérico, productos reales del mercado chileno: marca, contenido y macros por 100 g/ml y por porción. Salen de `data/productos_cl.json` (283 productos), que se carga una vez, queda en el caché del service worker y funciona sin conexión. Al agregar un producto se guarda solo como alimento propio (sin duplicar el mismo marca + nombre + contenido). Si no está, **Agregar desde la etiqueta** (por porción o por 100 g/ml) o **Escanear código**.

- **Origen y límite de los datos:** los valores se copiaron a mano de las fichas de producto de Jumbo (algunos de All Nutrition y Open Food Facts), a diciembre de 2026. No es un catálogo completo ni se actualiza solo, y la ficha puede diferir del envase que tengas: la app lo avisa ("Datos de la ficha de <tienda>; verifica tu envase"). Open Food Facts casi no tiene datos de Chile, así que no se consulta por texto; solo por código de barras en el escáner.
- Formato compacto del JSON (columnas y unidades) documentado en `src/lib/productos.js`. Para agregar productos, añade filas al arreglo `items` y sube la versión del service worker.
- Líquidos (`liquido`): se muestran y se ingresan en ml (1 ml = 1 g internamente) en búsqueda, diario, plan y lista de compras.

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
