// Static file server for the film. Usage: node serve.mjs [port]
import { createServer } from 'node:http';
import { createReadStream, statSync } from 'node:fs';
import { extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('.', import.meta.url));
let port = Number(process.argv[2]) || 8080;
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.jpg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp', '.woff2': 'font/woff2', '.bin': 'application/octet-stream', '.md': 'text/markdown; charset=utf-8' };

const server = createServer((req, res) => {
  let path;
  try { path = normalize(join(root, decodeURIComponent(new URL(req.url, 'http://x').pathname))); } catch { res.writeHead(400).end(); return; }
  if (path.endsWith(sep)) path = join(path, 'index.html');
  let stat;
  if (path.startsWith(root)) try { stat = statSync(path); } catch { /* not found */ }
  if (!stat?.isFile()) { res.writeHead(404).end('Not found'); return; }
  res.writeHead(200, { 'Content-Type': types[extname(path)] ?? 'application/octet-stream', 'Content-Length': stat.size, 'Cache-Control': 'no-cache' });
  createReadStream(path).pipe(res);
});
const listen = () => server.listen(port, '127.0.0.1');
server.on('listening', () => console.log(`The film is playing at http://localhost:${port}  (Ctrl+C to stop)`));
server.on('error', e => { if (e.code !== 'EADDRINUSE') throw e; console.log(`Port ${port} is busy, trying ${++port}`); listen(); });
listen();
