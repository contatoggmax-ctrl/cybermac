const { chromium, devices } = require('playwright');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const HOME_URL = 'https://www.sodimac.com.mx/sodimac-mx';
const RAW_DIR = path.join(__dirname, 'raw-v2');
const NET_CACHE_DIR = path.join(RAW_DIR, 'net-cache');
const manifestPath = path.join(RAW_DIR, 'network-manifest.json');

const TRACKER_PATTERNS = [
  /google-analytics\.com/i, /googletagmanager\.com/i, /doubleclick\.net/i,
  /googlesyndication\.com/i, /securepubads/i, /facebook\.net/i, /facebook\.com\/tr/i,
  /tiktok\.com/i, /byteoversea\.com/i, /criteo\./i, /bing\.com/i, /clarity\.ms/i,
  /kampyle\.com/i, /medallia\./i, /hotjar\./i, /newrelic\.com/i, /nr-data\.net/i,
  /quantummetric\.com/i, /tealiumiq\.com/i, /tiqcdn\.com/i, /demdex\.net/i,
  /omtrdc\.net/i, /cookielaw\.org/i, /onetrust\.com/i, /dynatrace/i
];

function isTracker(url) {
  return TRACKER_PATTERNS.some(re => re.test(url));
}

let networkManifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));

function recordBuffer(url, buffer, contentType) {
  if (!url || !buffer || buffer.length === 0) return;
  if (!url.startsWith('http://') && !url.startsWith('https://')) return;
  if (isTracker(url)) return;
  const hash = crypto.createHash('md5').update(url).digest('hex').slice(0, 12);
  let ext = '';
  try { ext = path.extname(new URL(url).pathname).toLowerCase(); } catch (e) {}
  if (!ext || ext.length > 6) {
    if (contentType.includes('svg')) ext = '.svg';
    else if (contentType.includes('webp')) ext = '.webp';
    else if (contentType.includes('png')) ext = '.png';
    else if (contentType.includes('gif')) ext = '.gif';
    else if (contentType.includes('jpeg') || contentType.includes('jpg')) ext = '.jpg';
    else if (contentType.includes('woff2') || url.includes('.woff2')) ext = '.woff2';
    else if (contentType.includes('woff') || url.includes('.woff')) ext = '.woff';
    else if (contentType.includes('ttf') || url.includes('.ttf')) ext = '.ttf';
    else if (contentType.includes('css') || url.includes('.css')) ext = '.css';
    else return;
  }
  const validExts = ['.jpg', '.jpeg', '.png', '.webp', '.gif', '.svg', '.woff', '.woff2', '.ttf', '.otf', '.eot', '.css', '.ico'];
  if (!validExts.includes(ext)) return;
  const cacheFile = `${hash}${ext}`;
  const cachePath = path.join(NET_CACHE_DIR, cacheFile);
  if (!fs.existsSync(cachePath)) fs.writeFileSync(cachePath, buffer);
  networkManifest[url] = { cacheFile, contentType, ext, size: buffer.length };
}

