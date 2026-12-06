import datetime
import json
from zoneinfo import ZoneInfo

import pytest

KEY = "forja:local:v1"
FAVS = [
    "pechuga-de-pollo-sin-piel", "posta-rosada", "salmon", "merluza", "lentejas", "garbanzos", "huevo-entero", "arroz-blanco", "papa",
    "fideos-secos", "yogur-griego-natural", "marraqueta", "platano", "manzana", "brocoli", "tomate", "palta-hass", "avena", "queso-cottage",
]


@pytest.fixture
def chromium_only(browser):
    if browser.browser_type.name != "chromium":
        pytest.skip("solo Chromium")


def hoy():
    return datetime.datetime.now(ZoneInfo("America/Santiago")).date()


def perfil():
    return {
        "id": "local", "nombre": "Demo", "sexo": "h", "edad": 38, "estatura_cm": 175, "peso_ini": 85, "peso_meta": 80,
        "dias": 4, "objetivo": "bajar", "ajuste_pct": 20, "prot_gkg": 2, "agua_l": 3,
        "metas": {"k": 2300, "p": 160, "c": 230, "g": 70}, "pesado_pref": {},
    }


def sembrar(page):
    data = {"profile": perfil(), "diary": [], "water": {}, "seq": 0, "foods": [], "favs": FAVS, "weights": [], "measures": []}
    page.add_init_script(
        f"if (!localStorage.getItem({json.dumps(KEY)})) localStorage.setItem({json.dumps(KEY)}, {json.dumps(json.dumps(data))});"
    )


def ir_plan(page, semana_siguiente=False):
    page.goto(f"{page.base_url}/index.html#plan")
    page.wait_for_selector("#plan-body .plan-dia")
    if semana_siguiente:
        page.click("#sem-next")
        page.wait_for_function("document.querySelectorAll('#plan-body .plan-dia').length === 7")
        page.wait_for_function("(t => t.textContent.length > 0)(document.querySelector('#sem-titulo'))")


def agregar(page, fecha_idx, comida, busqueda, id_, gramos):
    card = page.locator("#plan-body .plan-dia").nth(fecha_idx)
    card.locator(f'[data-agregar="{comida}"]').click()
    page.wait_for_selector("#volver-plan")
    page.wait_for_function("(e => e && e.textContent !== 'Cargando catálogo…')(document.querySelector('#estado-busqueda'))")
    page.fill("#buscar", busqueda)
    page.click(f'button.result[data-id="{id_}"]')
    page.wait_for_selector("#sheet:not([hidden]) #gramos")
    page.fill("#gramos", gramos)
    assert "Agregar al plan de" in page.text_content("#agregar")
    page.click("#agregar")
    page.wait_for_function("location.hash === '#plan'")
    page.wait_for_selector("#plan-body .plan-dia")


def total_k(page, idx):
    return int(page.locator("#plan-body .plan-dia").nth(idx).locator(".plan-total").get_attribute("data-k"))


def test_fake_no_ofrece_plan(page):
    page.goto(f"{page.base_url}/index.html?fake=1&perfil=1#plan")
    page.wait_for_selector("#app h1")
    assert "modo personal" in page.text_content("#app")
    assert page.query_selector(".plan-dia") is None
    assert page.errors == []


def test_menu_tiene_cinco_entradas_y_semana_enlaza_al_plan(page, chromium_only):
    sembrar(page)
    page.goto(f"{page.base_url}/index.html#semana")
    page.wait_for_selector("#sem-plan")
    assert page.eval_on_selector_all(".nav a", "els => els.map(e => e.dataset.route)") == ["hoy", "comer", "semana", "entreno", "perfil"]
    page.click("#sem-plan")
    page.wait_for_selector("#plan-body .plan-dia")
    assert page.text_content("#app h1") == "Plan"
    assert page.get_attribute('.nav a[data-route="semana"]', "aria-current") == "page"
    assert page.locator("#plan-body .plan-dia").count() == 7
    assert page.errors == []


