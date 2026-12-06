# Forja

PWA de nutrición para Chile, sin build: JavaScript vanilla con módulos ES, y Supabase como respaldo (más adelante). Fechas dd-mm-aaaa, "hoy" en America/Santiago, unidades métricas.

## Modo personal

Si `src/config.js` no tiene datos de Supabase, Forja funciona sola en el teléfono, sin cuenta ni servidor: diario, agua, alimentos y recetas propias, escáner de códigos, plan semanal y lista de compras, progreso (peso, medidas, fotos), entrenamiento y suplementos. No usa IA: el coach son reglas simples.

- **Los datos viven solo en el teléfono** (almacenamiento del navegador). Si borras los datos del sitio, cambias de teléfono o desinstalas la app, se pierden. Exporta el respaldo con frecuencia en **Perfil > Respaldo**.
- **Las fotos de progreso no van en el respaldo** (quedan en este dispositivo).
- Instalar en iPhone: abre la página en Safari, toca **Compartir** y luego **Añadir a pantalla de inicio** (en algunos iPhone dice **Agregar**). En Android (Chrome): menú de tres puntos y **Instalar app**.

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
