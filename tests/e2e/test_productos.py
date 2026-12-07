import json

from test_crear import _perfil_personal, _ir_comer, chromium_only  # noqa: F401


def _propios(page):
    raw = page.evaluate("localStorage.getItem('forja:local:v1')")
    return json.loads(raw).get("foods", []) if raw else []


def _diario(page):
    return json.loads(page.evaluate("localStorage.getItem('forja:local:v1')")).get("diary", [])


def _esperar_productos(page):
    page.wait_for_selector("#resultados .result.mercado")


def test_fake_no_muestra_mercado(page):
    page.goto(f"{page.base_url}/index.html?fake=1&perfil=1#comer")
    page.wait_for_selector("#buscar")
    page.fill("#buscar", "espirales")
    assert page.query_selector("#no-encuentro") is None
    assert page.query_selector(".result.mercado") is None


def test_espirales_carozzi_se_agrega_sin_crear_y_no_se_duplica(page, chromium_only):
    _perfil_personal(page)
    _ir_comer(page)
    page.fill("#buscar", "espirales carozzi")
    _esperar_productos(page)
    sec = page.text_content("#resultados")
    assert "Productos del mercado" in sec
    assert "Pasta Espiral" in sec and "Carozzi" in sec and "400 g" in sec
    assert "338 kcal" in sec and "por 100 g" in sec and "Porción 80 g" in sec
    page.locator("#resultados .result.mercado", has_text="Pasta Espiral").first.click()
    page.wait_for_selector("#sheet:not([hidden]) #gramos")
    leyenda = page.text_content("#f-tienda")
    assert "Datos de la ficha de Jumbo; verifica tu envase." in leyenda
    assert "Verificado en etiqueta de tienda" in leyenda
    assert _propios(page) == []  # todavía no se guardó nada
    page.click("#porciones .chip >> text=1 porción")
    assert page.input_value("#gramos") == "80"
    assert "270 kcal" in page.text_content("#preview")
    page.click("#agregar")
    page.wait_for_function("location.hash === '#hoy'")
    assert page.is_visible("text=Pasta Espiral")
    propios = _propios(page)
    assert len(propios) == 1
    f = propios[0]
    assert f["id"].startswith("c-") and f["marca"] == "Carozzi" and f["contenido"] == "400 g" and f["tienda"] == "Jumbo"
    assert f["per100"]["k"] == 338
    # buscar con error de tipeo: ahora aparece entre "Tus alimentos" y no se repite como producto del mercado
    _ir_comer(page)
    page.fill("#buscar", "carozi espirales")
    page.wait_for_selector("#resultados .result[data-id]")
    page.wait_for_timeout(300)
    assert page.locator("#resultados li.res-item", has_text="Pasta Espiral N").locator(".propio").count() == 1
    assert page.locator("#resultados .result.mercado", has_text="Pasta Espiral N").count() == 0
    page.locator("#resultados .result[data-id]", has_text="Pasta Espiral N").first.click()
    page.wait_for_selector("#sheet:not([hidden]) #gramos")
    page.fill("#gramos", "100")
    page.click("#agregar")
    page.wait_for_function("location.hash === '#hoy'")
    assert len(_propios(page)) == 1
    assert len(_diario(page)) == 2
    assert page.errors == []


def test_producto_guardado_se_edita(page, chromium_only):
    _perfil_personal(page)
    _ir_comer(page)
    page.fill("#buscar", "colun ranco")
    _esperar_productos(page)
    page.locator("#resultados .result.mercado", has_text="Ranco").first.click()
    page.wait_for_selector("#sheet:not([hidden]) #gramos")
    page.fill("#gramos", "40")
    page.click("#agregar")
    page.wait_for_function("location.hash === '#hoy'")
    _ir_comer(page)
    page.fill("#buscar", "ranco")
    page.locator("#resultados .result[data-id]", has_text="Ranco").first.click()
    page.wait_for_selector("#editar")
    page.click("#editar")
    page.wait_for_selector("#c-nombre")
    assert page.input_value("#c-marca") == "Colún"
    page.fill("#c-contenido", "300 g")
    page.fill("#c-k", "350")
    page.click("#c-guardar")
    page.wait_for_selector("#sheet:not([hidden]) #gramos")
    f = _propios(page)[0]
    assert f["contenido"] == "300 g" and f["per100"]["k"] == 350 and f["tienda"] is None  # valores cambiados: ya no es de la ficha


def test_queso_colun_ranco(page, chromium_only):
    _perfil_personal(page)
    _ir_comer(page)
    page.fill("#buscar", "queso colun ranco")
    _esperar_productos(page)
    primero = page.locator("#resultados .result.mercado").first.text_content()
    assert "Ranco" in primero and "Colún" in primero and "330 kcal" in primero
    page.fill("#buscar", "COLÚN RANCO QUESO")
    page.wait_for_function("document.querySelector('#resultados .result.mercado')?.textContent.includes('Ranco')")