(async () => {
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({
    ...devices['Pixel 7'],
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2
  });
  const page = await context.newPage();

  page.on('response', async (res) => {
    try {
      const u = res.url();
      if (res.status() === 200 && !isTracker(u)) {
        const ct = (res.headers()['content-type'] || '').toLowerCase();
        if (
          ct.includes('image/') || ct.includes('font/') ||
          ct.includes('application/font') || ct.includes('text/css') ||
          /\.(png|jpe?g|webp|svg|gif|woff2?|ttf|otf|css)(\?|$)/i.test(u)
        ) {
          const buf = await res.body();
          recordBuffer(u, buf, ct);
        }
      }
    } catch (e) {}
  });

  console.log('Loading home-mobile...');
  await page.goto(HOME_URL, { waitUntil: 'load', timeout: 60000 });
  await page.waitForFunction(() => {
    const links = Array.from(document.querySelectorAll('link[rel="stylesheet"]')).map(l => l.href);
    return links.some(h => h.includes('f63efabd') || h.includes('_next/static/css')) &&
           document.body.textContent.includes('Exclusivos Online');
  }, { timeout: 20000 });
  await page.waitForTimeout(3500);

  // 1. Step through all 7 Hero Vitrina slides
  const heroDots = page.locator('[data-wrapper="V-Vitrina"] .carousel-indicators li, [data-testid="showcase"] .carousel-indicators li');
  const dotCount = await heroDots.count();
  console.log(`Hero dots: ${dotCount}`);
  for (let i = 0; i < dotCount; i++) {
    await heroDots.nth(i).click({ force: true, timeout: 1500 }).catch(() => {});
    await page.waitForTimeout(500);
  }
  if (dotCount > 0) {
    await heroDots.nth(0).click({ force: true, timeout: 1500 }).catch(() => {});
    await page.waitForTimeout(500);
  }

  // 2. Progressive vertical scroll
  let scrollHeight = await page.evaluate(() => document.body.scrollHeight);
  for (let y = 0; y <= scrollHeight + 400; y += 320) {
    await page.evaluate(pos => window.scrollTo(0, pos), y);
    await page.waitForTimeout(260);
    scrollHeight = await page.evaluate(() => document.body.scrollHeight);
  }
  await page.waitForTimeout(1500);

  // 3. Step through all carousel indicators
  const indicatorGroups = page.locator('.carousel-indicators');
  const groupCount = await indicatorGroups.count();
  console.log(`Carousel groups: ${groupCount}`);
  for (let g = 0; g < groupCount; g++) {
    const group = indicatorGroups.nth(g);
    const isHero = await group.evaluate(el => !!el.closest('[data-wrapper="V-Vitrina"]')).catch(() => false);
    if (isHero) continue;
    await group.scrollIntoViewIfNeeded({ timeout: 2000 }).catch(() => {});
    const lis = group.locator('li');
    const liCount = await lis.count();
    for (let i = 0; i < liCount; i++) {
      await lis.nth(i).click({ force: true, timeout: 1200 }).catch(() => {});
      await page.waitForTimeout(400);
    }
    if (liCount > 0) {
      await lis.nth(0).click({ force: true, timeout: 1200 }).catch(() => {});
      await page.waitForTimeout(300);
    }
  }

  // 4. Scroll horizontal containers
  await page.evaluate(async () => {
    const sleep = ms => new Promise(r => setTimeout(r, ms));
    const scrollables = Array.from(document.querySelectorAll('*')).filter(
      el => el.scrollWidth > el.clientWidth + 30 && el.clientWidth > 0
    );
    for (const el of scrollables) {
      el.scrollIntoView({ block: 'center' });
      await sleep(140);
      el.scrollLeft = el.scrollWidth / 2;
      await sleep(180);
      el.scrollLeft = el.scrollWidth;
      await sleep(220);
      el.scrollLeft = 0;
    }
  });
  await page.waitForTimeout(1200);

  // Back to top
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(1500);
  await page.evaluate(() => {
    document.querySelectorAll('[class*="Header-module_hide"]').forEach(el => {
      Array.from(el.classList).forEach(cls => {
        if (cls.includes('Header-module_hide')) el.classList.remove(cls);
      });
    });
    // Clean overlays & Medallia
    ['#btnMedallia', '.box-opinion', '[id*="kampyle"]', '[class*="kampyle"]', '#nebula_div_btn', '[id*="onetrust"]', '[data-testid="cookie-legal-modal"]'].forEach(sel => {
      document.querySelectorAll(sel).forEach(el => el.remove());
    });
    document.querySelectorAll('div, section, aside').forEach(el => {
      const txt = (el.textContent || '').trim();
      if (
        (txt.startsWith('Usamos cookies para mejorar tu experiencia') && txt.length < 300) ||
        (txt.startsWith('Elige dónde recibir tus productos') && txt.length < 260)
      ) {
        let target = el;
        while (target && target.parentElement && target.parentElement !== document.body) {
          const st = window.getComputedStyle(target);
          if (st.position === 'fixed' || st.position === 'sticky' || st.position === 'absolute') {
            target.remove();
            break;
          }
          target = target.parentElement;
        }
      }
    });
  });
  await page.waitForTimeout(400);

  await page.screenshot({ path: path.join(RAW_DIR, 'live-home-mobile-top.png'), fullPage: false });

  const extracted = await page.evaluate(() => {
    const allAssetUrls = new Set();
    function collectCssUrls(cssText, baseHref) {
      const re = /url\(\s*(['"]?)([^'")]+)\1\s*\)/gi;
      let m;
      while ((m = re.exec(cssText)) !== null) {
        const raw = m[2].trim();
        if (!raw || raw.startsWith('data:') || raw.startsWith('blob:') || raw.startsWith('#')) continue;
        try { allAssetUrls.add(new URL(raw, baseHref || document.baseURI).href); } catch (e) {}
      }
    }
    const linkedStylesheets = Array.from(document.querySelectorAll('link[rel="stylesheet"]'))
      .map(l => l.href)
      .filter(href => href && !href.includes('kampyle.com') && !href.includes('Open+Sans'));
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
          idx, id: styleEl.id || '',
          dataStyled: styleEl.getAttribute('data-styled') || '',
          dataEmotion: styleEl.getAttribute('data-emotion') || '',
          cssText: finalCss
        });
      }
    });

    for (const sheet of Array.from(document.styleSheets)) {
      try {
        if (sheet.href && !sheet.href.includes('kampyle.com')) {
          for (const r of Array.from(sheet.cssRules || [])) collectCssUrls(r.cssText, sheet.href);
        }
      } catch (e) {}
    }

    document.querySelectorAll('img').forEach(img => {
      if (img.src && !img.src.startsWith('data:')) allAssetUrls.add(img.src);
      if (img.currentSrc && !img.currentSrc.startsWith('data:')) allAssetUrls.add(img.currentSrc);
      const ds = img.getAttribute('data-src');
      if (ds && !ds.startsWith('data:')) { try { allAssetUrls.add(new URL(ds, document.baseURI).href); } catch (e) {} }
      const srcset = img.getAttribute('srcset');
      if (srcset) {
        srcset.split(/,\s+(?=https?:\/\/|\/)/).forEach(part => {
          const u = part.trim().split(/\s+/)[0];
          if (u && !u.startsWith('data:')) { try { allAssetUrls.add(new URL(u, document.baseURI).href); } catch (e) {} }
        });
      }
    });

    document.querySelectorAll('source').forEach(src => {
      const s = src.getAttribute('src');
      if (s && !s.startsWith('data:')) { try { allAssetUrls.add(new URL(s, document.baseURI).href); } catch (e) {} }
      const srcset = src.getAttribute('srcset');
      if (srcset) {
        srcset.split(/,\s+(?=https?:\/\/|\/)/).forEach(part => {
          const u = part.trim().split(/\s+/)[0];
          if (u && !u.startsWith('data:')) { try { allAssetUrls.add(new URL(u, document.baseURI).href); } catch (e) {} }
        });
      }
    });

    document.querySelectorAll('[style*="url("]').forEach(el => collectCssUrls(el.getAttribute('style') || '', document.baseURI));

    const bodyClone = document.body.cloneNode(true);
    bodyClone.querySelectorAll('script, noscript, iframe, style, link').forEach(n => n.remove());
    return {
      title: document.title,
      htmlAttrs: Array.from(document.documentElement.attributes).reduce((acc, a) => ({ ...acc, [a.name]: a.value }), {}),
      bodyAttrs: Array.from(document.body.attributes).reduce((acc, a) => ({ ...acc, [a.name]: a.value }), {}),
      linkedStylesheets,
      inlineStyles,
      bodyHtml: bodyClone.innerHTML,
      assetUrls: Array.from(allAssetUrls),
      placeholdersLeft: bodyClone.querySelectorAll('.lazyload-placeholder').length
    };
  });

  console.log(`[home-mobile] Extracted: bodyHtml=${(extracted.bodyHtml.length / 1024).toFixed(1)}KB, inlineStyles=${extracted.inlineStyles.length}, linkedCSS=${extracted.linkedStylesheets.length}, assetUrls=${extracted.assetUrls.length}, placeholdersLeft=${extracted.placeholdersLeft}`);
  fs.writeFileSync(path.join(RAW_DIR, 'home-mobile.json'), JSON.stringify(extracted, null, 2));
  fs.writeFileSync(manifestPath, JSON.stringify(networkManifest, null, 2));
  await browser.close();
})();
