import datetime
import json
from zoneinfo import ZoneInfo

import pytest

KEY = "forja:local:v1"


@pytest.fixture
def chromium_only(browser):
    if browser.browser_type.name != "chromium":
        pytest.skip("solo Chromium")


def _hoy():
    return datetime.datetime.now(ZoneInfo("America/Santiago")).date()


def _perfil():
    return {
        "id": "local", "nombre": "Demo", "sexo": "h", "edad": 33, "estatura_cm": 178, "peso_ini": 112, "peso_meta": 95,
        "dias": 3, "objetivo": "bajar", "ajuste_pct": 20, "prot_gkg": 2, "agua_l": 3,
        "metas": {"k": 2300, "p": 160, "c": 230, "g": 70}, "pesado_pref": {},
    }


def _abrir_perfil(page):
    data = {"profile": _perfil(), "diary": [], "water": {}, "seq": 0, "foods": [], "favs": [], "weights": [], "measures": []}
    page.add_init_script(f"if (!localStorage.getItem({json.dumps(KEY)})) localStorage.setItem({json.dumps(KEY)}, {json.dumps(json.dumps(data))});")
    page.goto(f"{page.base_url}/index.html#perfil")
    page.wait_for_selector("#form-metas")


def _meta_hoy(page):
    page.click('.nav a[data-route="hoy"]')
    page.wait_for_selector("#kcal-card .stat-val")
    return page.locator("#kcal-card .stat-val").nth(1).text_content().strip()


def test_metas_preview_guardar_y_hoy(page, chromium_only):
    _abrir_perfil(page)
    assert page.text_content("#mv-normal").startswith("Día normal")
    page.fill("#m-pesoObjetivo", "90")
    page.fill("#m-factorActividad", "1,375")
    page.fill("#m-deficitPct", "15")
    assert "1,7 g/kg del peso objetivo = 155 g" in page.text_content("#m-sug-txt")
    page.click("#m-sugerida")
    assert page.input_value("#m-proteinaGramos") == "155"
    page.fill("#m-grasaGramos", "80")
    assert page.text_content("#mv-normal") == "Día normal: 2420 kcal · P 155 g · C 270 g · G 80 g"
    assert "Déficit diario estimado 430 kcal" in page.text_content("#mv-semana")
    assert "kg por semana" in page.text_content("#mv-semana")
    # validación
    page.fill("#m-deficitPct", "45")
    page.click("#m-guardar")
    assert "entre 0 y 30" in page.text_content("#em-deficitPct")
    page.fill("#m-deficitPct", "15")
    for sel in ("#m-guardar", "#m-reset", "#m-sugerida"):
        assert page.locator(sel).bounding_box()["height"] >= 44
    page.click("#m-guardar")
    page.wait_for_function("document.querySelector('#em-form').textContent === 'Metas guardadas.'")
    assert _meta_hoy(page) == "2420"
    # restablecer a calculadas limpia los overrides
    page.click('.nav a[data-route="perfil"]')
    page.wait_for_selector("#form-metas")
    assert page.input_value("#m-proteinaGramos") == "155"
    page.click("#m-reset")
    assert page.input_value("#m-proteinaGramos") == ""
    assert "P 155 g" in page.text_content("#mv-normal")
    assert page.errors == []


def test_dia_de_recarga_hoy_muestra_meta_de_recarga(page, chromium_only):
    _abrir_perfil(page)
    page.fill("#m-pesoObjetivo", "90")
    page.fill("#m-factorActividad", "1,375")
    page.check("#m-recarga")
    # sin días elegidos no guarda
    page.click("#m-guardar")
    assert "al menos un día" in page.text_content("#em-recargaDias")
    dia = _hoy().isoweekday() % 7  # 0 = domingo
    page.check(f'input[name=dia][value="{dia}"]', force=True)
    assert page.text_content("#mv-recarga").startswith("Día de recarga: 3280 kcal")
    page.click("#m-guardar")
    page.wait_for_function("document.querySelector('#em-form').textContent === 'Metas guardadas.'")
    assert _meta_hoy(page) == "3280"
    assert page.text_content("#hoy-recarga") == "Día de recarga"
    assert page.errors == []
