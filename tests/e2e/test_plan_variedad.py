import json

from test_plan import KEY, chromium_only, ir_plan, sembrar  # noqa: F401  (chromium_only es un fixture)

ELEGIDOS = {
    "carnes": ["pechuga-de-pollo-sin-piel", "posta-rosada", "trutro-corto-sin-piel", "filete-de-cerdo"],
    "legumbres": ["lentejas", "garbanzos"],
    "granos": ["arroz-blanco", "papa", "marraqueta"],
}
FUERA = {"salmon", "merluza", "huevo-entero", "fideos-secos", "platano", "manzana", "brocoli", "tomate", "avena", "yogur-griego-natural"}


def elegir(page, grupo, ids):
    d = page.locator(f'#var-sheet details[data-grupo="{grupo}"]')
    d.locator("summary").click()
    for i in ids:
        d.locator(f'[data-alimento="{i}"]').click()
        assert d.locator(f'[data-alimento="{i}"]').get_attribute("aria-pressed") == "true"


def test_variedad_elegir_completar_solo_con_lo_elegido_y_persistir(page, chromium_only):
    sembrar(page)
    ir_plan(page, semana_siguiente=True)
    assert "Sin selección" in page.text_content("#variedad-resumen")

    page.click("#variedad")
    page.wait_for_selector("#var-sheet .var-grupo")
    assert page.locator("#var-sheet details.var-grupo").count() == 10
    # buscador dentro del grupo: filtra los chips
    page.locator('#var-sheet details[data-grupo="carnes"] summary').click()
    page.fill('#var-b-carnes', "posta")
    assert page.locator('#var-sheet [data-chips="carnes"] [data-alimento]').count() == 1
    page.fill('#var-b-carnes', "")
    for grupo, ids in ELEGIDOS.items():
        if grupo != "carnes":
            elegir(page, grupo, ids)
    for i in ELEGIDOS["carnes"]:
        page.locator(f'[data-alimento="{i}"]').first.click()
    # frecuencia: legumbres 2 veces por semana
    page.locator('#var-sheet details[data-grupo="legumbres"]').evaluate("d => { d.open = true; }")
    page.click('[data-frec-mas="legumbres"]')
    page.click('[data-frec-mas="legumbres"]')
    assert page.text_content('[data-frec-valor="legumbres"]') == "2 veces"
    assert page.text_content("#var-resumen") == "9 alimentos en 3 grupos"
    # excluir un alimento ya elegido lo saca de la selección
    page.fill("#var-excl-buscar", "papa")
    page.click('[data-excluir="papa"]')
    assert "Papa" in page.text_content("#var-excl-lista")
    assert page.text_content("#var-resumen") == "8 alimentos en 3 grupos"
    page.click("#var-guardar")
    page.wait_for_selector("#var-sheet", state="detached")
    assert page.text_content("#variedad-resumen") == "8 alimentos en 3 grupos"

    guardado = json.loads(page.evaluate(f"localStorage.getItem({json.dumps(KEY)})"))["planPrefs"]
    assert guardado["frecuencia"] == {"legumbres": 2}
    assert guardado["excluidos"] == ["papa"]
    assert sorted(guardado["seleccion"]) == ["carnes", "granos", "legumbres"]

    # completar semana: solo aparecen alimentos elegidos (la vista previa se mantiene)
    page.click("#completar")
    page.wait_for_selector("#propuesta [data-aceptar]")
    permitidos = {"Pechuga de pollo sin piel", "Posta rosada", "Trutro corto sin piel", "Filete de cerdo", "Lentejas", "Garbanzos", "Arroz blanco", "Marraqueta"}
    nombres = set(page.eval_on_selector_all("#propuesta .plan-item-n", "els => els.map(e => e.textContent)"))
    assert nombres and nombres <= permitidos, nombres - permitidos
    assert any(n in nombres for n in ("Lentejas", "Garbanzos"))
    assert page.locator("#propuesta [data-descartar]").count() >= 1
    # aceptar un día aplica lo propuesto y solo eso
    fecha = page.eval_on_selector("#propuesta [data-aceptar]", "e => e.dataset.aceptar")
    page.click(f'#propuesta [data-aceptar="{fecha}"]')
    page.wait_for_function("f => !document.querySelector(`#propuesta [data-aceptar=\"${f}\"]`)", arg=fecha)
    en_plan = set(page.eval_on_selector_all(f'#plan-body .plan-dia[data-fecha="{fecha}"] .plan-item-n', "els => els.map(e => e.textContent)"))
    assert en_plan and en_plan <= permitidos
    assert not (en_plan & {"Papa", "Salmón", "Huevo entero"})

    # recargar conserva la selección
    page.reload()
    page.wait_for_selector("#plan-body .plan-dia")
    assert page.text_content("#variedad-resumen") == "8 alimentos en 3 grupos"
    page.click("#variedad")
    page.wait_for_selector("#var-sheet .var-grupo")
    page.locator('#var-sheet details[data-grupo="legumbres"]').evaluate("d => { d.open = true; }")
    assert page.get_attribute('[data-alimento="lentejas"]', "aria-pressed") == "true"
    assert page.text_content('[data-frec-valor="legumbres"]') == "2 veces"
    assert page.text_content("#var-resumen") == "8 alimentos en 3 grupos"
    page.click("#var-cancelar")
    page.wait_for_selector("#var-sheet", state="detached")
    assert page.errors == []


def test_variedad_atajos_favoritos_y_sugerencia(page, chromium_only):
    sembrar(page)
    ir_plan(page)
    page.click("#variedad")
    page.wait_for_selector("#var-sheet .var-grupo")
    page.click("#var-sugerir")
    resumen = page.text_content("#var-resumen")
    assert "grupos" in resumen and not resumen.startswith("Sin selección")
    page.click("#var-limpiar")
    assert page.text_content("#var-resumen").startswith("Sin selección")
    page.click("#var-favs")
    assert not page.text_content("#var-resumen").startswith("Sin selección")
    page.click("#var-guardar")
    page.wait_for_selector("#var-sheet", state="detached")
    assert "alimentos en" in page.text_content("#variedad-resumen")
    assert page.errors == []
