const fs = require('fs');
const path = require('path');
const https = require('https');
const http = require('http');
const crypto = require('crypto');

const ROOT = path.join(__dirname, '..');
const RAW_DIR = path.join(__dirname, 'raw-v2');
const NET_CACHE_DIR = path.join(RAW_DIR, 'net-cache');

const DIRS = {
  images: path.join(ROOT, 'assets/images'),
  icons: path.join(ROOT, 'assets/icons'),
  fonts: path.join(ROOT, 'assets/fonts'),
  cssV2: path.join(ROOT, 'assets/css/v2')
};
Object.values(DIRS).forEach(d => fs.mkdirSync(d, { recursive: true }));

const netManifestPath = path.join(RAW_DIR, 'network-manifest.json');
const netManifest = fs.existsSync(netManifestPath) ? JSON.parse(fs.readFileSync(netManifestPath, 'utf8')) : {};

const oldManifestPath = path.join(ROOT, 'assets/manifest.json');
const oldManifest = fs.existsSync(oldManifestPath) ? JSON.parse(fs.readFileSync(oldManifestPath, 'utf8')) : {};

const TRACKER_PATTERNS = [
  /google-analytics\.com/i, /googletagmanager\.com/i, /doubleclick\.net/i,
  /googlesyndication\.com/i, /securepubads/i, /facebook\.net/i, /facebook\.com\/tr/i,
  /tiktok\.com/i, /byteoversea\.com/i, /criteo\./i, /bing\.com/i, /clarity\.ms/i,
  /kampyle\.com/i, /medallia\./i, /hotjar\./i, /newrelic\.com/i, /nr-data\.net/i,
  /quantummetric\.com/i, /tealiumiq\.com/i, /tiqcdn\.com/i, /demdex\.net/i,
  /omtrdc\.net/i, /cookielaw\.org/i, /onetrust\.com/i, /dynatrace/i,
  /fonts\.googleapis\.com\/css/i
];

function shouldIgnoreUrl(u) {
  if (!u) return true;
  if (u.startsWith('data:') || u.startsWith('blob:') || u.startsWith('javascript:') || u.startsWith('#') || u.startsWith('mailto:') || u.startsWith('tel:')) return true;
  if (u.includes('/%23') || u.includes('/#')) return true; // SVG local #mask / #clip fragment
  return TRACKER_PATTERNS.some(re => re.test(u));
}

function normalizeUrl(raw, baseHref = 'https://www.sodimac.com.mx/') {
  if (!raw) return null;
  let u = raw.trim()
    .replace(/^(&quot;|&#34;|&#x27;|['"])+|(&quot;|&#34;|&#x27;|['"])+$/g, '')
    .replace(/&amp;/g, '&')
    .trim();
  if (!u || u.startsWith('data:') || u.startsWith('blob:') || u.startsWith('#') || u.startsWith('%23')) return null;
  try {
    const resolved = new URL(u, baseHref).href;
    if (shouldIgnoreUrl(resolved)) return null;
    return resolved;
  } catch (e) {
    return null;
  }
}

function classifyAsset(url, contentType = '') {
  const parsed = new URL(url);
  const cleanPath = parsed.pathname;
  let ext = path.extname(cleanPath).toLowerCase();

  if (!ext || ext.length > 6) {
    if (contentType.includes('svg') || cleanPath.includes('.svg') || url.includes('format=svg')) ext = '.svg';
    else if (contentType.includes('webp') || cleanPath.includes('.webp') || url.includes('auto=webp')) ext = '.webp';
    else if (contentType.includes('png') || cleanPath.includes('.png')) ext = '.png';
    else if (contentType.includes('gif') || cleanPath.includes('.gif')) ext = '.gif';
    else if (contentType.includes('woff2') || cleanPath.includes('.woff2')) ext = '.woff2';
    else if (contentType.includes('woff') || cleanPath.includes('.woff')) ext = '.woff';
    else if (contentType.includes('ttf') || cleanPath.includes('.ttf')) ext = '.ttf';
    else if (contentType.includes('css') || cleanPath.includes('.css')) ext = '.css';
    else ext = '.jpg';
  }

  let folder = 'images';
  if (ext === '.css') folder = 'cssV2';
  else if (['.woff', '.woff2', '.ttf', '.otf', '.eot'].includes(ext)) folder = 'fonts';
  else if (ext === '.svg' || cleanPath.toLowerCase().includes('/icon')) folder = 'icons';

  const hash = crypto.createHash('md5').update(url).digest('hex').slice(0, 10);
  const rawBase = decodeURIComponent(path.basename(cleanPath, path.extname(cleanPath)))
    .replace(/[^a-zA-Z0-9_\-]/g, '_')
    .slice(0, 28) || 'asset';
  const filename = `${rawBase}_${hash}${ext}`;
  const relativePath = folder === 'cssV2' ? `assets/css/v2/${filename}` : `assets/${folder}/${filename}`;

  return { folder, filename, ext, relativePath };
}

function fetchBuffer(url, redirects = 0) {
  if (redirects > 5) return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const parsed = new URL(url);
      const mod = parsed.protocol === 'https:' ? https : http;
      const req = mod.get(url, {
        headers: {
          'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
          'Accept': '*/*',
          'Referer': 'https://www.sodimac.com.mx/'
        },
        timeout: 20000
      }, res => {
        if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
          res.resume();
          const nextUrl = new URL(res.headers.location, url).href;
          return fetchBuffer(nextUrl, redirects + 1).then(resolve);
        }
        if (res.statusCode !== 200) {
          res.resume();
          return resolve(null);
        }
        const chunks = [];
        res.on('data', c => chunks.push(c));
        res.on('end', () => resolve({
          buffer: Buffer.concat(chunks),
          contentType: (res.headers['content-type'] || '').toLowerCase()
        }));
      });
      req.on('error', () => resolve(null));
      req.on('timeout', () => { req.destroy(); resolve(null); });
    } catch (e) {
      resolve(null);
    }
  });
}

