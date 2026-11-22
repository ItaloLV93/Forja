#!/usr/bin/env node
// Antes de cada despliegue: cambia VERSION de sw.js a una marca de tiempo para que los
// celulares instalen el shell nuevo y borren las cachés viejas.
//   node scripts/bump_sw_version.mjs [ruta/a/sw.js]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const RE = /const VERSION = '[^']*';/;

export function stamp(d = new Date()) {
  const p = (n) => String(n).padStart(2, '0');
  return `forja-${d.getUTCFullYear()}${p(d.getUTCMonth() + 1)}${p(d.getUTCDate())}-${p(d.getUTCHours())}${p(d.getUTCMinutes())}${p(d.getUTCSeconds())}`;
}

export function bump(src, version) {
  if (!RE.test(src)) throw new Error("No se encontró `const VERSION = '...';` en sw.js");
  return src.replace(RE, `const VERSION = '${version}';`);
}

function main() {
  const file = path.resolve(process.argv[2] || path.join(ROOT, 'sw.js'));
  const version = stamp();
  try {
    fs.writeFileSync(file, bump(fs.readFileSync(file, 'utf8'), version));
  } catch (e) {
    process.stderr.write(`${e.message}\n`);
    process.exit(1);
  }
  process.stdout.write(`${path.relative(process.cwd(), file) || file}: VERSION = '${version}'\n`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
