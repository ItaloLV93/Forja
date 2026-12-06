import json

import pytest

from test_plan import KEY, chromium_only, hoy, perfil, FAVS  # noqa: F401

JALON = "b-jalon-al-pecho"
STUBS = """
window.__wl = {req: 0, rel: 0}; window.__vib = 0;
Object.defineProperty(navigator, 'wakeLock', {configurable: true, value: {request: async () => { window.__wl.req++; return {release: async () => { window.__wl.rel++; }}; }}});
navigator.vibrate = () => { window.__vib++; return true; };
"""


def serie(kg, reps, ts, rpe=None, ej=JALON):
    s = {"ejercicio_id": ej, "kg": kg, "reps": reps, "hecha_ts": ts}
    if rpe is not None:
        s["rpe"] = rpe
    return s


def sembrar(page, extra=None):
    data = {"profile": perfil(), "diary": [], "water": {}, "seq": 0, "foods": [], "favs": FAVS, "weights": [], "measures": []}
    data.update(extra or {})
    page.add_init_script(STUBS)
    page.add_init_script(
        f"if (!localStorage.getItem({json.dumps(KEY)})) localStorage.setItem({json.dumps(KEY)}, {json.dumps(json.dumps(data))});"
    )


def historial_jalon():
    ej = [{"ejercicio_id": JALON, "series": 3, "repMin": 8, "repMax": 12, "descansoSeg": 60}]
    return {
        "rutinas": [{"id": "r-semilla", "nombre": "Rutina de prueba", "ejercicios": ej}],
        "sesiones": [
            {"id": "s-a", "fecha": "2026-01-05", "rutina_id": "r-semilla", "series": [serie(55, 10, 1), serie(55, 10, 2), serie(55, 9, 3)]},
            {"id": "s-b", "fecha": "2026-01-12", "rutina_id": "r-semilla", "series": [serie(60, 12, 1, 8), serie(60, 12, 2, 9), serie(60, 12, 3)]},
        ],
    }


def ir(page, query="?descanso=2"):
    page.goto(f"{page.base_url}/index.html{query}#entreno")
    page.wait_for_selector(".entreno h1")
    page.wait_for_selector(".entreno[data-vista]")
    page.wait_for_function("!document.querySelector('.entreno').textContent.includes('Cargando')")


def hecha(page, kg=None, reps=None):
    if kg is not None:
        page.fill("#ses-kg", kg)
    if reps is not None:
        page.fill("#ses-reps", reps)
    page.click("#serie-hecha")


def test_nav_cinco_entradas_con_entreno(page, chromium_only):
    sembrar(page)
    ir(page)
    assert page.eval_on_selector_all(".nav a", "els => els.map(e => e.dataset.route)") == ["hoy", "comer", "semana", "entreno", "perfil"]
    assert page.get_attribute('.nav a[data-route="entreno"]', "aria-current") == "page"
    for a in page.query_selector_all(".nav a"):
        assert a.bounding_box()["height"] >= 44
    assert page.errors == []


def test_fake_no_ofrece_entreno(page):
    page.goto(f"{page.base_url}/index.html?fake=1&perfil=1#entreno")
    page.wait_for_selector("#app h1")
    assert page.query_selector('.nav a[data-route="entreno"]') is None
    assert "modo personal" in page.text_content("#app")
    assert page.errors == []


