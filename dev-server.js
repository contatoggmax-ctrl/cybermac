// Local Development & Serverless Emulator Server for Sodimac MX + XPag Global
const http = require('http');
const fs = require('fs');
const path = require('path');

// Load .env if present (zero external dependencies)
const envPath = path.join(__dirname, '.env');
if (fs.existsSync(envPath)) {
  const lines = fs.readFileSync(envPath, 'utf8').split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eqIdx = trimmed.indexOf('=');
    if (eqIdx > 0) {
      const k = trimmed.slice(0, eqIdx).trim();
      let v = trimmed.slice(eqIdx + 1).trim();
      v = v.replace(/^["']|["']$/g, '');
      if (!(k in process.env)) process.env[k] = v;
    }
  }
}

const PORT = Number(process.env.PORT || 3000);
const ROOT_DIR = __dirname;

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.ico': 'image/x-icon'
};

const API_ROUTES = {
  '/api/checkout/create-spei': require('./api/checkout/create-spei'),
  '/api/checkout/create-payment': require('./api/checkout/create-payment'),
  '/api/checkout/status': require('./api/checkout/status'),
  '/api/webhooks/xpag': require('./api/webhooks/xpag'),
  '/api/sandbox/simulate': require('./api/sandbox/simulate')
};

function createServer() {
  return http.createServer(async (req, res) => {
    const cleanPath = decodeURIComponent(req.url.split('?')[0]);

    if (API_ROUTES[cleanPath]) {
      try {
        await API_ROUTES[cleanPath](req, res);
      } catch (err) {
        console.error('[API Error]', cleanPath, err);
        if (!res.writableEnded) {
          res.statusCode = 500;
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify({ ok: false, error: 'Internal Server Error' }));
        }
      }
      return;
    }

    let reqPath = cleanPath;
    if (reqPath === '/' || reqPath === '/sodimac-mx') reqPath = '/index.html';
    if (reqPath === '/checkout') reqPath = '/checkout.html';

    const filePath = path.join(ROOT_DIR, reqPath);
    if (!filePath.startsWith(ROOT_DIR)) {
      res.writeHead(403);
      return res.end('Forbidden');
    }

    fs.stat(filePath, (err, stats) => {
      if (err || !stats.isFile()) {
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
        return res.end(`Not Found: ${reqPath}`);
      }
      const ext = path.extname(filePath).toLowerCase();
      res.writeHead(200, { 'Content-Type': MIME_TYPES[ext] || 'application/octet-stream' });
      fs.createReadStream(filePath).pipe(res);
    });
  });
}

if (require.main === module) {
  const server = createServer();
  server.listen(PORT, '127.0.0.1', () => {
    console.log(`[Sodimac MX Dev Server] Running at http://127.0.0.1:${PORT}`);
    console.log(`  Home:     http://127.0.0.1:${PORT}/index.html`);
    console.log(`  Product:  http://127.0.0.1:${PORT}/product.html`);
    console.log(`  Checkout: http://127.0.0.1:${PORT}/checkout.html`);
    console.log(`  XPag Env: ${process.env.XPAG_ENV || (process.env.XPAG_CLIENT_ID ? 'production' : 'sandbox')}`);
  });
}

module.exports = { createServer };
