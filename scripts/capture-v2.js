const { chromium, devices } = require('playwright');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const HOME_URL = 'https://www.sodimac.com.mx/sodimac-mx';
const PDP_URL = 'https://www.sodimac.com.mx/sodimac-mx/product/900699/Colchon-Matrimonial-Burdeos-Spring-Air/900699';

const RAW_DIR = path.join(__dirname, 'raw-v2');
const NET_CACHE_DIR = path.join(RAW_DIR, 'net-cache');
fs.mkdirSync(NET_CACHE_DIR, { recursive: true });

const TRACKER_PATTERNS = [
  /google-analytics\.com/i,
  /googletagmanager\.com/i,
  /doubleclick\.net/i,
  /googlesyndication\.com/i,
  /securepubads/i,
  /facebook\.net/i,
  /facebook\.com\/tr/i,
  /tiktok\.com/i,
  /byteoversea\.com/i,
  /criteo\./i,
  /bing\.com/i,
  /clarity\.ms/i,
  /kampyle\.com/i,
  /medallia\./i,
  /hotjar\./i,
  /newrelic\.com/i,
  /nr-data\.net/i,
  /quantummetric\.com/i,
  /tealiumiq\.com/i,
  /tiqcdn\.com/i,
  /demdex\.net/i,
  /omtrdc\.net/i,
  /cookielaw\.org/i,
  /onetrust\.com/i,
  /dynatrace/i
];

function isTracker(url) {
  return TRACKER_PATTERNS.some(re => re.test(url));
}

