from test_respaldo import _perfil_personal


def test_suplementos_configurar_marcar_y_persistir(page):
    _perfil_personal(page)
    page.click('.nav a[data-route="perfil"]')
    page.wait_for_selector("#supl-form")
    page.fill("#supl-nombre", "Creatina")
    page.fill("#supl-dosis", "5 g")
    page.click("#supl-guardar")
    page.wait_for_selector("#supl-cfg-lista li")
    page.fill("#supl-nombre", "Proteína en polvo")
    page.click("#supl-guardar")
    page.wait_for_function("document.querySelectorAll('#supl-cfg-lista li').length === 2")
    assert "no suma macros" in page.text_content("#supl-config")

    page.click('.nav a[data-route="hoy"]')
    page.wait_for_selector("#hoy-supl:not([hidden])")
    assert "0 de 2" in page.text_content("#supl-res")
    page.check("#hoy-supl input[type=checkbox] >> nth=0")
    page.wait_for_function("document.querySelector('#supl-res').textContent.includes('1 de 2')")
    page.check("#hoy-supl input[type=checkbox] >> nth=1")
    page.wait_for_function("document.querySelector('#supl-res').textContent.includes('Racha: 1 día')")

    page.reload()
    page.wait_for_selector("#hoy-supl:not([hidden])")
    assert page.is_checked("#hoy-supl input[type=checkbox] >> nth=0")
    assert "2 de 2" in page.text_content("#supl-res")
    assert page.errors == []
