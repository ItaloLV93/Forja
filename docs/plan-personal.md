# Forja: versión personal completa (plan)

Meta: app completa para un solo usuario, sin servidor. Todo se guarda en el dispositivo y se puede respaldar.
No se usa IA. El "coach" son reglas deterministas y testeables.

## Restricciones globales (valen para todas las etapas)

- PWA estática, JS vanilla con módulos ES, rutas relativas (hospedada en `/Forja/`). Sin paso de build, sin dependencias nuevas salvo las indicadas (esm.sh solo para el escáner).
- Datos solo en `createLocalApi` (src/lib/local.js). La API de Supabase (src/lib/api.js) no cambia; las vistas nuevas usan `api.local` para saber si pueden funcionar.
- Almacenamiento: una sola clave `forja:local:v1` en localStorage con JSON aditivo (campos nuevos con valor por defecto, nunca romper datos viejos). Fotos solo en IndexedDB (etapa 3).
- Español de Chile. Diseño oscuro "brasa" (rediseño de diciembre de 2026): usa solo los tokens documentados al inicio de `src/styles.css` (`--ember`, `--amber`, `--flame`, `--macro-p/c/g`, `--surface`, `--line`, `--danger`…), sin fuentes externas. Iconos de comidas y navegación en SVG en línea y emoji de grupos de alimentos, todo en `src/ui/iconos.js`. Objetivos táctiles de 44 px. Sin colores nuevos fuera de las variables.
- Todo texto de usuario se escapa con `esc` (src/ui/html.js). Ningún `innerHTML` con datos sin escapar.
- Funciones puras y testeables en `src/lib/`; las vistas en `src/ui/`. Cada etapa trae tests unitarios (`node --test "tests/unit/*.test.mjs"`) y, si toca pantallas, e2e (`python3 -m pytest tests/e2e -q`, solo Chromium) con la API falsa `?fake=1` (tests/fake/api.js debe reflejar la superficie nueva).
- Toda ruta nueva se registra en `src/app.js` (`views`) y en `sw.js` (SHELL). El menú inferior admite como máximo 5 entradas.
- Sin datos personales en el repositorio (el repo es público): nada de nombres, pesos ni fechas reales en código, tests o docs.
- Commits en español con prefijo (`feat:`, `fix:`, `test:`), sin push (lo hace el coordinador).

## Etapas

E1 Respaldo y alimentos propios (datos): `api.backup.exportJson/importJson`, alimentos propios (crear, editar, borrar; ids `c-…`; aparecen en `foods.catalog()` con `visibilidad:'privado'`), favoritos, `diary.update`. Botones de exportar/importar en Perfil.

E2 Crear alimentos y recetas (UI): formulario "Crear alimento" (por 100 g, porciones, crudo/cocido) y "Crear receta" (ingredientes con gramos crudos, peso final cocido opcional, porciones) dentro de Comer; editar y borrar los propios; validación con `src/lib/validate.js`.

E3 Progreso: registro de peso, medidas y fotos de progreso; vista Semana (promedio de 7 días contra mantenimiento, barras por día, peso); mantenimiento medido y coach de reglas con alertas.

E4 Escáner de código de barras: BarcodeDetector con alternativa ZXing, consulta a Open Food Facts, guardar como alimento propio, ingreso manual.

E4b Productos del mercado: catálogo local `data/productos_cl.json` (fichas de tienda) con búsqueda tolerante a tildes y typos, guardado automático como alimento propio, "Agregar desde la etiqueta" y líquidos en ml.

E5 Plan semanal y lista de compras: plan por día y comida, "Completar semana" por reglas, lista agrupada por sección en peso crudo, con marcar comprado y costo opcional.

E6 Entrenamiento: rutinas, biblioteca de ejercicios, registro de series, progresión, descanso, modo guiado con pantalla activa (Wake Lock) y calculadora de discos.

E7 Suplementos, navegación final, revisión completa y publicación.
