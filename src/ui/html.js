// Utilidades de plantillas HTML.
export function esc(v) {
  return String(v == null ? '' : v)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

// Flecha de "volver" (SVG con el color del texto); la usan los enlaces y botones de vuelta.
export const FLECHA_VOLVER = '<svg class="volver-ico" viewBox="0 0 24 24" width="20" height="20" role="img" aria-label="Flecha hacia atrás" focusable="false"><path d="M15 5l-7 7 7 7" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>';
