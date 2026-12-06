"""Revisión E7: XSS con datos hostiles en todas las vistas, ruta desconocida y cuota de almacenamiento."""
import json

from test_plan import KEY, chromium_only, hoy, perfil, FAVS  # noqa: F401

MAL = '"><img src=x onerror="window.__xss=1">'
RUTAS = ["hoy", "comer", "semana", "plan", "entreno", "perfil"]


def datos_hostiles():
    h = hoy().isoformat()
    p = perfil()
    p["nombre"] = MAL
    item = {"food_id": "c-x", "nombre": MAL, "gramos": 100, "estado": "crudo"}
    return {
        "profile": p, "seq": 3, "favs": ["c-x"] + FAVS, "water": {},
        "foods": [{"id": "c-x", "nombre": MAL, "marca": MAL, "per100": {"k": 100, "p": 10, "c": 10, "g": 1}, "variantes": [], "porciones": [{"nombre": MAL, "g": 50, "estado": "crudo"}], "visibilidad": "privado", "listo": True, "seccion_compra": "almacen", "sinonimos": [MAL]}],
        "diary": [{"id": MAL, "user_id": "local", "created_at": "2026-01-01T00:00:00Z", "fecha": h, "comida": "cena", "nombre": MAL, "gramos": 100, "macros": {"k": 100, "p": 10, "c": 10, "g": 1}, "metodo": MAL, "pesado_como": "crudo"}],
        "weights": [{"fecha": h, "kg": 85, "nota": MAL}], "measures": [],
        "plan": {h: {"cena": [item]}},
        "ejercicios": [{"id": "x-mal", "nombre": MAL, "grupo": "pecho", "equipo": "barra"}],
        "rutinas": [{"id": "r-mal", "nombre": MAL, "ejercicios": [{"ejercicio_id": "x-mal", "series": 3, "repMin": 8, "repMax": 12, "descansoSeg": 60}]}],
        "sesiones": [{"id": "s-mal", "fecha": h, "notas": MAL, "series": [{"ejercicio_id": "x-mal", "kg": 50, "reps": 8, "hecha_ts": 1}]}],
        "suplementos": [{"id": "u-mal", "nombre": MAL, "dosis": MAL}], "supl_reg": {},
    }


def test_datos_hostiles_no_ejecutan_html_en_ninguna_vista(page, chromium_only):
    page.add_init_script(
        f"if (!localStorage.getItem({json.dumps(KEY)})) localStorage.setItem({json.dumps(KEY)}, {json.dumps(json.dumps(datos_hostiles()))});"
    )
    page.goto(f"{page.base_url}/index.html#hoy")
    page.wait_for_selector("#hoy-body .comida")
    for r in RUTAS:
        page.evaluate(f"location.hash = '{r}'")
        page.wait_for_timeout(500)
        assert page.query_selector("#app img[src='x']") is None, r
    # comer: buscar el alimento hostil
    page.evaluate("location.hash = 'comer'")
    page.wait_for_selector("#buscar")
    page.wait_for_function("(e => e && e.textContent !== 'Cargando catálogo…')(document.querySelector('#estado-busqueda'))")
    page.fill("#buscar", "img")
    page.wait_for_timeout(500)
    assert page.query_selector("#app img[src='x']") is None
    assert page.evaluate("window.__xss") is None
    assert page.errors == []


def test_ruta_desconocida_vuelve_a_hoy(page):
    page.add_init_script(
        f"if (!localStorage.getItem({json.dumps(KEY)})) localStorage.setItem({json.dumps(KEY)}, {json.dumps(json.dumps({'profile': perfil()}))});"
    )
    page.goto(f"{page.base_url}/index.html#no-existe")
    page.wait_for_selector("#hoy-body")
    assert page.evaluate("location.hash") == "#hoy"
    for h in ["constructor", "__proto__", "toString", "hoy%20x"]:
        page.evaluate(f"location.hash = '{h}'")
        page.wait_for_function("location.hash === '#hoy'")
        page.wait_for_selector("#hoy-body")
    assert page.errors == []


def _sembrar(page, extra=None):
    d = {"profile": perfil(), "favs": FAVS}
    d.update(extra or {})
    page.add_init_script(
        f"if (!localStorage.getItem({json.dumps(KEY)})) localStorage.setItem({json.dumps(KEY)}, {json.dumps(json.dumps(d))});"
    )


