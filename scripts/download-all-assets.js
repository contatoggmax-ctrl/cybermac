const fs = require('fs');
const path = require('path');
const https = require('https');
const http = require('http');
const crypto = require('crypto');

const HOME_RAW = path.join(__dirname, 'home-raw.json');
const PDP_RAW = path.join(__dirname, 'pdp-raw.json');
const MOB_RAW = path.join(__dirname, 'mob-pics.json');

const DIRS = {
  images: path.join(__dirname, '../assets/images'),
  icons: path.join(__dirname, '../assets/icons'),
  fonts: path.join(__dirname, '../assets/fonts'),
  css: path.join(__dirname, '../assets/css'),
  js: path.join(__dirname, '../assets/js')
};

Object.values(DIRS).forEach(d => fs.mkdirSync(d, { recursive: true }));

const home = JSON.parse(fs.readFileSync(HOME_RAW, 'utf8'));
const pdp = JSON.parse(fs.readFileSync(PDP_RAW, 'utf8'));
const mob = JSON.parse(fs.readFileSync(MOB_RAW, 'utf8'));

const allUrls = new Set();

function cleanUrl(u) {
  if (!u) return null;
  u = u.trim();
  if (u.startsWith('//')) u = 'https:' + u;
  if (u.startsWith('data:') || u.startsWith('blob:') || u.startsWith('javascript:') || u.startsWith('#')) return null;
  // If wrapped in quotes
  u = u.replace(/^['"]|['"]$/g, '');
  if (!u.startsWith('http://') && !u.startsWith('https://')) return null;
  return u;
}

function addUrl(raw) {
  if (!raw) return;
  if (raw.includes(',')) {
    raw.split(',').forEach(part => {
      const u = cleanUrl(part.trim().split(' ')[0]);
      if (u) allUrls.add(u);
    });
  } else {
    const u = cleanUrl(raw);
    if (u) allUrls.add(u);
  }
}

// 1. Collect from parsed structures
home.imgs.forEach(i => { addUrl(i.src); addUrl(i.srcset); addUrl(i.dataSrc); addUrl(i.currentSrc); });
home.sources.forEach(s => { addUrl(s.srcset); addUrl(s.src); });
home.bgUrls.forEach(b => addUrl(b));

pdp.imgs.forEach(i => { addUrl(i.src); addUrl(i.srcset); addUrl(i.dataSrc); addUrl(i.currentSrc); });
pdp.sources.forEach(s => { addUrl(s.srcset); addUrl(s.src); });
pdp.bgUrls.forEach(b => addUrl(b));

mob.forEach(m => { addUrl(m.sourceSrcset); addUrl(m.imgSrc); addUrl(m.imgSrcset); });

// 2. Regex from HTML
const imgRegex = /https?:\/\/[^\s\"\'\)\>]+?\.(?:png|jpg|jpeg|webp|svg|gif|woff2?|ttf)(?:\?[^\s\"\'\)\>]*)?/gi;
let m;
while ((m = imgRegex.exec(home.html)) !== null) addUrl(m[0]);
while ((m = imgRegex.exec(pdp.html)) !== null) addUrl(m[0]);

// 3. Regex for media.falabella.com
const mediaRegex = /https?:\/\/media\.falabella\.com\/[^\s\"\'\)\>]+/gi;
while ((m = mediaRegex.exec(home.html)) !== null) addUrl(m[0]);
while ((m = mediaRegex.exec(pdp.html)) !== null) addUrl(m[0]);

// 4. Stylesheets and Fonts
const extraAssets = [
  'https://www.sodimac.com.mx/static/styles/burbujas-cyber2.css',
  'https://www.sodimac.com.mx/css/falabella/landingWhite.css',
  'https://static.falabella.io/content-renderer/f9bbaed4/_next/static/css/413932f506b0410e.css',
  'https://static.falabella.io/content-renderer/f9bbaed4/_next/static/css/f63efabd58e2561f.css',
  'https://static.falabella.io/content-renderer/f9bbaed4/_next/static/css/ce402ee96c190fc2.css',
  'https://static.falabella.io/content-renderer/f9bbaed4/_next/static/css/c015b361e82b3f6c.css',
  'https://www.sodimac.cl/static/in-page/content_in_page.css',
  'https://fonts.gstatic.com/s/lato/v25/S6uyw4BMUTPHjxAwXiWtFCfQ7A.woff2',
  'https://fonts.gstatic.com/s/lato/v25/S6uyw4BMUTPHjx4wXiWtFCc.woff2',
  'https://www.sodimac.com.mx/fonts/sodimac.woff?fu3jcb',
  'https://www.sodimac.com.mx/fonts/sodimac.ttf?fu3jcb',
  'https://www.sodimac.com.mx/fonts/sodimac.svg?fu3jcb',
  'https://www.sodimac.cl/static/cross/stars.png'
];
extraAssets.forEach(addUrl);

console.log(`Total URLs to process: ${allUrls.size}`);

// Generate manifest
const manifest = {};

function determineCategoryAndFilename(url) {
  const parsed = new URL(url);
  const cleanPath = parsed.pathname;
  let ext = path.extname(cleanPath).toLowerCase();
  
  // Decide extension
  if (!ext || ext.length > 5) {
    if (url.includes('.svg') || cleanPath.includes('.svg')) ext = '.svg';
    else if (url.includes('.png') || cleanPath.includes('.png')) ext = '.png';
    else if (url.includes('.webp') || cleanPath.includes('.webp')) ext = '.webp';
    else if (url.includes('.woff2')) ext = '.woff2';
    else if (url.includes('.woff')) ext = '.woff';
    else if (url.includes('.ttf')) ext = '.ttf';
    else if (url.includes('.css')) ext = '.css';
    else ext = '.jpg';
  }

  // Folder
  let folder = 'images';
  if (ext === '.css') folder = 'css';
  else if (ext === '.woff' || ext === '.woff2' || ext === '.ttf') folder = 'fonts';
  else if (ext === '.svg' || cleanPath.includes('/icons/') || cleanPath.includes('icon')) folder = 'icons';

  const hash = crypto.createHash('md5').update(url).digest('hex').slice(0, 10);
  const baseName = path.basename(cleanPath, ext).replace(/[^a-zA-Z0-9_\-]/g, '_').slice(0, 25);
  const filename = `${baseName}_${hash}${ext}`;
  return { folder, filename, relativePath: `assets/${folder}/${filename}` };
}

for (const url of allUrls) {
  try {
    const meta = determineCategoryAndFilename(url);
    manifest[url] = meta;
  } catch(e) {
    console.warn('Error parsing url:', url, e.message);
  }
}

// Download helper with concurrency
async function downloadOne(url, meta) {
  const destPath = path.join(DIRS[meta.folder], meta.filename);
  if (fs.existsSync(destPath) && fs.statSync(destPath).size > 0) return true;

  return new Promise((resolve) => {
    try {
      const parsed = new URL(url);
      const mod = parsed.protocol === 'https:' ? https : http;
      const req = mod.get(url, {
        headers: {
          'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
          'Referer': 'https://www.sodimac.com.mx/'
        },
        timeout: 15000
      }, res => {
        if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
          const redirectUrl = new URL(res.headers.location, url).href;
          return downloadOne(redirectUrl, meta).then(resolve);
        }
        if (res.statusCode !== 200) {
          return resolve(false);
        }
        const file = fs.createWriteStream(destPath);
        res.pipe(file);
        file.on('finish', () => {
          file.close(() => resolve(true));
        });
      });
      req.on('error', () => resolve(false));
      req.on('timeout', () => { req.destroy(); resolve(false); });
    } catch(e) {
      resolve(false);
    }
  });
}

async function runQueue(concurrency = 15) {
  const entries = Object.entries(manifest);
  let index = 0;
  let downloaded = 0;
  let failed = 0;

  async function worker() {
    while (index < entries.length) {
      const i = index++;
      const [url, meta] = entries[i];
      const ok = await downloadOne(url, meta);
      if (ok) downloaded++;
      else failed++;
      if ((downloaded + failed) % 50 === 0 || downloaded + failed === entries.length) {
        console.log(`Progress: ${downloaded + failed}/${entries.length} (OK: ${downloaded}, Failed: ${failed})`);
      }
    }
  }

  const workers = Array.from({ length: concurrency }, () => worker());
  await Promise.all(workers);

  console.log(`--- Finished Downloading ---`);
  console.log(`Success: ${downloaded}, Failed: ${failed}`);

  // Save manifest
  fs.writeFileSync(path.join(__dirname, '../assets/manifest.json'), JSON.stringify(manifest, null, 2));

  // Create local lato.css
  const latoCssContent = `
/* Offline Lato Font */
@font-face {
  font-family: 'Lato';
  font-style: normal;
  font-weight: 400;
  src: url('../fonts/${manifest['https://fonts.gstatic.com/s/lato/v25/S6uyw4BMUTPHjxAwXiWtFCfQ7A.woff2'].filename}') format('woff2');
  unicode-range: U+0100-02BA, U+02BD-02C5, U+02C7-02CC, U+02CE-02D7, U+02DD-02FF, U+0304, U+0308, U+0329, U+1D00-1DBF, U+1E00-1E9F, U+1EF2-1EFF, U+2020, U+20A0-20AB, U+20AD-20C4, U+2113, U+2C60-2C7F, U+A720-A7FF;
}
@font-face {
  font-family: 'Lato';
  font-style: normal;
  font-weight: 400;
  src: url('../fonts/${manifest['https://fonts.gstatic.com/s/lato/v25/S6uyw4BMUTPHjx4wXiWtFCc.woff2'].filename}') format('woff2');
  unicode-range: U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD;
}
`;
  fs.writeFileSync(path.join(DIRS.css, 'lato.css'), latoCssContent.trim());

  // Post-process external CSS files to rewrite font URLs
  const css413 = manifest['https://static.falabella.io/content-renderer/f9bbaed4/_next/static/css/413932f506b0410e.css'];
  if (css413) {
    const cssPath = path.join(DIRS.css, css413.filename);
    if (fs.existsSync(cssPath)) {
      let content = fs.readFileSync(cssPath, 'utf8');
      const woffMeta = manifest['https://www.sodimac.com.mx/fonts/sodimac.woff?fu3jcb'];
      const ttfMeta = manifest['https://www.sodimac.com.mx/fonts/sodimac.ttf?fu3jcb'];
      const svgMeta = manifest['https://www.sodimac.com.mx/fonts/sodimac.svg?fu3jcb'];
      if (woffMeta) content = content.replace(/\/fonts\/sodimac\.woff\?fu3jcb/g, `../fonts/${woffMeta.filename}`);
      if (ttfMeta) content = content.replace(/\/fonts\/sodimac\.ttf\?fu3jcb/g, `../fonts/${ttfMeta.filename}`);
      if (svgMeta) content = content.replace(/\/fonts\/sodimac\.svg\?fu3jcb/g, `../fonts/${svgMeta.filename}`);
      fs.writeFileSync(cssPath, content);
    }
  }

  // Burbujas cyber2 stars.png
  const burbujas = manifest['https://www.sodimac.com.mx/static/styles/burbujas-cyber2.css'];
  const stars = manifest['https://www.sodimac.cl/static/cross/stars.png'];
  if (burbujas && stars) {
    const bPath = path.join(DIRS.css, burbujas.filename);
    if (fs.existsSync(bPath)) {
      let bContent = fs.readFileSync(bPath, 'utf8');
      bContent = bContent.replace(/https:\/\/www\.sodimac\.cl\/static\/cross\/stars\.png/g, `../images/${stars.filename}`);
      fs.writeFileSync(bPath, bContent);
    }
  }
}

runQueue().catch(console.error);
