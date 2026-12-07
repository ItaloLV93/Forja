import json

from test_crear import _perfil_personal, _ir_comer, chromium_only  # noqa: F401


def _datos(page):
    return json.loads(page.evaluate("localStorage.getItem('forja:local:v1')"))


def _abrir_producto(page, consulta, texto):
    page.fill("#buscar", consulta)
    page.wait_for_selector("#resultados .result.mercado")
    page.locator("#resultados .result.mercado", has_text=texto).first.click()
    page.wait_for_selector("#sheet:not([hidden]) #gramos")


def test_catalogo_ampliado_busquedas(page, chromium_only):
    _perfil_personal(page)
    _ir_comer(page)
    page.fill("#buscar", "avena quaker")
    page.wait_for_selector("#resultados .result.mercado")
    primero = page.locator("#resultados .result.mercado").first.text_content()
    assert "Avena" in primero and "Quaker" in primero and "En crudo (seco)" in primero
    page.fill("#buscar", "proteina whey")
    page.wait_for_function("document.querySelector('#resultados .result.mercado')?.textContent.toLowerCase().includes('whey')")
    assert page.locator("#resultados .result.mercado", has_text="Whey").count() >= 5
    page.fill("#buscar", "leche colun")
    page.wait_for_function("document.querySelector('#resultados .result.mercado')?.textContent.includes('Colún')")
    t = page.locator("#resultados .result.mercado").first.text_content()
    assert "Leche" in t and "Colún" in t and "chip-sm estado" not in page.inner_html("#resultados .result.mercado >> nth=0")
    assert page.errors == []


def test_filtro_por_estado_en_el_buscador(page, chromium_only):
    _perfil_personal(page)
    _ir_comer(page)
    page.fill("#buscar", "pollo crudo")
    page.wait_for_selector("#resultados .result.mercado")
    page.wait_for_timeout(200)
    mercado = page.locator("#resultados .result.mercado")
    assert mercado.count() >= 3
    for i in range(3):
        t = mercado.nth(i).text_content()
        assert "Pollo" in t and ">Cocido<" not in mercado.nth(i).inner_html()
    page.fill("#buscar", "cocido")
    page.wait_for_function("document.querySelector('#resultados .result.mercado .chip-sm.estado')?.textContent === 'Cocido'")
    chips = page.locator("#resultados .result.mercado .chip-sm.estado").all_text_contents()
    assert chips and set(chips) == {"Cocido"}
    # el catálogo base también filtra: "crudo" muestra alimentos sin cocer y no rompe "pollo"
    page.fill("#buscar", "pechuga")
    page.wait_for_selector("#resultados .result")
    assert "Pechuga" in page.text_content("#resultados")


def test_estado_en_hoja_aviso_seco_y_leyenda_tienda(page, chromium_only):
    _perfil_personal(page)
    _ir_comer(page)
    _abrir_producto(page, "espirales carozzi", "Pasta Espiral")
    assert "En crudo (seco)" in page.text_content("#f-estado")
    assert "Valores del producto seco, tal como viene en el paquete." in page.text_content("#f-aviso-seco")
    assert "Datos de la ficha de Jumbo; verifica tu envase." in page.text_content("#f-tienda")
    page.click("#cerrar")
    # producto de Open Food Facts
    _abrir_producto(page, "avena instantanea nuestra cocina", "Nuestra Cocina")
    leyenda = page.text_content("#f-tienda")
    assert "Datos de Open Food Facts (aportados por usuarios); verifica tu envase." in leyenda
    assert "ficha de" not in leyenda
    page.click("#cerrar")
    # tienda de suplementos
    _abrir_producto(page, "whey gold standard cookies", "Optimum")
    assert "Datos de la ficha de All Nutrition; verifica tu envase." in page.text_content("#f-tienda")
    assert page.query_selector("#f-aviso-seco") is None and page.query_selector("#f-estado") is None
    assert page.errors == []


def test_pesado_cocido_se_convierte_a_crudo_y_queda_en_diario(page, chromium_only):
    _perfil_personal(page)
    _ir_comer(page)
    _abrir_producto(page, "espirales carozzi", "Pasta Espiral")
    # pasta seca: por defecto hervido y pesado cocido, selector "Pesado: Crudo (seco) / Cocido"
    assert "Pesado" in page.text_content("#f-pesado legend")
    assert page.is_checked('#f-pesado input[value="preparado"]')
    assert "Crudo (seco)" in page.text_content("#f-pesado") and "Cocido" in page.text_content("#f-pesado")
    page.fill("#gramos", "150")
    assert page.text_content("#equiv").strip() == "150 g cocido ≈ 65 g crudo"
    assert "220 kcal" in page.text_content("#preview")  # 338 kcal/100 g * 65,2 g de pasta seca
    page.click('#f-pesado input[value="crudo"]', force=True)
    assert page.text_content("#equiv").strip() == "150 g crudo ≈ 345 g cocido"
    assert "507 kcal" in page.text_content("#preview")
    page.click('#f-pesado input[value="preparado"]', force=True)
    page.click("#agregar")
    page.wait_for_function("location.hash === '#hoy'")
    entrada = page.locator(".entry").first
    txt = entrada.text_content()
    assert "150 g" in txt and "pesado cocido" in txt and "Cocido" in txt
    e = _datos(page)["diary"][0]
    assert e["estado"] == "cocido" and e["pesado_como"] == "preparado" and e["metodo"] == "hervido"
    assert 218 <= e["macros"]["k"] <= 222
    f = [x for x in _datos(page)["foods"] if x["nombre"].startswith("Pasta Espiral")][0]
    assert f["estado"] == "crudo" and f["rend"] == 2.3 and f["listo"] is False
    # editar la entrada: pesado crudo da otro estado y chip "En crudo (seco)"
    entrada.click()
    page.wait_for_selector("#sheet:not([hidden]) #guardar")
    page.click('#f-pesado input[value="crudo"]', force=True)
    page.fill("#gramos", "80")
    page.click("#guardar")
    page.wait_for_function("document.querySelector('.entry')?.textContent.includes('En crudo (seco)')")
    e = _datos(page)["diary"][0]
    assert e["estado"] == "crudo" and e["seco"] is True and 270 <= e["macros"]["k"] <= 271
    assert page.errors == []