def test_sin_resultados_ofrece_etiqueta_y_escaner(page, chromium_only):
    _perfil_personal(page)
    _ir_comer(page)
    page.fill("#buscar", "zzqxwv")
    page.wait_for_function("document.querySelector('#estado-busqueda').textContent.includes('Sin resultados')")
    page.wait_for_function("document.querySelector('#no-msg').textContent.includes('No encontramos')")
    assert page.is_visible("#no-etiqueta") and page.is_visible("#no-escanear")
    page.click("#no-escanear")
    page.wait_for_selector("#sheet:not([hidden])")
    assert page.query_selector("#cerrar")


def test_formulario_de_etiqueta_por_porcion(page, chromium_only):
    _perfil_personal(page)
    _ir_comer(page)
    page.fill("#buscar", "galletas de avena caseras")
    page.wait_for_selector("#no-etiqueta:visible")
    page.click("#no-etiqueta")
    page.wait_for_selector("#e-nombre")
    assert page.input_value("#e-nombre") == "galletas de avena caseras"
    page.fill("#e-marca", "Marca Z")
    page.fill("#e-contenido", "200 g")
    page.fill("#e-porcg", "30")
    page.fill("#e-k", "120")
    page.fill("#e-p", "3")
    page.fill("#e-c", "20")
    page.fill("#e-g", "3")
    assert "400 kcal" in page.text_content("#e-equiv")
    # rango: kcal por 100 g sobre 900 -> error y no guarda
    page.fill("#e-k", "400")
    page.click("#e-guardar")
    assert "entre 0 y 900" in page.text_content("#e-err")
    assert _propios(page) == []
    page.fill("#e-k", "120")
    page.click("#e-guardar")
    page.wait_for_selector("#sheet:not([hidden]) #gramos")
    f = _propios(page)[0]
    assert f["id"].startswith("c-") and f["marca"] == "Marca Z" and f["origen"] == "etiqueta"
    assert f["per100"] == {"k": 400, "p": 10, "c": 66.7, "g": 10}
    page.click("#porciones .chip >> text=1 porción")
    assert page.input_value("#gramos") == "30"
    page.click("#agregar")
    page.wait_for_function("location.hash === '#hoy'")
    assert page.is_visible("text=galletas de avena caseras")


def test_formulario_de_etiqueta_por_100_y_aviso(page, chromium_only):
    _perfil_personal(page)
    _ir_comer(page)
    page.fill("#buscar", "algo raro")
    page.wait_for_selector("#no-etiqueta:visible")
    page.click("#no-etiqueta")
    page.wait_for_selector("#e-nombre")
    page.click("#e-modo [data-modo=f100]")
    assert not page.is_visible("#e-porcg")
    page.fill("#e-k", "800")
    page.fill("#e-p", "10")
    page.fill("#e-c", "10")
    page.fill("#e-g", "10")
    assert "no calzan" in page.text_content("#e-aviso")
    page.fill("#e-k", "170")
    page.click("#e-liquido")
    page.click("#e-guardar")
    page.wait_for_selector("#sheet:not([hidden]) #gramos")
    assert "Mililitros" in page.text_content("#sheet label[for=gramos]")
    assert _propios(page)[0]["liquido"] is True


def test_bebida_en_ml(page, chromium_only):
    _perfil_personal(page)
    _ir_comer(page)
    page.fill("#buscar", "coca cola")
    _esperar_productos(page)
    page.locator("#resultados .result.mercado", has_text="Original").first.click()
    page.wait_for_selector("#sheet:not([hidden]) #gramos")
    assert "Mililitros" in page.text_content("#sheet label[for=gramos]")
    page.click("#porciones .chip >> text=1 porción")
    assert page.input_value("#gramos") == "200"
    assert "200 ml" in page.text_content("#preview")
    page.click("#agregar")
    page.wait_for_function("location.hash === '#hoy'")
    assert "200 ml" in page.text_content(".entry")
    assert _diario(page)[0]["unidad"] == "ml"
    # bebida del seed: también en ml
    _ir_comer(page)
    page.fill("#buscar", "cola azucarada")
    page.locator("#resultados .result[data-id]", has_text="cola azucarada").first.click()
    page.wait_for_selector("#sheet:not([hidden]) #gramos")
    assert "Mililitros" in page.text_content("#sheet label[for=gramos]")
    assert "(350 ml)" in page.text_content("#porciones")
    page.fill("#gramos", "350")
    assert "154 kcal" in page.text_content("#preview")
