import json
import time

from test_entreno import KEY, STUBS, ir, hecha, historial_jalon, sembrar  # noqa: F401
from test_plan import chromium_only  # noqa: F401

AUDIO = """
window.__au = {n: 0, closed: 0, osc: 0};
window.AudioContext = class { constructor() { window.__au.n++; this.state = 'running'; this.currentTime = 0; this.destination = {}; }
  resume() {} close() { window.__au.closed++; return Promise.resolve(); }
  createGain() { return {gain: {setValueAtTime() {}, exponentialRampToValueAtTime() {}}, connect() {}}; }
  createOscillator() { window.__au.osc++; return {frequency: {}, connect() {}, start() {}, stop() {}}; } };
"""


def con_reloj(page, extra=None):
    page.add_init_script(AUDIO)
    sembrar(page, extra)
    page.clock.install()
    ir(page)
    page.clock.pause_at(int(time.time()) + 60)


def avanzar(page, ms):
    page.clock.run_for(ms)


def test_cronometro_de_sesion_pausa_y_sobrevive_a_recargar(page, chromium_only):
    con_reloj(page, historial_jalon())
    page.click('.ent-rutina [data-act="empezar"]')
    page.wait_for_selector("#ses-tiempo")
    assert page.eval_on_selector("#ses-pausa", "e => e.getBoundingClientRect().height") >= 44
    avanzar(page, 65000)
    assert page.text_content("#ses-tiempo") == "1:05"
    page.click("#ses-pausa")
    assert page.text_content("#ses-pausa") == "Reanudar"
    avanzar(page, 30000)
    assert page.text_content("#ses-tiempo") == "1:05"
    page.click("#ses-pausa")
    avanzar(page, 5000)
    assert page.text_content("#ses-tiempo") == "1:10"
    page.click("#ses-pausa")
    page.wait_for_selector("#ses-pausada")
    # recarga en pausa: conserva el tiempo y la pausa
    page.reload()
    page.wait_for_selector("#retomar")
    assert "1:10" in page.text_content("#retomar")
    page.click('#retomar [data-act="retomar"]')
    page.wait_for_selector("#ses-pausada")
    assert page.text_content("#ses-tiempo") == "1:10"
    page.click("#ses-pausa")
    hecha(page, "60", "10")
    avanzar(page, 10000)
    page.click("#terminar")
    page.wait_for_selector("#resumen, #ses-err:not(:empty)")
    page.wait_for_selector("#resumen")
    data = json.loads(page.evaluate(f"localStorage.getItem({json.dumps(KEY)})"))
    dur = data["sesiones"][-1]["duracionSeg"]
    assert 79 <= dur <= 82, dur
    assert page.errors == []


def test_reloj_cronometro_vueltas_y_centesimas(page, chromium_only):
    con_reloj(page)
    page.click('[data-act="reloj"]')
    page.wait_for_selector("#rj-t")
    assert page.text_content("#rj-t") == "00:00"
    assert page.is_disabled('[data-rj="vuelta"]')
    for b in page.query_selector_all("#reloj-host .btn"):
        assert b.bounding_box()["height"] >= 44
    page.click('[data-rj="crono-toggle"]')
    avanzar(page, 3000)
    page.click('[data-rj="vuelta"]')
    avanzar(page, 2000)
    page.click('[data-rj="vuelta"]')
    avanzar(page, 4000)
    page.click('[data-rj="vuelta"]')
    assert page.text_content("#rj-t") == "00:09"
    assert page.locator("#rj-vueltas li").count() == 3
    assert "más rápida" in page.text_content("#rj-vueltas")
    page.check("#rj-cs")
    avanzar(page, 1250)
    assert page.text_content("#rj-t") == "00:10.25"
    page.click('[data-rj="crono-toggle"]')
    avanzar(page, 5000)
    assert page.text_content("#rj-t") == "00:10.25"
    page.click('[data-rj="crono-reset"]')
    assert page.text_content("#rj-t") == "00:00.00"
    assert page.locator("#rj-vueltas").count() == 0
    assert page.errors == []


def test_cuenta_regresiva_preset_aviso_y_limpieza_al_salir(page, chromium_only):
    page.add_init_script(STUBS)
    con_reloj(page)
    page.click('[data-act="reloj"]')
    page.click('#rj-tab-cuenta')
    assert page.get_attribute('#rj-tab-cuenta', "aria-selected") == "true"
    page.click('[data-rj="preset"][data-v="30"]')
    assert page.input_value("#rj-seg") == "30"
    page.click('[data-rj="cd-iniciar"]')
    avanzar(page, 10000)
    assert page.text_content("#rj-cd-t") == "00:20"
    page.click('[data-rj="cd-toggle"]')
    avanzar(page, 60000)
    assert page.text_content("#rj-cd-t") == "00:20"
    page.click('[data-rj="cd-toggle"]')
    avanzar(page, 21000)
    assert page.text_content("#rj-fase") == "Terminó"
    assert page.evaluate("window.__vib") >= 1
    assert page.evaluate("window.__au.osc") >= 3
    assert page.evaluate("window.__au.n") == 1
    page.click('[data-rj="cd-reset"]')
    page.click('[data-rj="cd-iniciar"]')
    # salir de la vista cierra el AudioContext y detiene los intervals
    page.evaluate("location.hash = '#hoy'")
    page.wait_for_function("window.__au.closed >= 1")
    assert page.errors == []


def test_intervalos_trabajo_descanso_y_validacion(page, chromium_only):
    page.add_init_script(STUBS)
    con_reloj(page)
    page.click('[data-act="reloj"]')
    page.click('#rj-tab-cuenta')
    page.check("#rj-modo")
    page.fill("#rj-trabajo", "0")
    page.click('[data-rj="cd-iniciar"]')
    assert "trabajo" in page.text_content("#rj-err")
    page.fill("#rj-trabajo", "5")
    page.fill("#rj-descanso", "3")
    page.fill("#rj-rondas", "2")
    page.click('[data-rj="cd-iniciar"]')
    assert "Trabajo · ronda 1 de 2" in page.text_content("#rj-fase")
    avanzar(page, 5200)
    assert "Descanso" in page.text_content("#rj-fase")
    assert page.evaluate("window.__vib") >= 1
    avanzar(page, 3000)
    assert "Trabajo · ronda 2 de 2" in page.text_content("#rj-fase")
    avanzar(page, 5000)
    assert page.text_content("#rj-fase") == "Terminó"


def test_reloj_dentro_de_la_sesion_y_descanso_sigue_igual(page, chromium_only):
    con_reloj(page, historial_jalon())
    page.click('.ent-rutina [data-act="empezar"]')
    page.wait_for_selector("#ses-ej")
    page.click("#btn-reloj")
    page.wait_for_selector("#reloj-host")
    page.click('[data-rj="crono-toggle"]')
    avanzar(page, 2000)
    assert page.text_content("#rj-t") == "00:02"
    hecha(page, "50", "10")
    page.wait_for_selector("#desc-tiempo")
    assert page.text_content("#rj-t") == "00:02"
    avanzar(page, 2500)
    page.wait_for_function("document.querySelector('#desc-msg').textContent.includes('Descanso terminado')")
    assert page.text_content("#rj-t") == "00:04"
    assert page.errors == []
