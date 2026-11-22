def abrir(page, query, hash_=""):
    page.goto(f"{page.base_url}/index.html{query}{hash_}")
    page.wait_for_selector("#app h1")


def nav_visible(page):
    return page.is_visible(".nav")


def test_sin_sesion_va_a_login_sin_nav(page):
    abrir(page, "?fake=1&sesion=0")
    assert page.text_content("#app h1") == "Entra a Forja"
    assert page.evaluate("location.hash") == "#login"
    assert not nav_visible(page)
    assert page.get_attribute('#app input[type=email]', "autocomplete") == "email"
    assert page.get_attribute('#app input[type=email]', "inputmode") == "email"
    assert page.errors == []


def test_login_correo_y_codigo_lleva_a_onboarding(page):
    abrir(page, "?fake=1&sesion=0")
    page.fill("#app input[type=email]", "a@b.cl")
    page.click("text=Enviar código")
    page.wait_for_selector("text=Te enviamos un código a tu correo")
    code = page.locator("#app input[autocomplete=one-time-code]")
    assert code.get_attribute("inputmode") == "numeric"
    assert code.get_attribute("maxlength") == "10"
    code.fill("123456")
    page.click("text=Entrar")
    page.wait_for_function("location.hash === '#onboarding'")
    assert page.text_content("#app h1") == "Cuéntanos de ti"
    assert not nav_visible(page)


def test_codigo_incorrecto_muestra_error(page):
    abrir(page, "?fake=1&sesion=0")
    page.fill("#app input[type=email]", "a@b.cl")
    page.click("text=Enviar código")
    page.fill("#app input[autocomplete=one-time-code]", "000000")
    page.click("text=Entrar")
    page.wait_for_selector("text=Código incorrecto o vencido")
    assert page.evaluate("location.hash") == "#login"


def test_usar_otro_correo_vuelve_al_paso_de_correo(page):
    abrir(page, "?fake=1&sesion=0")
    page.fill("#app input[type=email]", "a@b.cl")
    page.click("text=Enviar código")
    page.click("text=Usar otro correo")
    page.wait_for_selector("#app input[type=email]")


def test_google_inicia_sesion(page):
    abrir(page, "?fake=1&sesion=0")
    page.click("text=Continuar con Google")
    page.wait_for_function("location.hash === '#onboarding'")


def test_onboarding_preview_y_guardar(page):
    abrir(page, "?fake=1")
    page.wait_for_function("location.hash === '#onboarding'")
    page.fill("#f-nombre", "Demo")
    page.check("input[name=sexo][value=h]")
    page.fill("#f-edad", "33")
    page.fill("#f-estatura", "178")
    page.fill("#f-peso", "111.8")
    page.fill("#f-pesoMeta", "95")
    page.fill("#f-dias", "3")
    page.check("input[name=objetivo][value=bajar]")
    page.wait_for_function("document.querySelector('#t-k').value === '2400'")
    assert page.input_value("#t-p") == "190"
    assert "2400" in page.text_content("#preview")
    page.click("text=Guardar")
    page.wait_for_function("location.hash === '#hoy'")
    page.wait_for_selector(".nav", state="visible")
    page.wait_for_function("document.querySelector('#app h1').textContent === 'Hoy'")
    assert page.errors == []


def test_onboarding_valida_y_no_calcula_con_nan(page):
    abrir(page, "?fake=1")
    page.fill("#f-edad", "200")
    page.click("text=Guardar")
    page.wait_for_selector("text=La edad debe estar entre 14 y 90 años")
    assert page.evaluate("location.hash") == "#onboarding"
    assert "NaN" not in page.text_content("#app")


def test_meta_editada_se_conserva(page):
    abrir(page, "?fake=1")
    page.fill("#f-nombre", "X")
    page.check("input[name=sexo][value=h]")
    for k, v in (("edad", "33"), ("estatura", "178"), ("peso", "111.8"), ("pesoMeta", "95"), ("dias", "3")):
        page.fill(f"#f-{k}", v)
    page.check("input[name=objetivo][value=bajar]")
    page.wait_for_function("document.querySelector('#t-k').value === '2400'")
    page.fill("#t-k", "2300")
    page.fill("#f-dias", "4")
    assert page.input_value("#t-k") == "2300"


def test_perfil_prellenado_y_cerrar_sesion(page):
    abrir(page, "?fake=1&perfil=1", "#perfil")
    assert page.text_content("#app h1") == "Tu perfil"
    assert page.input_value("#f-nombre") == "Demo"
    assert nav_visible(page)
    page.click("text=Cerrar sesión")
    page.wait_for_function("location.hash === '#login'")
    assert not nav_visible(page)


