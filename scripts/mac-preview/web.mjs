// Standalone fallback for a Mac without an iOS runtime. No npm installation needed.
import { execFile } from 'node:child_process';
import { createServer } from 'node:http';
import { readFileSync, createReadStream, readdirSync } from 'node:fs';
import { extname, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const archiveRoot = fileURLToPath(new URL('../../mobile/dist/', import.meta.url));
const types = { '.js': 'text/javascript', '.ttf': 'font/ttf', '.png': 'image/png', '.css': 'text/css' };

export function startWeb(root = archiveRoot) {
  const files = new Map();
  for (const item of readdirSync(root, { recursive: true, withFileTypes: true })) {
    if (!item.isFile() || !types[extname(item.name)]) continue;
    const path = resolve(item.parentPath ?? item.path, item.name);
    files.set('/' + relative(root, path).split(sep).join('/'), path);
  }
  const html = readFileSync(resolve(root, 'index.html'), 'utf8')
    .replace('<html lang="en">', '<html lang="ka">')
    .replace(
      '</head>',
      `<style>
      html body { background: #e5efeb; }
      #root { width: 100%; max-width: 430px; margin: auto; background: white; box-shadow: 0 6px 44px #10352622; }
      @media(min-width:550px){ #root {max-height:900px; border-radius:28px; overflow:hidden;} }
    </style></head>`,
    );
  const server = createServer(async (req, res) => {
    const fail = (code) => res.writeHead(code).end();
    if (req.method !== 'GET') return fail(405);
    // A local webview can forward the request from a different loopback port.
    if (!/^(127\.0\.0\.1|localhost)(:\d+)?$/.test(req.headers.host ?? '')) return fail(403);
    try {
      const url = new URL(req.url, 'http://127.0.0.1');
      const path = decodeURIComponent(url.pathname);
      const file = files.get(path);
      if (file) {
        res.setHeader('Content-Type', types[extname(file)]);
        return createReadStream(file)
          .on('error', () => res.destroy())
          .pipe(res);
      }
      res.setHeader('Cache-Control', 'no-store');
      if (path === '/favicon.ico') return fail(204);
      if (!path.startsWith('/api/') && !path.includes('.')) {
        res.setHeader('Content-Type', 'text/html; charset=utf-8');
        return res.end(html);
      }
      const date = url.searchParams.get('date') ?? '';
      let publicPath;
      if (path === '/api/public/config') publicPath = path;
      else if (path === '/api/public/slots' && /^\d{4}-\d{2}-\d{2}$/.test(date))
        publicPath = path + '?direction=gori-tbilisi&date=' + date;
      else return fail(404);
      const upstream = await fetch('https://green-taxi.ge' + publicPath, {
        headers: { Accept: 'application/json' },
        signal: AbortSignal.timeout(12000),
        redirect: 'error',
      });
      const data = await upstream.json();
      res.writeHead(upstream.status, { 'Content-Type': 'application/json' }).end(JSON.stringify(data));
    } catch {
      res
        .writeHead(503, { 'Content-Type': 'application/json' })
        .end(JSON.stringify({ error: 'განრიგი ვერ ჩაიტვირთა.' }));
    }
  });
  server.listen(0, '127.0.0.1', () => {
    const url = 'http://127.0.0.1:' + server.address().port + '/';
    console.log('ბრაუზერის ვერსია · ' + url);
    console.log('დატოვე Terminal ღია. გასაჩერებლად დააჭირე Control + C.');
    if (process.platform === 'darwin') execFile('open', [url]);
  });
  return server;
}
