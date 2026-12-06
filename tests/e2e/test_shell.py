def open_app(page, query="?fake=1", hash_=""):
    page.goto(f"{page.base_url}/index.html{query}{hash_}")
    page.wait_for_selector("#app h1")


def test_carga_sin_errores_y_ruta_por_defecto(page):
    open_app(page, "?fake=1&perfil=1")
    assert page.text_content("#app h1") == "Hoy"
    assert page.get_attribute('.nav a[data-route="hoy"]', "aria-current") == "page"
    assert page.errors == []


def test_nav_cambia_vistas(page):
    open_app(page, "?fake=1&perfil=1")
    for route, title in (("comer", "Comer"), ("perfil", "Tu perfil"), ("hoy", "Hoy")):
        page.click(f'.nav a[data-route="{route}"]')
        page.wait_for_function("t => document.querySelector('#app h1').textContent === t", arg=title)
        assert page.get_attribute(f'.nav a[data-route="{route}"]', "aria-current") == "page"
    assert page.errors == []


def test_nav_objetivos_tactiles_44px(page):
    open_app(page, "?fake=1&perfil=1")
    for a in page.query_selector_all(".nav a"):
        assert a.bounding_box()["height"] >= 44


def test_sin_configuracion_arranca_en_modo_personal(page):
    # Sin Supabase configurado la app no pide cuenta: guarda en el dispositivo y parte por el perfil.
    open_app(page, query="")
    page.wait_for_selector("#form-perfil")
    assert "Cuéntanos de ti" in page.text_content("#app h1")
    assert "Configuración pendiente" not in page.text_content("#app")
    assert page.errors == []
