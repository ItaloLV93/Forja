import pytest


@pytest.fixture
def chromium_only(browser):
    if browser.browser_type.name != "chromium":
        pytest.skip("solo Chromium")


def _perfil_personal(page):
    page.goto(f"{page.base_url}/index.html")
    page.wait_for_selector("#form-perfil")
    page.fill("#f-nombre", "Demo")
    page.check("input[name=sexo][value=h]")
    page.fill("#f-edad", "38")
    page.fill("#f-estatura", "175")
    page.fill("#f-peso", "90")
    page.fill("#f-pesoMeta", "80")
    page.fill("#f-dias", "4")
    page.check("input[name=objetivo][value=bajar]")
    page.click("button[type=submit]")
    # al terminar el perfil se pregunta con qué alimentos armar el plan: aquí se omite
    page.wait_for_selector("#sel-omitir")
    page.click("#sel-omitir")
    page.wait_for_function("location.hash === '#hoy'")
    page.wait_for_selector("text=Hoy")


def _ir_comer(page):
    page.goto(f"{page.base_url}/index.html#comer")
    page.wait_for_function("(e => e && e.textContent !== 'Cargando catálogo…')(document.querySelector('#estado-busqueda'))")


def test_fake_no_muestra_crear(page):
    page.goto(f"{page.base_url}/index.html?fake=1&perfil=1#comer")
    page.wait_for_selector("#buscar")
    assert page.query_selector("#crear-alimento") is None
    assert page.query_selector("button.fav") is None


def test_crear_alimento_y_receta_favorito_y_eliminar(page, chromium_only):
    _perfil_personal(page)
    _ir_comer(page)

    # --- crear alimento ---
    page.click("#crear-alimento")
    page.wait_for_selector("#c-nombre")
    page.fill("#c-nombre", "Sushi de camarón")
    page.fill("#c-p", "8")
    page.fill("#c-c", "30")
    page.fill("#c-g", "5")
    page.click("#c-calc")
    assert page.input_value("#c-k") == "197"
    page.fill("#c-k", "400")
    assert "no calzan" in page.text_content("#c-aviso")
    page.fill("#c-k", "197")
    page.click("#c-guardar")
    # se abre la hoja del alimento recién creado
    page.wait_for_selector("#sheet:not([hidden]) #gramos")
    assert "Sushi de camarón" in page.text_content("#sheet-nombre")
    page.fill("#gramos", "150")
    assert "kcal" in page.text_content("#preview")
    page.click("#agregar")
    page.wait_for_function("location.hash === '#hoy'")
    assert page.is_visible("text=Sushi de camarón")

    # --- buscarlo: chip Propio ---
    _ir_comer(page)
    page.fill("#buscar", "sushi")
    fila = page.locator("li.res-item", has_text="Sushi de camarón")
    assert fila.locator(".propio").count() == 1

    # --- crear receta con 2 ingredientes y peso final ---
    page.fill("#buscar", "")
    page.click("#crear-receta")
    page.wait_for_selector("#r-buscar")
    page.fill("#c-nombre", "Arroz con pollo")
    page.fill("#r-buscar", "arroz blanco")
    page.click("#r-res button.result:has-text('Arroz blanco')")
    page.fill("#r-ings [data-f=g] >> nth=0", "100")
    page.fill("#r-buscar", "pechuga sin piel")
    page.click("#r-res button.result:has-text('Pechuga de pollo sin piel')")
    page.fill("#r-ings [data-f=g] >> nth=1", "200")
    page.fill("#r-peso", "500")
    page.fill("#r-porc", "2")
    page.wait_for_function("document.querySelector('#r-preview').textContent.startsWith('Por 100 g')")
    assert "Por porción (2, 250 g)" in page.text_content("#r-detalle")
    page.click("#c-guardar")
    page.wait_for_selector("#sheet:not([hidden]) #gramos")
    assert "Arroz con pollo" in page.text_content("#sheet-nombre")
    assert page.is_visible("#porciones button:has-text('1 porción (250 g)')")
    page.click("#porciones button")
    assert page.input_value("#gramos") == "250"
    page.click("#cerrar")

    # --- favorito ---
    page.fill("#buscar", "arroz con pollo")
    fav = page.locator("button.fav[aria-label='Favorito: Arroz con pollo']")
    assert fav.get_attribute("aria-pressed") == "false"
    fav.click()
    page.wait_for_selector("button.fav[aria-label='Favorito: Arroz con pollo'][aria-pressed=true]")
    page.fill("#buscar", "")
    page.wait_for_selector("li.res-titulo:has-text('Favoritos')")
    assert page.is_visible("li.res-item:has-text('Arroz con pollo')")
    assert page.is_visible("li.res-titulo:has-text('Usados recientemente')")

    # --- editar y eliminar (segundo toque) ---
    page.click("button.result:has-text('Arroz con pollo')")
    page.wait_for_selector("#editar")
    page.click("#editar")
    page.wait_for_selector("#r-ings [data-f=g]")
    assert page.input_value("#r-peso") == "500"
    page.fill("#r-peso", "400")
    page.click("#c-guardar")
    page.wait_for_selector("#sheet:not([hidden]) #gramos")
    assert page.is_visible("#porciones button:has-text('200 g')")
    page.click("#eliminar")
    assert page.is_visible("#eliminar:has-text('Toca otra vez')")
    page.click("#eliminar")
    page.wait_for_selector("#sheet", state="hidden")
    page.fill("#buscar", "arroz con pollo")
    page.wait_for_function("document.querySelector('#estado-busqueda').textContent.includes('Sin resultados')")
    assert page.query_selector("button.fav[aria-label='Favorito: Arroz con pollo']") is None
    assert page.errors == []
