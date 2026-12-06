import re

URL = "?fake=1&perfil=1"


def abrir_hoy(page):
    page.goto(f"{page.base_url}/index.html{URL}#hoy")
    page.wait_for_selector("#kcal-num")


def agregar_en(page, comida):
    page.click(f'button.agregar[data-comida="{comida}"]')
    page.wait_for_function("location.hash === '#comer'")
    page.wait_for_function("(e => e && e.textContent !== 'Cargando catálogo…')(document.querySelector('#estado-busqueda'))")


def buscar_y_abrir(page, texto, nombre):
    page.fill("#buscar", texto)
    page.click(f'button.result:has-text("{nombre}")')
    page.wait_for_selector("#sheet:not([hidden]) #gramos")


def metodo(page, label):
    page.click(f'#f-metodo button:has-text("{label}")')


def seg(page, name, value):
    page.click(f'#f-{name} input[value="{value}"]', force=True)


def preview(page):
    return page.text_content("#preview")


def disco_h(page, macro):
    return float(page.get_attribute(f'.meter i[data-macro="{macro}"]', "data-pct"))


def test_flujo_pechuga_completo(page):
    abrir_hoy(page)
    assert page.text_content("#app h1") == "Hoy"
    assert page.text_content("#kcal-num") == "2400"
    assert "kcal disponibles de 2400" in page.text_content("#kcal-txt")
    assert page.text_content("#m-p") == "0 / 190 g"
    h_antes = disco_h(page, "p")

    agregar_en(page, "almuerzo")
    assert page.evaluate("document.activeElement.id") == "buscar"
    assert page.input_value("#comida-sel") == "almuerzo"
    buscar_y_abrir(page, "pechuga", "Pechuga de pollo")
    # 2. chips de métodos de ave
    chips = [t.strip() for t in page.locator("#f-metodo button").all_text_contents()]
    assert chips == ["Crudo", "Hervido / cocido", "A la plancha", "Asado / al horno", "A la parrilla",
                     "Frito", "Apanado y frito", "Guisado", "Microondas"]
    # 3-4. plancha + ya preparado + 200 g -> 60 g proteína, estimado
    metodo(page, "A la plancha")
    seg(page, "pesado", "preparado")
    page.fill("#gramos", "200")
    assert "60 g proteína" in preview(page)
    assert preview(page).startswith("200 g → ")
    assert page.text_content("#origen") == "estimado · rendimiento de cocción"
    # 5. pesado crudo -> 45 g
    seg(page, "pesado", "crudo")
    assert "45 g proteína" in preview(page)
    g_sin = float(page.get_attribute("#preview", "data-g"))
    # 6. aceite 1 cda -> grasa +13 g
    seg(page, "aceite", "cda")
    g_con = float(page.get_attribute("#preview", "data-g"))
    assert abs((g_con - g_sin) - 13) < 0.11
    m = re.search(r"(\d+) g grasa", preview(page))
    assert int(m.group(1)) == round(g_con)
    # 7. agregar -> aparece en Almuerzo, totales y disco suben
    assert page.text_content("#agregar") == "Agregar a Almuerzo"
    page.click("#agregar")
    page.wait_for_function("location.hash === '#hoy'")
    page.wait_for_selector('section[data-comida="almuerzo"] .entry')
    entry = page.text_content('section[data-comida="almuerzo"] .entry')
    assert "Pechuga de pollo cruda" in entry
    assert "200 g" in entry
    assert "plancha · pesado crudo" in entry
    assert page.locator('section[data-comida="desayuno"] .entry').count() == 0
    assert page.text_content("#m-p") == "45 / 190 g"
    kcal = 240 + 117  # 200 g crudo (240) + 13 g aceite (117)
    assert page.text_content("#kcal-num") == str(2400 - kcal)
    assert disco_h(page, "p") > h_antes
    # 8. reabrir pechuga: preselecciona último pesado como (crudo) y método (plancha)
    agregar_en(page, "cena")
    buscar_y_abrir(page, "pechuga", "Pechuga de pollo")
    assert page.get_attribute('#f-metodo button:has-text("A la plancha")', "aria-pressed") == "true"
    assert page.is_checked('#f-pesado input[value="crudo"]')
    page.click("#cerrar")
    # 9. leche: sin chips de método ni "¿Cómo lo pesaste?"
    buscar_y_abrir(page, "leche", "Leche descremada")
    assert page.locator("#f-metodo").count() == 0
    assert page.locator("#f-pesado").count() == 0
    assert page.locator("#f-aceite").count() == 0
    page.fill("#gramos", "200")
    assert preview(page) == "200 g → 70 kcal · 7 g proteína · 10 g carb · 0 g grasa"
    assert page.text_content("#origen") == "medido · USDA"
    assert page.errors == []