def test_plantilla_sesion_guiada_descanso_y_resumen(page, chromium_only):
    sembrar(page)
    ir(page)
    assert page.locator("#plantillas .ent-plantilla").count() == 3
    page.click('#plantillas button[data-act="instalar"]:has-text("Instalar") >> nth=0')
    page.wait_for_selector(".ent-rutina")
    assert "Espalda y bíceps" in page.text_content(".ent-rutina h3")
    assert page.locator('#plantillas button:has-text("Instalada")').count() == 1
    page.click('.ent-rutina [data-act="empezar"]')
    page.wait_for_selector("#ses-ej")
    assert page.text_content("#ses-ej") == "Jalón al pecho"
    assert page.eval_on_selector("#serie-hecha", "e => e.getBoundingClientRect().height") >= 44
    assert page.evaluate("window.__wl.req") >= 1

    # serie 1 y descanso con cuenta regresiva visible; al terminar vibra
    hecha(page, "50", "10")
    page.wait_for_selector("#desc-tiempo")
    assert page.text_content("#desc-tiempo") in ("0:02", "0:01", "0:00")
    page.wait_for_function("document.querySelector('#desc-msg').textContent.includes('Descanso terminado')")
    assert page.evaluate("window.__vib") >= 1
    # la serie siguiente viene precargada con la anterior
    assert page.input_value("#ses-kg") == "50" and page.input_value("#ses-reps") == "10"
    hecha(page)
    hecha(page, reps="9")
    page.wait_for_selector("#ej-completo")
    assert page.locator("#series-hechas li").count() == 3
    # deshacer y rehacer una serie
    page.click('[data-act="deshacer"]')
    assert page.locator("#series-hechas li").count() == 2
    hecha(page, "50", "9")
    # saltar descanso, agregar serie y saltar serie
    page.click('[data-act="saltar-descanso"]')
    page.click('[data-act="mas-serie"]')
    assert page.input_value("#ses-kg") == "50"
    page.click('[data-act="saltar-serie"]')
    page.wait_for_function("document.querySelector('#ses-ej').textContent === 'Remo con barra'")
    assert "Ejercicio 2 de 8" in page.text_content(".ent-barra")

    # terminar
    page.click("#terminar")
    page.wait_for_selector("#resumen")
    assert "1450 kg" in page.text_content("#resumen")
    assert "Series: 3" in page.text_content("#resumen")
    assert "Nuevo récord en Jalón al pecho" in page.text_content("#prs")
    page.wait_for_function("window.__wl.rel >= 1")
    assert page.evaluate("localStorage.getItem('forja:entreno:actual:v1')") is None
    page.click('[data-act="volver"]')
    page.wait_for_selector("#historial .ent-hist")
    assert "Espalda y bíceps" in page.text_content("#historial")
    assert "3 series" in page.text_content("#historial")
    assert "1450 kg" in page.text_content("#vol-semana") or "1450" in page.text_content("#vol-semana")
    data = json.loads(page.evaluate(f"localStorage.getItem({json.dumps(KEY)})"))
    assert len(data["sesiones"]) == 1 and len(data["sesiones"][0]["series"]) == 3
    assert page.errors == []


def test_recarga_a_mitad_de_sesion_y_retomar(page, chromium_only):
    sembrar(page, historial_jalon())
    ir(page)
    page.click('.ent-rutina [data-act="empezar"]')
    page.wait_for_selector("#ses-ej")
    hecha(page, "62.5", "8")
    page.wait_for_selector("#series-hechas li")
    page.reload()
    page.wait_for_selector("#retomar")
    assert "1 series hechas" in page.text_content("#retomar")
    assert page.is_disabled('.ent-rutina [data-act="empezar"]')
    page.click('#retomar [data-act="retomar"]')
    page.wait_for_selector("#series-hechas li")
    assert page.locator("#series-hechas li").count() == 1
    assert "62,5 kg x 8" in page.text_content("#series-hechas")
    assert page.evaluate("window.__wl.req") >= 1
    # seguir después y descartar
    page.click('[data-act="pausar"]')
    page.wait_for_selector("#retomar")
    page.click('#retomar [data-act="descartar"]')
    page.click('#retomar [data-act="descartar"]')
    page.wait_for_function("!document.querySelector('#retomar')")
    assert page.evaluate("localStorage.getItem('forja:entreno:actual:v1')") is None
    assert page.errors == []


def test_progresion_precarga_sugerencia_y_calculadora_de_discos(page, chromium_only):
    sembrar(page, historial_jalon())
    ir(page)
    page.click('.ent-rutina [data-act="empezar"]')
    page.wait_for_selector("#ses-ej")
    # la última sesión logró 12 reps con RPE <= 9: sugiere subir 2,5 kg
    assert page.input_value("#ses-kg") == "62,5"
    assert page.input_value("#ses-reps") == "8"
    assert "sube 2.5 kg" in page.text_content("#ses-sug") or "sube 2,5 kg" in page.text_content("#ses-sug")
    # calculadora de discos
    page.click("#btn-discos")
    page.wait_for_selector("#d-res")
    assert "Por lado: 20 + 1,25 kg." in page.text_content("#d-res")
    page.fill("#d-obj", "100")
    assert "Por lado: 25 + 15 kg." in page.text_content("#d-res")
    page.fill("#d-obj", "15")
    assert "al menos el de la barra" in page.text_content("#d-res")
    page.fill("#d-obj", "142,5")
    assert "2 × 25" in page.text_content("#d-res")
    # el valor escrito en kg se conserva al abrir y cerrar la calculadora
    page.fill("#ses-kg", "70")
    page.click("#btn-discos")
    assert page.input_value("#ses-kg") == "70"
    assert page.errors == []


