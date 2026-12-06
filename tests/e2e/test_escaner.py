import json

import pytest

from test_crear import _perfil_personal, _ir_comer, chromium_only  # noqa: F401

CODIGO = "7802800000005"
CODIGO_NO = "7800000000009"
OFF = {
    "status": 1,
    "code": CODIGO,
    "product": {
        "product_name": "Galletas de agua <b>",
        "brands": "Marca Uno",
        "serving_size": "1 porción (30 g)",
        "nutriments": {"energy-kcal_100g": 400, "proteins_100g": 10, "carbohydrates_100g": 70, "fat_100g": 8},
    },
}


def _simular_off(page):
    pedidos = []

    def manejar(route):
        url = route.request.url
        pedidos.append(url)
        if CODIGO in url:
            route.fulfill(status=200, content_type="application/json", body=json.dumps(OFF))
        else:
            route.fulfill(status=404, content_type="application/json", body=json.dumps({"status": 0, "status_verbose": "product not found"}))

    page.route("**/world.openfoodfacts.org/**", manejar)
    return pedidos


def test_fake_no_muestra_escaner(page):
    page.goto(f"{page.base_url}/index.html?fake=1&perfil=1#comer")
    page.wait_for_selector("#buscar")
    assert page.query_selector("#escanear") is None


def test_codigo_manual_guarda_y_agrega(page, chromium_only):
    pedidos = _simular_off(page)
    _perfil_personal(page)
    _ir_comer(page)
    page.click("#escanear")
    page.wait_for_selector("#e-codigo")

    # código inválido: no va a la red
    page.fill("#e-codigo", "7802800000004")
    page.click("#e-buscar")
    assert "no es válido" in page.text_content("#e-estado")
    assert pedidos == []

    page.fill("#e-codigo", CODIGO)
    page.click("#e-buscar")
    page.wait_for_selector("#e-preview")
    prev = page.text_content("#e-preview")
    assert "Galletas de agua <b>" in prev  # texto, no HTML
    assert page.query_selector("#e-preview b") is None
    assert "Marca Uno" in prev and "400 kcal" in prev and "10 g proteína" in prev
    assert len(pedidos) == 1 and "fields=" in pedidos[0]

    page.click("#e-guardar")
    page.wait_for_selector("#sheet:not([hidden]) #gramos")
    assert "Galletas de agua" in page.text_content("#sheet-nombre")
    page.click("#porciones button")
    assert page.input_value("#gramos") == "30"
    assert "120 kcal" in page.text_content("#preview")
    page.click("#agregar")
    page.wait_for_function("location.hash === '#hoy'")
    assert page.is_visible("text=Galletas de agua")

    # segundo escaneo: ya existe, abre directo sin red
    _ir_comer(page)
    page.click("#escanear")
    page.fill("#e-codigo", CODIGO)
    page.click("#e-buscar")
    page.wait_for_selector("#sheet:not([hidden]) #gramos")
    assert "Galletas de agua" in page.text_content("#sheet-nombre")
    assert len(pedidos) == 1
    assert page.errors == []


def test_no_encontrado_ofrece_crear_con_codigo(page, chromium_only):
    _simular_off(page)
    _perfil_personal(page)
    _ir_comer(page)
    page.click("#escanear")
    page.fill("#e-codigo", CODIGO_NO)
    page.press("#e-codigo", "Enter")
    page.wait_for_selector("#e-crear")
    assert "No encontramos" in page.text_content("#e-resultado")
    page.click("#e-crear")
    page.wait_for_selector("#c-nombre")
    page.fill("#c-nombre", "Producto local")
    page.fill("#c-k", "100")
    page.fill("#c-p", "5")
    page.fill("#c-c", "10")
    page.fill("#c-g", "4")
    page.click("#c-guardar")
    page.wait_for_selector("#sheet:not([hidden]) #gramos")
    assert "Producto local" in page.text_content("#sheet-nombre")
    api = page.evaluate("JSON.parse(localStorage.getItem('forja:local:v1')).foods.map(f => f.codigo)")
    assert api == [CODIGO_NO]
    assert page.errors == []


def test_camara_sin_soporte_deja_entrada_manual(page, chromium_only):
    _perfil_personal(page)
    _ir_comer(page)
    page.click("#escanear")
    page.click("#e-camara")
    page.wait_for_function("document.querySelector('#e-estado').textContent.includes('a mano')")
    assert page.is_visible("#e-codigo")
    page.click("#cerrar")
    page.wait_for_selector("#sheet", state="hidden")