// Preserve existing network manifest entries if already cached
let networkManifest = {};
const manifestPath = path.join(RAW_DIR, 'network-manifest.json');
if (fs.existsSync(manifestPath)) {
  try { networkManifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8')); } catch (e) {}
}

function recordBuffer(url, buffer, contentType) {
  if (!url || !buffer || buffer.length === 0) return;
  if (!url.startsWith('http://') && !url.startsWith('https://')) return;
  if (isTracker(url)) return;

  const hash = crypto.createHash('md5').update(url).digest('hex').slice(0, 12);
  let ext = '';
  try {
    const u = new URL(url);
    ext = path.extname(u.pathname).toLowerCase();
  } catch (e) {}

  if (!ext || ext.length > 6) {
    if (contentType.includes('svg')) ext = '.svg';
    else if (contentType.includes('webp')) ext = '.webp';
    else if (contentType.includes('png')) ext = '.png';
    else if (contentType.includes('gif')) ext = '.gif';
    else if (contentType.includes('jpeg') || contentType.includes('jpg')) ext = '.jpg';
    else if (contentType.includes('woff2') || url.includes('.woff2')) ext = '.woff2';
    else if (contentType.includes('woff') || url.includes('.woff')) ext = '.woff';
    else if (contentType.includes('ttf') || contentType.includes('truetype') || url.includes('.ttf')) ext = '.ttf';
    else if (contentType.includes('css') || url.includes('.css')) ext = '.css';
    else return;
  }

  const validExts = ['.jpg', '.jpeg', '.png', '.webp', '.gif', '.svg', '.woff', '.woff2', '.ttf', '.otf', '.eot', '.css', '.ico'];
  if (!validExts.includes(ext)) return;

  const cacheFile = `${hash}${ext}`;
  const cachePath = path.join(NET_CACHE_DIR, cacheFile);
  if (!fs.existsSync(cachePath)) {
    fs.writeFileSync(cachePath, buffer);
  }
  networkManifest[url] = {
    cacheFile,
    contentType,
    ext,
    size: buffer.length
  };
}

async function cleanFloatingModalsAndTrackers(page) {
  await page.evaluate(() => {
    // Remove Medallia / Kampyle / OneTrust / Cookie banners cleanly via DOM removal (never clicking random header popovers!)
    const unwantedSelectors = [
      '#btnMedallia',
      '.box-opinion',
      '[id*="kampyle"]',
      '[class*="kampyle"]',
      '#nebula_div_btn',
      '[id*="onetrust"]',
      '[data-testid="cookie-legal-modal"]',
      '[class*="CookieModal"]',
      '[class*="cookie-banner"]',
      '[class*="CookieBanner"]'
    ];
    unwantedSelectors.forEach(sel => {
      document.querySelectorAll(sel).forEach(el => el.remove());
    });

    // Remove bottom fixed cookie bar ("Usamos cookies para mejorar tu experiencia")
    // and privacy floating pill ("Revisa nuestras políticas de privacidad")
    // and geofinder onboarding tooltip ("Elige dónde recibir tus productos")
    document.querySelectorAll('div, section, aside').forEach(el => {
      const txt = (el.textContent || '').trim();
      if (
        (txt.startsWith('Usamos cookies para mejorar tu experiencia') && txt.length < 300) ||
        (txt.startsWith('Revisa nuestras políticas de privacidad') && txt.length < 250)
      ) {
        const st = window.getComputedStyle(el);
        if (st.position === 'fixed' || st.position === 'sticky' || st.position === 'absolute') {
          el.remove();
        } else if (el.parentElement) {
          const pst = window.getComputedStyle(el.parentElement);
          if (pst.position === 'fixed' || pst.position === 'sticky' || pst.position === 'absolute') {
            el.parentElement.remove();
          }
        }
      }
      if (txt.startsWith('Elige dónde recibir tus productos') && txt.length < 260) {
        let target = el;
        while (target && target.parentElement && target.parentElement !== document.body) {
          const st = window.getComputedStyle(target);
          if (st.position === 'absolute' || st.position === 'fixed' || target.getAttribute('role') === 'tooltip' || target.getAttribute('role') === 'dialog') {
            target.remove();
            break;
          }
          target = target.parentElement;
        }
      }
    });
  });
}

async function captureViewport(browser, name, url, pageType, isMobile) {
  const viewport = isMobile ? { width: 390, height: 844 } : { width: 1440, height: 900 };
  console.log(`\n======================================================`);
  console.log(`Capturing ${name} (${viewport.width}x${viewport.height}, mobile=${isMobile})`);
  console.log(`======================================================`);

  const contextOptions = isMobile
    ? { ...devices['iPhone 14'], viewport: { width: 390, height: 844 } }
    : { viewport: { width: 1440, height: 900 } };

  const context = await browser.newContext(contextOptions);

  const page = await context.newPage();

  page.on('response', async (res) => {
    try {
      const u = res.url();
      if (res.status() === 200 && !isTracker(u)) {
        const ct = (res.headers()['content-type'] || '').toLowerCase();
        if (
          ct.includes('image/') ||
          ct.includes('font/') ||
          ct.includes('application/font') ||
          ct.includes('application/x-font') ||
          ct.includes('text/css') ||
          /\.(png|jpe?g|webp|svg|gif|woff2?|ttf|otf|css)(\?|$)/i.test(u)
        ) {
          const buf = await res.body();
          recordBuffer(u, buf, ct);
        }
      }
    } catch (e) {}
  });

  const resp = await page.goto(url, { waitUntil: 'load', timeout: 60000 });
  if (resp.status() >= 400) {
    throw new Error(`HTTP ${resp.status()} when loading ${url}`);
  }
  // Ensure header microfrontend & styles are hydrated
  await page.waitForSelector('[class*="Header-module"]', { timeout: 15000 }).catch(async () => {
    console.log(`[${name}] Header-module slow, reloading once...`);
    await page.reload({ waitUntil: 'load', timeout: 60000 });
    await page.waitForSelector('[class*="Header-module"]', { timeout: 15000 }).catch(() => {});
  });
  await page.waitForTimeout(4500);

  if (pageType === 'home') {
    // 1. Resolve all Hero Vitrina slides
    const heroDots = page.locator('[data-wrapper="V-Vitrina"] .carousel-indicators li, [data-testid="showcase"] .carousel-indicators li');
    const dotCount = await heroDots.count();
    console.log(`[${name}] Stepping through ${dotCount} Hero Vitrina slides...`);
    for (let i = 0; i < dotCount; i++) {
      try {
        await heroDots.nth(i).click({ force: true, timeout: 1500 });
        await page.waitForTimeout(500);
      } catch (e) {}
    }
    if (dotCount > 0) {
      try { await heroDots.nth(0).click({ force: true, timeout: 1500 }); await page.waitForTimeout(500); } catch (e) {}
    }

    // 2. Progressive vertical scroll to mount every section
    console.log(`[${name}] Progressive vertical scroll...`);
    let scrollHeight = await page.evaluate(() => document.body.scrollHeight);
    for (let y = 0; y <= scrollHeight + 400; y += 350) {
      await page.evaluate((pos) => window.scrollTo(0, pos), y);
      await page.waitForTimeout(260);
      scrollHeight = await page.evaluate(() => document.body.scrollHeight);
    }
    await page.waitForTimeout(1500);

    // 3. Step through ALL non-hero .carousel-indicators sequentially with proper awaits so 0 placeholders remain!
    const indicatorGroups = page.locator('.carousel-indicators');
    const groupCount = await indicatorGroups.count();
    console.log(`[${name}] Stepping through ${groupCount} carousel indicator groups...`);
    for (let g = 0; g < groupCount; g++) {
      try {
        const group = indicatorGroups.nth(g);
        const isHero = await group.evaluate(el => !!el.closest('[data-wrapper="V-Vitrina"]'));
        if (isHero) continue;
        await group.scrollIntoViewIfNeeded({ timeout: 2000 }).catch(() => {});
        const lis = group.locator('li');
        const liCount = await lis.count();
        for (let i = 0; i < liCount; i++) {
          await lis.nth(i).click({ force: true, timeout: 1200 }).catch(() => {});
          await page.waitForTimeout(420);
        }
        if (liCount > 0) {
          await lis.nth(0).click({ force: true, timeout: 1200 }).catch(() => {});
          await page.waitForTimeout(350);
        }
      } catch (e) {}
    }

    // 4. Also scroll any horizontal overflow containers
    await page.evaluate(async () => {
      const sleep = ms => new Promise(r => setTimeout(r, ms));
      const scrollables = Array.from(document.querySelectorAll('*')).filter(
        el => el.scrollWidth > el.clientWidth + 30 && el.clientWidth > 0
      );
      for (const el of scrollables) {
        el.scrollIntoView({ block: 'center' });
        await sleep(150);
        el.scrollLeft = el.scrollWidth / 2;
        await sleep(200);
        el.scrollLeft = el.scrollWidth;
        await sleep(250);
        el.scrollLeft = 0;
      }
    });
    await page.waitForTimeout(1500);
  } else if (pageType === 'pdp') {
    // Wait explicitly for header microfrontend ("Menú" button) & thumbnails on Desktop
    if (!isMobile) {
      await page.waitForSelector('[data-testid="SiSNavigationMenuDesktop"], button:has-text("Menú")', { timeout: 12000 }).catch(() => {});
      await page.waitForSelector('.image-gallery-thumbnail img, [class*="thumbnail"] img, .headline-wrapper img', { timeout: 10000 }).catch(() => {});
    }
    await page.waitForTimeout(1500);

    // Progressive vertical scroll down PDP so BazaarVoice stars, AI Q&A, Reviews, and Footer all hydrate cleanly
    console.log(`[${name}] Progressive scroll down PDP...`);
    let scrollHeight = await page.evaluate(() => document.body.scrollHeight);
    for (let y = 0; y <= scrollHeight + 400; y += 350) {
      await page.evaluate((pos) => window.scrollTo(0, pos), y);
      await page.waitForTimeout(280);
      scrollHeight = await page.evaluate(() => document.body.scrollHeight);
    }
    await page.waitForTimeout(2000);

    // Click "Ficha técnica" accordion header if collapsed so specifications table is mounted in DOM
    await page.evaluate(() => {
      document.querySelectorAll('button, div[role="button"], summary, [class*="accordion"] header, [class*="Accordion"] button').forEach(btn => {
        const txt = (btn.textContent || '').trim().toLowerCase();
        if (txt === 'ficha técnica' || txt === 'ficha tecnica') {
          try { btn.click(); } catch (e) {}
        }
      });
    });
    await page.waitForTimeout(1200);
  }

  // Scroll all the way back to top (0, 0) and ensure sticky header is fully visible
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(1800);
  await page.evaluate(() => {
    document.querySelectorAll('[class*="Header-module_hide"]').forEach(el => {
      Array.from(el.classList).forEach(cls => {
        if (cls.includes('Header-module_hide')) el.classList.remove(cls);
      });
    });
  });

  // Clean floating cookie bars / geofinder onboarding popups / Medallia tab cleanly via DOM removal
  await cleanFloatingModalsAndTrackers(page);
  await page.waitForTimeout(400);

  // Save clean reference screenshot of exact captured state
  await page.screenshot({ path: path.join(RAW_DIR, `live-${name}-top.png`), fullPage: false });

  // Extract complete DOM + CSSOM + Asset URLs
  const extracted = await page.evaluate(() => {
    const allAssetUrls = new Set();

    function collectCssUrls(cssText, baseHref) {
      const re = /url\(\s*(['"]?)([^'")]+)\1\s*\)/gi;
      let m;
      while ((m = re.exec(cssText)) !== null) {
        const raw = m[2].trim();
        if (!raw || raw.startsWith('data:') || raw.startsWith('blob:') || raw.startsWith('#')) continue;
        try {
          allAssetUrls.add(new URL(raw, baseHref || document.baseURI).href);
        } catch (e) {}
      }
    }

    const linkedStylesheets = Array.from(document.querySelectorAll('link[rel="stylesheet"]'))
      .map(l => l.href)
      .filter(href => href && !href.includes('kampyle.com') && !href.includes('fonts.googleapis.com/css?family=Open+Sans'));
    linkedStylesheets.forEach(u => allAssetUrls.add(u));

    const inlineStyles = [];
    document.querySelectorAll('style').forEach((styleEl, idx) => {
      if (styleEl.title === 'MDigital_animationStyle') return;
      const textCss = styleEl.textContent || '';
      let cssomCss = '';
      try {
        if (styleEl.sheet && styleEl.sheet.cssRules) {
          cssomCss = Array.from(styleEl.sheet.cssRules).map(r => r.cssText).join('\n');
        }
      } catch (e) {}

      const finalCss = (textCss.trim().length === 0 || cssomCss.length > textCss.length) ? cssomCss : textCss;
      if (finalCss.trim().length > 0) {
        collectCssUrls(finalCss, document.baseURI);
        inlineStyles.push({
          idx,
          id: styleEl.id || '',
          dataStyled: styleEl.getAttribute('data-styled') || '',
          dataEmotion: styleEl.getAttribute('data-emotion') || '',
          cssText: finalCss
        });
      }
    });

    for (const sheet of Array.from(document.styleSheets)) {
      try {
        if (sheet.href && !sheet.href.includes('kampyle.com')) {
          for (const r of Array.from(sheet.cssRules || [])) {
            collectCssUrls(r.cssText, sheet.href);
          }
        }
      } catch (e) {}
    }

    document.querySelectorAll('img').forEach(img => {
      if (img.src && !img.src.startsWith('data:')) allAssetUrls.add(img.src);
      if (img.currentSrc && !img.currentSrc.startsWith('data:')) allAssetUrls.add(img.currentSrc);
      const ds = img.getAttribute('data-src');
      if (ds && !ds.startsWith('data:')) {
        try { allAssetUrls.add(new URL(ds, document.baseURI).href); } catch (e) {}
      }
      const srcset = img.getAttribute('srcset');
      if (srcset) {
        srcset.split(/,\s+(?=https?:\/\/|\/)/).forEach(part => {
          const u = part.trim().split(/\s+/)[0];
          if (u && !u.startsWith('data:')) {
            try { allAssetUrls.add(new URL(u, document.baseURI).href); } catch (e) {}
          }
        });
      }
    });

    document.querySelectorAll('source').forEach(src => {
      const s = src.getAttribute('src');
      if (s && !s.startsWith('data:')) {
        try { allAssetUrls.add(new URL(s, document.baseURI).href); } catch (e) {}
      }
      const srcset = src.getAttribute('srcset');
      if (srcset) {
        srcset.split(/,\s+(?=https?:\/\/|\/)/).forEach(part => {
          const u = part.trim().split(/\s+/)[0];
          if (u && !u.startsWith('data:')) {
            try { allAssetUrls.add(new URL(u, document.baseURI).href); } catch (e) {}
          }
        });
      }
    });

    document.querySelectorAll('[style*="url("]').forEach(el => {
      collectCssUrls(el.getAttribute('style') || '', document.baseURI);
    });

    // Clone body cleanly, stripping scripts, iframes, styles, and stray external <link> tags inside body
    const bodyClone = document.body.cloneNode(true);
    bodyClone.querySelectorAll('script, noscript, iframe, style, link').forEach(n => n.remove());

    const placeholdersLeft = bodyClone.querySelectorAll('.lazyload-placeholder').length;

    return {
      title: document.title,
      htmlAttrs: Array.from(document.documentElement.attributes).reduce((acc, a) => ({ ...acc, [a.name]: a.value }), {}),
      bodyAttrs: Array.from(document.body.attributes).reduce((acc, a) => ({ ...acc, [a.name]: a.value }), {}),
      linkedStylesheets,
      inlineStyles,
      bodyHtml: bodyClone.innerHTML,
      assetUrls: Array.from(allAssetUrls),
      placeholdersLeft
    };
  });

  console.log(`[${name}] Extracted: bodyHtml=${(extracted.bodyHtml.length / 1024).toFixed(1)}KB, inlineStyles=${extracted.inlineStyles.length}, linkedCSS=${extracted.linkedStylesheets.length}, assetUrls=${extracted.assetUrls.length}, placeholdersLeft=${extracted.placeholdersLeft}`);

  fs.writeFileSync(path.join(RAW_DIR, `${name}.json`), JSON.stringify(extracted, null, 2));
  await context.close();
  return extracted;
}

(async () => {
  const browser = await chromium.launch({ headless: true });
  try {
    await captureViewport(browser, 'home-mobile', HOME_URL, 'home', true);
    await captureViewport(browser, 'home-desktop', HOME_URL, 'home', false);
    await captureViewport(browser, 'pdp-mobile', PDP_URL, 'pdp', true);
    await captureViewport(browser, 'pdp-desktop', PDP_URL, 'pdp', false);

    fs.writeFileSync(manifestPath, JSON.stringify(networkManifest, null, 2));
    console.log(`\nTotal network-cached static assets: ${Object.keys(networkManifest).length}`);
  } finally {
    await browser.close();
  }
})();
