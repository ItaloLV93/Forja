import functools
import http.server
import os
import pathlib
import threading

import pytest
from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(__file__).resolve().parents[2]
BLOCKED = ("fonts.googleapis.com", "fonts.gstatic.com", "esm.sh", ".supabase.co")


@pytest.fixture(scope="session")
def base_url():
    class Quiet(http.server.SimpleHTTPRequestHandler):
        def log_message(self, *a):
            pass

    handler = functools.partial(Quiet, directory=str(ROOT))
    srv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), handler)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    yield f"http://127.0.0.1:{srv.server_address[1]}"
    srv.shutdown()


@pytest.fixture(scope="session")
def pw():
    with sync_playwright() as p:
        yield p


def _launch_chromium(pw):
    try:
        return pw.chromium.launch()
    except Exception as first:
        path = os.environ.get("CHROME_PATH") or "/usr/bin/google-chrome"
        try:
            return pw.chromium.launch(executable_path=path)
        except Exception as second:
            pytest.fail(
                f"No se pudo lanzar chromium (default: {str(first).splitlines()[0]}; "
                f"{path}: {str(second).splitlines()[0]})"
            )


@pytest.fixture(params=["chromium", "webkit"])
def browser(request, pw):
    if request.param == "chromium":
        b = _launch_chromium(pw)
    else:
        try:
            b = pw.webkit.launch()
        except Exception as e:
            pytest.skip(f"webkit no disponible en este entorno: {str(e).splitlines()[0]}")
    yield b
    b.close()


@pytest.fixture
def page(browser, base_url):
    ctx = browser.new_context(viewport={"width": 390, "height": 844})
    ctx.route(
        "**/*",
        lambda r: r.abort() if any(h in r.request.url for h in BLOCKED) else r.continue_(),
    )
    pg = ctx.new_page()
    pg.errors = []
    pg.on("pageerror", lambda e: pg.errors.append(str(e)))
    pg.base_url = base_url
    yield pg
    ctx.close()
