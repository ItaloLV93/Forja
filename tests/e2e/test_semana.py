import datetime
import json
import struct
import zlib
from zoneinfo import ZoneInfo

import pytest

KEY = "forja:local:v1"


def _png(w=8, h=6):
    def chunk(t, d):
        c = struct.pack(">I", len(d)) + t + d
        return c + struct.pack(">I", zlib.crc32(t + d) & 0xFFFFFFFF)

    raw = b"".join(b"\x00" + b"\xff\x80\x20" * w for _ in range(h))
    return b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", w, h, 8, 2, 0, 0, 0)) + chunk(b"IDAT", zlib.compress(raw)) + chunk(b"IEND", b"")


PNG = _png()


@pytest.fixture
def chromium_only(browser):
    if browser.browser_type.name != "chromium":
        pytest.skip("solo Chromium")


def hoy():
    return datetime.datetime.now(ZoneInfo("America/Santiago")).date()


def dia(n):
    return (hoy() - datetime.timedelta(days=n)).isoformat()


def perfil(**extra):
    p = {
        "id": "local", "nombre": "Demo", "sexo": "h", "edad": 38, "estatura_cm": 175, "peso_ini": 85, "peso_meta": 80,
        "dias": 4, "objetivo": "bajar", "ajuste_pct": 20, "prot_gkg": 2, "agua_l": 3,
        "metas": {"k": 2300, "p": 160, "c": 230, "g": 70}, "pesado_pref": {},
    }
    p.update(extra)
    return p


def comida(n, kcal=2200):
    return {
        "id": f"s{n}", "user_id": "local", "created_at": f"{dia(n)}T12:00:00.000Z", "fecha": dia(n), "comida": "almuerzo",
        "nombre": "Arroz", "gramos": 300, "macros": {"k": kcal, "p": 100, "c": 300, "g": 40},
    }


def sembrar(page, perfil_=None, diario=None, pesos=None, medidas=None):
    data = {"profile": perfil_, "diary": diario or [], "water": {}, "seq": 0, "foods": [], "favs": [],
            "weights": pesos or [], "measures": medidas or []}
    page.add_init_script(
        f"if (!localStorage.getItem({json.dumps(KEY)})) localStorage.setItem({json.dumps(KEY)}, {json.dumps(json.dumps(data))});"
    )


def ir(page, hash_):
    page.goto(f"{page.base_url}/index.html#{hash_}")
    page.wait_for_selector("#app h1")


def test_fake_no_muestra_semana(page):
    page.goto(f"{page.base_url}/index.html?fake=1&perfil=1")
    page.wait_for_selector("#app h1")
    assert page.query_selector('.nav a[data-route="semana"]') is None
    assert page.query_selector("#hoy-tira") is None
    assert page.errors == []


def test_nav_tiene_cinco_entradas_con_semana_y_entreno(page):
    sembrar(page, perfil())
    ir(page, "hoy")
    rutas = page.eval_on_selector_all(".nav a", "els => els.map(e => e.dataset.route)")
    assert rutas == ["hoy", "comer", "semana", "entreno", "perfil"]
    page.click('.nav a[data-route="semana"]')
    page.wait_for_function("document.querySelector('#app h1').textContent === 'Semana'")
    assert page.get_attribute('.nav a[data-route="semana"]', "aria-current") == "page"
    for a in page.query_selector_all(".nav a"):
        assert a.bounding_box()["height"] >= 44
    assert page.errors == []


