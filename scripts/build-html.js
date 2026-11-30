const fs = require('fs');
const path = require('path');

const HOME_RAW = path.join(__dirname, 'home-raw.json');
const PDP_RAW = path.join(__dirname, 'pdp-raw.json');
const MANIFEST_PATH = path.join(__dirname, '../assets/manifest.json');

const home = JSON.parse(fs.readFileSync(HOME_RAW, 'utf8'));
const pdp = JSON.parse(fs.readFileSync(PDP_RAW, 'utf8'));
const manifest = JSON.parse(fs.readFileSync(MANIFEST_PATH, 'utf8'));

// Build lookup dictionary
const urlLookup = new Map();

// Map relative paths
urlLookup.set('/css/falabella/landingWhite.css', 'assets/css/landingWhite_106eb76a23.css');

for (const [url, meta] of Object.entries(manifest)) {
  const rel = meta.relativePath;
  urlLookup.set(url, rel);
  urlLookup.set(encodeURI(url), rel);
  urlLookup.set(decodeURI(url), rel);

  try {
    const parsed = new URL(url);
    const noQuery = parsed.origin + parsed.pathname;
    if (!urlLookup.has(noQuery)) urlLookup.set(noQuery, rel);
    urlLookup.set(encodeURI(noQuery), rel);
    urlLookup.set(decodeURI(noQuery), rel);

    // Also strip protocol
    const noProto = noQuery.replace(/^https?:/, '');
    if (!urlLookup.has(noProto)) urlLookup.set(noProto, rel);

    // Also pathname alone
    if (!urlLookup.has(parsed.pathname)) urlLookup.set(parsed.pathname, rel);
  } catch(e) {}
}

// Special alias for public product image
const mainColchon = manifest['https://media.falabella.com/sodimacMX/900699_001/w=1200'] || manifest['https://media.falabella.com/sodimacMX/900699_001/w=276'];
if (mainColchon) {
  urlLookup.set('https://media.falabella.com/sodimacMX/900699_001/public', mainColchon.relativePath);
  urlLookup.set('https://media.falabella.com/sodimacMX/900699_02/w=1160', mainColchon.relativePath);
  urlLookup.set('/sodimacMX/900699_02/w=1160', mainColchon.relativePath);
}

