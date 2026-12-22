// Serves the web game on http://127.0.0.1:5174 and lets the exporter page save files.
// Run: node tools/export/server.mjs   then open http://127.0.0.1:5174/?export
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const OUT = path.join(ROOT, 'game', 'assets', 'gen');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.glb': 'model/gltf-binary' };

http.createServer((req, res) => {
  const url = new URL(req.url, 'http://127.0.0.1');
  if (req.method === 'POST' && url.pathname === '/save') {
    const name = url.searchParams.get('name') || '';
    // Only our own page may save, and only plain file names inside game/assets/gen
    if (req.headers.origin !== 'http://127.0.0.1:5174' || !/^[a-z0-9_]+\.(glb|png|json)$/.test(name)) { res.writeHead(403).end(); return; }
    const chunks = [];
    req.on('data', c => chunks.push(c));
    req.on('end', () => { fs.mkdirSync(OUT, { recursive: true }); fs.writeFileSync(path.join(OUT, name), Buffer.concat(chunks)); res.end('ok'); });
    return;
  }
  if (url.pathname === '/vehicles.json') { const d = path.join(ROOT, 'assets/vehicles'); res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(fs.existsSync(d) ? fs.readdirSync(d).filter(f => f.endsWith('.glb')) : [])); return; }
  const file = path.join(ROOT, decodeURIComponent(url.pathname === '/' ? '/index.html' : url.pathname));
  if (!file.startsWith(ROOT + path.sep) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404).end(); return; }
  res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
  fs.createReadStream(file).pipe(res);
}).listen(5174, '127.0.0.1', () => console.log('Exporter on http://127.0.0.1:5174/?export'));