async function main() {
  const datasets = ['home-mobile', 'home-desktop', 'pdp-mobile', 'pdp-desktop'].map(name => ({
    name,
    data: JSON.parse(fs.readFileSync(path.join(RAW_DIR, `${name}.json`), 'utf8'))
  }));

  const urlsToSync = new Set();

  // Always include core fonts & stylesheets explicitly
  const explicitUrls = [
    'https://www.sodimac.com.mx/static/styles/burbujas-cyber2.css',
    'https://www.sodimac.com.mx/css/falabella/landingWhite.css',
    'https://static.falabella.io/content-renderer/f9bbaed4/_next/static/css/413932f506b0410e.css',
    'https://static.falabella.io/content-renderer/f9bbaed4/_next/static/css/f63efabd58e2561f.css',
    'https://static.falabella.io/content-renderer/f9bbaed4/_next/static/css/ce402ee96c190fc2.css',
    'https://static.falabella.io/content-renderer/f9bbaed4/_next/static/css/c015b361e82b3f6c.css',
    'https://www.sodimac.cl/static/in-page/content_in_page.css',
    'https://www.sodimac.com.mx/a/fa/product/static/fonts/Lato-Light.woff2',
    'https://www.sodimac.com.mx/a/fa/product/static/fonts/Lato-LightItalic.woff2',
    'https://www.sodimac.com.mx/a/fa/product/static/fonts/Lato-Regular.woff2',
    'https://www.sodimac.com.mx/a/fa/product/static/fonts/Lato-Italic.woff2',
    'https://www.sodimac.com.mx/a/fa/product/static/fonts/Lato-Bold.woff2',
    'https://www.sodimac.com.mx/a/fa/product/static/fonts/Lato-BoldItalic.woff2',
    'https://www.sodimac.com.mx/a/fa/product/static/fonts/Lato-Black.woff2',
    'https://www.sodimac.com.mx/a/fa/product/static/icons/fonts/sodimac.woff2?fu3jcb',
    'https://www.sodimac.com.mx/fonts/sodimac.woff?fu3jcb',
    'https://www.sodimac.com.mx/fonts/sodimac.ttf?fu3jcb',
    'https://www.sodimac.com.mx/fonts/sodimac.svg?fu3jcb',
    'https://www.sodimac.cl/static/cross/stars.png'
  ];
  explicitUrls.forEach(u => urlsToSync.add(u));

  // Collect from all 4 captured datasets
  for (const { name, data } of datasets) {
    const baseHref = name.startsWith('pdp')
      ? 'https://www.sodimac.com.mx/sodimac-mx/product/900699/Colchon-Matrimonial-Burdeos-Spring-Air/900699'
      : 'https://www.sodimac.com.mx/sodimac-mx';

    (data.linkedStylesheets || []).forEach(u => {
      const n = normalizeUrl(u, baseHref);
      if (n) urlsToSync.add(n);
    });
    (data.assetUrls || []).forEach(u => {
      const n = normalizeUrl(u, baseHref);
      if (n) urlsToSync.add(n);
    });

    // Scan bodyHtml for src, data-src, srcset, url(...)
    const html = data.bodyHtml || '';
    const attrRe = /\b(?:src|data-src)=["']([^"']+)["']/gi;
    let m;
    while ((m = attrRe.exec(html)) !== null) {
      const n = normalizeUrl(m[1], baseHref);
      if (n) urlsToSync.add(n);
    }
    const srcsetRe = /\bsrcset=["']([^"']+)["']/gi;
    while ((m = srcsetRe.exec(html)) !== null) {
      const rawSet = m[1].replace(/&amp;/g, '&');
      rawSet.split(/,\s+(?=https?:\/\/|\/)/).forEach(part => {
        const candidate = part.trim().split(/\s+/)[0];
        const n = normalizeUrl(candidate, baseHref);
        if (n) urlsToSync.add(n);
      });
    }
    const styleUrlRe = /url\(\s*(?:&quot;|&#34;|['"])?([^)'"&]+)(?:&quot;|&#34;|['"])?\s*\)/gi;
    while ((m = styleUrlRe.exec(html)) !== null) {
      const n = normalizeUrl(m[1], baseHref);
      if (n) urlsToSync.add(n);
    }

    for (const st of (data.inlineStyles || [])) {
      while ((m = styleUrlRe.exec(st.cssText)) !== null) {
        const n = normalizeUrl(m[1], baseHref);
        if (n) urlsToSync.add(n);
      }
    }
  }

  console.log(`Initial unique asset URLs to sync: ${urlsToSync.size}`);

  const manifestV2 = {};
  const failedUrls = [];

  async function ensureDownloaded(url) {
    if (manifestV2[url]) return manifestV2[url];

    // 1. Check Playwright net-cache first
    if (netManifest[url]) {
      const cachedEntry = netManifest[url];
      const cachePath = path.join(NET_CACHE_DIR, cachedEntry.cacheFile);
      if (fs.existsSync(cachePath) && fs.statSync(cachePath).size > 0) {
        const meta = classifyAsset(url, cachedEntry.contentType || '');
        const destPath = path.join(DIRS[meta.folder], meta.filename);
        if (!fs.existsSync(destPath)) {
          fs.copyFileSync(cachePath, destPath);
        }
        manifestV2[url] = meta;
        return meta;
      }
    }

    // 2. Check existing oldManifest (only for non-CSS since CSS might have been mutated earlier; re-fetch CSS cleanly!)
    if (oldManifest[url] && oldManifest[url].folder !== 'css') {
      const oldRel = oldManifest[url].relativePath;
      const oldAbs = path.join(ROOT, oldRel);
      if (fs.existsSync(oldAbs) && fs.statSync(oldAbs).size > 0) {
        manifestV2[url] = {
          folder: oldManifest[url].folder,
          filename: oldManifest[url].filename,
          ext: path.extname(oldManifest[url].filename).toLowerCase(),
          relativePath: oldRel
        };
        return manifestV2[url];
      }
    }

    // 3. Download fresh from network
    const res = await fetchBuffer(url);
    if (!res || !res.buffer || res.buffer.length === 0) {
      failedUrls.push(url);
      return null;
    }

    const meta = classifyAsset(url, res.contentType);
    const destPath = path.join(DIRS[meta.folder], meta.filename);
    fs.writeFileSync(destPath, res.buffer);
    manifestV2[url] = meta;
    return meta;
  }

  // Download queue helper
  async function syncSet(urlList) {
    let idx = 0;
    async function worker() {
      while (idx < urlList.length) {
        const u = urlList[idx++];
        await ensureDownloaded(u);
      }
    }
    await Promise.all(Array.from({ length: 12 }, () => worker()));
  }

  await syncSet(Array.from(urlsToSync));

  // Discover sub-resources inside downloaded CSS files (fonts, icons, background images)
  const cssSubUrls = new Set();
  for (const [cssUrl, meta] of Object.entries(manifestV2)) {
    if (meta.folder === 'cssV2') {
      const cssAbs = path.join(DIRS.cssV2, meta.filename);
      const cssText = fs.readFileSync(cssAbs, 'utf8');
      const urlRe = /url\(\s*(['"]?)([^'")]+)\1\s*\)/gi;
      let m;
      while ((m = urlRe.exec(cssText)) !== null) {
        const sub = normalizeUrl(m[2], cssUrl);
        if (sub && !manifestV2[sub]) cssSubUrls.add(sub);
      }
      const importRe = /@import\s+(?:url\()?['"]([^'"]+)['"]\)?/gi;
      while ((m = importRe.exec(cssText)) !== null) {
        const sub = normalizeUrl(m[1], cssUrl);
        if (sub && !sub.includes('Lato.css') && !manifestV2[sub]) cssSubUrls.add(sub);
      }
    }
  }

  if (cssSubUrls.size > 0) {
    console.log(`Syncing ${cssSubUrls.size} sub-resources discovered inside external CSS files...`);
    await syncSet(Array.from(cssSubUrls));
  }

  // Fix SVG explicit width/height attributes so Chromium never reports naturalWidth=0
  for (const dir of [DIRS.icons, DIRS.images]) {
    for (const f of fs.readdirSync(dir)) {
      if (!f.endsWith('.svg')) continue;
      const p = path.join(dir, f);
      let svg = fs.readFileSync(p, 'utf8');
      const svgTagMatch = svg.match(/<svg\b[^>]*>/i);
      if (svgTagMatch) {
        const tag = svgTagMatch[0];
        const hasWidth = /\bwidth\s*=/i.test(tag);
        const hasHeight = /\bheight\s*=/i.test(tag);
        if (!hasWidth || !hasHeight) {
          const vb = tag.match(/\bviewBox=["']\s*[\d.\-]+\s+[\d.\-]+\s+([\d.]+)\s+([\d.]+)\s*["']/i);
          const w = vb ? Math.round(parseFloat(vb[1])) || 64 : 64;
          const h = vb ? Math.round(parseFloat(vb[2])) || 64 : 64;
          let newTag = tag;
          if (!hasWidth) newTag = newTag.replace(/<svg\b/i, `<svg width="${w}"`);
          if (!hasHeight) newTag = newTag.replace(/<svg\b/i, `<svg height="${h}"`);
          svg = svg.replace(tag, newTag);
          fs.writeFileSync(p, svg, 'utf8');
        }
      }
    }
  }

  // Build unified, 100% offline fonts stylesheet: assets/css/v2/fonts.css
  const fontLookup = (url) => manifestV2[url] ? `../../fonts/${manifestV2[url].filename}` : null;
  const latoLight = fontLookup('https://www.sodimac.com.mx/a/fa/product/static/fonts/Lato-Light.woff2');
  const latoLightIt = fontLookup('https://www.sodimac.com.mx/a/fa/product/static/fonts/Lato-LightItalic.woff2');
  const latoReg = fontLookup('https://www.sodimac.com.mx/a/fa/product/static/fonts/Lato-Regular.woff2');
  const latoIt = fontLookup('https://www.sodimac.com.mx/a/fa/product/static/fonts/Lato-Italic.woff2');
  const latoBold = fontLookup('https://www.sodimac.com.mx/a/fa/product/static/fonts/Lato-Bold.woff2');
  const latoBoldIt = fontLookup('https://www.sodimac.com.mx/a/fa/product/static/fonts/Lato-BoldItalic.woff2');
  const latoBlack = fontLookup('https://www.sodimac.com.mx/a/fa/product/static/fonts/Lato-Black.woff2');
  const sodWoff2 = fontLookup('https://www.sodimac.com.mx/a/fa/product/static/icons/fonts/sodimac.woff2?fu3jcb');
  const sodWoff = fontLookup('https://www.sodimac.com.mx/fonts/sodimac.woff?fu3jcb');
  const sodTtf = fontLookup('https://www.sodimac.com.mx/fonts/sodimac.ttf?fu3jcb');

  const fontsCss = [
    `/* Complete Offline Lato & Sodimac Icon Fonts */`,
    latoLight ? `@font-face { font-family: 'Lato'; src: url('${latoLight}') format('woff2'); font-weight: 300; font-style: normal; font-display: swap; }` : '',
    latoLightIt ? `@font-face { font-family: 'Lato'; src: url('${latoLightIt}') format('woff2'); font-weight: 300; font-style: italic; font-display: swap; }` : '',
    latoReg ? `@font-face { font-family: 'Lato'; src: url('${latoReg}') format('woff2'); font-weight: 400; font-style: normal; font-display: swap; }` : '',
    latoIt ? `@font-face { font-family: 'Lato'; src: url('${latoIt}') format('woff2'); font-weight: 400; font-style: italic; font-display: swap; }` : '',
    latoBold ? `@font-face { font-family: 'Lato'; src: url('${latoBold}') format('woff2'); font-weight: 700; font-style: normal; font-display: swap; }` : '',
    latoBoldIt ? `@font-face { font-family: 'Lato'; src: url('${latoBoldIt}') format('woff2'); font-weight: 700; font-style: italic; font-display: swap; }` : '',
    latoBlack ? `@font-face { font-family: 'Lato'; src: url('${latoBlack}') format('woff2'); font-weight: 900; font-style: normal; font-display: swap; }` : '',
    `@font-face {`,
    `  font-family: 'sodimac';`,
    `  src: ${[
      sodWoff2 ? `url('${sodWoff2}') format('woff2')` : null,
      sodWoff ? `url('${sodWoff}') format('woff')` : null,
      sodTtf ? `url('${sodTtf}') format('truetype')` : null
    ].filter(Boolean).join(', ')};`,
    `  font-weight: normal;`,
    `  font-style: normal;`,
    `  font-display: block;`,
    `}`
  ].filter(Boolean).join('\n');

  fs.writeFileSync(path.join(DIRS.cssV2, 'fonts.css'), fontsCss, 'utf8');

  // Rewrite all downloaded external CSS files in assets/css/v2/ so they have ZERO external @import or url(...)
  for (const [cssUrl, meta] of Object.entries(manifestV2)) {
    if (meta.folder !== 'cssV2') continue;
    const cssAbs = path.join(DIRS.cssV2, meta.filename);
    let css = fs.readFileSync(cssAbs, 'utf8');

    // Remove external @import (Lato.css / Google Fonts are covered by fonts.css)
    css = css.replace(/@import\s+(?:url\()?['"]https?:\/\/[^'"]+['"]\)?\s*;/gi, '/* external @import handled by fonts.css */');

    // Rewrite url(...) inside CSS relative to assets/css/v2/ -> ../../<folder>/<filename>
    css = css.replace(/url\(\s*(['"]?)([^'")]+)\1\s*\)/gi, (match, quote, rawUrl) => {
      const trimmed = rawUrl.trim();
      if (!trimmed || trimmed.startsWith('data:') || trimmed.startsWith('#') || trimmed.startsWith('../../')) return match;
      const resolved = normalizeUrl(trimmed, cssUrl);
      if (resolved && manifestV2[resolved]) {
        const target = manifestV2[resolved];
        const relFromCssV2 = target.folder === 'cssV2' ? `./${target.filename}` : `../../${target.folder}/${target.filename}`;
        return `url('${relFromCssV2}')`;
      }
      // Check without query/hash (e.g. sodimac.svg?fu3jcb#sodimac)
      if (resolved) {
        const hashPart = trimmed.includes('#') ? '#' + trimmed.split('#')[1] : '';
        const noHash = resolved.split('#')[0];
        if (manifestV2[noHash]) {
          const target = manifestV2[noHash];
          return `url('../../${target.folder}/${target.filename}${hashPart}')`;
        }
      }
      return match;
    });

    fs.writeFileSync(cssAbs, css, 'utf8');
  }

  fs.writeFileSync(path.join(ROOT, 'assets/manifest-v2.json'), JSON.stringify(manifestV2, null, 2));
  console.log(`\n=== Asset Sync Complete ===`);
  console.log(`Synced valid assets: ${Object.keys(manifestV2).length}`);
  console.log(`Failed URLs (${failedUrls.length}):`, failedUrls);
}

main().catch(console.error);