def test_progreso_por_ejercicio_con_grafico(page, chromium_only):
    sembrar(page, historial_jalon())
    ir(page)
    page.click('[data-act="progreso"]')
    page.wait_for_selector("#prog-lista .ent-prog")
    assert "Jalón al pecho" in page.text_content("#prog-lista")
    page.click(f'[data-act="ver-ej"]')
    page.wait_for_selector("#ej-pr")
    assert "Mayor peso" in page.text_content("#ej-pr") and "60 kg" in page.text_content("#ej-pr")
    assert page.get_attribute(".ent-grafico", "data-n") == "2"
    assert page.locator("#ej-hist li").count() == 2
    assert page.errors == []


def test_editor_de_rutina_agregar_crear_ejercicio_y_guardar(page, chromium_only):
    sembrar(page)
    ir(page)
    page.click('[data-act="nueva"]')
    page.fill("#r-nombre", "Brazos")
    page.fill("#lib-buscar", "curl martillo")
    page.click('#lib-res [data-act="agregar-ej"]')
    page.wait_for_selector("#r-ejercicios .ent-fila")
    page.fill('input[data-f="series"]', "4")
    page.fill('input[data-f="repMin"]', "6")
    page.fill('input[data-f="repMax"]', "10")
    page.fill('input[data-f="descansoSeg"]', "75")
    page.select_option("#lib-grupo", "triceps")
    page.click("summary:has-text('Crear ejercicio propio')")
    page.fill("#x-nombre", "Extensión especial")
    page.select_option("#x-grupo", "triceps")
    page.click('[data-act="crear-ej"]')
    page.wait_for_function("document.querySelectorAll('#r-ejercicios .ent-fila').length === 2")
    assert page.input_value("#r-nombre") == "Brazos"
    page.click('.ent-fila[data-i="1"] [data-act="subir"]')
    assert "Extensión especial" in page.text_content('.ent-fila[data-i="0"]')
    # validación: rep máx menor que mín
    page.fill('.ent-fila[data-i="0"] input[data-f="repMax"]', "1")
    page.fill('.ent-fila[data-i="0"] input[data-f="repMin"]', "5")
    page.click('[data-act="guardar-rutina"]')
    page.wait_for_function("document.querySelector('#ent-err').textContent.includes('repeticiones')")
    page.fill('.ent-fila[data-i="0"] input[data-f="repMax"]', "12")
    page.click('[data-act="guardar-rutina"]')
    page.wait_for_selector(".ent-rutina")
    data = json.loads(page.evaluate(f"localStorage.getItem({json.dumps(KEY)})"))
    r = data["rutinas"][0]
    assert r["nombre"] == "Brazos" and [x["ejercicio_id"] for x in r["ejercicios"]] == ["x-extension-especial", "b-curl-martillo"]
    assert r["ejercicios"][1] == {"ejercicio_id": "b-curl-martillo", "series": 4, "repMin": 6, "repMax": 10, "descansoSeg": 75}
    assert data["ejercicios"][0]["grupo"] == "triceps"
    # borrar con doble toque
    page.click('.ent-rutina [data-act="editar"]')
    page.click('[data-act="borrar-rutina"]')
    page.click('[data-act="borrar-rutina"]')
    page.wait_for_selector("#sin-rutinas")
    assert page.errors == []


