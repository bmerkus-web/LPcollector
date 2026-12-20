// Kleine statische server om lokaal te testen: node tools/serve.mjs [poort]
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';

const poort = Number(process.argv[2]) || 8080;
const wortel = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const typen = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.jpg': 'image/jpeg' };

http.createServer((req, res) => {
  const pad = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  let bestand = path.join(wortel, pad.endsWith('/') ? pad + 'index.html' : pad);
  if (!bestand.startsWith(wortel) || !fs.existsSync(bestand)) {
    res.writeHead(404);
    res.end('niet gevonden');
    return;
  }
  res.writeHead(200, { 'Content-Type': typen[path.extname(bestand)] ?? 'application/octet-stream' });
  fs.createReadStream(bestand).pipe(res);
}).listen(poort, () => console.log(`http://localhost:${poort}`));
