# Forja

Antes de cambiar código, lee `docs/plan-personal.md` (sección "Restricciones globales"): es la fuente única de las reglas del proyecto. Comandos de ejecución, pruebas y despliegue: `README.md`.

## Al terminar un cambio

1. `node --test "tests/unit/*.test.mjs"` en verde.
2. Si tocaste pantallas: `python3 -m pytest tests/e2e -q` en verde, y `tests/fake/api.js` refleja la superficie nueva.
3. Si cambiaste archivos del shell: `node scripts/bump_sw_version.mjs` y commit de `sw.js` junto al cambio.
4. Revisa el diff: ningún dato personal real (repo público) y ningún `innerHTML` sin `esc`.

## Qué skill usar aquí

Si una skill no está instalada en la sesión, sigue sin ella.

| Tarea | Skill |
|---|---|
| Función nueva | `grilling` si el alcance no está claro; luego `test-driven-development` y `karpathy-guidelines` |
| Probar o depurar una pantalla en el navegador | `webapp-testing` (con `?fake=1` en localhost) |
| Algo falla o da un resultado raro | `diagnosing-bugs` |
| Validar una idea de pantalla o de lógica antes de construirla | `prototype` |
| Limpiar código que ya funciona | `code-simplification` |
| Entrada de usuario, respaldo/importación, Supabase, escáner | `security-and-hardening` |
| APIs del navegador (BarcodeDetector, Wake Lock, IndexedDB, service worker) | `source-driven-development` |
| Plan de una etapa nueva o de llevar Forja a otros usuarios | `ceo-review` o `idea-refine` |
| Dejar escrita una decisión de diseño | `documentation-and-adrs` |
