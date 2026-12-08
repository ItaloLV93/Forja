import json

from test_crear import _perfil_personal, _ir_comer, chromium_only  # noqa: F401
from test_estado import _datos

TITULO = "Carnes, aves y pescados"


def _buscar(page, q, espera=None):
    page.fill("#buscar", q)
    page.wait_for_selector("#resultados .result.corte")
    page.wait_for_timeout(250)
    return page.locator("#resultados .result.corte")


def _chips(page):
    return page.locator("#resultados .result.corte .chip-sm.estado").all_text_contents()


def test_busca_posta_negra_con_chips_crudo_y_cocido(page, chromium_only):
    _perfil_personal(page)
    _ir_comer(page)
    res = _buscar(page, "posta negra")
    assert TITULO in page.text_content("#resultados")
    assert res.count() == 2
    assert _chips(page) == ["Crudo", "Cocido"]
    assert "chip-sm estado grande" in page.inner_html("#resultados .result.corte >> nth=0")
    t = res.nth(0).text_content()
    assert "Posta negra" in t and "163,5 kcal" in t and "P 21,4" in t and "por 100 g" in t
    assert "$" not in page.text_content("#resultados") and "precio" not in page.text_content("#resultados").lower()
    assert page.errors == []


def test_alias_y_busquedas_chilenas(page, chromium_only):
    _perfil_personal(page)
    _ir_comer(page)
    _buscar(page, "guachalomo")
    assert "Huachalomo" in page.locator("#resultados .result.corte").first.text_content()
    _buscar(page, "tapa pecho")
    assert "Tapapecho" in page.locator("#resultados .result.corte").first.text_content()
    _buscar(page, "locos")
    page.wait_for_function("document.querySelectorAll('#resultados .result.corte').length === 1")
    assert "Loco" in page.locator("#resultados .result.corte").first.text_content() and _chips(page) == ["Crudo"]
    _buscar(page, "salmon crudo")
    assert set(_chips(page)) == {"Crudo"} and page.locator("#resultados .result.corte", has_text="Salmón").count() >= 2
    for q, esperado in [("lomo vetado", "Lomo vetado"), ("machas", "Machas"), ("pulpo", "Pulpo"), ("pollo", "Pollo"), ("huevo", "Huevo"), ("camarones", "Camarón"), ("jibia", "Calamar")]:
        _buscar(page, q)
        page.wait_for_function("t => document.querySelector('#resultados .result.corte')?.textContent.includes(t)", arg=esperado)
    assert page.errors == []


def test_corte_crudo_se_pesa_cocido_y_se_convierte_a_crudo(page, chromium_only):
    _perfil_personal(page)
    _ir_comer(page)
    _buscar(page, "posta negra")
    page.locator("#resultados .result.corte", has_text="Crudo").first.click()
    page.wait_for_selector("#sheet:not([hidden]) #gramos")
    assert _datos(page).get("foods", []) == []  # todavía no se guardó nada
    assert "Valores de referencia USDA SR Legacy; el corte chileno puede variar." in page.text_content("#f-tienda")
    assert "bottom round" in page.text_content("#f-nota") and "6 muestras" in page.text_content("#f-nota")
    assert "Crudo" in page.text_content("#f-estado")
    page.click('#f-metodo [data-metodo="plancha"]')
    assert page.is_checked('#f-pesado input[value="preparado"]')
    page.fill("#gramos", "150")
    assert "150 g cocido ≈ 208 g crudo" in page.text_content("#equiv")
    assert "341 kcal" in page.text_content("#preview")
    page.click("#agregar")
    page.wait_for_function("location.hash === '#hoy'")
    foods = _datos(page)["foods"]
    assert len(foods) == 1
    f = foods[0]
    assert f["id"].startswith("c-posta-negra") and f["origen"] == "corte" and f["estado"] == "crudo" and f["listo"] is False
    assert f["categoria"] == "vacuno" and f["grupo"] == "vacuno" and "bottom round" in f["nota"] and f["marca"] is None
    e = _datos(page)["diary"][0]
    assert e["estado"] == "cocido" and e["pesado_como"] == "preparado" and e["metodo"] == "plancha"
    # segunda vez: se reutiliza el alimento propio y no se duplica; el cocido es otro alimento
    _ir_comer(page)
    page.fill("#buscar", "posta negra")
    page.wait_for_selector("#resultados .result[data-id]")
    page.wait_for_timeout(300)
    assert page.locator("#resultados .result.corte").count() == 1  # el crudo ya es "propio"
    assert _chips(page) == ["Cocido"]
    page.locator("#resultados .result.corte").first.click()
    page.wait_for_selector("#sheet:not([hidden]) #gramos")
    page.fill("#gramos", "100")
    page.click("#agregar")
    page.wait_for_function("location.hash === '#hoy'")
    foods = _datos(page)["foods"]
    assert len(foods) == 2 and {x["estado"] for x in foods} == {"crudo", "cocido"}
    assert page.errors == []


