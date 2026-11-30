const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const RAW_DIR = path.join(__dirname, 'raw-v2');
const CSS_V2_DIR = path.join(ROOT, 'assets/css/v2');
const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'assets/manifest-v2.json'), 'utf8'));

// Build fast multi-form URL lookup map
const urlLookup = new Map();
for (const [remoteUrl, meta] of Object.entries(manifest)) {
  urlLookup.set(remoteUrl, meta.relativePath);
  const noHash = remoteUrl.split('#')[0];
  if (!urlLookup.has(noHash)) urlLookup.set(noHash, meta.relativePath);
}

// Explicit fallbacks for root-relative / special paths
const SPECIAL_FALLBACKS = {
  'https://www.sodimac.com.mx/a/fa/product/static/styles/svg/check.svg': 'assets/icons/check.svg',
  'https://www.sodimac.com.mx/a/fa/product/static/styles/svg/notAvailable.svg': 'assets/icons/notAvailable.svg',
  '/a/fa/product/static/styles/svg/check.svg': 'assets/icons/check.svg',
  '/a/fa/product/static/styles/svg/notAvailable.svg': 'assets/icons/notAvailable.svg',
  '/fonts/sodimac.woff?fu3jcb': 'assets/fonts/sodimac_36c0906c70.woff',
  '/fonts/sodimac.ttf?fu3jcb': 'assets/fonts/sodimac_c27e469e80.ttf',
  '/fonts/sodimac.svg?fu3jcb': 'assets/icons/sodimac_c01c85b745.svg'
};