function resolveAsset(url) {
  if (!url) return null;
  // Clean HTML entities & quotes
  url = url.trim()
    .replace(/^(&quot;|&#34;|['"])+|(&quot;|&#34;|['"])+$/g, '')
    .trim();

  if (urlLookup.has(url)) return urlLookup.get(url);
  if (url.startsWith('//')) {
    if (urlLookup.has('https:' + url)) return urlLookup.get('https:' + url);
  }
  // Try full URL if starts with /
  if (url.startsWith('/')) {
    const full = 'https://www.sodimac.com.mx' + url;
    if (urlLookup.has(full)) return urlLookup.get(full);
  }
  // Try without query
  const qIdx = url.indexOf('?');
  if (qIdx > 0) {
    const base = url.slice(0, qIdx);
    if (urlLookup.has(base)) return urlLookup.get(base);
  }

  // Falabella media URLs pattern: https://media.falabella.com/sodimacMX/<id>/w=<width>...
  const falabellaMatch = url.match(/https?:\/\/media\.falabella\.com\/sodimacMX\/([^\/]+)\/w=(\d+)/i);
  if (falabellaMatch) {
    const id = falabellaMatch[1];
    const w = falabellaMatch[2];
    const key = `https://media.falabella.com/sodimacMX/${id}/w=${w}`;
    if (urlLookup.has(key)) return urlLookup.get(key);
    // Find any key with this id
    for (const [k, v] of urlLookup.entries()) {
      if (k.includes(`/sodimacMX/${id}/`)) {
        return v;
      }
    }
  }

  return null;
}

function rewriteSrcset(srcsetStr) {
  if (!srcsetStr) return srcsetStr;
  // Note: in srcset, URLs can contain commas if not careful, but typically separated by comma + space
  // We split by whitespace-comma-whitespace or parse candidates
  const parts = srcsetStr.split(/,\s+(?=https?:\/\/|\/|assets\/)/);
  const rewrittenParts = parts.map(part => {
    part = part.trim();
    if (!part) return '';
    const tokens = part.split(/\s+/);
    const u = tokens[0];
    const desc = tokens.slice(1).join(' ');
    const local = resolveAsset(u);
    if (local) {
      return desc ? `${local} ${desc}` : local;
    }
    return part;
  });
  return rewrittenParts.filter(Boolean).join(', ');
}

function processHtml(rawHtml, pageType) {
  let html = rawHtml;

  // Normalize charset to UTF-8
  html = html.replace(/<meta[^>]*charset=["']?iso-8859-1["']?[^>]*>/gi, '<meta charset="utf-8" />');

  // Inject responsive gallery fix for PDP
  if (pageType === 'pdp') {
    html = html.replace(/<\/head>/i, `
      <style>
        .image-gallery-headline__preload:first-of-type,
        .image-gallery-headline__preload.active {
          display: block !important;
          width: 100%;
          height: 100%;
          min-height: 280px;
        }
        .image-gallery-headline__preload img {
          display: block !important;
          width: 100% !important;
          height: 100% !important;
          object-fit: contain !important;
        }
      </style>
    </head>`);
  }
  // 1. Remove Next.js script tags, trackers, GTM, analytics, pixels, iframes, chat widgets
  html = html.replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, '');
  html = html.replace(/<noscript\b[^<]*(?:(?!<\/noscript>)<[^<]*)*<\/noscript>/gi, '');
  html = html.replace(/<iframe\b[^<]*(?:(?!<\/iframe>)<[^<]*)*<\/iframe>/gi, '');

  // Remove preloads / preconnects pointing to external domains
  html = html.replace(/<link[^>]+(?:rel=["'](?:preload|prefetch|preconnect|dns-prefetch)["'])[^>]*>/gi, '');

  // Rewrite favicon & icons
  html = html.replace(/<link[^>]+(?:rel=["'](?:icon|shortcut icon|apple-touch-icon)["'])[^>]*>/gi, '<link rel="icon" href="assets/icons/favicon.png" type="image/png" />');

  // Rewrite or neutralize meta canonical & og:image
  html = html.replace(/<link[^>]+rel=["']canonical["'][^>]*>/gi, `<link rel="canonical" href="${pageType === 'home' ? 'index.html' : 'product.html'}" />`);
  html = html.replace(/<meta[^>]+property=["']og:image["'][^>]*>/gi, '<meta property="og:image" content="assets/icons/favicon.png" />');
  html = html.replace(/<meta[^>]+property=["']og:url["'][^>]*>/gi, `<meta property="og:url" content="${pageType === 'home' ? 'index.html' : 'product.html'}" />`);

  // 2. Rewrite stylesheet links
  html = html.replace(/<link[^>]+(?:rel=["']stylesheet["'])[^>]*>/gi, (match) => {
    const hrefMatch = match.match(/href=["']([^"']+)["']/i);
    if (!hrefMatch) return match;
    const href = hrefMatch[1];
    if (href.includes('fonts.googleapis.com')) {
      return '<link rel="stylesheet" href="assets/css/lato.css" />';
    }
    const local = resolveAsset(href);
    if (local) {
      return `<link rel="stylesheet" href="${local}" />`;
    }
    console.warn(`[WARN] Stylesheet not mapped: ${href}`);
    return '';
  });

  // 3. Rewrite inline <style> url(...)
  html = html.replace(/<style\b[^>]*>([\s\S]*?)<\/style>/gi, (match, cssContent) => {
    let rewrittenCss = cssContent.replace(/url\((?:&quot;|&#34;|['"]?)([^)'"&]+)(?:&quot;|&#34;|['"]?)\)/gi, (m, u) => {
      if (u.startsWith('data:') || u.startsWith('blob:')) return m;
      // Handle PDP fonts
      if (u.includes('sodimac.woff2')) {
        return "url('assets/fonts/sodimac_36c0906c70.woff') format('woff')";
      }
      if (u.includes('Lato-') && u.endsWith('.woff2')) {
        return "url('assets/fonts/S6uyw4BMUTPHjx4wXiWtFCc_d5b18a30a4.woff2') format('woff2')";
      }
      if (u.includes('mob-danos-tu-opinion.svg') || u.includes('danos-tu-opinion')) {
        return "url('assets/icons/danos-tu-opinion_d1dc018785.svg')";
      }
      const local = resolveAsset(u);
      if (local) {
        return `url('${local}')`;
      }
      return m;
    });
    return `<style>${rewrittenCss}</style>`;
  });

  // 4. Rewrite <img> tags
  html = html.replace(/<img\b([^>]*)>/gi, (match, attrs) => {
    let newAttrs = attrs;

    // Eager load all images for offline fidelity
    newAttrs = newAttrs.replace(/\bloading=["']lazy["']/gi, 'loading="eager"');

    // Handle security icon
    if (newAttrs.includes('security-icon') && !newAttrs.includes('src=')) {
      newAttrs = `src="assets/icons/security_lock.svg" ${newAttrs}`;
    }

    // Handle src
    const srcMatch = newAttrs.match(/\bsrc=["']([^"']+)["']/i);
    if (srcMatch) {
      const originalSrc = srcMatch[1];
      const local = resolveAsset(originalSrc);
      if (local) {
        newAttrs = newAttrs.replace(srcMatch[0], `src="${local}"`);
      }
    }

    // Handle data-src
    const dataSrcMatch = newAttrs.match(/\bdata-src=["']([^"']+)["']/i);
    if (dataSrcMatch) {
      const local = resolveAsset(dataSrcMatch[1]);
      if (local) {
        newAttrs = newAttrs.replace(dataSrcMatch[0], `data-src="${local}"`);
      }
    }

    // Handle srcset
    const srcsetMatch = newAttrs.match(/\bsrcset=["']([^"']+)["']/i);
    if (srcsetMatch) {
      const newSrcset = rewriteSrcset(srcsetMatch[1]);
      newAttrs = newAttrs.replace(srcsetMatch[0], `srcset="${newSrcset}"`);
    }

    return `<img ${newAttrs.trim()}>`;
  });

  // 5. Rewrite <source> tags
  html = html.replace(/<source\b([^>]*)>/gi, (match, attrs) => {
    let newAttrs = attrs;
    const srcsetMatch = newAttrs.match(/\bsrcset=["']([^"']+)["']/i);
    if (srcsetMatch) {
      const newSrcset = rewriteSrcset(srcsetMatch[1]);
      newAttrs = newAttrs.replace(srcsetMatch[0], `srcset="${newSrcset}"`);
    }
    const srcMatch = newAttrs.match(/\bsrc=["']([^"']+)["']/i);
    if (srcMatch) {
      const local = resolveAsset(srcMatch[1]);
      if (local) {
        newAttrs = newAttrs.replace(srcMatch[0], `src="${local}"`);
      }
    }
    return `<source ${newAttrs.trim()}>`;
  });

  // 5.1 Responsive picture enhancement (pair DESK sources with downloaded MOB sources)
  if (pageType === 'home') {
    const imagesDir = path.join(__dirname, '../assets/images');
    const allImages = fs.readdirSync(imagesDir);

    html = html.replace(/<picture\b([^>]*)>([\s\S]*?)<\/picture>/gi, (match, picAttrs, inner) => {
      // If picture already has a max-width source, keep as is
      if (inner.includes('max-width')) return match;

      // Check if it has a DESK source
      const deskMatch = inner.match(/srcset=["'](assets\/images\/[^"']*(?:-DESK|-desk)[^"']*)["']/i);
      if (deskMatch) {
        const deskPath = deskMatch[1];
        const deskBase = path.basename(deskPath);
        // Extract prefix before hash, e.g. VTN-CYBER-27NOV-DESK
        const prefixMatch = deskBase.match(/^([a-zA-Z0-9_\-]+)-(?:DESK|desk)/i);
        if (prefixMatch) {
          const prefix = prefixMatch[1];
          // Find matching mobile file
          const mobFile = allImages.find(f => f.toLowerCase().startsWith((prefix + '-mob').toLowerCase()));
          if (mobFile) {
            const mobSource = `<source srcset="assets/images/${mobFile}" media="(max-width: 719px)">\n`;
            return `<picture ${picAttrs}>${mobSource}${inner}</picture>`;
          }
        }
      }
      return match;
    });
  }

  // 6. Fix <picture> tags where <img> has no src
  html = html.replace(/<picture\b[^>]*>([\s\S]*?)<\/picture>/gi, (match, inner) => {
    const hasImgSrc = /<img\b[^>]*\bsrc=["'][^"']+["']/i.test(inner);
    if (!hasImgSrc) {
      const sourceMatch = inner.match(/<source\b[^>]*\bsrcset=["']([^"'\s,]+)/i);
      if (sourceMatch) {
        const fallbackSrc = sourceMatch[1];
        inner = inner.replace(/<img\b([^>]*)>/i, `<img src="${fallbackSrc}" $1>`);
      }
    }
    return `<picture>${inner}</picture>`;
  });

  // 7. Rewrite style="...background-image: url(...)..."
  html = html.replace(/style=["']([^"']*)["']/gi, (match, styleContent) => {
    if (!styleContent.includes('url(')) return match;
    const rewrittenStyle = styleContent.replace(/url\((?:&quot;|&#34;|['"]?)([^)'"&]+)(?:&quot;|&#34;|['"]?)\)/gi, (m, u) => {
      if (u.startsWith('data:')) return m;
      const local = resolveAsset(u);
      return local ? `url('${local}')` : m;
    });
    return `style="${rewrittenStyle}"`;
  });

  // 8. Clean up and neutralize links and buttons
  // Convert all product links and buttons to product.html
  html = html.replace(/\bhref=["'][^"']*\/product\/[^"']*["']/gi, 'href="product.html"');

  // Logo & Home links to index.html
  html = html.replace(/<a\b([^>]*\bhref=["'][^"']*["'][^>]*)>/gi, (match, attrs) => {
    if (attrs.includes('logo') || attrs.includes('BrandLogo') || attrs.includes('NavbarLinks-module_brand-logo') || attrs.includes('sodimac-mx')) {
      return `<a ${attrs.replace(/href=["'][^"']*["']/i, 'href="index.html"')}>`;
    }
    return match;
  });

  // Neutralize ANY remaining external href on any tag (a, button, link, etc.)
  html = html.replace(/\bhref=["'](?:https?:|\/\/)[^"']*["']/gi, 'href="#"');

  // Remove app link metas (al:android, al:ios, al:web)
  html = html.replace(/<meta[^>]+property=["']al:(?:android|ios|web):[^"']*["'][^>]*>/gi, '');

  // Remove lingering tracking attributes (e.g. securepubads)
  html = html.replace(/\s*data-[a-z0-9_-]+=["'][^"']*securepubads[^"']*["']/gi, '');
  html = html.replace(/https?:\/\/securepubads[^\s"'>]+/gi, '#');

  // 9. Add local mockup.js before </body>
  html = html.replace(/<\/body>/i, `
    <script src="assets/js/mockup.js"></script>
  </body>`);

  return html;
}

console.log('--- Processing Home HTML ---');
const cleanHomeHtml = processHtml(home.html, 'home');
fs.writeFileSync(path.join(__dirname, '../index.html'), cleanHomeHtml, 'utf8');
console.log(`Generated index.html (${(cleanHomeHtml.length / 1024).toFixed(1)} KB)`);

console.log('--- Processing PDP HTML ---');
const cleanPdpHtml = processHtml(pdp.html, 'pdp');
fs.writeFileSync(path.join(__dirname, '../product.html'), cleanPdpHtml, 'utf8');
console.log(`Generated product.html (${(cleanPdpHtml.length / 1024).toFixed(1)} KB)`);
