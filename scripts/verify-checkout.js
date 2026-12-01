const { chromium, devices } = require('playwright');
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
    // 1. Desktop E2E Flow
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

    const sepomexDesktopCheck = await dPage.evaluate(() => ({
      statesCount: document.querySelectorAll('#addr-state option[value]:not([value=""])').length,
      autoState: document.getElementById('addr-state').value,
      autoCity: document.getElementById('addr-city').value,
      autoColonia: document.getElementById('addr-colonia-select').value,
      cpBadge: document.getElementById('cp-status-badge').textContent.trim()
    }));
    console.log('Desktop SEPOMEX & 32 States Check:', sepomexDesktopCheck);

    await dPage.fill('#addr-street', 'Av. Álvaro Obregón');
    await dPage.fill('#addr-ext', '185');
    await dPage.fill('#addr-int', 'Depto 4');
    await dPage.fill('#addr-ref', 'Entre Insurgentes y Tonalá');
    await dPage.waitForTimeout(150);
    await dPage.screenshot({ path: path.join(ROOT_DIR, 'checkout-stage2-desktop.png') });

    // Click Ir a pagar -> Must open Stage 3 Payment Method Selection (modal still closed!)
    await dPage.locator('#goToPayDesktop').click();
    await dPage.waitForSelector('#stage-payment.is-active');
    await dPage.waitForTimeout(250);

    const modalOpenBeforePayClick = await dPage.evaluate(() =>
      document.getElementById('spei-modal-backdrop').classList.contains('is-open')
    );
    console.log('Stage 3 opened without auto-generating CLABE:', { modalOpenBeforePayClick });
    await dPage.screenshot({ path: path.join(ROOT_DIR, 'checkout-stage3-desktop.png') });

    // Now click "Pagar con SPEI" -> Opens modal & generates CLABE from qbgPlK2l (MX$ 648.99)
    await dPage.locator('#payWithSpeiDesktop').click();
    await dPage.waitForSelector('#spei-modal-backdrop.is-open');
    await dPage.waitForSelector('#spei-instructions', { state: 'visible', timeout: 25000 });
    await dPage.waitForTimeout(250);

    const modalCheck = await dPage.evaluate(() => ({
      modalOpen: document.getElementById('spei-modal-backdrop').classList.contains('is-open'),
      hasCountdown: !!document.getElementById('spei-countdown'),
      clabe: document.querySelector('[data-testid="spei-clabe-value"]').textContent.trim(),
      amount: document.querySelector('[data-testid="spei-amount-value"]').textContent.trim(),
      bank: document.getElementById('spei-bank-display').textContent.trim(),
      beneficiary: document.getElementById('spei-beneficiary-display').textContent.trim(),
      ref: document.getElementById('spei-ref-display').textContent.trim()
    }));
    console.log('Desktop Modal SPEI Check:', modalCheck);
    await dPage.screenshot({ path: path.join(ROOT_DIR, 'checkout-spei-desktop.png') });
    await dCtx.close();

    // 2. Mobile Viewport Check (390x844)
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
    await mPage.locator('#ship-opt-express').click();
    await mPage.fill('#addr-name', 'María López');
    await mPage.fill('#addr-cp', '62000');
    await mPage.waitForSelector('#addr-colonia-select', { state: 'visible', timeout: 5000 });
    const sepomexMobileCheck = await mPage.evaluate(() => ({
      autoState: document.getElementById('addr-state').value,
      autoCity: document.getElementById('addr-city').value,
      autoColonia: document.getElementById('addr-colonia-select').value
    }));
    console.log('Mobile SEPOMEX Check (Morelos 62000):', sepomexMobileCheck);
    await mPage.fill('#addr-street', 'Av. Morelos Sur');
    await mPage.fill('#addr-ext', '420');
    await mPage.fill('#addr-int', 'Local B');
    await mPage.fill('#addr-ref', 'Frente al Jardín Borda');
    await mPage.waitForTimeout(150);
    await mPage.screenshot({ path: path.join(ROOT_DIR, 'checkout-stage2-mobile.png') });

    await mPage.locator('#goToPayMobile').click();
    await mPage.waitForSelector('#stage-payment.is-active');
    await mPage.waitForTimeout(250);
    await mPage.screenshot({ path: path.join(ROOT_DIR, 'checkout-stage3-mobile.png') });

    await mPage.locator('#payWithSpeiMobile').click();
    await mPage.waitForSelector('#spei-modal-backdrop.is-open');
    await mPage.waitForSelector('#spei-instructions', { state: 'visible', timeout: 25000 });
    await mPage.waitForTimeout(250);
    await mPage.screenshot({ path: path.join(ROOT_DIR, 'checkout-spei-mobile.png') });
    await mCtx.close();
  } finally {
    await browser.close();
    server.close();
  }
})();
