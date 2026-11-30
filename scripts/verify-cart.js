const { chromium, devices } = require('playwright');
const http = require('http');
const fs = require('fs');
const path = require('path');

const ROOT_DIR = path.join(__dirname, '..');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf'
};

function startServer() {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      let reqPath = decodeURIComponent(req.url.split('?')[0]);
      if (reqPath === '/') reqPath = '/index.html';
      const filePath = path.join(ROOT_DIR, reqPath);
      if (!filePath.startsWith(ROOT_DIR) || !fs.existsSync(filePath) || !fs.statSync(filePath).isFile()) {
        res.writeHead(404);
        return res.end('Not found');
      }
      const ext = path.extname(filePath).toLowerCase();
      res.writeHead(200, { 'Content-Type': MIME_TYPES[ext] || 'application/octet-stream' });
      fs.createReadStream(filePath).pipe(res);
    });
    server.listen(0, '127.0.0.1', () => resolve({ server, port: server.address().port }));
  });
}

(async () => {
  const { server, port } = await startServer();
  const browser = await chromium.launch({ headless: true });
  const externalReqs = [];
  const failedLocalReqs = [];

  try {
    // 1. Desktop End-to-End Cart Flow
    const dCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const dPage = await dCtx.newPage();
    dPage.on('request', r => {
      const u = r.url();
      if (!u.startsWith(`http://127.0.0.1:${port}`) && !u.startsWith('data:')) externalReqs.push(u);
    });
    dPage.on('response', r => {
      if (r.url().startsWith(`http://127.0.0.1:${port}`) && r.status() >= 400) failedLocalReqs.push(r.url());
    });

    await dPage.goto(`http://127.0.0.1:${port}/product.html`, { waitUntil: 'networkidle' });
    await dPage.locator('.sodimac-desktop-viewport #add-to-cart-button').click();
    await dPage.waitForTimeout(450);

    // Screenshot 1-item open state on Desktop
    await dPage.screenshot({ path: path.join(ROOT_DIR, 'cart-desktop.png') });

    const step1 = await dPage.evaluate(() => ({
      isOpen: document.querySelector('.cs-drawer-panel').classList.contains('is-open'),
      title: document.querySelector('[data-testid="cart-drawer-title"]').textContent,
      total: document.querySelector('[data-testid="cart-sidebar-total"]').textContent,
      decDisabled: document.querySelector('[data-testid="counter-input-decrement"]').hasAttribute('disabled'),
      headerBadge: document.querySelector('.sodimac-desktop-viewport [class*="UserActions-module_has-count-desktop"]').textContent,
      itemImgNaturalW: document.querySelector('[data-testid="cart-item"] img')?.naturalWidth || 0
    }));
    console.log('Desktop Step 1 (Added 1 item):', step1);

    // Click + to increment to 2
    await dPage.locator('[data-testid="counter-input-increment"]').click();
    await dPage.waitForTimeout(150);
    const step2 = await dPage.evaluate(() => ({
      title: document.querySelector('[data-testid="cart-drawer-title"]').textContent,
      qtyVal: document.querySelector('[data-testid="counter-input-value"]').value,
      total: document.querySelector('[data-testid="cart-sidebar-total"]').textContent,
      decDisabled: document.querySelector('[data-testid="counter-input-decrement"]').hasAttribute('disabled'),
      headerBadge: document.querySelector('.sodimac-desktop-viewport [class*="UserActions-module_has-count-desktop"]').textContent
    }));
    console.log('Desktop Step 2 (Incremented to 2):', step2);

    // Uncheck checkbox -> Total $ 0 & primary disabled
    await dPage.locator('[data-testid="checkbox"]').click();
    await dPage.waitForTimeout(150);
    const step3 = await dPage.evaluate(() => ({
      total: document.querySelector('[data-testid="cart-sidebar-total"]').textContent,
      primaryDisabled: document.querySelector('[data-testid="cart-sidebar-primary-action"]').hasAttribute('disabled')
    }));
    console.log('Desktop Step 3 (Unchecked item):', step3);

    // Re-check checkbox -> Total $ 6,798
    await dPage.locator('[data-testid="checkbox"]').click();
    await dPage.waitForTimeout(150);

    // Navigate to Home (index.html) and verify persistence + opening from Header Cart icon
    await dPage.goto(`http://127.0.0.1:${port}/index.html`, { waitUntil: 'networkidle' });
    const homeBadgeBefore = await dPage.locator('.sodimac-desktop-viewport [class*="UserActions-module_has-count-desktop"]').textContent();
    await dPage.locator('.sodimac-desktop-viewport [class*="UserActions-module_basket-icon"]').first().click();
    await dPage.waitForTimeout(400);
    const homeDrawerCheck = await dPage.evaluate(() => ({
      isOpen: document.querySelector('.cs-drawer-panel').classList.contains('is-open'),
      title: document.querySelector('[data-testid="cart-drawer-title"]').textContent,
      total: document.querySelector('[data-testid="cart-sidebar-total"]').textContent
    }));
    console.log('Desktop Step 4 (Persisted to index.html):', { homeBadgeBefore, ...homeDrawerCheck });

    // Remove item & close via "Seguir comprando"
    await dPage.locator('[data-testid="cart-item-remove"]').click();
    await dPage.waitForTimeout(150);
    const step5 = await dPage.evaluate(() => ({
      title: document.querySelector('[data-testid="cart-drawer-title"]').textContent,
      hasEmptyState: !!document.querySelector('[data-testid="cart-empty-state"]'),
      headerBadge: document.querySelector('.sodimac-desktop-viewport [class*="UserActions-module_has-count-desktop"]').textContent
    }));
    console.log('Desktop Step 5 (Removed item):', step5);

    await dPage.locator('[data-testid="cart-sidebar-secondary-action"]').click();
    await dPage.waitForTimeout(300);
    const isClosed = await dPage.evaluate(() => !document.querySelector('.cs-drawer-panel').classList.contains('is-open'));
    console.log('Desktop Step 6 (Closed via Seguir comprando):', { isClosed });
    await dCtx.close();

    // 2. Mobile End-to-End Cart Flow (390x844)
    const mCtx = await browser.newContext({
      ...devices['Pixel 7'],
      viewport: { width: 390, height: 844 },
      deviceScaleFactor: 2
    });
    const mPage = await mCtx.newPage();
    mPage.on('request', r => {
      const u = r.url();
      if (!u.startsWith(`http://127.0.0.1:${port}`) && !u.startsWith('data:')) externalReqs.push(u);
    });
    mPage.on('response', r => {
      if (r.url().startsWith(`http://127.0.0.1:${port}`) && r.status() >= 400) failedLocalReqs.push(r.url());
    });

    await mPage.goto(`http://127.0.0.1:${port}/product.html`, { waitUntil: 'networkidle' });
    await mPage.locator('.sodimac-mobile-viewport .fa--add-to-cart__mobile button').click();
    await mPage.waitForTimeout(450);

    await mPage.screenshot({ path: path.join(ROOT_DIR, 'cart-mobile.png') });

    const mobCheck = await mPage.evaluate(() => ({
      isOpen: document.querySelector('.cs-drawer-panel').classList.contains('is-open'),
      handleVisible: window.getComputedStyle(document.querySelector('[data-testid="cart-drawer-handle"]')).display !== 'none',
      title: document.querySelector('[data-testid="cart-drawer-title"]').textContent,
      total: document.querySelector('[data-testid="cart-sidebar-total"]').textContent,
      mobileHeaderBadge: document.querySelector('.sodimac-mobile-viewport [class*="UserActions-module_cart-count-value"]').textContent
    }));
    console.log('Mobile Cart Check (390x844):', mobCheck);
    await mCtx.close();

    console.log(`\nExternal Requests: ${externalReqs.length}`);
    console.log(`Failed Local Requests: ${failedLocalReqs.length}`);
    if (externalReqs.length > 0 || failedLocalReqs.length > 0) {
      process.exitCode = 1;
    }
  } finally {
    await browser.close();
    server.close();
  }
})();
