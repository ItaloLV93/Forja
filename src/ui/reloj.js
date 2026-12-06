// Herramienta "Reloj" de Entreno: cronómetro con vueltas y cuenta regresiva / intervalos.
// El estado vive en el controlador (sobrevive a repintar la vista); los tiempos salen de Date.now().
import { esc } from './html.js';
import {
  formatoReloj, parseSegundos, cronoNuevo, cronoMs, cronoCorriendo, cronoIniciar, cronoPausar, cronoVuelta, detalleVueltas,
  planIntervalos, planCuenta, faseEn, duracionTotalMs,
} from '../lib/reloj.js';

export const PRESETS = [30, 45, 60, 90, 120];
const reducidoMov = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
const NOMBRE_FASE = { cuenta: 'Cuenta regresiva', trabajo: 'Trabajo', descanso: 'Descanso' };

export function crearReloj({ getHost, ahora = () => Date.now() } = {}) {
  const m = {
    tab: 'crono', crono: cronoNuevo(), cs: false,
    cd: { intervalos: false, segTxt: '60', trabajoTxt: '30', descansoTxt: '10', rondasTxt: '5', fases: [], acumMs: 0, desde: null, avisadas: 0, terminado: false, err: '' },
  };
  let timer = null;
  let timerMs = 0;
  let audio = null;
  const reducido = reducidoMov();

  // ---- sonido y vibración (WebAudio propio, sin archivos externos) ----
  function desbloquearAudio() {
    try {
      const AC = typeof window !== 'undefined' && (window.AudioContext || window.webkitAudioContext);
      if (!AC) return;
      if (!audio) audio = new AC();
      if (audio.state === 'suspended') audio.resume();
    } catch { audio = null; }
  }
  function pitido(freq = 880, durS = 0.18, retrasoS = 0) {
    try {
      if (!audio) return;
      const t0 = audio.currentTime + retrasoS;
      const osc = audio.createOscillator();
      const g = audio.createGain();
      osc.type = 'sine'; osc.frequency.value = freq;
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(0.4, t0 + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + durS);
      osc.connect(g); g.connect(audio.destination);
      osc.start(t0); osc.stop(t0 + durS + 0.02);
    } catch { /* sin audio */ }
  }
  function avisar(final, tipoNuevo) {
    try { if (typeof navigator !== 'undefined' && navigator.vibrate) navigator.vibrate(final ? [200, 100, 200, 100, 300] : [200]); } catch { /* sin vibración */ }
    if (final) { pitido(988, 0.2, 0); pitido(988, 0.2, 0.3); pitido(1175, 0.4, 0.6); } else pitido(tipoNuevo === 'descanso' ? 660 : 880);
    const h = getHost && getHost();
    const v = h && h.querySelector('#rj-aviso');
    if (v) v.textContent = final ? 'Terminó.' : `Ahora: ${NOMBRE_FASE[tipoNuevo] || ''}.`;
  }

  // ---- cuenta regresiva ----
  const cdMs = (t) => m.cd.acumMs + (m.cd.desde != null ? t - m.cd.desde : 0);
  const cdCorriendo = () => m.cd.desde != null;
  function cdIniciar() {
    const c = m.cd;
    if (c.fases.length && !c.terminado) { c.desde = ahora(); return true; }
    let fases;
    if (!c.intervalos) {
      const s = parseSegundos(c.segTxt);
      if (s == null) { c.err = 'Ingresa segundos (1 a 5999) o m:ss, por ejemplo 90 o 1:30.'; return false; }
      fases = planCuenta(s);
    } else {
      const w = parseSegundos(c.trabajoTxt);
      const d = c.descansoTxt.trim() === '' || c.descansoTxt.trim() === '0' ? 0 : parseSegundos(c.descansoTxt);
      const r = /^\d{1,2}$/.test(c.rondasTxt.trim()) ? Number(c.rondasTxt) : 0;
      if (w == null) { c.err = 'El tiempo de trabajo debe ser de 1 a 5999 segundos o m:ss.'; return false; }
      if (d == null) { c.err = 'El descanso debe ser 0, segundos (1 a 5999) o m:ss.'; return false; }
      if (r < 1 || r > 99) { c.err = 'Las rondas deben ser entre 1 y 99.'; return false; }
      fases = planIntervalos({ trabajoS: w, descansoS: d, rondas: r });
    }
    c.err = ''; c.fases = fases; c.acumMs = 0; c.avisadas = 0; c.terminado = false; c.desde = ahora();
    return true;
  }
  function cdPausar() { const c = m.cd; if (c.desde != null) { c.acumMs = cdMs(ahora()); c.desde = null; } }
  function cdReiniciar() { Object.assign(m.cd, { fases: [], acumMs: 0, desde: null, avisadas: 0, terminado: false, err: '' }); }

  // ---- render ----
  function cronoHtml() {
    const c = m.crono;
    const corre = cronoCorriendo(c);
    const t = ahora();
    const vs = detalleVueltas(c.vueltas).reverse();
    return `<div class="rj-disp" id="rj-t" role="timer" aria-live="off">${esc(formatoReloj(cronoMs(c, t), { centesimas: m.cs }))}</div>
      <div class="ent-acc"><button type="button" class="btn primary" data-rj="crono-toggle">${corre ? 'Pausar' : (c.acumMs > 0 ? 'Reanudar' : 'Iniciar')}</button>
        <button type="button" class="btn" data-rj="vuelta"${corre ? '' : ' disabled'}>Vuelta</button>
        <button type="button" class="btn" data-rj="crono-reset"${!corre && c.acumMs === 0 && !c.vueltas.length ? ' disabled' : ''}>Reiniciar</button></div>
      <label class="rj-op"><input type="checkbox" id="rj-cs"${m.cs ? ' checked' : ''}${reducido ? ' disabled' : ''}> Mostrar centésimas${reducido ? ' (desactivado por tu preferencia de movimiento reducido)' : ''}</label>
      ${vs.length ? `<ol class="ent-lista rj-vueltas" id="rj-vueltas" reversed>${vs.map((v) => `<li class="rj-vuelta${v.mejor ? ' mejor' : ''}${v.peor ? ' peor' : ''}"><span>Vuelta ${v.n}${v.mejor ? ' · más rápida' : ''}${v.peor ? ' · más lenta' : ''}</span>
        <span><b>${esc(formatoReloj(v.parcial, { centesimas: true }))}</b> <span class="muted">${esc(formatoReloj(v.total, { centesimas: true }))}</span></span></li>`).join('')}</ol>` : ''}`;
  }
  function cuentaHtml() {
    const c = m.cd;
    if (c.fases.length) {
      const t = ahora();
      const r = faseEn(c.fases, cdMs(t));
      const corre = cdCorriendo();
      const total = c.fases.filter((f) => f.tipo !== 'descanso').length;
      const etq = c.terminado ? 'Terminó' : `${NOMBRE_FASE[r.fase.tipo]}${r.fase.tipo === 'cuenta' ? '' : ` · ronda ${r.fase.ronda} de ${total}`}`;
      return `<div class="rj-disp${c.terminado ? ' listo' : ''}" id="rj-cd-t" role="timer" aria-live="off">${esc(formatoReloj(c.terminado ? 0 : Math.ceil(r.restanteMs / 1000) * 1000))}</div>
        <p class="rj-fase" id="rj-fase" role="status">${esc(etq)}</p><p class="muted" id="rj-aviso" role="status"></p>
        <div class="ent-acc">${c.terminado ? '' : `<button type="button" class="btn primary" data-rj="cd-toggle">${corre ? 'Pausar' : 'Reanudar'}</button>`}
          <button type="button" class="btn${c.terminado ? ' primary' : ''}" data-rj="cd-reset">${c.terminado ? 'Listo' : 'Reiniciar'}</button></div>`;
    }
    const act = parseSegundos(c.segTxt);
    const presets = `<div class="chips" id="rj-presets" role="group" aria-label="Duraciones rápidas">${PRESETS.map((p) =>
      `<button type="button" class="chip" data-rj="preset" data-v="${p}" aria-pressed="${!c.intervalos && act === p}">${p} s</button>`).join('')}</div>`;
    const simple = `${presets}<label class="ent-campo">Segundos o m:ss<input id="rj-seg" inputmode="numeric" autocomplete="off" value="${esc(c.segTxt)}"></label>`;
    const interv = `<div class="ent-campos"><label>Trabajo (s o m:ss)<input id="rj-trabajo" inputmode="numeric" autocomplete="off" value="${esc(c.trabajoTxt)}"></label>
      <label>Descanso (s o m:ss)<input id="rj-descanso" inputmode="numeric" autocomplete="off" value="${esc(c.descansoTxt)}"></label>
      <label>Rondas<input id="rj-rondas" inputmode="numeric" autocomplete="off" value="${esc(c.rondasTxt)}"></label></div>`;
    return `<label class="rj-op"><input type="checkbox" id="rj-modo"${c.intervalos ? ' checked' : ''}> Modo intervalos (trabajo y descanso)</label>
      ${c.intervalos ? interv : simple}
      <p class="err" id="rj-err" role="alert">${esc(c.err)}</p>
      <button type="button" class="btn primary ent-grande" data-rj="cd-iniciar">Iniciar</button>`;
  }
  function inner() {
    const tabs = [['crono', 'Cronómetro'], ['cuenta', 'Cuenta regresiva']];
    return `<div class="rj-tabs" role="tablist" aria-label="Tipo de reloj">${tabs.map(([id, n]) =>
      `<button type="button" class="btn rj-tab" role="tab" id="rj-tab-${id}" data-rj="tab" data-v="${id}" aria-selected="${m.tab === id}" aria-controls="rj-panel">${n}</button>`).join('')}</div>
      <div id="rj-panel" role="tabpanel" aria-labelledby="rj-tab-${m.tab}">${m.tab === 'crono' ? cronoHtml() : cuentaHtml()}</div>`;
  }
  const html = () => `<div class="card rj" id="reloj-host">${inner()}</div>`;
  function refrescar(foco) {
    const h = getHost && getHost();
    if (!h) return;
    h.innerHTML = inner();
    if (foco) { const n = h.querySelector(foco); if (n) n.focus({ preventScroll: true }); }
    asegurarTick();
  }

  // ---- tick: actualiza solo los textos; avisa al cambiar de fase ----
  function tick() {
    const t = ahora();
    const h = getHost && getHost();
    if (cronoCorriendo(m.crono)) {
      const n = h && h.querySelector('#rj-t');
      if (n) n.textContent = formatoReloj(cronoMs(m.crono, t), { centesimas: m.cs });
    }
    if (cdCorriendo()) {
      const c = m.cd;
      const r = faseEn(c.fases, cdMs(t));
      if (r.terminado) {
        c.acumMs = duracionTotalMs(c.fases); c.desde = null; c.terminado = true; c.avisadas = c.fases.length;
        avisar(true);
        if (h && m.tab === 'cuenta') refrescar('[data-rj="cd-reset"]');
      } else {
        if (r.indice > c.avisadas) { c.avisadas = r.indice; avisar(false, r.fase.tipo); }
        const n = h && h.querySelector('#rj-cd-t');
        if (n) n.textContent = formatoReloj(Math.ceil(r.restanteMs / 1000) * 1000);
        const f = h && h.querySelector('#rj-fase');
        if (f) f.textContent = `${NOMBRE_FASE[r.fase.tipo]}${r.fase.tipo === 'cuenta' ? '' : ` · ronda ${r.fase.ronda} de ${c.fases.filter((x) => x.tipo !== 'descanso').length}`}`;
      }
    }
    if (!cronoCorriendo(m.crono) && !cdCorriendo()) pararTick();
  }
  function pararTick() { if (timer) { clearInterval(timer); timer = null; } }
  function asegurarTick() {
    if (!cronoCorriendo(m.crono) && !cdCorriendo()) { pararTick(); return; }
    const ms = m.cs && !reducido && m.tab === 'crono' ? 50 : 200;
    if (timer && timerMs === ms) return;
    pararTick();
    timer = setInterval(tick, ms);
    timerMs = ms;
  }

  // ---- acciones ----
  function accion(a, v) {
    const t = ahora();
    switch (a) {
      case 'tab': m.tab = v === 'cuenta' ? 'cuenta' : 'crono'; refrescar(`#rj-tab-${m.tab}`); return;
      case 'crono-toggle': desbloquearAudio(); m.crono = cronoCorriendo(m.crono) ? cronoPausar(m.crono, t) : cronoIniciar(m.crono, t); refrescar('[data-rj="crono-toggle"]'); return;
      case 'vuelta': m.crono = cronoVuelta(m.crono, t); refrescar('[data-rj="vuelta"]'); return;
      case 'crono-reset': m.crono = cronoNuevo(); refrescar('[data-rj="crono-toggle"]'); return;
      case 'preset': m.cd.segTxt = String(v); m.cd.err = ''; refrescar(`[data-rj="preset"][data-v="${v}"]`); return;
      case 'cd-iniciar': desbloquearAudio(); if (cdIniciar()) refrescar('[data-rj="cd-toggle"]'); else refrescar('#rj-err'); return;
      case 'cd-toggle': desbloquearAudio(); if (cdCorriendo()) cdPausar(); else m.cd.desde = ahora(); refrescar('[data-rj="cd-toggle"]'); return;
      case 'cd-reset': cdReiniciar(); refrescar('[data-rj="cd-iniciar"]'); return;
      default: break;
    }
  }
  function entrada(t) {
    const c = m.cd;
    if (t.id === 'rj-seg') c.segTxt = t.value;
    else if (t.id === 'rj-trabajo') c.trabajoTxt = t.value;
    else if (t.id === 'rj-descanso') c.descansoTxt = t.value;
    else if (t.id === 'rj-rondas') c.rondasTxt = t.value;
  }
  function cambio(t) {
    if (t.id === 'rj-cs') { m.cs = !!t.checked; refrescar('#rj-cs'); } else if (t.id === 'rj-modo') { m.cd.intervalos = !!t.checked; m.cd.err = ''; refrescar('#rj-modo'); } else entrada(t);
  }
  function conectar(raiz, signal) {
    const dentro = (ev) => ev.target.closest && ev.target.closest('#reloj-host');
    raiz.addEventListener('click', (ev) => { const b = ev.target.closest('[data-rj]'); if (b && dentro(ev)) accion(b.dataset.rj, b.dataset.v); }, { signal });
    raiz.addEventListener('input', (ev) => { if (dentro(ev)) entrada(ev.target); }, { signal });
    raiz.addEventListener('change', (ev) => { if (dentro(ev)) cambio(ev.target); }, { signal });
  }
  function destruir() {
    pararTick();
    try { if (audio && audio.close) audio.close(); } catch { /* ya cerrado */ }
    audio = null;
  }
  // Tras repintar la vista hay que reanudar el tick si algo sigue corriendo.
  return { html, conectar, destruir, asegurarTick, estado: m };
}
