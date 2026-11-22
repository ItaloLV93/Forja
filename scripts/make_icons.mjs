// Genera los iconos de la PWA desde una marca SVG (mancuerna con discos rojo/azul/amarillo).
// Uso: node scripts/make_icons.mjs   (requiere sharp global en /opt/npm-tools)
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const require = createRequire('/opt/npm-tools/node_modules/');
const sharp = require('sharp');
const out = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'icons');
mkdirSync(out, { recursive: true });

// Marca en un lienzo de 512 con el contenido dentro de ~330px centrales.
const mark = `
  <rect x="96" y="243" width="320" height="26" rx="8" fill="#c9ccd1"/>
  <rect x="150" y="150" width="34" height="212" rx="8" fill="#d42a20"/>
  <rect x="328" y="150" width="34" height="212" rx="8" fill="#d42a20"/>
  <rect x="118" y="178" width="30" height="156" rx="8" fill="#2357d6"/>
  <rect x="364" y="178" width="30" height="156" rx="8" fill="#2357d6"/>
  <rect x="92" y="206" width="24" height="100" rx="7" fill="#e2a400"/>
  <rect x="396" y="206" width="24" height="100" rx="7" fill="#e2a400"/>`;

function svg({ rounded, scale }) {
  const bg = `<rect width="512" height="512" rx="${rounded ? 96 : 0}" fill="#131416"/>`;
  const t = `translate(256 256) scale(${scale}) translate(-256 -256)`;
  return Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">${bg}<g transform="${t}">${mark}</g></svg>`);
}

const jobs = [
  ['icon-192.png', 192, { rounded: true, scale: 1.1 }],
  ['icon-512.png', 512, { rounded: true, scale: 1.1 }],
  ['icon-maskable-512.png', 512, { rounded: false, scale: 0.9 }], // zona segura (80% central)
  ['apple-touch-icon.png', 180, { rounded: false, scale: 1.1 }],
];
for (const [name, size, opt] of jobs) {
  await sharp(svg(opt)).resize(size, size).png().toFile(path.join(out, name));
  console.log('icons/' + name);
}
