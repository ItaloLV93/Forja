import datetime

from test_plan import chromium_only, hoy, sembrar  # noqa: F401


def agregar_arroz(page, gramos):
    page.goto(f"{page.base_url}/index.html#comer")
    page.wait_for_function("(e => e && e.textContent !== 'Cargando catálogo…')(document.querySelector('#estado-busqueda'))")
    page.select_option("#comida-sel", "almuerzo")
    page.fill("#buscar", "arroz blanco")
    page.click('button.result[data-id="arroz-blanco"]')
    page.wait_for_selector("#sheet:not([hidden]) #gramos")
    page.fill("#gramos", gramos)
    page.click("#agregar")
    page.wait_for_function("location.hash === '#hoy'")
    page.wait_for_selector('section[data-comida="almuerzo"] .entry')


def test_editar_mover_recargar_y_eliminar(page, chromium_only):
    sembrar(page)
    agregar_arroz(page, "100")
    antes = page.text_content("#kcal-num")
    page.click('section[data-comida="almuerzo"] .entry-edit')
    page.wait_for_selector("#sheet:not([hidden]) #ed-comida")
    assert page.input_value("#gramos") == "100"
    k100 = float(page.get_attribute("#preview", "data-k"))
    page.fill("#gramos", "200")
    k200 = float(page.get_attribute("#preview", "data-k"))
    assert abs(k200 - 2 * k100) < 1
    page.select_option("#ed-comida", "cena")
    page.click("#guardar")
    page.wait_for_selector("#sheet", state="hidden")
    assert page.locator('section[data-comida="almuerzo"] .entry').count() == 0
    assert "200 g" in page.text_content('section[data-comida="cena"] .entry')
    despues = page.text_content("#kcal-num")
    assert int(despues) < int(antes)
    page.reload()
    page.wait_for_selector("#kcal-num")
    page.wait_for_selector('section[data-comida="cena"] .entry')
    assert page.text_content("#kcal-num") == despues
    assert "200 g" in page.text_content('section[data-comida="cena"] .entry')
    # eliminar con doble toque
    page.click('section[data-comida="cena"] .entry-edit')
    page.wait_for_selector("#sheet:not([hidden]) #eliminar")
    page.click("#eliminar")
    assert page.locator('section[data-comida="cena"] .entry').count() == 1
    assert "otra vez" in page.text_content("#eliminar")
    page.click("#eliminar")
    page.wait_for_selector("#sheet", state="hidden")
    assert page.locator('section[data-comida="cena"] .entry').count() == 0
    assert page.errors == []


def test_cambiar_fecha_y_cancelar(page, chromium_only):
    sembrar(page)
    agregar_arroz(page, "100")
    page.click('section[data-comida="almuerzo"] .entry-edit')
    page.wait_for_selector("#sheet:not([hidden]) #ed-fecha")
    page.fill("#gramos", "999")
    page.click("#cancelar")
    page.wait_for_selector("#sheet", state="hidden")
    assert "100 g" in page.text_content('section[data-comida="almuerzo"] .entry')
    ayer = (hoy() - datetime.timedelta(days=1)).isoformat()
    page.click('section[data-comida="almuerzo"] .entry-edit')
    page.wait_for_selector("#sheet:not([hidden]) #ed-fecha")
    page.fill("#ed-fecha", ayer)
    page.click("#guardar")
    page.wait_for_selector("#sheet", state="hidden")
    assert page.locator(".entry").count() == 0
    page.click("#dia-prev")
    page.wait_for_selector('section[data-comida="almuerzo"] .entry')
    assert page.errors == []


def test_fake_no_ofrece_edicion(page):
    page.goto(f"{page.base_url}/index.html?fake=1&perfil=1#hoy")
    page.wait_for_selector("#kcal-num")
    assert page.query_selector(".entry-edit") is None
    assert page.query_selector("#sheet") is None