def test_detalle_de_sesion_y_eliminar_con_doble_toque(page, chromium_only):
    sembrar(page, historial_jalon())
    ir(page)
    assert page.locator("#historial .ent-hist").count() == 2
    page.click('#historial [data-act="ver-ses"] >> nth=0')  # la más reciente
    page.wait_for_selector("#det-cab")
    assert "Rutina de prueba" in page.text_content("h1")
    assert "12/01/2026" in page.text_content("#det-cab") or "12-01-2026" in page.text_content("#det-cab")
    import re
    assert re.search(r"\d\d:\d\d", page.text_content("#det-cab"))
    assert "Volumen total: 2160 kg" in page.text_content("#det-cab")
    filas = page.locator("#det-ejercicios .ent-det-series li")
    assert filas.count() == 3
    assert "60 kg x 12 · RPE 8" in filas.nth(0).text_content()
    assert "RPE 9" in filas.nth(1).text_content() and "RPE" not in filas.nth(2).text_content()
    assert page.locator("#det-ejercicios [data-pr]").count() >= 1  # supera lo anterior
    assert page.eval_on_selector("#det-borrar", "e => e.getBoundingClientRect().height") >= 44
    page.click("#det-borrar")  # primer toque: solo pide confirmar
    assert "Confirmar" in page.text_content("#det-borrar")
    assert page.evaluate(f"JSON.parse(localStorage.getItem('{KEY}')).sesiones.length") == 2
    page.click("#det-borrar")
    page.wait_for_selector("#historial")
    assert page.locator("#historial .ent-hist").count() == 1
    assert page.evaluate(f"JSON.parse(localStorage.getItem('{KEY}')).sesiones.length") == 1
    # progreso recalculado solo desde la sesión que queda (55 x 10 -> 73,3)
    page.click('[data-act="progreso"]')
    page.wait_for_selector("#prog-lista")
    assert "73,3" in page.text_content("#prog-lista")
    # el detalle de la sesión que queda ya no marca récord (no tiene historial previo)
    page.click('[data-act="volver"]')
    page.click('#historial [data-act="ver-ses"]')
    page.wait_for_selector("#det-cab")
    assert page.locator("#det-ejercicios [data-pr]").count() == 0
    assert page.errors == []


def test_volver_con_estilo_de_tema(page, chromium_only):
    sembrar(page)
    ir(page)
    page.click('[data-act="progreso"]')
    page.wait_for_selector(".volver")
    est = page.eval_on_selector(".volver", "e => { const c = getComputedStyle(e); return [c.textDecorationLine, c.color, e.getBoundingClientRect().height]; }")
    assert "underline" not in est[0] and est[2] >= 44
    assert est[1] != "rgb(0, 0, 238)"
    assert page.locator(".volver svg[aria-label]").count() == 1


def test_reemplazar_ejercicio_en_sesion_y_retomar(page, chromium_only):
    extra = historial_jalon()
    extra["sesiones"].append({"id": "s-c", "fecha": "2026-01-14", "series": [serie(40, 8, 1, ej="b-remo-con-barra")]})
    sembrar(page, extra)
    ir(page)
    page.click('.ent-rutina [data-act="empezar"]')
    page.wait_for_selector("#ses-ej")
    page.click("#btn-reemplazar")
    page.wait_for_selector("#rep-res")
    primero = page.locator("#rep-res li").first.text_content()
    assert "Espalda" in primero  # mismo grupo primero
    page.fill("#rep-buscar", "remo con barra")
    page.click('#rep-res [data-act="elegir-reemplazo"] >> nth=0')
    page.wait_for_function("document.querySelector('#ses-ej').textContent === 'Remo con barra'")
    assert page.input_value("#ses-kg") == "40" and page.input_value("#ses-reps") == "8"
    assert "3 de 3" not in page.text_content(".ent-actual") and "8-12" in page.text_content(".ent-actual")
    rutina = page.evaluate(f"JSON.parse(localStorage.getItem('{KEY}')).rutinas[0].ejercicios[0].ejercicio_id")
    assert rutina == JALON  # la rutina no cambia
    hecha(page)
    page.wait_for_selector("#series-hechas li")
    page.reload()
    page.wait_for_selector("#retomar")
    page.click('#retomar [data-act="retomar"]')
    page.wait_for_selector("#ses-ej")
    assert page.text_content("#ses-ej") == "Remo con barra"
    assert page.locator("#series-hechas li").count() == 1
    # segundo reemplazo guardando el cambio en la rutina
    page.click("#btn-reemplazar")
    page.fill("#rep-buscar", "dominadas")
    page.check("#rep-guardar")
    page.click('#rep-res [data-act="elegir-reemplazo"] >> nth=0')
    page.wait_for_function("document.querySelector('#ses-ej').textContent === 'Dominadas'")
    assert page.evaluate(f"JSON.parse(localStorage.getItem('{KEY}')).rutinas[0].ejercicios[0].ejercicio_id") == "b-dominadas"
    assert page.locator("#series-hechas li").count() == 0  # la serie hecha queda con el remo
    page.click("#terminar")
    page.wait_for_selector("#resumen")
    ids = page.evaluate(f"JSON.parse(localStorage.getItem('{KEY}')).sesiones.slice(-1)[0].series.map(s => s.ejercicio_id)")
    assert ids == ["b-remo-con-barra"]
    assert page.errors == []
