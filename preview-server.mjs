import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(fileURLToPath(import.meta.url));
const types = {
  '.html': 'text/html; charset=utf-8', '.svg': 'image/svg+xml',
  '.md': 'text/markdown; charset=utf-8', '.json': 'application/json',
  '.jpg': 'image/jpeg', '.woff2': 'font/woff2', '.css': 'text/css',
};

const server = http.createServer(async (req, res) => {
  try {
    let urlPath = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
    if (urlPath === '/') urlPath = '/preview.html';
    const target = path.join(root, path.normalize(urlPath).replace(/^(\.\.(\/|\\|$))+/, ''));
    if (!target.startsWith(root)) { res.writeHead(403).end('Forbidden'); return; }
    const body = await fs.readFile(target);
    res.writeHead(200, { 'Content-Type': types[path.extname(target)] || 'application/octet-stream' });
    res.end(body);
  } catch {
    res.writeHead(404, { 'Content-Type': 'text/plain' }).end('Not found');
  }
});

const port = Number(process.env.PORT || 4173);
server.listen(port, () => console.log(`Preview: http://localhost:${port}/`));
