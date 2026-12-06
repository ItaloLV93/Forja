// Sección "Respaldo" del Perfil (solo modo personal): exportar e importar todos los datos del dispositivo.
export const nombreArchivo = (d = new Date()) => {
  const p = (n) => String(n).padStart(2, '0');
  return `forja-respaldo-${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}.json`;
};

export function respaldoView() {
  return `<section class="card respaldo" id="respaldo"><h2>Respaldo</h2>
    <p class="muted">Tus datos viven solo en este dispositivo. Guarda un respaldo de vez en cuando. Las fotos de progreso no van en el respaldo.</p>
    <button class="btn" id="resp-exportar" type="button">Exportar mis datos</button>
    <label class="btn" for="resp-archivo" id="resp-importar">Importar respaldo</label>
    <input id="resp-archivo" type="file" accept=".json,application/json" hidden>
    <div id="resp-resumen" class="resp-resumen" hidden>
      <p id="resp-resumen-txt"></p>
      <button class="btn primary" id="resp-aplicar" type="button">Reemplazar mis datos</button>
    </div>
    <p class="err" id="resp-msg" role="alert"></p>
  </section>`;
}

export function mountRespaldo(el, { api, hoy = () => new Date() }) {
  if (!api.local || !api.backup) return;
  el.insertAdjacentHTML('beforeend', respaldoView());
  const $ = (s) => el.querySelector(s);
  const msg = $('#resp-msg');
  const decir = (t, ok = false) => { msg.textContent = t; msg.classList.toggle('ok', ok); };
  let pendiente = null;

  $('#resp-exportar').addEventListener('click', async () => {
    decir('');
    try {
      const dump = await api.backup.exportJson();
      const nombre = nombreArchivo(hoy());
      const blob = new Blob([JSON.stringify(dump, null, 1)], { type: 'application/json' });
      const file = typeof File === 'function' ? new File([blob], nombre, { type: 'application/json' }) : null;
      if (file && navigator.canShare && navigator.canShare({ files: [file] }) && navigator.share) {
        try {
          await navigator.share({ files: [file], title: 'Respaldo de Forja' });
          decir('Respaldo listo.', true);
          return;
        } catch (e) {
          if (e && e.name === 'AbortError') return; // la persona cerró la hoja de compartir
        }
      }
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url; a.download = nombre;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      decir('Respaldo descargado.', true);
    } catch (e) {
      console.error('No se pudo exportar:', e);
      decir('No se pudo crear el respaldo.');
    }
  });

  $('#resp-archivo').addEventListener('change', async (ev) => {
    const input = ev.target;
    const f = input.files && input.files[0];
    pendiente = null;
    $('#resp-resumen').hidden = true;
    decir('');
    if (!f) return;
    try {
      if (f.size > 8 * 1024 * 1024) throw new Error('El respaldo es demasiado grande.');
      let obj;
      try { obj = JSON.parse(await f.text()); } catch { throw new Error('Este archivo no es un respaldo de Forja.'); }
      if (!obj || obj.app !== 'forja' || obj.v !== 1 || !obj.data || typeof obj.data !== 'object') throw new Error('Este archivo no es un respaldo de Forja.');
      const d = obj.data;
      const n = (x) => (Array.isArray(x) ? x.length : 0);
      pendiente = obj;
      $('#resp-resumen-txt').textContent = `Respaldo del ${String(obj.at || '').slice(0, 10) || 'archivo'}: ${n(d.diary)} registros de diario, ${n(d.foods)} alimentos propios, ${n(d.weights)} pesos y ${n(d.measures)} registros de medidas. Al reemplazar se pierden los datos actuales de este dispositivo.`;
      $('#resp-resumen').hidden = false;
    } catch (e) {
      decir(e && e.message ? e.message : 'No se pudo leer el archivo.');
    } finally {
      input.value = '';
    }
  });

  $('#resp-aplicar').addEventListener('click', async () => {
    if (!pendiente) return;
    const btn = $('#resp-aplicar');
    btn.disabled = true;
    try {
      const r = await api.backup.importJson(pendiente);
      pendiente = null;
      $('#resp-resumen').hidden = true;
      decir(`Datos reemplazados: ${r.diario} registros de diario, ${r.alimentos} alimentos propios, ${r.pesos || 0} pesos y ${r.medidas || 0} registros de medidas. Recarga la app para ver los cambios.`, true);
    } catch (e) {
      decir(e && e.message ? e.message : 'No se pudo importar el respaldo.');
    } finally {
      btn.disabled = false;
    }
  });
}