def test_cerrar_sesion_sin_red_muestra_error(page):
    abrir(page, "?fake=1&perfil=1", "#perfil")
    page.evaluate("window.__forjaFake.failNext('auth.signOut', {code: 'offline'})")
    page.click("text=Cerrar sesión")
    page.wait_for_selector("text=No se pudo cerrar sesión. Revisa tu conexión.")
    assert page.evaluate("location.hash") == "#perfil"
    assert page.is_enabled("#salir")
    page.click("#salir")
    page.wait_for_function("location.hash === '#login'")


def test_nombre_se_escapa(page):
    abrir(page, "?fake=1")
    page.fill("#f-nombre", '"><img src=x onerror=window.__xss=1>')
    page.fill("#f-edad", "200")
    page.click("text=Guardar")
    page.wait_for_selector("#f-nombre")
    assert page.evaluate("window.__xss") is None
    assert page.input_value("#f-nombre") == '"><img src=x onerror=window.__xss=1>'


def test_evento_auth_repetido_no_borra_formulario(page):
    abrir(page, "?fake=1")
    page.fill("#f-nombre", "Ana")
    page.evaluate("window.__forjaFake.emit()")
    page.wait_for_timeout(300)
    assert page.input_value("#f-nombre") == "Ana"


def test_ajustes_avanzados_se_abre_con_error(page):
    abrir(page, "?fake=1")
    page.click("summary")
    page.fill("#f-ajustePct", "99")
    page.click("summary")
    page.click("text=Guardar")
    page.wait_for_selector("text=El ajuste debe estar entre 0 y 40 %")
    assert page.evaluate("document.querySelector('details').open")


def test_meta_fuera_de_rango_da_error(page):
    abrir(page, "?fake=1")
    page.fill("#f-nombre", "X")
    page.check("input[name=sexo][value=h]")
    for k, v in (("edad", "33"), ("estatura", "178"), ("peso", "111.8"), ("pesoMeta", "95"), ("dias", "3")):
        page.fill(f"#f-{k}", v)
    page.check("input[name=objetivo][value=bajar]")
    page.fill("#t-k", "100")
    page.click("text=Guardar")
    page.wait_for_selector("text=Las kcal deben estar entre 800 y 6000")
    assert page.evaluate("location.hash") == "#onboarding"


def test_codigo_corto_pide_6_digitos(page):
    abrir(page, "?fake=1&sesion=0")
    page.fill("#app input[type=email]", "a@b.cl")
    page.click("text=Enviar código")
    page.fill("#app input[autocomplete=one-time-code]", "12 3")
    page.click("text=Entrar")
    page.wait_for_selector("text=Ingresa el código completo (al menos 6 dígitos)")


def enviar_con_falla(page, spec):
    abrir(page, "?fake=1&sesion=0")
    page.evaluate("s => window.__forjaFake.failNext('auth.sendCode', s)", spec)
    page.fill("#app input[type=email]", "a@b.cl")
    page.click("text=Enviar código")


def test_limite_de_envio_pide_esperar(page):
    enviar_con_falla(page, {"code": "server", "status": 429, "reason": "over_email_send_rate_limit", "message": "email rate limit exceeded"})
    page.wait_for_selector("text=Espera un minuto antes de pedir otro código.")
    assert page.is_visible("#app input[type=email]")


def test_correo_no_habilitado_sugiere_google(page):
    enviar_con_falla(page, {"code": "server", "status": 400, "reason": "email_address_not_authorized", "message": "Email address \"a@b.cl\" not authorized"})
    page.wait_for_selector("text=Por ahora entra con Google (el correo aún no está habilitado).")


def test_codigo_de_8_digitos_se_acepta(page):
    abrir(page, "?fake=1&sesion=0")
    page.fill("#app input[type=email]", "a@b.cl")
    page.click("text=Enviar código")
    page.fill("#app input[autocomplete=one-time-code]", "12345678")
    page.click("text=Entrar")
    # el fake solo acepta 123456: llega al servidor (no lo frena la validación local)
    page.wait_for_selector("text=Código incorrecto o vencido")


def test_perfil_guardado_confirma(page):
    abrir(page, "?fake=1&perfil=1", "#perfil")
    page.click("text=Guardar")
    page.wait_for_selector("text=Guardado ✓")