def test_registrar_pesos_grafico_tendencia_y_respaldo(page, chromium_only):
    sembrar(page, perfil())
    ir(page, "semana")
    page.wait_for_selector("#peso-form")
    for n, kg in ((14, "84,6"), (10, "84,2"), (6, "83,9"), (0, "83,5")):
        page.fill("#peso-kg", kg)
        page.fill("#peso-fecha", dia(n))
        page.click("#peso-guardar")
        page.wait_for_function("n => document.querySelectorAll('#peso-lista li').length === n", arg=[14, 10, 6, 0].index(n) + 1)
    assert page.text_content("#peso-msg") == "Peso guardado."
    assert page.query_selector("svg.grafico") is not None
    assert page.get_attribute("svg.grafico", "data-n") == "4"
    assert page.locator("svg.grafico circle").count() == 4
    assert "Tendencia:" in page.text_content("#peso-tend")
    # el último registro del mismo día gana
    page.fill("#peso-kg", "83,0")
    page.fill("#peso-fecha", dia(0))
    page.click("#peso-guardar")
    page.wait_for_function("document.querySelector('#peso-lista li b').textContent.startsWith('83 kg')")
    assert page.locator("#peso-lista li").count() == 4
    # validación
    page.fill("#peso-kg", "5")
    page.click("#peso-guardar")
    assert "entre 30 y 400" in page.text_content("#peso-msg")
    # borrar
    page.click(f'#peso-lista button[data-fecha="{dia(6)}"]')
    page.wait_for_function("document.querySelectorAll('#peso-lista li').length === 3")
    # los pesos viajan en el respaldo
    page.click('.nav a[data-route="perfil"]')
    page.wait_for_selector("#resp-exportar")
    with page.expect_download() as dl:
        page.click("#resp-exportar")
    dump = json.loads(open(dl.value.path()).read())
    assert len(dump["data"]["weights"]) == 3
    assert page.errors == []


def test_alerta_aparece_con_datos_sembrados_y_hoy_muestra_una_sola(page, chromium_only):
    p = perfil(metas={"k": 1900, "p": 160, "c": 150, "g": 60}, peso_ini=90)
    pesos = [{"fecha": dia(n), "kg": 90.0} for n in (20, 13, 6, 0)]
    sembrar(page, p, [comida(1, 1800), comida(0, 1800)], pesos)
    ir(page, "semana")
    page.wait_for_selector("#sem-alertas .alerta")
    ids = page.eval_on_selector_all("#sem-alertas .alerta", "els => els.map(e => e.dataset.id)")
    assert "deficit-meta" in ids and "nota-tratante" in ids
    assert page.get_attribute('#sem-alertas [data-id="deficit-meta"]', "class").split()[-1] == "atencion"
    texto = page.text_content("#sem-alertas")
    assert "Si hace días te sientes mal o con mucha hambre, conviene conversarlo con tu médico o tratante." in texto
    # Hoy: máximo una alerta de atención
    page.click('.nav a[data-route="hoy"]')
    page.wait_for_selector("#hoy-alerta .alerta.atencion")
    assert page.locator("#hoy-alerta .alerta").count() == 1
    page.click("#hoy-alerta a")
    page.wait_for_function("document.querySelector('#app h1').textContent === 'Semana'")
    assert page.errors == []


def test_semana_promedio_barras_mantenimiento_y_usar(page, chromium_only):
    diario = [comida(n) for n in range(30)]
    pesos = [{"fecha": dia(n), "kg": 85.0} for n in range(28, -1, -2)]
    sembrar(page, perfil(), diario, pesos)
    ir(page, "semana")
    page.wait_for_selector("#prom-kcal")
    assert page.text_content("#prom-kcal") == "2200"
    assert page.locator(".barras li").count() == 7
    assert "Meta: 2300 kcal" in page.text_content("#prom-meta")
    page.wait_for_selector("#mant-kcal")
    assert page.text_content("#mant-kcal") == "2200"
    assert "Confianza" in page.text_content("#mant-conf")
    # peso estable cumpliendo la meta durante 3 semanas: aviso suave de estancamiento
    assert page.locator('#sem-alertas [data-id="estancado"]').count() == 1
    page.click("#mant-usar")
    page.wait_for_selector("#mant-guardado")
    assert page.locator("#mant-usar").count() == 0
    guardado = page.evaluate(f"JSON.parse(localStorage.getItem({json.dumps(KEY)})).profile.mantenimientoManual")
    assert guardado["kcal"] == 2200
    # al guardar el perfil se conserva el mantenimiento y se anota cuándo se calcularon las metas
    page.click('.nav a[data-route="perfil"]')
    page.wait_for_selector("#f-nombre")
    page.click("button[type=submit]")
    page.wait_for_function("document.querySelector('#e-form').textContent.includes('Guardado')")
    guardado = page.evaluate(f"JSON.parse(localStorage.getItem({json.dumps(KEY)})).profile")
    assert guardado["mantenimientoManual"]["kcal"] == 2200
    assert guardado["metas_fecha"] == hoy().isoformat()
    # volver al estimado
    page.click('.nav a[data-route="semana"]')
    page.wait_for_selector("#mant-quitar")
    page.click("#mant-quitar")
    page.wait_for_selector("#mant-usar")
    assert page.errors == []


