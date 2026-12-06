import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { detectPlatform, installView, offlineBanner, OFFLINE_TEXT } from '../../src/ui/install.js';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const sw = readFileSync(path.join(root, 'sw.js'), 'utf8');
const shell = new Function(`return ${/const SHELL = (\[[\s\S]*?\]);/.exec(sw)[1]}`)();

test('todo archivo de SHELL existe y las rutas son relativas', () => {
  for (const f of shell) {
    assert.ok(f.startsWith('./'), `${f} debe ser relativa`);
    assert.ok(existsSync(path.join(root, f)), `${f} no existe`);
  }
});

test('SHELL incluye todos los módulos de src/', () => {
  const walk = (d) => readdirSync(d).flatMap((n) => {
    const p = path.join(d, n);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });
  for (const p of walk(path.join(root, 'src'))) {
    const rel = './' + path.relative(root, p).split(path.sep).join('/');
    assert.ok(shell.includes(rel), `${rel} falta en SHELL`);
  }
});

test('manifest con rutas relativas y datos clave', () => {
  const m = JSON.parse(readFileSync(path.join(root, 'manifest.webmanifest'), 'utf8'));
  assert.equal(m.display, 'standalone');
  assert.equal(m.start_url, './#hoy');
  for (const i of m.icons) assert.ok(existsSync(path.join(root, i.src)), i.src);
});

test('detectPlatform', () => {
  assert.equal(detectPlatform('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)', 5), 'ios');
  assert.equal(detectPlatform('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 5), 'ios');
  assert.equal(detectPlatform('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 0), 'other');
  assert.equal(detectPlatform('Mozilla/5.0 (Linux; Android 14; Pixel 8)', 5), 'android');
});

test('installView por plataforma', () => {
  const ios = installView({ platform: 'ios' });
  assert.match(ios, /Compartir/); assert.match(ios, /Agregar a pantalla de inicio/);
  assert.match(installView({ platform: 'android' }), /Instalar app/);
  assert.match(installView({ platform: 'android', canPrompt: true }), /id="btn-instalar"/);
  assert.match(installView({ standalone: true, platform: 'ios' }), /Ya está instalada ✓/);
});

test('offlineBanner reacciona a offline/online', () => {
  const listeners = {};
  const el = { hidden: true, setAttribute() {}, className: '' };
  const doc = { querySelector: () => el, createElement: () => el, body: { prepend() {} } };
  const win = { navigator: { onLine: true }, addEventListener: (n, f) => { listeners[n] = f; } };
  offlineBanner(win, doc);
  assert.equal(el.hidden, true);
  listeners.offline(); assert.equal(el.hidden, false);
  listeners.online(); assert.equal(el.hidden, true);
  win.navigator.onLine = false; offlineBanner(win, doc);
  assert.equal(el.hidden, false);
  assert.equal(OFFLINE_TEXT, 'Sin conexión: mostrando lo guardado');
});

test('SWR revalida con cache no-cache', () => {
  assert.match(sw, /fetch\(request, \{ cache: 'no-cache' \}\)/);
});

test('bump_sw_version reemplaza VERSION por una marca de tiempo', async () => {
  const { mkdtempSync, writeFileSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const { spawnSync } = await import('node:child_process');
  const { bump, stamp } = await import('../../scripts/bump_sw_version.mjs');
  assert.equal(stamp(new Date('2026-11-22T03:04:05Z')), 'forja-20261122-030405');
  assert.throws(() => bump('nada', 'x'));
  const dir = mkdtempSync(path.join(tmpdir(), 'forja-sw-'));
  const f = path.join(dir, 'sw.js');
  writeFileSync(f, sw);
  const r = spawnSync('node', [path.join(root, 'scripts/bump_sw_version.mjs'), f], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  const out = readFileSync(f, 'utf8');
  assert.match(out, /const VERSION = 'forja-\d{8}-\d{6}';/);
  assert.equal(out.replace(/const VERSION = '[^']*';/, ''), sw.replace(/const VERSION = '[^']*';/, ''));
});

test('?fake=1 solo en localhost / 127.0.0.1', async () => {
  const { fakePermitido } = await import('../../src/lib/api.js');
  assert.ok(fakePermitido('localhost'));
  assert.ok(fakePermitido('127.0.0.1'));
  assert.ok(!fakePermitido('tuusuario.github.io'));
  assert.ok(!fakePermitido('localhost.evil.com'));
});

test('sw: ZXing de esm.sh y Open Food Facts no se cachean (van por red)', () => {
  assert.match(sw, /url\.hostname === 'esm\.sh' && url\.pathname\.includes\('@zxing'\)\) return;/);
  assert.ok(!/openfoodfacts/.test(sw));
  assert.ok(shell.includes('./src/lib/barcode.js') && shell.includes('./src/ui/escaner.js'));
});
