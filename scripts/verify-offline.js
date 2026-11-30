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
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.ico': 'image/x-icon'
};

function startServer() {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      let reqPath = decodeURIComponent(req.url.split('?')[0]);
      if (reqPath === '/') reqPath = '/index.html';
      const filePath = path.join(ROOT_DIR, reqPath);

      if (!filePath.startsWith(ROOT_DIR)) {
        res.writeHead(403);
        return res.end('Forbidden');
      }

      fs.stat(filePath, (err, stats) => {
        if (err || !stats.isFile()) {
          res.writeHead(404);
          return res.end(`File Not Found: ${reqPath}`);
        }
        const ext = path.extname(filePath).toLowerCase();
        const contentType = MIME_TYPES[ext] || 'application/octet-stream';
        res.writeHead(200, { 'Content-Type': contentType });
        fs.createReadStream(filePath).pipe(res);
      });
    });

    server.listen(0, '127.0.0.1', () => {
      const actualPort = server.address().port;
      console.log(`[Static Server] Listening on http://127.0.0.1:${actualPort}`);
      resolve({ server, port: actualPort });
    });
  });
}

async function verify() {
  const { server, port } = await startServer();
  const browser = await chromium.launch({ headless: true });

  const report = {
    externalRequests: [],
    failedLocalRequests: [],
    successfulLocalRequests: 0,
    views: {}
  };

  async function auditView(name, pagePath, isMobile, topPng, fullJpg) {
    const ctxOpts = isMobile
      ? { ...devices['Pixel 7'], viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 }
      : { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 };

    const context = await browser.newContext(ctxOpts);
    const page = await context.newPage();
    const fullUrl = `http://127.0.0.1:${port}${pagePath}`;

    page.on('request', req => {
      const u = req.url();
      if (!u.startsWith(`http://127.0.0.1:${port}`) && !u.startsWith('data:') && !u.startsWith('blob:')) {
        report.externalRequests.push({ view: name, url: u, type: req.resourceType() });
      }
    });

    page.on('response', res => {
      const u = res.url();
      if (u.startsWith(`http://127.0.0.1:${port}`)) {
        if (res.status() >= 400) {
          report.failedLocalRequests.push({ view: name, url: u, status: res.status() });
        } else {
          report.successfulLocalRequests++;
        }
      }
    });

    await page.goto(fullUrl, { waitUntil: 'networkidle', timeout: 30000 });
    await page.waitForTimeout(800);

    // Scroll top to bottom and back to ensure fonts & layout metrics are settled
    const totalH = await page.evaluate(() => document.body.scrollHeight);
    for (let y = 0; y <= totalH; y += 800) {
      await page.evaluate(pos => window.scrollTo(0, pos), y);
      await page.waitForTimeout(80);
    }
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.waitForTimeout(400);

    await page.screenshot({ path: path.join(ROOT_DIR, topPng), fullPage: false });
    await page.screenshot({ path: path.join(ROOT_DIR, fullJpg), type: 'jpeg', quality: 80, fullPage: true });

    const rootSel = isMobile ? '.sodimac-mobile-viewport' : '.sodimac-desktop-viewport';
    const otherSel = isMobile ? '.sodimac-desktop-viewport' : '.sodimac-mobile-viewport';

    const viewMetrics = await page.evaluate(({ rootSel, otherSel }) => {
      const root = document.querySelector(rootSel);
      const other = document.querySelector(otherSel);
      const rootDisplay = root ? window.getComputedStyle(root).display : 'missing';
      const otherDisplay = other ? window.getComputedStyle(other).display : 'missing';

      const imgs = Array.from(root.querySelectorAll('img'));
      const brokenImgs = imgs.filter(img => {
        // Ignore intentionally hidden preload containers if complete is true, still check naturalWidth!
        return !img.complete || img.naturalWidth === 0;
      }).map(img => ({ src: img.getAttribute('src'), alt: img.getAttribute('alt') || '' }));

      const placeholders = root.querySelectorAll('.lazyload-placeholder').length;
      const headerEl = root.querySelector('header');
      const headerRect = headerEl ? headerEl.getBoundingClientRect() : null;
      const footerEl = root.querySelector('footer, [class*="Footer-module_footerContainer"]');
      const footerRect = footerEl ? footerEl.getBoundingClientRect() : null;

      return {
        title: document.title,
        scrollHeight: document.body.scrollHeight,
        activeRootDisplay: rootDisplay,
        inactiveRootDisplay: otherDisplay,
        headerVisible: !!(headerRect && headerRect.height > 40),
        headerHeight: headerRect ? Math.round(headerRect.height) : 0,
        footerVisible: !!(footerRect && footerRect.height > 50),
        totalImagesInView: imgs.length,
        brokenImagesCount: brokenImgs.length,
        brokenImages: brokenImgs.slice(0, 10),
        placeholdersRemaining: placeholders
      };
    }, { rootSel, otherSel });

    report.views[name] = viewMetrics;
    return { context, page, rootSel };
  }

  console.log('\n--- 1. Auditing Home Mobile (390x844) ---');
  const hm = await auditView('home-mobile', '/index.html', true, 'home-mobile.png', 'home-mobile-full.jpg');
  const hmInventory = await hm.page.evaluate((sel) => {
    const r = document.querySelector(sel);
    const txt = r.textContent || '';
    return {
      heroSlides: r.querySelectorAll('[data-testid^="showcase-slide"]').length,
      categoryBubbles: r.querySelectorAll('.burbuja, [class*="burbuja"]').length,
      collapsedCategories: r.querySelectorAll('[data-wrapper="C-Collapsed_"] [data-testid="cards"]').length,
      popularityCards: r.querySelectorAll('[class*="PopularityCardstyle__CardContainer"]').length,
      hasMueblesBlock: txt.includes('Muebles en oferta para tu hogar'),
      hasJardinBlock: txt.includes('Muebles de Jardín con oferta'),
      hasLineaBlancaBlock: txt.includes('Artículos de Línea Blanca con descuento'),
      hasOrganizaBlock: txt.includes('Organiza tu hogar con estas irresistibles ofertas'),
      hasHerramientasBlock: txt.includes('Herramientas con descuento'),
      hasTodoHogarBlock: txt.includes('Todo lo que necesitas para tu hogar a buen precio'),
      hasVolandoBlock: txt.includes('ahorros que están volando'),
      hasFerreteriaBlock: txt.includes('Artículos de ferretería'),
      hasAccesosRapidos: txt.includes('Accesos Rápidos')
    };
  }, hm.rootSel);
  report.views['home-mobile'].inventory = hmInventory;
  await hm.context.close();

  console.log('--- 2. Auditing Home Desktop (1440x900) ---');
  const hd = await auditView('home-desktop', '/index.html', false, 'home-desktop.png', 'home-desktop-full.jpg');
  const hdInventory = await hd.page.evaluate((sel) => {
    const r = document.querySelector(sel);
    const txt = r.textContent || '';
    return {
      heroSlides: r.querySelectorAll('[data-testid^="showcase-slide"]').length,
      collapsedCategories: r.querySelectorAll('[data-wrapper="C-Collapsed_"] [data-testid="cards"]').length,
      popularityCards: r.querySelectorAll('[class*="PopularityCardstyle__CardContainer"]').length,
      productPriceCards: r.querySelectorAll('[class*="ProductPriceCard"]').length,
      hasStickyMenu: !!r.querySelector('[class*="HorizontalMenu"]'),
      hasMueblesBlock: txt.includes('Muebles en oferta para tu hogar'),
      hasJardinBlock: txt.includes('Muebles de Jardín con oferta'),
      hasLineaBlancaBlock: txt.includes('Artículos de Línea Blanca con descuento'),
      hasOrganizaBlock: txt.includes('Organiza tu hogar con estas irresistibles ofertas'),
      hasHerramientasBlock: txt.includes('Herramientas con descuento'),
      hasTodoHogarBlock: txt.includes('Todo lo que necesitas para tu hogar a buen precio'),
      hasVolandoBlock: txt.includes('ahorros que están volando'),
      hasFerreteriaBlock: txt.includes('Artículos de ferretería'),
      hasAccesosRapidos: txt.includes('Accesos Rápidos')
    };
  }, hd.rootSel);
  report.views['home-desktop'].inventory = hdInventory;
  await hd.context.close();

  console.log('--- 3. Auditing PDP Mobile (390x844) ---');
  const pm = await auditView('pdp-mobile', '/product.html', true, 'product-mobile.png', 'product-mobile-full.jpg');
  await pm.context.close();

  console.log('--- 4. Auditing PDP Desktop (1440x900) ---');
  const pd = await auditView('pdp-desktop', '/product.html', false, 'product-desktop.png', 'product-desktop-full.jpg');
  const pdpInteraction = await pd.page.evaluate((sel) => {
    const r = document.querySelector(sel);
    const mainImg = r.querySelector('.image-headline-figure img');
    const thumbs = r.querySelectorAll('.image-gallery-carousel__item');
    const beforeSrc = mainImg ? mainImg.getAttribute('src') : null;
    if (thumbs.length > 1) thumbs[1].click();
    const afterSrc = mainImg ? mainImg.getAttribute('src') : null;
    const afterNaturalW = mainImg ? mainImg.naturalWidth : 0;
    return {
      h1: r.querySelector('h1')?.textContent.trim() || null,
      thumbsCount: thumbs.length,
      beforeSrc,
      afterSrc,
      switchedCleanly: !!(beforeSrc && afterSrc && beforeSrc !== afterSrc),
      mainImgNaturalWidth: afterNaturalW,
      hasSpecsAccordion: (r.textContent || '').includes('Ficha técnica'),
      hasReviews: (r.textContent || '').includes('Opiniones de este producto')
    };
  }, pd.rootSel);
  report.views['pdp-desktop'].interaction = pdpInteraction;
  await pd.context.close();

  await browser.close();
  server.close();

  fs.writeFileSync(path.join(__dirname, 'verification-report.json'), JSON.stringify(report, null, 2));

  console.log('\n=======================================================');
  console.log('           COMPLETE V2 VERIFICATION REPORT             ');
  console.log('=======================================================');
  console.log(`External Requests Triggered : ${report.externalRequests.length}`);
  console.log(`Failed Local Requests (404s): ${report.failedLocalRequests.length}`);
  console.log(`Successful Local Requests   : ${report.successfulLocalRequests}`);
  for (const [vName, m] of Object.entries(report.views)) {
    console.log(`\n[${vName}]`);
    console.log(`  ScrollHeight: ${m.scrollHeight}px | HeaderVisible: ${m.headerVisible} (${m.headerHeight}px) | FooterVisible: ${m.footerVisible}`);
    console.log(`  Images: ${m.totalImagesInView} | Broken: ${m.brokenImagesCount} | Placeholders: ${m.placeholdersRemaining}`);
    if (m.brokenImagesCount > 0) console.log('  Broken list:', m.brokenImages);
    if (m.inventory) console.log('  Inventory:', JSON.stringify(m.inventory));
    if (m.interaction) console.log('  PDP Check:', JSON.stringify(m.interaction));
  }
  if (report.externalRequests.length > 0) {
    console.error('EXTERNAL REQUESTS FOUND:', report.externalRequests);
  }
  if (report.failedLocalRequests.length > 0) {
    console.error('FAILED LOCAL REQUESTS:', report.failedLocalRequests);
  }
}

verify().catch(console.error);
