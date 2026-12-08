import json
import re

from test_plan import KEY, chromium_only, hoy, perfil, sembrar  # noqa: F401


def datos(page):
    return page.evaluate(f"JSON.parse(localStorage.getItem({json.dumps(KEY)}))")


def test_onboarding_lleva_al_selector_y_la_seleccion_persiste(page, chromium_only):
    page.goto(f"{page.base_url}/index.html")
    page.wait_for_selector("#form-perfil")
    page.fill("#f-nombre", "Demo")
    page.check("input[name=sexo][value=h]")
    for k, v in [("edad", "38"), ("estatura", "175"), ("peso", "90"), ("pesoMeta", "80"), ("dias", "4")]:
        page.fill(f"#f-{k}", v)
    page.check("input[name=objetivo][value=bajar]")
    page.click("button[type=submit]")
    page.wait_for_selector(".sel-chip")
    assert page.evaluate("location.hash") == "#alimentos"
    assert "Alimentos para Desayuno" in page.text_content("#sel-titulo")
    assert page.locator(".sel-grupo").count() >= 6
    # chips con emoji y "Seleccionar todo" por grupo
    assert page.locator(".sel-chip .sel-emoji").first.text_content().strip() != ""
    assert page.locator(".sel-todo").count() >= 6
    # buscador: corte chileno
    page.fill("#sel-buscar", "posta negra")
    page.wait_for_selector('.sel-chip:has-text("Posta negra")')
    page.fill("#sel-buscar", "")
    # desayuno: huevo + avena; almuerzo: posta negra (corte) + arroz + brócoli
    page.fill("#sel-buscar", "huevo entero")
    page.click('.sel-chip:has-text("Huevo entero")')
    page.fill("#sel-buscar", "avena")
    page.locator('.sel-chip:has-text("Avena")').first.click()
    page.fill("#sel-buscar", "")
    page.click('[data-comida="almuerzo"]')
    page.fill("#sel-buscar", "posta negra")
    page.locator('.sel-chip:has-text("Posta negra")').first.click()
    page.fill("#sel-buscar", "")
    page.locator('[data-grupo="verduras"] .sel-todo').click()
    assert page.locator('[data-grupo="verduras"] .sel-chip[aria-pressed="true"]').count() >= 5
    page.locator('[data-grupo="verduras"] .sel-todo').click()  # quitar todo
    assert page.locator('[data-grupo="verduras"] .sel-chip[aria-pressed="true"]').count() == 0
    page.click("#sel-guardar")
    page.wait_for_selector("#plan-body .plan-dia")
    d = datos(page)
    pc = d["planPrefs"]["porComida"]
    assert len(pc["desayuno"]) == 2 and any(i.startswith("c-posta-negra") for i in pc["almuerzo"])
    assert any(f["id"].startswith("c-posta-negra") for f in d["foods"])  # el corte pasó a alimento propio
    # persiste al recargar y se reabre desde Plan
    page.goto(f"{page.base_url}/index.html#plan")
    page.wait_for_selector("#alimentos")
    page.click("#alimentos")
    page.wait_for_selector(".sel-chip")
    assert page.locator('.sel-chip[aria-pressed="true"]').count() == 2
    page.click('[data-comida="almuerzo"]')
    assert page.locator('.sel-chip[aria-pressed="true"]:has-text("Posta negra")').count() == 1
    assert page.errors == []


def test_plan_solo_con_lo_elegido_receta_lista_y_suplementos(page, chromium_only):
    sembrar(page)
    page.goto(f"{page.base_url}/index.html#alimentos")
    page.wait_for_selector(".sel-chip")
    for c in ["desayuno", "almuerzo", "once", "cena", "snack"]:
        page.click(f'[data-comida="{c}"]')
        page.click("#sel-sugerir")
    page.click("#sel-guardar")
    page.wait_for_selector("#propuesta [data-aceptar-todo]")
    permitidos = datos(page)["planPrefs"]["porComida"]
    page.click("[data-aceptar-todo]")
    page.wait_for_function("!document.querySelector('#propuesta')")
    plan = datos(page)["plan"]
    assert len(plan) >= 1
    for dia in plan.values():
        for comida, items in dia.items():
            for it in items:
                assert it["food_id"] in permitidos[comida], (comida, it["food_id"])
                assert it["gramos"] % 5 == 0
    # receta en la tarjeta y en el detalle
    linea = page.locator(".plan-receta").first
    assert len(linea.text_content().strip()) > 10
    page.locator("[data-detalle]").first.click()
    page.wait_for_selector("#cd-sheet")
    assert page.locator("#cd-sheet .cd-pasos li").count() >= 3
    assert page.locator("#cd-sheet .cd-macro").count() == 4
    page.click("#cd-cerrar")
    # suplementos: vitaminas con dosis y aviso
    d = datos(page)
    d["suplementos"] = [{"id": "u-a", "nombre": "Creatina", "dosis": "5 g"}, {"id": "u-b", "nombre": "Magnesio", "dosis": "1 cápsula"}]
    page.evaluate(f"v => localStorage.setItem({json.dumps(KEY)}, v)", json.dumps(d))
    page.reload()
    page.wait_for_selector("#plan-body .plan-dia")
    page.click("#tab-compras")
    page.wait_for_selector("#compras .compra-item")
    assert page.locator(".compra-seccion").count() >= 4
    assert "estimado referencial" in page.text_content("#compras")
    assert re.search(r"Precios referenciales de \d\d-\d\d-\d{4}", page.text_content("#compras-aviso"))
    sup = page.locator('.compra-seccion[data-seccion="suplementos"]')
    assert "35 g" in sup.text_content() and "7 cápsulas" in sup.text_content()
    assert sup.locator(".compra-sinp").count() >= 1  # magnesio sin precio
    assert page.locator("#compra-parcial").count() == 1
    assert page.locator("#compra-total b").text_content().startswith("$")
    # casillas persistentes
    c = page.locator(".compra-item input[data-clave]").nth(2)
    clave = c.get_attribute("data-clave")
    c.check()
    page.wait_for_function("k => JSON.parse(localStorage.getItem('forja:local:v1')).compras.checks[k] === true", arg=clave)
    page.reload()
    page.wait_for_selector("#plan-body .plan-dia")
    page.click("#tab-compras")
    page.wait_for_selector("#compras .compra-item")
    assert page.locator(f'input[data-clave="{clave}"]').is_checked()
    assert page.errors == []


def test_comer_y_agregar_no_muestran_precios(page, chromium_only):
    sembrar(page)
    page.goto(f"{page.base_url}/index.html#comer")
    page.wait_for_function("(e => e && e.textContent !== 'Cargando catálogo…')(document.querySelector('#estado-busqueda'))")
    for q in ["pollo", "posta negra", "arroz", "salmón"]:
        page.fill("#buscar", q)
        page.wait_for_selector("#resultados .result")
        txt = page.text_content("#resultados")
        assert "$" not in txt and "CLP" not in txt, q
    page.locator("#resultados .result[data-id]").first.click()
    page.wait_for_selector("#sheet:not([hidden]) #gramos")
    assert "$" not in page.text_content("#sheet")
    # agregar desde el plan
    page.goto(f"{page.base_url}/index.html#plan")
    page.wait_for_selector("#plan-body .plan-dia")
    page.locator("[data-agregar='almuerzo']").first.click()
    page.wait_for_selector("#buscar")
    page.fill("#buscar", "merluza")
    page.wait_for_selector("#resultados .result")
    assert "$" not in page.text_content("#app")
    assert page.errors == []
