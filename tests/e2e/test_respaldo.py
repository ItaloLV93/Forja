import json


def test_fake_no_muestra_respaldo_y_perfil_funciona(page):
    page.goto(f"{page.base_url}/index.html?fake=1&perfil=1#perfil")
    page.wait_for_selector("#form-perfil")
    assert page.query_selector("#respaldo") is None
    assert page.text_content("#app h1") == "Tu perfil"
    assert page.errors == []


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


def test_modo_personal_muestra_respaldo_exporta_e_importa(page, tmp_path):
    _perfil_personal(page)
    page.click('.nav a[data-route="perfil"]')
    page.wait_for_selector("#respaldo")
    with page.expect_download() as dl:
        page.click("#resp-exportar")
    d = dl.value
    assert d.suggested_filename.startswith("forja-respaldo-") and d.suggested_filename.endswith(".json")
    dump = json.loads(open(d.path()).read())
    assert dump["app"] == "forja" and dump["v"] == 1 and dump["data"]["profile"]["nombre"] == "Demo"

    # archivo inválido
    bad = tmp_path / "malo.json"
    bad.write_text('{"hola": 1}')
    page.set_input_files("#resp-archivo", str(bad))
    page.wait_for_function("document.querySelector('#resp-msg').textContent.length > 0")
    assert "no es un respaldo de Forja" in page.text_content("#resp-msg")

    # archivo válido: resumen y reemplazo
    dump["data"]["profile"]["nombre"] = "Otro"
    ok = tmp_path / "ok.json"
    ok.write_text(json.dumps(dump))
    page.set_input_files("#resp-archivo", str(ok))
    page.wait_for_selector("#resp-resumen:not([hidden])")
    page.click("#resp-aplicar")
    page.wait_for_function("document.querySelector('#resp-msg').textContent.includes('reemplazados')")
    page.reload()
    page.wait_for_selector("#app h1")
    page.click('.nav a[data-route="perfil"]')
    page.wait_for_selector("#f-nombre")
    assert page.input_value("#f-nombre") == "Otro"
    assert page.errors == []