def test_armar_dia_copiar_completar_lista_marcar_y_persistir(page, chromium_only):
    sembrar(page)
    ir_plan(page, semana_siguiente=True)

    # --- armar un día (lunes de la semana siguiente) ---
    agregar(page, 0, "almuerzo", "pechuga sin piel", "pechuga-de-pollo-sin-piel", "150")
    agregar(page, 0, "almuerzo", "arroz blanco", "arroz-blanco", "200")
    agregar(page, 0, "once", "marraqueta", "marraqueta", "80")
    page.wait_for_function("document.querySelectorAll('#plan-body .plan-dia').length === 7")
    dia0 = page.locator("#plan-body .plan-dia").nth(0)
    assert dia0.locator('[data-comida="almuerzo"] .plan-item').count() == 2
    assert dia0.locator('[data-comida="once"] .plan-item').count() == 1
    assert "Pechuga de pollo sin piel" in dia0.text_content()
    k0 = total_k(page, 0)
    assert k0 > 400
    assert f"{k0} / 2300 kcal" in dia0.locator(".plan-total").text_content()

    # --- copiar el día al martes ---
    dia0.locator("[data-copiar-sel]").select_option(index=0)
    dia0.locator("[data-copiar]").click()
    page.wait_for_function("document.querySelector('#plan-msg').textContent.includes('Se copió')")
    assert total_k(page, 1) == k0

    # --- completar semana: propuesta sin aplicar ---
    page.click("#completar")
    page.wait_for_selector("#propuesta [data-aceptar]")
    assert page.locator("#propuesta [data-aceptar]").count() >= 5
    page.wait_for_function("document.querySelectorAll('#propuesta [data-aceptar]').length > 0")
    assert total_k(page, 2) == 0  # nada se aplicó todavía
    fechas = page.eval_on_selector_all("#propuesta [data-aceptar]", "els => els.map(e => e.dataset.aceptar)")
    # el lunes y martes ya tienen almuerzo y once: solo se completan las demás comidas
    prop0 = page.locator(f'#propuesta [data-fecha="{fechas[0]}"]')
    assert "kcal" in prop0.text_content()
    # aceptar un día y descartar otro
    idx_aceptado = page.eval_on_selector_all("#plan-body .plan-dia", "(els, f) => els.findIndex(e => e.dataset.fecha === f)", fechas[0])
    idx_descartado = page.eval_on_selector_all("#plan-body .plan-dia", "(els, f) => els.findIndex(e => e.dataset.fecha === f)", fechas[1])
    page.click(f'#propuesta [data-aceptar="{fechas[0]}"]')
    page.wait_for_function("f => !document.querySelector(`#propuesta [data-aceptar=\"${f}\"]`)", arg=fechas[0])
    k_acept = total_k(page, idx_aceptado)
    assert 2300 * 0.9 <= k_acept <= 2300 * 1.1
    page.click(f'#propuesta [data-descartar="{fechas[1]}"]')
    page.wait_for_function("f => !document.querySelector(`#propuesta [data-descartar=\"${f}\"]`)", arg=fechas[1])
    k_desc = total_k(page, idx_descartado)
    assert k_desc in (0, k0)  # descartado: queda como estaba
    page.click("[data-aceptar-todo]")
    page.wait_for_function("!document.querySelector('#propuesta')")
    n_con_plan = sum(1 for i in range(7) if total_k(page, i) > 0)
    assert n_con_plan >= 5
    assert page.text_content("#plan-err") == ""

    # --- lista de compras ---
    page.click("#tab-compras")
    page.wait_for_selector("#compras .compra-item")
    secciones = page.eval_on_selector_all(".compra-sec", "els => els.map(e => e.textContent)")
    assert len(secciones) >= 3 and len(set(secciones)) == len(secciones)
    nombres = page.eval_on_selector_all(".compra-n", "els => els.map(e => e.textContent)")
    assert "Pechuga de pollo sin piel" in nombres or "Arroz blanco" in nombres
    # arroz pesado cocido (200 g) se compra en crudo (~77 g -> 80 g) más lo que sumó la propuesta
    assert page.locator("#compra-total").text_content().startswith("Ingresa precios")
    box = page.locator(".compra-check input").first.bounding_box()
    assert box["width"] >= 44 and box["height"] >= 44
    primero = page.locator(".compra-item").first
    clave = primero.locator("input[data-clave]").get_attribute("data-clave")
    food = primero.get_attribute("data-food")
    primero.locator("input[data-clave]").check()
    page.wait_for_function("k => JSON.parse(localStorage.getItem('forja:local:v1')).compras.checks[k] === true", arg=clave)
    assert "hecho" in primero.get_attribute("class")
    # precio por kg
    primero.locator("input[data-precio]").fill("4500")
    primero.locator("input[data-precio]").press("Tab")
    page.wait_for_function("document.querySelector('#compra-total b')")
    assert page.locator("#compra-total b").text_content().startswith("$")
    assert primero.locator(".compra-costo").text_content().startswith("$")

    # --- copiar y compartir ---
    page.context.grant_permissions(["clipboard-read", "clipboard-write"])
    assert page.query_selector("#compartir-lista") is None or page.evaluate("typeof navigator.share === 'function'")
    page.click("#copiar-lista")
    page.wait_for_function("document.querySelector('#compras-msg').textContent !== ''")
    assert page.text_content("#compras-msg") == "Lista copiada."
    texto = page.evaluate("navigator.clipboard.readText()")
    assert texto.startswith("Lista de compras (")
    assert "Total estimado: $" in texto and "(" in texto and " g" in texto

    # --- recargar: la semana, el plan, la marca y el precio persisten ---
    page.reload()
    page.wait_for_selector("#plan-body .plan-dia")
    page.click("#sem-next")
    page.wait_for_function("document.querySelectorAll('#plan-body .plan-dia').length === 7")
    assert sum(1 for i in range(7) if total_k(page, i) > 0) >= 5
    page.click("#tab-compras")
    page.wait_for_selector("#compras .compra-item")
    mismo = page.locator(f'.compra-item[data-food="{food}"]')
    assert mismo.locator("input[data-clave]").is_checked()
    assert mismo.locator("input[data-precio]").input_value() == "4500"
    assert page.locator("#compra-total b").text_content().startswith("$")

    # --- el plan y las marcas viajan en el respaldo ---
    page.click('.nav a[data-route="perfil"]')
    page.wait_for_selector("#resp-exportar")
    with page.expect_download() as dl:
        page.click("#resp-exportar")
    dump = json.loads(open(dl.value.path()).read())
    assert len(dump["data"]["plan"]) >= 5
    assert dump["data"]["compras"]["precios"][food] == 4500
    assert dump["data"]["compras"]["checks"][clave] is True
    assert page.errors == []