def test_pechuga_horno_es_medido(page):
    abrir_hoy(page)
    agregar_en(page, "cena")
    buscar_y_abrir(page, "pechuga", "Pechuga de pollo")
    metodo(page, "Asado / al horno")
    seg(page, "pesado", "preparado")
    page.fill("#gramos", "100")
    assert page.text_content("#origen") == "medido · USDA"
    assert "31 g proteína" in preview(page)
    assert page.locator("#f-aceite").count() == 1


def test_aceite_solo_en_metodos_con_grasa_y_se_reinicia(page):
    abrir_hoy(page)
    agregar_en(page, "cena")
    buscar_y_abrir(page, "pechuga", "Pechuga de pollo")
    metodo(page, "A la plancha")
    seg(page, "pesado", "preparado")
    page.fill("#gramos", "100")
    seg(page, "aceite", "cda")
    metodo(page, "Hervido / cocido")
    assert page.locator("#f-aceite").count() == 0
    hervido = float(page.get_attribute("#preview", "data-g"))
    assert hervido < 5  # sin aceite oculto
    metodo(page, "Crudo")
    assert page.locator("#f-pesado").count() == 0


def test_gramos_invalidos_deshabilitan_agregar(page):
    abrir_hoy(page)
    agregar_en(page, "snack")
    buscar_y_abrir(page, "manzana", "Manzana")
    assert page.is_disabled("#agregar")
    for bad in ("0", "-5", "5001", "abc"):
        page.fill("#gramos", bad)
        assert page.is_disabled("#agregar"), bad
        assert "NaN" not in preview(page)
    page.fill("#gramos", "150,5")
    assert page.is_enabled("#agregar")
    assert preview(page).startswith("150,5 g → ")


def test_porciones_fijan_gramos(page):
    abrir_hoy(page)
    agregar_en(page, "desayuno")
    buscar_y_abrir(page, "huevo", "Huevo")
    page.click('#porciones button:has-text("1 unidad (50 g)")')
    assert page.input_value("#gramos") == "50"
    assert preview(page).startswith("50 g → ")


def test_alimento_listo_se_registra_tal_cual(page):
    abrir_hoy(page)
    agregar_en(page, "almuerzo")
    buscar_y_abrir(page, "atun", "Atún en lata al agua")
    assert page.locator("#f-metodo").count() == 0
    assert page.locator("#f-pesado").count() == 0
    assert "Tal cual" in page.text_content("#f-listo")
    page.fill("#gramos", "100")
    assert preview(page).startswith("100 g → 116 kcal")


def test_porcion_fija_como_se_peso(page):
    abrir_hoy(page)
    agregar_en(page, "desayuno")
    buscar_y_abrir(page, "avena", "Avena")
    # por defecto: hervido, pesado ya preparado
    assert page.get_attribute('#f-metodo button:has-text("Hervido / cocido")', "aria-pressed") == "true"
    assert page.is_checked('#f-pesado input[value="preparado"]')
    page.click('#porciones button:has-text("4 cucharadas (30 g)")')
    assert page.is_checked('#f-pesado input[value="crudo"]')
    assert preview(page).startswith("30 g → 117 kcal")
    page.click('#porciones button:has-text("1 taza cocida (234 g)")')
    assert page.is_checked('#f-pesado input[value="preparado"]')
    # 234 g cocidos / 2,5 = 93,6 g secos -> 364 kcal
    assert preview(page).startswith("234 g → 364 kcal")


def test_eliminar_entrada_actualiza_totales(page):
    abrir_hoy(page)
    agregar_en(page, "desayuno")
    buscar_y_abrir(page, "leche", "Leche descremada")
    page.fill("#gramos", "200")
    page.click("#agregar")
    page.wait_for_selector('section[data-comida="desayuno"] .entry')
    assert page.text_content("#kcal-num") == "2330"
    page.click('section[data-comida="desayuno"] .del')
    page.wait_for_function("(e => e && e.textContent === '2400')(document.querySelector('#kcal-num'))")
    assert page.locator(".entry").count() == 0
    assert page.text_content("#m-p") == "0 / 190 g"


