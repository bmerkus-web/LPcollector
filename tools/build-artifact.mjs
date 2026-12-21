// Bouwt de artifactversie in de map artifact/: dezelfde code, met LP_ARTIFACT aan.
// Daarna publiceren als Claude-artifact (alle bestanden in artifact/).
import fs from 'node:fs';
import path from 'node:path';

const wortel = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const doel = path.join(wortel, 'artifact');

fs.rmSync(doel, { recursive: true, force: true });
fs.mkdirSync(doel, { recursive: true });
for (const map of ['js', 'css']) fs.cpSync(path.join(wortel, map), path.join(doel, map), { recursive: true });
fs.copyFileSync(path.join(wortel, 'icon.svg'), path.join(doel, 'icon.svg'));
fs.copyFileSync(path.join(wortel, 'favicon.ico'), path.join(doel, 'favicon.ico'));

let html = fs.readFileSync(path.join(wortel, 'index.html'), 'utf8');
// Geen manifest en servicewerker in een artifact; wel de vlag vóór de app start.
html = html.replace(/\s*<link rel="manifest"[^>]*>/, '');
html = html.replace(/\s*<link rel="apple-touch-icon"[^>]*>/, '');
html = html.replace('<script type="module" src="js/app.js"></script>', '<script>window.LP_ARTIFACT = true;</script>\n  <script type="module" src="js/app.js"></script>');
if (!html.includes('LP_ARTIFACT')) throw new Error('Vlag niet ingevoegd');
fs.writeFileSync(path.join(doel, 'index.html'), html);

const bestanden = [];
(function lijst(map) {
  for (const f of fs.readdirSync(map, { withFileTypes: true })) {
    const vol = path.join(map, f.name);
    if (f.isDirectory()) lijst(vol);
    else bestanden.push(path.relative(doel, vol));
  }
})(doel);
console.log(bestanden.join('\n'));