def test_alimento_en_crudo_sin_rendimiento_no_ofrece_conversion(page, chromium_only):
    _perfil_personal(page)
    _ir_comer(page)
    _abrir_producto(page, "avena tradicional quaker", "Avena Tradicional")
    assert "En crudo (seco)" in page.text_content("#f-estado")
    assert page.query_selector("#f-aviso-seco")
    page.fill("#gramos", "40")
    assert page.text_content("#equiv").strip() == ""
    assert "161 kcal" in page.text_content("#preview")  # 402 kcal/100 g * 40 g, tal cual


def test_formulario_de_etiqueta_con_estado(page, chromium_only):
    _perfil_personal(page)
    _ir_comer(page)
    page.fill("#buscar", "fideos finos de la casa")
    page.wait_for_selector("#no-etiqueta:visible")
    page.click("#no-etiqueta")
    page.wait_for_selector("#e-estado")
    page.select_option("#e-estado", "crudo")
    page.click("#e-modo [data-modo=f100]")
    for sel, v in (("#e-k", "350"), ("#e-p", "12"), ("#e-c", "72"), ("#e-g", "1,5")):
        page.fill(sel, v)
    page.click("#e-guardar")
    page.wait_for_selector("#sheet:not([hidden]) #gramos")
    assert "En crudo (seco)" in page.text_content("#f-estado")
    f = _datos(page)["foods"][0]
    assert f["estado"] == "crudo" and f["listo"] is False and f["rend"] == 2.3
    page.fill("#gramos", "100")
    assert "cocido ≈" in page.text_content("#equiv")
    # editar el alimento propio: el selector trae el estado y se puede cambiar
    page.click("#editar")
    page.wait_for_selector("#c-estado")
    assert page.input_value("#c-estado") == "crudo"
    page.select_option("#c-estado", "cocido")
    assert page.get_attribute("#c-cocina", "aria-pressed") == "false"
    page.click("#c-guardar")
    page.wait_for_selector("#sheet:not([hidden]) #gramos")
    f = _datos(page)["foods"][0]
    assert f["estado"] == "cocido" and f["listo"] is True
    assert "Cocido" in page.text_content("#f-estado")
    assert page.errors == []


def test_respaldo_antiguo_sin_estado_sigue_funcionando(page, chromium_only):
    _perfil_personal(page)
    d = _datos(page)
    d["foods"] = [
        {"id": "c-pollo-viejo", "nombre": "Pollo viejo", "categoria": "ave", "listo": False, "per100": {"k": 120, "p": 22, "c": 0, "g": 3},
         "porciones": [], "sinonimos": [], "variantes": [], "rend": None, "seccion_compra": "carniceria", "visibilidad": "privado", "fuente": "Propio", "verificado": False},
        {"id": "c-galleta-vieja", "nombre": "Galleta vieja", "categoria": "snack", "listo": True, "per100": {"k": 450, "p": 6, "c": 70, "g": 15},
         "porciones": [], "sinonimos": [], "variantes": [], "rend": None, "seccion_compra": "almacen", "visibilidad": "privado", "fuente": "Propio", "verificado": False},
    ]
    hoy = page.evaluate("new Intl.DateTimeFormat('en-CA', {timeZone: 'America/Santiago'}).format(new Date())")
    d["diary"] = [{"id": "l1", "user_id": "x", "created_at": f"{hoy}T12:00:00.000Z", "fecha": hoy, "comida": "almuerzo", "food_id": "c-pollo-viejo",
                   "nombre": "Pollo viejo", "metodo": "plancha", "pesado_como": "crudo", "gramos": 150, "aceite": "nada",
                   "macros": {"k": 180, "p": 33, "c": 0, "g": 4.5}, "origen": "estimado"}]
    page.evaluate("v => localStorage.setItem('forja:local:v1', v)", json.dumps(d))
    page.reload()
    page.wait_for_selector(".entry")
    txt = page.text_content(".entry")
    assert "Pollo viejo" in txt and "plancha · pesado crudo" in txt and "180" in txt
    assert page.locator(".entry .chip-sm.estado").count() == 0  # entrada antigua: sin estado guardado, sin chip inventado
    _ir_comer(page)
    page.fill("#buscar", "viejo")
    page.wait_for_selector("#resultados .result[data-id]")
    pollo = page.locator("#resultados .result[data-id]", has_text="Pollo viejo").first
    assert "Crudo" in pollo.text_content()  # estado deducido de listo=false + categoría
    assert "chip-sm estado" not in page.locator("#resultados .result[data-id]", has_text="Galleta vieja").first.inner_html()
    pollo.click()
    page.wait_for_selector("#sheet:not([hidden]) #gramos")
    assert "Crudo" in page.text_content("#f-estado") and page.query_selector("#f-aviso-seco") is None
    page.fill("#gramos", "100")
    page.click("#agregar")
    page.wait_for_function("location.hash === '#hoy'")
    page.wait_for_function("document.querySelectorAll('.entry').length === 2")
    assert page.errors == []