def test_corte_guardado_muestra_leyenda_en_detalle_y_edicion_y_se_busca_por_alias(page, chromium_only):
    _perfil_personal(page)
    _ir_comer(page)
    _buscar(page, "guachalomo")
    page.locator("#resultados .result.corte", has_text="Cocido").first.click()
    page.wait_for_selector("#sheet:not([hidden]) #gramos")
    assert "Cocido: asado, hervido o a la plancha" in page.text_content("#f-nota")
    page.fill("#gramos", "120")
    page.click("#agregar")
    page.wait_for_function("location.hash === '#hoy'")
    _ir_comer(page)
    page.fill("#buscar", "guachalomo")
    page.wait_for_selector("#resultados .result[data-id]")
    page.locator("#resultados .result[data-id]", has_text="Huachalomo").first.click()
    page.wait_for_selector("#sheet:not([hidden]) #editar")
    assert "Valores de referencia USDA SR Legacy" in page.text_content("#f-tienda")
    assert "Corte USDA equivalente" in page.text_content("#f-nota")
    page.click("#editar")
    page.wait_for_selector("#c-nombre")
    assert "el corte chileno puede variar" in page.text_content("#c-leyenda-corte")
    assert "chuck arm pot roast" in page.text_content("#c-nota-corte")
    # cambiar los valores deja de ser "referencia USDA": se limpia el origen
    page.fill("#c-k", "200")
    page.click("#c-guardar")
    page.wait_for_selector("#sheet:not([hidden]) #gramos")
    f = _datos(page)["foods"][0]
    assert f["origen"] is None and f["nota"] is None and f["per100"]["k"] == 200
    assert page.errors == []


def test_emoji_de_nuggets_y_creditos_en_perfil(page, chromium_only):
    _perfil_personal(page)
    _ir_comer(page)
    page.fill("#buscar", "nuggets")
    page.wait_for_selector("#resultados .result.mercado")
    ico = page.locator("#resultados .result.mercado", has_text="Nuggets").first.locator(".result-ico").text_content()
    assert ico == "🍗"
    page.goto(f"{page.base_url}/index.html#perfil")
    page.wait_for_selector("#creditos")
    t = page.text_content("#creditos")
    for s in ["Créditos y fuentes de datos", "Jumbo", "Open Food Facts", "All Nutrition", "USDA", "tempo-food-db", "TempoLife", "CC-BY-4.0"]:
        assert s in t, s
    assert page.errors == []


def test_respaldo_antiguo_compatible_con_cortes(page, chromium_only):
    _perfil_personal(page)
    d = _datos(page)
    d["foods"] = [{"id": "c-pollo-viejo", "nombre": "Pollo viejo", "categoria": "ave", "listo": False, "per100": {"k": 120, "p": 22, "c": 0, "g": 3},
                   "porciones": [], "sinonimos": [], "variantes": [], "rend": None, "seccion_compra": "carniceria", "visibilidad": "privado", "fuente": "Propio", "verificado": False}]
    page.evaluate("v => localStorage.setItem('forja:local:v1', v)", json.dumps(d))
    page.reload()
    page.wait_for_selector("text=Hoy")
    _ir_comer(page)
    page.fill("#buscar", "pollo")
    page.wait_for_selector("#resultados .result.corte")
    assert page.locator("#resultados .result[data-id]", has_text="Pollo viejo").count() == 1
    assert page.locator("#resultados .result.corte", has_text="Pollo pechuga").count() >= 1
    assert page.errors == []