def test_listeners_de_app_se_quitan_al_salir_de_entreno_y_semana(page, chromium_only):
    _sembrar(page)
    page.add_init_script("""
      window.__ls = [];
      const orig = EventTarget.prototype.addEventListener;
      EventTarget.prototype.addEventListener = function (t, f, o) {
        if (this && this.id === 'app') window.__ls.push({ t, signal: o && o.signal });
        return orig.call(this, t, f, o);
      };
    """)
    page.goto(f"{page.base_url}/index.html#hoy")
    page.wait_for_selector("#hoy-body .comida")
    for r in ["entreno", "semana", "entreno", "perfil", "semana", "entreno", "hoy"]:
        page.evaluate(f"location.hash = '{r}'")
        page.wait_for_timeout(300)
    r = page.evaluate("window.__ls.map(l => !!l.signal && l.signal.aborted)")
    assert len(r) >= 9 and all(r), r


def test_camara_y_pantalla_activa_se_liberan_al_cambiar_de_vista(page, chromium_only):
    _sembrar(page)
    page.add_init_script("""
      window.__cam = { stops: 0, open: 0 };
      const track = { stop() { window.__cam.stops++; } };
      navigator.mediaDevices.getUserMedia = async () => { window.__cam.open++; return { getTracks: () => [track] }; };
      window.BarcodeDetector = class { async detect() { return []; } };
      HTMLMediaElement.prototype.play = async function () {};
    """)
    page.goto(f"{page.base_url}/index.html#comer")
    page.wait_for_selector("#escanear")
    page.click("#escanear")
    page.click("#e-camara")
    page.wait_for_function("window.__cam.open === 1")
    page.evaluate("location.hash = 'perfil'")
    page.wait_for_function("window.__cam.stops >= 1")
    assert page.evaluate("document.body.style.overflow") == ""


def test_pasada_la_medianoche_hoy_se_actualiza_al_volver(page, chromium_only):
    _sembrar(page)
    page.clock.install(time="2026-12-06T02:55:00Z")  # 23:55 del 5 de diciembre en Santiago
    page.goto(f"{page.base_url}/index.html#hoy")
    page.wait_for_selector("#hoy-body .comida")
    antes = page.evaluate("document.querySelector('#dia-titulo').textContent")
    assert antes == "Hoy"
    page.clock.set_system_time("2026-12-06T03:10:00Z")  # ya es 6 de diciembre
    page.evaluate("document.dispatchEvent(new Event('visibilitychange'))")
    page.wait_for_function("document.querySelectorAll('.tira-dia').length === 7 && document.querySelector('.tira-dia.sel') !== null")
    assert page.evaluate("document.querySelector('.tira-dia.sel').dataset.fecha") == "2026-12-06"


def test_360px_sin_desborde_y_objetivos_de_44px(page, chromium_only):
    _sembrar(page, {"suplementos": [{"id": "u-a", "nombre": "Proteína en polvo con un nombre bastante largo", "dosis": "1 medida (30 g)"}], "weights": [{"fecha": hoy().isoformat(), "kg": 85}]})
    page.set_viewport_size({"width": 360, "height": 780})
    page.goto(f"{page.base_url}/index.html#hoy")
    page.wait_for_selector("#hoy-supl:not([hidden])")
    page.wait_for_selector(".tira-dia")
    for r in ["hoy", "comer", "semana", "entreno", "perfil"]:
        page.evaluate(f"location.hash = '{r}'")
        page.wait_for_timeout(500)
        assert page.evaluate("document.documentElement.scrollWidth") <= 360, r
        chicos = page.evaluate("""() => [...document.querySelectorAll('button, a, summary, select')].filter(e => { const b = e.getBoundingClientRect(); return b.width && (b.width < 43.5 || b.height < 43.5); }).map(e => e.className + ' ' + e.id)""")
        assert chicos == [], (r, chicos)
    # el menú muestra 5 entradas legibles y enfocables con teclado
    page.keyboard.press("Tab")
    assert page.evaluate("document.querySelectorAll('.nav a').length") == 5