def test_agua_mas_menos_persiste(page):
    abrir_hoy(page)
    assert "0 / 12 vasos" in page.text_content("#agua-val")
    assert page.is_disabled("#agua-menos")
    page.click("#agua-mas")
    page.click("#agua-mas")
    page.click("#agua-mas")
    page.click("#agua-menos")
    assert "2 / 12 vasos" in page.text_content("#agua-val")
    assert page.text_content("#agua-l") == "0,5 L"
    page.wait_for_timeout(100)
    page.click('.nav a[data-route="perfil"]')
    page.wait_for_function("document.querySelector('#app h1').textContent === 'Tu perfil'")
    page.click('.nav a[data-route="hoy"]')
    page.wait_for_selector("#agua-val")
    assert "2 / 12 vasos" in page.text_content("#agua-val")


def test_navegacion_de_dias(page):
    abrir_hoy(page)
    assert page.is_disabled("#dia-next")
    page.click("#dia-prev")
    page.wait_for_function("document.querySelector('#dia-titulo').textContent === 'Ayer'")
    assert page.is_enabled("#dia-next")
    page.click("#dia-prev")
    t = page.text_content("#dia-titulo")
    assert re.fullmatch(r"(Lunes|Martes|Miércoles|Jueves|Viernes|Sábado|Domingo) \d\d-\d\d-\d{4}", t), t
    # agregar en un día pasado lo deja en ese día
    agregar_en(page, "cena")
    buscar_y_abrir(page, "leche", "Leche descremada")
    page.fill("#gramos", "100")
    page.click("#agregar")
    page.wait_for_selector('section[data-comida="cena"] .entry')
    assert page.text_content("#dia-titulo") == t
    page.click("#dia-next")
    page.click("#dia-next")
    page.wait_for_function("document.querySelector('#dia-titulo').textContent === 'Hoy'")
    page.wait_for_selector("#kcal-num")
    assert page.locator(".entry").count() == 0


def test_layout_sin_desborde_horizontal_390(page):
    abrir_hoy(page)
    agregar_en(page, "almuerzo")
    buscar_y_abrir(page, "pechuga", "Pechuga de pollo")
    metodo(page, "A la plancha")
    page.fill("#gramos", "200")
    page.click("#agregar")
    page.wait_for_selector('section[data-comida="almuerzo"] .entry')
    assert page.evaluate("document.documentElement.scrollWidth") <= 390
    agregar_en(page, "cena")
    buscar_y_abrir(page, "pechuga", "Pechuga de pollo")
    metodo(page, "Apanado y frito")
    assert page.evaluate("document.documentElement.scrollWidth") <= 390
    for b in page.query_selector_all("#sheet button, #sheet .seg span"):
        if b.is_visible():
            assert b.bounding_box()["height"] >= 44


def test_comer_desde_nav_usa_comida_por_hora(page):
    abrir_hoy(page)
    page.click('.nav a[data-route="comer"]')
    page.wait_for_function("document.querySelector('#app h1').textContent === 'Comer'")
    esperado = page.evaluate("""() => {
      const h = Number(new Intl.DateTimeFormat('en-GB', {timeZone: 'America/Santiago', hour: '2-digit', hourCycle: 'h23'}).format(new Date())) % 24;
      return h < 11 ? 'desayuno' : h < 16 ? 'almuerzo' : h < 21 ? 'cena' : 'snack';
    }""")
    assert page.input_value("#comida-sel") == esperado