function resolveAsset(rawUrl, baseHref = 'https://www.sodimac.com.mx/') {
  if (!rawUrl) return null;
  let u = rawUrl.trim()
    .replace(/^(&quot;|&#34;|&#x27;|['"])+|(&quot;|&#34;|&#x27;|['"])+$/g, '')
    .replace(/&amp;/g, '&')
    .trim();

  if (!u || u.startsWith('data:') || u.startsWith('blob:') || u.startsWith('#') || u.startsWith('%23') || u.startsWith('assets/')) {
    return null;
  }
  if (SPECIAL_FALLBACKS[u]) return SPECIAL_FALLBACKS[u];

  let full = u;
  try {
    full = new URL(u, baseHref).href;
  } catch (e) {}

  if (SPECIAL_FALLBACKS[full]) return SPECIAL_FALLBACKS[full];
  if (urlLookup.has(full)) return urlLookup.get(full);
  if (urlLookup.has(u)) return urlLookup.get(u);

  const noQuery = full.split('?')[0];
  if (urlLookup.has(noQuery)) return urlLookup.get(noQuery);

  // Match Falabella media ID if width/fit variant differs slightly
  const falMatch = full.match(/media\.falabella\.com\/sodimacMX\/([^\/\?]+)/i);
  if (falMatch) {
    const mediaId = falMatch[1];
    for (const [k, rel] of urlLookup.entries()) {
      if (k.includes(`/sodimacMX/${mediaId}/`)) return rel;
    }
  }

  // Match by basename in manifest
  try {
    const bn = path.basename(new URL(full).pathname);
    if (bn && bn.length > 4) {
      for (const [k, rel] of urlLookup.entries()) {
        if (k.endsWith('/' + bn) || k.includes('/' + bn + '?')) return rel;
      }
    }
  } catch (e) {}

  return null;
}

// Convert "assets/..." to "../../..." for stylesheets inside assets/css/v2/
function toCssV2Relative(assetRelPath) {
  if (!assetRelPath) return null;
  if (assetRelPath.startsWith('assets/css/v2/')) {
    return './' + assetRelPath.slice('assets/css/v2/'.length);
  }
  if (assetRelPath.startsWith('assets/')) {
    return '../../' + assetRelPath.slice('assets/'.length);
  }
  return assetRelPath;
}

function sanitizeAndRewriteCssBlock(cssText, baseHref) {
  let css = cssText;

  // Strip @charset and external @import
  css = css.replace(/@charset\s+["'][^"']+["']\s*;/gi, '');
  css = css.replace(/@import\s+(?:url\()?['"]?https?:\/\/[^'")]+['"]?\)?\s*;/gi, '');

  // Extract @font-face blocks (since fonts.css already provides clean Lato & sodimac @font-face, drop inline @font-face for Lato/sodimac to avoid conflicts)
  const hoistedFontFaces = [];
  css = css.replace(/@font-face\s*\{[^}]*\}/gi, (ffMatch) => {
    if (/font-family:\s*['"]?(?:Lato|sodimac)['"]?/i.test(ffMatch)) {
      return ''; // Provided cleanly by assets/css/v2/fonts.css
    }
    hoistedFontFaces.push(ffMatch);
    return '';
  });

  // Support both #__next (desktop) and #__next-mobile (mobile)
  css = css.replace(/#__next\b(?!-mobile)/g, '#__next, #__next-mobile');

  // Rewrite url(...) inside CSS relative to assets/css/v2/
  css = css.replace(/url\(\s*(['"]?)([^'")]+)\1\s*\)/gi, (match, quote, rawU) => {
    const trimmed = rawU.trim();
    if (!trimmed || trimmed.startsWith('data:') || trimmed.startsWith('blob:')) return match;
    // Preserve SVG local fragment IDs like url(#b) or url(%23mask-2)
    if (trimmed.startsWith('#') || trimmed.startsWith('%23')) {
      return `url("#${trimmed.replace(/^(?:%23|#)/, '')}")`;
    }
    if (trimmed.includes('/%23') || trimmed.includes('/#')) {
      const frag = trimmed.split(/(?:\/%23|\/#)/)[1];
      return `url("#${frag}")`;
    }
    if (trimmed.includes('danos-tu-opinion')) {
      return 'none';
    }
    const localAsset = resolveAsset(trimmed, baseHref);
    if (localAsset) {
      return `url('${toCssV2Relative(localAsset)}')`;
    }
    if (/^https?:\/\//i.test(trimmed) || trimmed.startsWith('//')) {
      console.warn(`[CSS WARN] Unmapped URL neutralized to none: ${trimmed}`);
      return 'none';
    }
    return match;
  });

  return { css: css.trim(), hoistedFontFaces };
}

function buildPageCssFiles(pageKey, desktopData, mobileData, baseHref) {
  const deskBlocks = [];
  const deskSeen = new Set();
  const topLevelFontFaces = new Set();

  for (const st of desktopData.inlineStyles) {
    const { css, hoistedFontFaces } = sanitizeAndRewriteCssBlock(st.cssText, baseHref);
    hoistedFontFaces.forEach(f => topLevelFontFaces.add(f));
    if (css && !deskSeen.has(css)) {
      deskSeen.add(css);
      deskBlocks.push(css);
    }
  }

  const mobBlocks = [];
  const mobSeen = new Set();
  for (const st of mobileData.inlineStyles) {
    const { css, hoistedFontFaces } = sanitizeAndRewriteCssBlock(st.cssText, baseHref);
    hoistedFontFaces.forEach(f => topLevelFontFaces.add(f));
    if (css && !mobSeen.has(css)) {
      mobSeen.add(css);
      mobBlocks.push(css);
    }
  }

  // Blocks identical in both go to shared; viewport-specific blocks get media-scoped!
  const sharedBlocks = [];
  const deskOnlyBlocks = [];
  const mobOnlyBlocks = [];

  for (const b of deskBlocks) {
    if (mobSeen.has(b)) sharedBlocks.push(b);
    else deskOnlyBlocks.push(b);
  }
  for (const b of mobBlocks) {
    if (!deskSeen.has(b)) mobOnlyBlocks.push(b);
  }

  const sharedCss = [
    ...Array.from(topLevelFontFaces).map(ff => sanitizeAndRewriteCssBlock(ff, baseHref).css),
    ...sharedBlocks
  ].filter(Boolean).join('\n\n');

  const deskCss = deskOnlyBlocks.length > 0
    ? `@media (min-width: 768px) {\n${deskOnlyBlocks.join('\n\n')}\n}\n`
    : '';

  const mobCss = mobOnlyBlocks.length > 0
    ? `@media (max-width: 767.98px) {\n${mobOnlyBlocks.join('\n\n')}\n}\n`
    : '';

  fs.writeFileSync(path.join(CSS_V2_DIR, `${pageKey}-shared.css`), sharedCss, 'utf8');
  fs.writeFileSync(path.join(CSS_V2_DIR, `${pageKey}-desktop.css`), deskCss, 'utf8');
  fs.writeFileSync(path.join(CSS_V2_DIR, `${pageKey}-mobile.css`), mobCss, 'utf8');

  console.log(`[${pageKey} CSS] shared=${(sharedCss.length / 1024).toFixed(1)}KB (${sharedBlocks.length} blocks), desktop=${(deskCss.length / 1024).toFixed(1)}KB (${deskOnlyBlocks.length} blocks), mobile=${(mobCss.length / 1024).toFixed(1)}KB (${mobOnlyBlocks.length} blocks)`);
}

function rewriteSrcset(srcsetVal, baseHref) {
  if (!srcsetVal) return '';
  const decoded = srcsetVal.replace(/&amp;/g, '&');
  const candidates = decoded.split(/,\s+(?=https?:\/\/|\/|assets\/)/);
  const out = [];
  for (let cand of candidates) {
    cand = cand.trim();
    if (!cand) continue;
    const parts = cand.split(/\s+/);
    const urlPart = parts[0];
    const desc = parts.slice(1).join(' ');
    const local = resolveAsset(urlPart, baseHref);
    if (local) {
      out.push(desc ? `${local} ${desc}` : local);
    } else if (urlPart.startsWith('assets/')) {
      out.push(cand);
    }
  }
  return out.join(', ');
}

function sanitizeDomFragment(rawBodyHtml, baseHref, isMobileTree) {
  let html = rawBodyHtml;

  // 1. Rename root #__next to #__next-mobile in mobile tree to avoid duplicate root ID
  if (isMobileTree) {
    html = html.replace(/<div\s+id=["']__next["']/i, '<div id="__next-mobile"');
  }

  // 2. Remove broken live supplier image 900699_02/w=1160 on PDP (404 on live server)
  html = html.replace(/<img\b[^>]*900699_02\/w=1160[^>]*>/gi, '');

  // 3. Remove empty floating overlay-popover leftover on PDP mobile
  html = html.replace(/<div[^>]*class=["'][^"']*overlay-popover[^"']*["'][^>]*>\s*<div[^>]*class=["'][^"']*popover-container[^"']*["'][^>]*>\s*<div[^>]*class=["'][^"']*popover[^"']*["'][^>]*>\s*<\/div>\s*<\/div>\s*<\/div>/gi, '');

  // 4. Rewrite <source> tags first
  html = html.replace(/<source\b([^>]*)>/gi, (match, attrs) => {
    let a = attrs;
    a = a.replace(/\bsrcset=(["'])([\s\S]*?)\1/gi, (m, q, val) => {
      const rw = rewriteSrcset(val, baseHref);
      return rw ? `srcset="${rw}"` : '';
    });
    a = a.replace(/\bsrc=(["'])([\s\S]*?)\1/gi, (m, q, val) => {
      const local = resolveAsset(val, baseHref);
      return local ? `src="${local}"` : '';
    });
    return `<source ${a.trim()}>`;
  });

  // 5. Rewrite <img> tags
  html = html.replace(/<img\b([^>]*)>/gi, (match, attrs) => {
    let a = attrs;

    // Eager load for instant offline display
    a = a.replace(/\bloading=["']lazy["']/gi, 'loading="eager"');

    // Footer security icon without src
    if (a.includes('security-icon') && !/\bsrc=/i.test(a)) {
      a = `src="assets/icons/security_lock.svg" alt="Compra 100% segura" ${a}`;
    }

    // Rewrite src
    a = a.replace(/\bsrc=(["'])([\s\S]*?)\1/gi, (m, q, val) => {
      if (val.startsWith('data:') || val.startsWith('assets/')) return m;
      const local = resolveAsset(val, baseHref);
      return local ? `src="${local}"` : 'src="assets/icons/favicon.png"';
    });

    // Rewrite data-src
    a = a.replace(/\bdata-src=(["'])([\s\S]*?)\1/gi, (m, q, val) => {
      if (val.startsWith('data:') || val.startsWith('assets/')) return m;
      const local = resolveAsset(val, baseHref);
      return local ? `data-src="${local}"` : '';
    });

    // Rewrite srcset
    a = a.replace(/\bsrcset=(["'])([\s\S]*?)\1/gi, (m, q, val) => {
      if (!val.trim()) return '';
      const rw = rewriteSrcset(val, baseHref);
      return rw ? `srcset="${rw}"` : '';
    });

    return `<img ${a.trim()}>`;
  });

  // 6. Ensure every <picture>'s <img> has a non-empty src fallback
  html = html.replace(/<picture\b([^>]*)>([\s\S]*?)<\/picture>/gi, (match, picAttrs, inner) => {
    const hasSrc = /<img\b[^>]*\bsrc=["'][^"']+["']/i.test(inner);
    if (!hasSrc) {
      const srcMatch = inner.match(/\bsrcset=["']([^"'\s,]+)/i);
      if (srcMatch && srcMatch[1]) {
        inner = inner.replace(/<img\b([^>]*)>/i, `<img src="${srcMatch[1]}" $1>`);
      }
    }
    return `<picture${picAttrs}>${inner}</picture>`;
  });

  // 7. Rewrite inline style="...url(...)..." (handling &quot; entities inside style="...")
  html = html.replace(/\bstyle=(["'])([\s\S]*?)\1/gi, (match, q, styleContent) => {
    if (!styleContent.includes('url(')) return match;
    const rewritten = styleContent.replace(/url\(\s*(?:&quot;|&#34;|['"])?([^)'"&]+)(?:&quot;|&#34;|['"])?\s*\)/gi, (m, rawU) => {
      const trimmed = rawU.trim();
      if (!trimmed || trimmed.startsWith('data:') || trimmed.startsWith('#') || trimmed.startsWith('assets/')) return m;
      if (trimmed.startsWith('%23') || trimmed.includes('/%23') || trimmed.includes('/#')) {
        const frag = trimmed.split(/(?:\/%23|\/#|%23)/).pop();
        return `url('#${frag}')`;
      }
      const local = resolveAsset(trimmed, baseHref);
      return local ? `url('${local}')` : 'none';
    });
    return `style=${q}${rewritten}${q}`;
  });

  // 8. Neutralize & wire links per specification:
  //    - Product links -> product.html
  //    - Logo & Home links -> index.html
  //    - Everything else -> #
  html = html.replace(/<a\b([^>]*)>/gi, (match, attrs) => {
    let a = attrs;
    // Remove inline onclick handlers (e.g. Medallia/analytics)
    a = a.replace(/\bonclick=(["'])[\s\S]*?\1/gi, '');

    const hrefMatch = a.match(/\bhref=(["'])([\s\S]*?)\1/i);
    if (!hrefMatch) {
      return `<a href="#" ${a.trim()}>`;
    }
    const hrefVal = hrefMatch[2].trim();
    let targetHref = '#';

    if (/\/product\//i.test(hrefVal)) {
      targetHref = 'product.html';
    } else if (
      /logo/i.test(a) ||
      /^https?:\/\/www\.sodimac\.com\.mx\/sodimac-mx\/?$/i.test(hrefVal) ||
      hrefVal === '/sodimac-mx' ||
      hrefVal === '/sodimac-mx/'
    ) {
      targetHref = 'index.html';
    } else if (hrefVal.startsWith('#') && hrefVal.length > 1) {
      targetHref = hrefVal;
    } else {
      targetHref = '#';
    }

    a = a.replace(hrefMatch[0], `href="${targetHref}"`);
    // Prevent target="_blank" opening blank tabs on neutralized "#" links
    if (targetHref === '#') {
      a = a.replace(/\btarget=(["'])_blank\1/gi, 'target="_self"');
    }
    return `<a ${a.trim()}>`;
  });

  // 9. Catch any href="https://..." on non-<a> tags (e.g. <div href="..."> or <button href="...">) and stray onclick/action
  html = html.replace(/\bhref=(["'])[^"']*\/product\/[^"']*\1/gi, 'href="product.html"');
  html = html.replace(/\bhref=(["'])(?:https?:\/\/|\/\/)[^"']*\1/gi, 'href="#"');
  html = html.replace(/\bonclick=(["'])[\s\S]*?\1/gi, '');
  html = html.replace(/\baction=(["'])https?:\/\/[^"']*\1/gi, 'action="#"');

  return html;
}

// Write shared responsive shell CSS
const responsiveShellCss = `/* Responsive Dual-Viewport Native Shell (Mobile < 768px | Desktop >= 768px) */
html {
  scroll-behavior: smooth;
  -webkit-text-size-adjust: 100%;
}
body {
  margin: 0;
  padding: 0;
  overflow-x: hidden;
}
@media (min-width: 768px) {
  .sodimac-desktop-viewport {
    display: block !important;
  }
  .sodimac-mobile-viewport {
    display: none !important;
  }
}
@media (max-width: 767.98px) {
  .sodimac-desktop-viewport {
    display: none !important;
  }
  .sodimac-mobile-viewport {
    display: block !important;
  }
}
/* Ensure PDP hidden preload figures remain hidden while active headline figure displays crisp HD */
.image-gallery-headline__preload {
  display: none !important;
}
`;
fs.writeFileSync(path.join(CSS_V2_DIR, 'responsive-shell.css'), responsiveShellCss, 'utf8');

function collectOrderedExternalCssLinks(desktopData, mobileData) {
  const ordered = [];
  const seen = new Set();
  for (const u of [...(desktopData.linkedStylesheets || []), ...(mobileData.linkedStylesheets || [])]) {
    if (!u || u.includes('fonts.googleapis.com') || u.includes('Lato.css')) continue;
    const local = resolveAsset(u);
    if (local && !seen.has(local)) {
      seen.add(local);
      ordered.push(local);
    }
  }
  return ordered;
}

function buildHtmlDocument({ outFilename, pageKey, desktopData, mobileData, baseHref, bodyClass }) {
  buildPageCssFiles(pageKey, desktopData, mobileData, baseHref);

  const extCssLinks = collectOrderedExternalCssLinks(desktopData, mobileData);
  const desktopDom = sanitizeDomFragment(desktopData.bodyHtml, baseHref, false);
  const mobileDom = sanitizeDomFragment(mobileData.bodyHtml, baseHref, true);

  const stylesheetTags = [
    `<link rel="stylesheet" href="assets/css/v2/fonts.css" />`,
    ...extCssLinks.map(href => `<link rel="stylesheet" href="${href}" />`),
    `<link rel="stylesheet" href="assets/css/v2/${pageKey}-shared.css" />`,
    `<link rel="stylesheet" href="assets/css/v2/${pageKey}-desktop.css" />`,
    `<link rel="stylesheet" href="assets/css/v2/${pageKey}-mobile.css" />`,
    `<link rel="stylesheet" href="assets/css/v2/responsive-shell.css" />`,
    `<link rel="stylesheet" href="assets/css/v2/cart-drawer.css" />`
  ].join('\n  ');

  const cartDrawerHtml = `<div data-testid="cart-drawer-backdrop" class="cs-drawer-overlay"></div>
  <div aria-busy="false" role="dialog" aria-modal="true" aria-label="Tus productos" class="jsx-840040398 cs-drawer-panel" style="width: 466px; max-width: 466px;">
    <div data-testid="cart-drawer-handle" class="jsx-840040398 cs-drawer-handle"><span aria-hidden="true" class="jsx-840040398 cs-drawer-handle-bar"></span></div>
    <button type="button" aria-label="Cerrar" data-testid="cart-drawer-close" class="jsx-840040398 cs-drawer-close"><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="12" height="12"><path stroke-linecap="round" stroke-linejoin="round" d="M1 1 L23 23"></path><path stroke-linecap="round" stroke-linejoin="round" d="M23 1 L1 23"></path></svg></button>
    <div class="jsx-840040398 cs-drawer-header"><h1 class="jsx-2363038983" data-testid="cart-drawer-title">Tus productos (0)</h1></div>
    <div class="jsx-840040398 cs-drawer-body static">
      <div data-testid="cart-sidebar-scroll" class="jsx-2363038983 cs-cart-sidebar-scroll" style="padding-bottom: 0px;">
        <div class="jsx-2363038983 cs-cart-sidebar-list" data-testid="cart-sidebar-list"></div>
      </div>
      <div class="jsx-2363038983 cs-cart-sidebar-footer" data-testid="cart-sidebar-footer">
        <div class="jsx-2363038983 cs-cart-sidebar-summary"><div class="jsx-2363038983 cs-cart-sidebar-summary-row highlight"><span class="jsx-2363038983 cs-cart-sidebar-summary-label">Total</span><span class="jsx-2363038983 cs-cart-sidebar-summary-group"><span class="jsx-2363038983 cs-cart-sidebar-summary-value" data-testid="cart-sidebar-total">$ 0</span></span></div></div>
        <div class="jsx-2363038983 cs-cart-sidebar-actions" style="--cs-cart-sidebar-actions-height: 88px;"><button type="button" data-testid="cart-sidebar-secondary-action" class="jsx-2363038983 cs-cart-sidebar-btn secondary">Seguir comprando</button><button type="button" data-testid="cart-sidebar-primary-action" class="jsx-2363038983 cs-cart-sidebar-btn primary">Ir al carro</button></div>
      </div>
    </div>
  </div>`;

  const fullHtml = `<!DOCTYPE html>
<html lang="es-MX">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=5.0" />
  <title>${desktopData.title || mobileData.title}</title>
  <link rel="icon" href="assets/icons/favicon.png" type="image/png" />
  ${stylesheetTags}
</head>
<body class="${bodyClass}">
  <div class="sodimac-desktop-viewport" data-viewport-mode="desktop">
    ${desktopDom}
  </div>
  <div class="sodimac-mobile-viewport" data-viewport-mode="mobile">
    ${mobileDom}
  </div>
  ${cartDrawerHtml}
  <script src="assets/js/mockup.js"></script>
</body>
</html>
`;

  const outPath = path.join(ROOT, outFilename);
  fs.writeFileSync(outPath, fullHtml, 'utf8');

  // Audit for any lingering external http(s) attributes (excluding w3.org XML namespaces & visible text content)
  const attrHttpMatches = [];
  const attrRe = /\b(?:src|srcset|href|data-src|poster|action)=(["'])(https?:\/\/[^"']+|\/\/[^"']+)\1/gi;
  let m;
  while ((m = attrRe.exec(fullHtml)) !== null) {
    attrHttpMatches.push(m[0]);
  }
  console.log(`Built ${outFilename} (${(fullHtml.length / 1024).toFixed(1)} KB) — lingering external resource attrs: ${attrHttpMatches.length}`);
  if (attrHttpMatches.length > 0) {
    console.warn('  External attrs found:', attrHttpMatches.slice(0, 10));
  }
}

const homeDesk = JSON.parse(fs.readFileSync(path.join(RAW_DIR, 'home-desktop.json'), 'utf8'));
const homeMob = JSON.parse(fs.readFileSync(path.join(RAW_DIR, 'home-mobile.json'), 'utf8'));
const pdpDesk = JSON.parse(fs.readFileSync(path.join(RAW_DIR, 'pdp-desktop.json'), 'utf8'));
const pdpMob = JSON.parse(fs.readFileSync(path.join(RAW_DIR, 'pdp-mobile.json'), 'utf8'));

// Ensure Home header CSS (f63efabd & 413932f5) is also available if referenced
buildHtmlDocument({
  outFilename: 'index.html',
  pageKey: 'home',
  desktopData: homeDesk,
  mobileData: homeMob,
  baseHref: 'https://www.sodimac.com.mx/sodimac-mx',
  bodyClass: 'chakra-ui-light'
});

buildHtmlDocument({
  outFilename: 'product.html',
  pageKey: 'pdp',
  desktopData: pdpDesk,
  mobileData: pdpMob,
  baseHref: 'https://www.sodimac.com.mx/sodimac-mx/product/900699/Colchon-Matrimonial-Burdeos-Spring-Air/900699',
  bodyClass: 'custom_class chakra-ui-light'
});
