const { chromium, devices } = require('playwright');
const assert = require('assert');
const path = require('path');
const { createServer } = require('../dev-server');

const ROOT_DIR = path.join(__dirname, '..');

(async () => {
  const server = createServer();
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const port = server.address().port;
  const baseUrl = `http://127.0.0.1:${port}`;
  console.log(`[Verify Checkout] Dev server listening on ${baseUrl}`);

  const browser = await chromium.launch({ headless: true });

  try {
    // 1. Desktop E2E Flow (1440x900) — Express MX$ 648.99 (qbgPlK2l): SPEI + OXXO
    const dCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const dPage = await dCtx.newPage();

    await dPage.goto(`${baseUrl}/product.html`, { waitUntil: 'networkidle' });
    await dPage.locator('.sodimac-desktop-viewport #add-to-cart-button').click();
    await dPage.waitForTimeout(200);
    await dPage.locator('[data-testid="cart-sidebar-primary-action"]').click();
    await dPage.waitForURL('**/checkout.html', { timeout: 10000 });
    await dPage.waitForSelector('#stage-email.is-active');

    await dPage.fill('#email', 'juan.perez.mx@correo.com');
    await dPage.locator('#continueButton').click();
    await dPage.waitForSelector('#stage-delivery.is-active');

    await dPage.locator('#ship-opt-express').click();
    await dPage.fill('#addr-name', 'Juan Pérez López');
    await dPage.fill('#addr-cp', '06700');
    await dPage.waitForSelector('#addr-colonia-select', { state: 'visible', timeout: 5000 });
    await dPage.fill('#addr-street', 'Av. Álvaro Obregón');
    await dPage.fill('#addr-ext', '185');
    await dPage.fill('#addr-int', 'Depto 4');
    await dPage.fill('#addr-ref', 'Entre Insurgentes y Tonalá');
    await dPage.waitForTimeout(150);

    // Go to Stage 3
    await dPage.locator('#goToPayDesktop').click();
    await dPage.waitForSelector('#stage-payment.is-active');
    await dPage.waitForTimeout(250);

    const stage3Check = await dPage.evaluate(() => {
      const speiCard = document.getElementById('pay-method-spei-card');
      const oxxoCard = document.getElementById('pay-method-oxxo-card');
      const oxxoImg = oxxoCard.querySelector('img');
      return {
        speiSelected: speiCard.classList.contains('is-selected'),
        oxxoVisible: oxxoCard.offsetHeight > 0,
        oxxoLogoLoaded: oxxoImg && oxxoImg.complete && oxxoImg.naturalWidth > 0,
        ctaText: document.getElementById('payWithSpeiDesktop').textContent.trim()
      };
    });
    console.log('Desktop Stage 3 Check (SPEI + OXXO options):', stage3Check);
    assert.strictEqual(stage3Check.speiSelected, true);
    assert.strictEqual(stage3Check.oxxoVisible, true);
    assert.strictEqual(stage3Check.oxxoLogoLoaded, true);
    assert.strictEqual(stage3Check.ctaText, 'Pagar con SPEI');
    await dPage.screenshot({ path: path.join(ROOT_DIR, 'checkout-stage3-desktop.png') });

    // Click SPEI -> verify live CLABE on qbgPlK2l (MX$ 648.99)
    await dPage.locator('#payWithSpeiDesktop').click();
    await dPage.waitForSelector('#spei-modal-backdrop.is-open');
    await dPage.waitForSelector('#spei-instructions', { state: 'visible', timeout: 25000 });
    await dPage.waitForTimeout(200);
    const speiCheck = await dPage.evaluate(() => ({
      clabe: document.querySelector('[data-testid="spei-clabe-value"]').textContent.trim(),
      amount: document.querySelector('[data-testid="spei-amount-value"]').textContent.trim(),
      oxxoHidden: document.getElementById('oxxo-instructions').style.display === 'none'
    }));
    console.log('Desktop SPEI Modal Check (Express 648.99):', speiCheck);
    assert.strictEqual(speiCheck.clabe.replace(/\s+/g, '').length, 18);
    assert.strictEqual(speiCheck.amount, 'MX$ 648.99');
    assert.strictEqual(speiCheck.oxxoHidden, true);
    await dPage.screenshot({ path: path.join(ROOT_DIR, 'checkout-spei-desktop.png') });

    // Close modal, switch to OXXO, verify CTA updates & OXXO modal generates 16-digit ref + barcode (MX$ 648.99)
    await dPage.locator('#closeSpeiModalBtn').click();
    await dPage.waitForTimeout(200);
    await dPage.locator('#pay-method-oxxo-card').click();
    await dPage.waitForTimeout(150);

    const oxxoSelectedCheck = await dPage.evaluate(() => ({
      oxxoSelected: document.getElementById('pay-method-oxxo-card').classList.contains('is-selected'),
      speiSelected: document.getElementById('pay-method-spei-card').classList.contains('is-selected'),
      ctaDesktop: document.getElementById('payWithSpeiDesktop').textContent.trim(),
      ctaMobile: document.getElementById('payWithSpeiMobile').textContent.trim()
    }));
    console.log('Desktop OXXO Selected Check:', oxxoSelectedCheck);
    assert.strictEqual(oxxoSelectedCheck.oxxoSelected, true);
    assert.strictEqual(oxxoSelectedCheck.speiSelected, false);
    assert.strictEqual(oxxoSelectedCheck.ctaDesktop, 'Pagar en OXXO');

    await dPage.locator('#payWithSpeiDesktop').click();
    await dPage.waitForSelector('#spei-modal-backdrop.is-open');
    await dPage.waitForSelector('#oxxo-instructions', { state: 'visible', timeout: 25000 });
    // Wait for barcode image to finish loading (or fallback SVG)
    await dPage.waitForFunction(() => {
      const img = document.getElementById('oxxo-barcode-img');
      const fb = document.getElementById('oxxo-barcode-fallback');
      return (img && img.style.display !== 'none' && img.complete && img.naturalWidth > 0) ||
             (fb && fb.style.display !== 'none' && fb.querySelector('svg'));
    }, { timeout: 15000 });
    await dPage.waitForTimeout(250);

    const oxxoDesktopModalCheck = await dPage.evaluate(() => {
      const img = document.getElementById('oxxo-barcode-img');
      return {
        modalTitle: document.getElementById('spei-modal-title').textContent.trim(),
        oxxoRef: document.querySelector('[data-testid="oxxo-reference-value"]').textContent.trim(),
        amount: document.querySelector('[data-testid="oxxo-amount-value"]').textContent.trim(),
        barcodeImgLoaded: img && img.complete && img.naturalWidth > 0,
        barcodeSrc: img ? img.src : '',
        speiHidden: document.getElementById('spei-instructions').style.display === 'none'
      };
    });
    console.log('Desktop OXXO Modal Check (Express 648.99):', oxxoDesktopModalCheck);
    assert.strictEqual(oxxoDesktopModalCheck.oxxoRef.replace(/\s+/g, '').length, 16);
    assert.strictEqual(oxxoDesktopModalCheck.amount, 'MX$ 648.99');
    assert.strictEqual(oxxoDesktopModalCheck.speiHidden, true);
    await dPage.screenshot({ path: path.join(ROOT_DIR, 'checkout-oxxo-desktop.png') });
    await dCtx.close();

    // 2. Mobile Viewport Check (390x844) — Standard Gratis MX$ 599.00 (QHIEQGjr): OXXO + fresh code re-click
    const mCtx = await browser.newContext({
      ...devices['Pixel 7'],
      viewport: { width: 390, height: 844 },
      deviceScaleFactor: 2
    });
    const mPage = await mCtx.newPage();
    await mPage.goto(`${baseUrl}/product.html`, { waitUntil: 'networkidle' });
    await mPage.locator('.sodimac-mobile-viewport .fa--add-to-cart__mobile button').click();
    await mPage.waitForTimeout(200);
    await mPage.locator('[data-testid="cart-sidebar-primary-action"]').click();
    await mPage.waitForURL('**/checkout.html', { timeout: 10000 });
    await mPage.fill('#email', 'maria.lopez@correo.mx');
    await mPage.locator('#continueButton').click();
    await mPage.waitForSelector('#stage-delivery.is-active');

    // Keep Envío Estándar Gratis (MX$ 599.00 -> QHIEQGjr)
    await mPage.fill('#addr-name', 'María López');
    await mPage.fill('#addr-cp', '62000');
    await mPage.waitForSelector('#addr-colonia-select', { state: 'visible', timeout: 5000 });
    await mPage.fill('#addr-street', 'Av. Morelos Sur');
    await mPage.fill('#addr-ext', '420');
    await mPage.waitForTimeout(150);

    await mPage.locator('#goToPayMobile').click();
    await mPage.waitForSelector('#stage-payment.is-active');
    await mPage.waitForTimeout(200);
    await mPage.locator('#pay-method-oxxo-card').click();
    await mPage.waitForTimeout(150);
    await mPage.screenshot({ path: path.join(ROOT_DIR, 'checkout-stage3-mobile.png') });

    await mPage.locator('#payWithSpeiMobile').click();
    await mPage.waitForSelector('#spei-modal-backdrop.is-open');
    await mPage.waitForSelector('#oxxo-instructions', { state: 'visible', timeout: 25000 });
    await mPage.waitForFunction(() => {
      const img = document.getElementById('oxxo-barcode-img');
      const fb = document.getElementById('oxxo-barcode-fallback');
      return (img && img.style.display !== 'none' && img.complete && img.naturalWidth > 0) ||
             (fb && fb.style.display !== 'none' && fb.querySelector('svg'));
    }, { timeout: 15000 });
    await mPage.waitForTimeout(250);

    const oxxoMobileCheck1 = await mPage.evaluate(() => ({
      oxxoRef: document.querySelector('[data-testid="oxxo-reference-value"]').textContent.trim(),
      amount: document.querySelector('[data-testid="oxxo-amount-value"]').textContent.trim(),
      noHorizontalOverflow: document.documentElement.scrollWidth <= window.innerWidth
    }));
    console.log('Mobile OXXO Modal Check #1 (Standard 599.00):', oxxoMobileCheck1);
    assert.strictEqual(oxxoMobileCheck1.oxxoRef.replace(/\s+/g, '').length, 16);
    assert.strictEqual(oxxoMobileCheck1.amount, 'MX$ 599.00');
    assert.strictEqual(oxxoMobileCheck1.noHorizontalOverflow, true);
    await mPage.screenshot({ path: path.join(ROOT_DIR, 'checkout-oxxo-mobile.png') });

    // Close and click again to verify a brand-new OXXO voucher is generated every time
    await mPage.locator('#closeSpeiModalBtn').click();
    await mPage.waitForTimeout(200);
    await mPage.locator('#payWithSpeiMobile').click();
    await mPage.waitForSelector('#oxxo-instructions', { state: 'visible', timeout: 25000 });
    const oxxoMobileCheck2 = await mPage.evaluate(() => ({
      oxxoRef: document.querySelector('[data-testid="oxxo-reference-value"]').textContent.trim()
    }));
    console.log('Mobile OXXO Fresh Code Check #2:', oxxoMobileCheck2);
    assert.notStrictEqual(oxxoMobileCheck2.oxxoRef, oxxoMobileCheck1.oxxoRef, 'Second click must generate a fresh OXXO reference');

    await mCtx.close();
    console.log('ALL SPEI + OXXO E2E CHECKS PASSED!');
  } finally {
    await browser.close();
    server.close();
  }
})();