def test_agua_falla_relee_servidor(page):
    abrir_hoy(page)
    page.evaluate("window.__forjaFake.setDelay(600)")
    page.click("#agua-mas")
    page.wait_for_function("window.__forjaFake.water()[Object.keys(window.__forjaFake.water())[0]] === 1")
    page.evaluate("window.__forjaFake.failNext('water.set')")
    # tres clics rápidos: la primera escritura falla, lo pendiente se descarta y se relee el servidor
    page.click("#agua-mas")
    page.click("#agua-mas")
    page.click("#agua-mas")
    page.wait_for_selector(".hoy-err:has-text('Algo falló')")
    page.wait_for_timeout(700)  # ninguna escritura pendiente llega después de la relectura
    servidor = page.evaluate("Object.values(window.__forjaFake.water())[0]")
    assert servidor == 1
    assert "1 / 12 vasos" in page.text_content("#agua-val")
    # luego sigue funcionando y persiste
    page.click("#agua-mas")
    page.wait_for_function("Object.values(window.__forjaFake.water())[0] === 2")
    assert "2 / 12 vasos" in page.text_content("#agua-val")


def test_entrada_estimada_muestra_marca(page):
    abrir_hoy(page)
    agregar_en(page, "almuerzo")
    buscar_y_abrir(page, "pechuga", "Pechuga de pollo")
    metodo(page, "A la plancha")
    seg(page, "pesado", "preparado")
    page.fill("#gramos", "100")
    page.click("#agregar")
    page.wait_for_selector('section[data-comida="almuerzo"] .entry')
    assert page.locator('section[data-comida="almuerzo"] .chip-sm.est').text_content() == "estimado"
    agregar_en(page, "cena")
    buscar_y_abrir(page, "leche", "Leche descremada")
    page.fill("#gramos", "100")
    page.click("#agregar")
    page.wait_for_selector('section[data-comida="cena"] .entry')
    assert page.locator('section[data-comida="cena"] .chip-sm.est').count() == 0


def test_papa_frita_pesada_cruda_suma_grasa(page):
    abrir_hoy(page)
    agregar_en(page, "cena")
    buscar_y_abrir(page, "papa", "Papa")
    metodo(page, "Frito")
    seg(page, "pesado", "crudo")
    page.fill("#gramos", "200")
    g = float(page.get_attribute("#preview", "data-g"))
    assert abs(g - (0.2 + 14 * 200 * 0.55 / 100)) < 0.06
    assert page.text_content("#origen").startswith("estimado")


def test_hoja_bloquea_scroll_y_no_enfoca_buscador_al_cerrar(page):
    abrir_hoy(page)
    agregar_en(page, "cena")
    buscar_y_abrir(page, "pechuga", "Pechuga de pollo")
    assert page.evaluate("document.body.style.overflow") == "hidden"
    page.click("#cerrar")
    assert page.evaluate("document.body.style.overflow") == ""
    assert page.evaluate("document.activeElement.id") != "buscar"
    assert page.evaluate("document.activeElement.classList.contains('result')")
    # al agregar (navega a #hoy) también se libera
    page.click('button.result:has-text("Pechuga de pollo")')
    page.fill("#gramos", "100")
    page.click("#agregar")
    page.wait_for_function("location.hash === '#hoy'")
    page.wait_for_selector(".entry")
    assert page.evaluate("document.body.style.overflow") == ""


def test_aria_live_solo_en_kcal_y_medidores(page):
    abrir_hoy(page)
    ids = page.evaluate("[...document.querySelectorAll('#app [aria-live]')].map(e => e.id)")
    assert sorted(ids) == ["kcal-card", "meters"]


def test_medianoche_hoy_pasa_al_dia_nuevo(page):
    page.clock.install(time="2026-11-23T02:58:00Z")  # 23:58 del 22-11 en Santiago
    abrir_hoy(page)
    agregar_en(page, "snack")
    buscar_y_abrir(page, "leche", "Leche descremada")
    page.fill("#gramos", "100")
    page.click("#agregar")
    page.wait_for_selector('section[data-comida="snack"] .entry')
    assert page.text_content("#dia-titulo") == "Hoy"
    page.clock.fast_forward("05:00")  # 00:03 del 23-11
    page.click('.nav a[data-route="perfil"]')
    page.wait_for_function("document.querySelector('#app h1').textContent === 'Tu perfil'")
    page.click('.nav a[data-route="hoy"]')
    page.wait_for_selector("#kcal-num")
    assert page.text_content("#dia-titulo") == "Hoy"
    assert page.locator(".entry").count() == 0
    assert page.is_disabled("#dia-next")
    page.click("#dia-prev")
    page.wait_for_function("document.querySelector('#dia-titulo').textContent === 'Ayer'")
    page.wait_for_selector(".entry")
