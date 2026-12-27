// Le site construit avec son service worker (configuration `e2e-pwa`), servi comme en prod : fichiers statiques, repli sur
// index.csr.html, et /api relayé vers l'hôte de test. Les specs modifient la copie servie (`siteDir`) pour « déployer » une
// nouvelle version ; le dossier de build reste intact.
// Usage : node e2e-pwa/site.mjs <dossier servi> <port> <port de l'API>
import { createServer, request } from 'node:http';
import { cpSync, existsSync, readFileSync, rmSync, statSync } from 'node:fs';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const TYPES = {
  '.css': 'text/css', '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.json': 'application/json', '.mp3': 'audio/mpeg',
  '.png': 'image/png', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json', '.woff2': 'font/woff2',
};

const [siteDir, port, apiPort] = process.argv.slice(2);

rmSync(siteDir, { recursive: true, force: true });
cpSync(fileURLToPath(new URL('../dist/e2e-pwa/browser', import.meta.url)), siteDir, { recursive: true });

createServer((incoming, outgoing) => {
  const path = new URL(incoming.url, 'http://site').pathname;
  if (path.startsWith('/api/') || path === '/health') {
    const proxied = request({ port: Number(apiPort), path: incoming.url, method: incoming.method, headers: incoming.headers }, (response) => {
      outgoing.writeHead(response.statusCode, response.headers);
      response.pipe(outgoing);
    });
    proxied.on('error', () => outgoing.writeHead(502).end());
    incoming.pipe(proxied);
    return;
  }

  let file = join(siteDir, normalize(decodeURIComponent(path)));
  if (path === '/') file = join(siteDir, 'index.html');
  else if (!existsSync(file) || statSync(file).isDirectory()) {
    // Un fichier absent est un 404 ; une adresse de page reçoit l'application.
    if (extname(path)) return void outgoing.writeHead(404).end();
    file = join(siteDir, 'index.csr.html');
  }
  outgoing.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream', 'cache-control': 'no-cache' });
  outgoing.end(readFileSync(file));
}).listen(Number(port));
