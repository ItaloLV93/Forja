// Fechas en America/Santiago. Formato interno aaaa-mm-dd; visible dd-mm-aaaa.
const fmt = new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Santiago' });

export function todayCL(now = new Date()) {
  return fmt.format(now);
}

export function addDays(iso, n) {
  const [y, m, d] = iso.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + n));
  return dt.toISOString().slice(0, 10);
}

export function fmtCL(iso) {
  const [y, m, d] = iso.split('-');
  return `${d}-${m}-${y}`;
}