def test_hoy_franja_de_7_dias_y_peso_rapido(page, chromium_only):
    sembrar(page, perfil(), [comida(1, 2300), comida(2, 1200), comida(3, 3000)])
    ir(page, "hoy")
    page.wait_for_selector("#hoy-tira .tira-dia")
    assert page.locator("#hoy-tira .tira-dia").count() == 7
    assert page.locator("#hoy-tira .tira-dia.e-meta").count() == 1
    assert page.locator("#hoy-tira .tira-dia.e-bajo").count() == 1
    assert page.locator("#hoy-tira .tira-dia.e-sobre").count() == 1
    assert "sin registro" in page.get_attribute("#hoy-tira .tira-dia.sel", "aria-label")
    for b in page.query_selector_all("#hoy-tira .tira-dia"):
        assert b.bounding_box()["height"] >= 44
    # peso rápido
    page.click("#hoy-peso-abrir")
    page.fill("#hoy-peso-kg", "82,4")
    page.click("#hoy-peso-guardar")
    page.wait_for_selector("#hoy-peso-txt")
    assert "82,4 kg" in page.text_content("#hoy-peso-txt")
    pesos = page.evaluate(f"JSON.parse(localStorage.getItem({json.dumps(KEY)})).weights")
    assert pesos == [{"fecha": hoy().isoformat(), "kg": 82.4}]
    # tocar un día lleva a ese día en Hoy
    page.click(f'#hoy-tira .tira-dia[data-fecha="{dia(1)}"]')
    page.wait_for_function("document.querySelector('#dia-titulo').textContent === 'Ayer'")
    assert page.errors == []


def test_medidas_y_grasa_navy(page, chromium_only):
    sembrar(page, perfil())
    ir(page, "semana")
    page.wait_for_selector("#med-form")
    page.fill("#med-cintura", "90")
    page.fill("#med-cuello", "38")
    page.click("#med-guardar")
    page.wait_for_selector("#med-navy")
    assert "%" in page.text_content("#med-navy")
    page.fill("#med-brazo", "5")
    page.click("#med-guardar")
    assert "entre 10 y 300" in page.text_content("#med-msg")
    page.fill("#med-brazo", "")
    page.fill("#med-cintura", "")
    page.fill("#med-cuello", "")
    page.click("#med-guardar")
    assert "al menos una medida" in page.text_content("#med-msg")
    assert page.errors == []


def test_fotos_se_guardan_en_indexeddb_no_en_respaldo_y_se_borran(page, chromium_only, tmp_path):
    sembrar(page, perfil())
    ir(page, "semana")
    page.wait_for_selector("#fotos-aviso")
    assert "no van en el respaldo" in page.text_content("#fotos-aviso")
    assert page.get_attribute("#foto-cam", "capture") == "environment"
    f = tmp_path / "foto.png"
    f.write_bytes(PNG)
    page.set_input_files("#foto-gal", str(f))
    page.wait_for_selector("#fotos-lista .foto img")
    assert page.locator("#fotos-lista .foto").count() == 1
    # sigue ahí tras recargar y fue reducida a JPEG
    page.reload()
    page.wait_for_selector("#fotos-lista .foto img")
    tipo = page.evaluate("async () => { const r = await fetch(document.querySelector('.foto img').src); return (await r.blob()).type; }")
    assert tipo == "image/jpeg"
    # no hay rastro de la foto en localStorage
    assert "blob" not in page.evaluate(f"localStorage.getItem({json.dumps(KEY)})").lower()
    # borrar pide una segunda pulsación
    page.click('#fotos-lista [data-accion="foto-borrar"]')
    assert page.locator("#fotos-lista .foto").count() == 1
    page.click('#fotos-lista [data-accion="foto-borrar"]')
    page.wait_for_selector("#fotos-vacio")
    assert page.errors == []
