from test_shell import open_app

IPHONE_UA = ("Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 "
             "(KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1")


def test_manifest_standalone_con_iconos(page):
    open_app(page, "?fake=1&perfil=1")
    href = page.get_attribute('link[rel="manifest"]', "href")
    assert not href.startswith("/")
    m = page.evaluate("h => fetch(h).then(r => r.json())", href)
    assert m["display"] == "standalone"
    sizes = {i["sizes"] for i in m["icons"]}
    assert {"192x192", "512x512"} <= sizes
    assert any(i.get("purpose") == "maskable" for i in m["icons"])


def test_service_worker_registra_y_funciona_offline(page):
    open_app(page, "?fake=1&perfil=1")
    if page.evaluate("'serviceWorker' in navigator") is False:
        raise AssertionError("sin serviceWorker")
    page.evaluate("navigator.serviceWorker.ready.then(() => true)")
    page.reload()  # ya controlada por el SW: cachea lo cargado en runtime
    page.wait_for_selector("#app h1")
    page.wait_for_function("navigator.serviceWorker.controller !== null")
    page.context.set_offline(True)
    page.reload()
    page.wait_for_selector(".nav a[data-route=hoy]", state="visible")
    banner = page.locator(".offline-banner")
    assert banner.is_visible()
    assert "Sin conexión: mostrando lo guardado" in banner.text_content()
    page.context.set_offline(False)
    page.wait_for_selector(".offline-banner", state="hidden")


def test_instalar_en_iphone_muestra_pasos(browser, base_url):
    ctx = browser.new_context(user_agent=IPHONE_UA, viewport={"width": 390, "height": 844})
    pg = ctx.new_page()
    pg.route("**/*", lambda r: r.abort() if any(h in r.request.url for h in ("fonts.g", "esm.sh", ".supabase.co")) else r.continue_())
    pg.goto(f"{base_url}/index.html?fake=1&perfil=1#instalar")
    pg.wait_for_selector(".instalar")
    txt = pg.text_content(".instalar")
    assert "Compartir" in txt and "Agregar a pantalla de inicio" in txt
    ctx.close()


def test_perfil_enlaza_a_instalar(page):
    open_app(page, "?fake=1&perfil=1", "#perfil")
    page.click("text=Instalar en tu teléfono")
    page.wait_for_selector(".instalar")
    assert page.errors == []