def test_pasar_al_diario_quitar_y_vaciar(page, chromium_only):
    sembrar(page)
    ir_plan(page)
    hoy_iso = hoy().isoformat()
    idx = page.eval_on_selector_all("#plan-body .plan-dia", "(els, f) => els.findIndex(e => e.dataset.fecha === f)", hoy_iso)
    assert idx >= 0
    agregar(page, idx, "almuerzo", "pechuga sin piel", "pechuga-de-pollo-sin-piel", "150")
    agregar(page, idx, "once", "plátano", "platano", "100")
    dia = page.locator("#plan-body .plan-dia").nth(idx)
    assert dia.locator(".plan-item").count() == 2
    # quitar y volver a agregar un ítem
    dia.locator('[data-comida="once"] [data-quitar="0"]').click()
    page.wait_for_function("i => document.querySelectorAll('#plan-body .plan-dia')[i].querySelectorAll('.plan-item').length === 1", arg=idx)
    agregar(page, idx, "once", "plátano", "platano", "100")
    dia = page.locator("#plan-body .plan-dia").nth(idx)
    # una sola comida al diario
    dia.locator('[data-diario="almuerzo"]').click()
    page.wait_for_function("document.querySelector('#plan-msg').textContent.includes('Se pasaron 1 ítem')")
    # el día completo (el almuerzo queda duplicado: pasar al diario no es idempotente a propósito)
    dia.locator("[data-diario-dia]").click()
    page.wait_for_function("document.querySelector('#plan-msg').textContent.includes('Se pasaron 2 ítems')")
    page.click('.nav a[data-route="hoy"]')
    page.wait_for_selector(".comida")
    assert page.locator('.comida[data-comida="almuerzo"] .entry').count() == 2
    assert page.locator('.comida[data-comida="snack"] .entry').count() == 1  # la once cae en snack
    assert "Pechuga de pollo sin piel" in page.text_content('.comida[data-comida="almuerzo"]')
    assert "Plátano" in page.text_content('.comida[data-comida="snack"]')
    # vaciar el día con doble toque
    page.goto(f"{page.base_url}/index.html#plan")
    page.wait_for_selector("#plan-body .plan-dia")
    dia = page.locator("#plan-body .plan-dia").nth(idx)
    dia.locator("[data-vaciar]").click()
    assert dia.locator(".plan-item").count() == 2  # aún no
    dia.locator("[data-vaciar]").click()
    page.wait_for_function("i => document.querySelectorAll('#plan-body .plan-dia')[i].querySelectorAll('.plan-item').length === 0", arg=idx)
    assert page.errors == []


def test_dias_futuros_no_pasan_al_diario_y_semana_vacia(page, chromium_only):
    sembrar(page)
    ir_plan(page, semana_siguiente=True)
    page.click("#tab-compras")
    page.wait_for_selector("#compras-vacia")
    assert "nada en el plan" in page.text_content("#compras-vacia")
    assert page.query_selector("#copiar-lista") is None
    page.click("#tab-plan")
    agregar(page, 0, "cena", "merluza", "merluza", "200")
    assert page.locator("#plan-body .plan-dia").nth(0).locator("[data-diario]").is_disabled()
    assert page.locator("#plan-body .plan-dia").nth(0).locator("[data-diario-dia]").is_disabled()
    assert page.errors == []
