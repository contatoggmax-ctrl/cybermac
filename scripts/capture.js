const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const https = require('https');
const http = require('http');
const crypto = require('crypto');

const HOME_URL = 'https://www.sodimac.com.mx/sodimac-mx';
const PDP_URL = 'https://www.sodimac.com.mx/sodimac-mx/product/900699/Colchon-Matrimonial-Burdeos-Spring-Air/900699';

const DIRS = {
  images: path.join(__dirname, '../assets/images'),
  icons: path.join(__dirname, '../assets/icons'),
  fonts: path.join(__dirname, '../assets/fonts'),
  css: path.join(__dirname, '../assets/css'),
  js: path.join(__dirname, '../assets/js')
};

Object.values(DIRS).forEach(d => fs.mkdirSync(d, { recursive: true }));

// Map of remoteUrl -> localRelativePath
const urlMap = new Map();

function getLocalFilename(url, defaultExt = '.jpg') {
  try {
    const parsed = new URL(url);
    const cleanPath = parsed.pathname;
    const base = path.basename(cleanPath);
    let ext = path.extname(cleanPath).toLowerCase();
    if (!ext || ext.length > 5 || ext.includes('?')) {
      if (url.includes('format=png') || url.includes('.png')) ext = '.png';
      else if (url.includes('.svg') || cleanPath.endsWith('.svg')) ext = '.svg';
      else if (url.includes('.webp') || url.includes('format=webp')) ext = '.webp';
      else ext = defaultExt;
    }
    const hash = crypto.createHash('md5').update(url).digest('hex').slice(0, 10);
    const safeName = base.replace(/[^a-zA-Z0-9_\-\.]/g, '_').slice(0, 30);
    return `${safeName}_${hash}${ext.startsWith('.') ? ext : '.' + ext}`;
  } catch (e) {
    const hash = crypto.createHash('md5').update(url).digest('hex').slice(0, 10);
    return `asset_${hash}${defaultExt}`;
  }
}

async function downloadFile(url, destPath) {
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
          return downloadFile(new URL(res.headers.location, url).href, destPath).then(resolve);
        }
        if (res.statusCode !== 200) {
          console.warn(`[WARN] Failed to download ${url}: status ${res.statusCode}`);
          return resolve(false);
        }
        const file = fs.createWriteStream(destPath);
        res.pipe(file);
        file.on('finish', () => {
          file.close(() => resolve(true));
        });
      });
      req.on('error', (err) => {
        console.warn(`[WARN] Error downloading ${url}:`, err.message);
        resolve(false);
      });
      req.on('timeout', () => {
        req.destroy();
        resolve(false);
      });
    } catch (e) {
      console.warn(`[WARN] Invalid URL ${url}:`, e.message);
      resolve(false);
    }
  });
}

async function run() {
  console.log('--- Launching Browser ---');
  const browser = await chromium.launch({ headless: true });

  // 1. HOME DESKTOP
  console.log('--- Loading Home (Desktop) ---');
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36'
  });
  const page = await context.newPage();

  await page.goto(HOME_URL, { waitUntil: 'domcontentloaded', timeout: 45000 });
  await page.waitForTimeout(3000);

  console.log('--- Triggering Vitrina Hero Slides ---');
  const heroIndicators = await page.locator('.carousel-indicators').first().locator('li');
  const heroCount = await heroIndicators.count();
  console.log(`Found ${heroCount} hero indicators`);
  for (let i = 0; i < heroCount; i++) {
    try {
      await heroIndicators.nth(i).click({ timeout: 2000 });
      await page.waitForTimeout(600);
    } catch (e) {}
  }

  console.log('--- Progressive Scroll Down ---');
  let totalHeight = await page.evaluate(() => document.body.scrollHeight);
  for (let y = 0; y < totalHeight; y += 450) {
    await page.evaluate((pos) => window.scrollTo(0, pos), y);
    await page.waitForTimeout(180);
    // Click any visible carousel next arrows during scroll
    await page.evaluate(() => {
      const nexts = document.querySelectorAll('.carousel-v2-control-next, [class*="StyleControl"]');
      nexts.forEach(btn => {
        const rect = btn.getBoundingClientRect();
        if (rect.top >= 0 && rect.bottom <= window.innerHeight) {
          btn.click();
        }
      });
    });
    totalHeight = await page.evaluate(() => document.body.scrollHeight);
  }

  console.log('--- Advancing all Carousels ---');
  await page.evaluate(() => {
    const nextBtns = Array.from(document.querySelectorAll('.carousel-v2-control-next, [class*="StyleControl"], [class*="control-next"]'));
    nextBtns.forEach(btn => {
      for (let c = 0; c < 6; c++) {
        try { btn.click(); } catch(e) {}
      }
    });
    // Horizontal scroll containers
    document.querySelectorAll('*').forEach(el => {
      if (el.scrollWidth > el.clientWidth && el.clientWidth > 0) {
        el.scrollLeft = el.scrollWidth;
      }
    });
  });

  await page.waitForTimeout(3000);

  // Scroll back to top then down again slowly to render any newly revealed elements
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(1000);
  for (let y = 0; y < totalHeight; y += 600) {
    await page.evaluate((pos) => window.scrollTo(0, pos), y);
    await page.waitForTimeout(100);
  }
  await page.waitForTimeout(2000);

  // Extract mobile sources for picture elements from mobile viewport
  console.log('--- Extracting Mobile Pictures ---');
  const mobileContext = await browser.newContext({
    viewport: { width: 390, height: 844 },
    userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 16_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/16.5 Mobile/15E148 Safari/604.1'
  });
  const mobilePage = await mobileContext.newPage();
  await mobilePage.goto(HOME_URL, { waitUntil: 'domcontentloaded', timeout: 45000 });
  await mobilePage.waitForTimeout(3000);
  // Trigger hero
  const mobHeroIndicators = await mobilePage.locator('.carousel-indicators').first().locator('li');
  for (let i = 0; i < await mobHeroIndicators.count(); i++) {
    try { await mobHeroIndicators.nth(i).click({ timeout: 1000 }); await mobilePage.waitForTimeout(400); } catch (e) {}
  }
  const mobilePictures = await mobilePage.evaluate(() => {
    return Array.from(document.querySelectorAll('picture')).map(p => {
      const source = p.querySelector('source');
      const img = p.querySelector('img');
      return {
        sourceSrcset: source ? source.getAttribute('srcset') : null,
        media: source ? source.getAttribute('media') : null,
        imgSrc: img ? img.getAttribute('src') : null,
        imgSrcset: img ? img.getAttribute('srcset') : null,
        imgAlt: img ? img.getAttribute('alt') : ''
      };
    });
  });
  await mobileContext.close();
  console.log(`Collected ${mobilePictures.length} mobile picture definitions`);

  // Collect all assets from desktop page
  const homeData = await page.evaluate(() => {
    const imgs = Array.from(document.querySelectorAll('img')).map(i => ({
      src: i.getAttribute('src'),
      srcset: i.getAttribute('srcset'),
      dataSrc: i.getAttribute('data-src'),
      currentSrc: i.currentSrc
    }));
    const sources = Array.from(document.querySelectorAll('source')).map(s => ({
      srcset: s.getAttribute('srcset'),
      src: s.getAttribute('src'),
      media: s.getAttribute('media')
    }));
    const bgUrls = [];
    document.querySelectorAll('*').forEach(el => {
      const bg = el.style.backgroundImage || window.getComputedStyle(el).backgroundImage;
      if (bg && bg.includes('url(') && !bg.includes('gradient')) {
        const matches = bg.matchAll(/url\(['"]?([^'"]+)['"]?\)/g);
        for (const m of matches) {
          if (!m[1].startsWith('data:')) bgUrls.push(m[1]);
        }
      }
    });
    const stylesheets = Array.from(document.querySelectorAll('link[rel="stylesheet"]')).map(l => l.href);
    return {
      imgs,
      sources,
      bgUrls,
      stylesheets,
      html: document.documentElement.outerHTML
    };
  });

  // 2. PDP PAGE
  console.log('--- Loading PDP (Product Page) ---');
  await page.goto(PDP_URL, { waitUntil: 'domcontentloaded', timeout: 45000 });
  await page.waitForTimeout(3000);

  // Progressive scroll down PDP
  let pdpHeight = await page.evaluate(() => document.body.scrollHeight);
  for (let y = 0; y < pdpHeight; y += 400) {
    await page.evaluate((pos) => window.scrollTo(0, pos), y);
    await page.waitForTimeout(150);
  }
  // Click all thumbnails in gallery
  await page.evaluate(() => {
    const thumbs = document.querySelectorAll('[class*="thumbnail"], [class*="Thumb"], [data-testid*="thumb"]');
    thumbs.forEach(t => t.click());
  });
  await page.waitForTimeout(2000);

  const pdpData = await page.evaluate(() => {
    const imgs = Array.from(document.querySelectorAll('img')).map(i => ({
      src: i.getAttribute('src'),
      srcset: i.getAttribute('srcset'),
      dataSrc: i.getAttribute('data-src'),
      currentSrc: i.currentSrc
    }));
    const sources = Array.from(document.querySelectorAll('source')).map(s => ({
      srcset: s.getAttribute('srcset'),
      src: s.getAttribute('src'),
      media: s.getAttribute('media')
    }));
    const bgUrls = [];
    document.querySelectorAll('*').forEach(el => {
      const bg = el.style.backgroundImage || window.getComputedStyle(el).backgroundImage;
      if (bg && bg.includes('url(') && !bg.includes('gradient')) {
        const matches = bg.matchAll(/url\(['"]?([^'"]+)['"]?\)/g);
        for (const m of matches) {
          if (!m[1].startsWith('data:')) bgUrls.push(m[1]);
        }
      }
    });
    const stylesheets = Array.from(document.querySelectorAll('link[rel="stylesheet"]')).map(l => l.href);
    return {
      imgs,
      sources,
      bgUrls,
      stylesheets,
      html: document.documentElement.outerHTML
    };
  });

  await browser.close();

  // Save raw data to scratch
  fs.writeFileSync(path.join(__dirname, 'home-raw.json'), JSON.stringify(homeData, null, 2));
  fs.writeFileSync(path.join(__dirname, 'pdp-raw.json'), JSON.stringify(pdpData, null, 2));
  fs.writeFileSync(path.join(__dirname, 'mob-pics.json'), JSON.stringify(mobilePictures, null, 2));

  console.log(`Captured Home HTML (${(homeData.html.length / 1024).toFixed(1)} KB) and PDP HTML (${(pdpData.html.length / 1024).toFixed(1)} KB)`);
}

run().catch(console.error);
