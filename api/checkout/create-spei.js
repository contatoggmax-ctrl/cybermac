const {
  getPayLinkCode,
  chargeXpagPayLink,
  saveOrderTrackingContext,
  readJsonBody,
  sendJson
} = require('../_lib/xpag');

module.exports = async function handler(req, res) {
  if (req.method !== 'POST') {
    return sendJson(res, 405, { ok: false, error: 'Method not allowed', error_code: 'method_not_allowed' });
  }

  let body;
  try {
    body = await readJsonBody(req);
  } catch (e) {
    return sendJson(res, 400, { ok: false, error: 'JSON inválido.', error_code: 'invalid_request' });
  }

  const email = String(body.email || '').trim();
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return sendJson(res, 400, { ok: false, error: 'Correo electrónico inválido.', error_code: 'invalid_email' });
  }

  const address = body.address || {};
  const fullName = String(address.fullName || '').trim();
  const phoneDigits = String(address.phone || '').replace(/\D/g, '');
  const postalCode = String(address.postalCode || '').replace(/\D/g, '');

  if (!fullName || fullName.length < 2) {
    return sendJson(res, 400, { ok: false, error: 'Ingresa tu nombre completo.', error_code: 'invalid_name' });
  }
  if (postalCode.length !== 5) {
    return sendJson(res, 400, { ok: false, error: 'El código postal debe tener 5 dígitos.', error_code: 'invalid_postal_code' });
  }

  const shippingMethod = body.shippingMethod === 'express' ? 'express' : 'standard';
  const paymentMethod = String(body.paymentMethod || 'spei').toLowerCase() === 'oxxo' ? 'oxxo' : 'spei';
  const linkCode = getPayLinkCode(shippingMethod);
  const tracking = body.tracking || {};

  const result = await chargeXpagPayLink(linkCode, {
    email,
    name: fullName,
    phone: phoneDigits,
    method: paymentMethod,
    fbp: tracking.fbp || '',
    fbc: tracking.fbc || ''
  });

  if (!result.ok) {
    return sendJson(res, result.status || 422, {
      ok: false,
      error: result.error,
      error_code: result.error_code
    });
  }

  const d = result.data;
  const amount = Number(d.amount) || (shippingMethod === 'express' ? 648.99 : 599.00);
  const shippingCost = shippingMethod === 'express' ? 49.99 : 0.00;
  const subtotal = Math.round((amount - shippingCost) * 100) / 100;

  const forwardedFor = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
  saveOrderTrackingContext(d.reference, {
    paymentMethod,
    email,
    phone: phoneDigits,
    fullName,
    address: {
      postalCode,
      state: String(address.state || '').trim(),
      city: String(address.city || '').trim(),
      colonia: String(address.colonia || '').trim(),
      street: String(address.street || '').trim(),
      extNumber: String(address.extNumber || '').trim(),
      intNumber: String(address.intNumber || '').trim(),
      references: String(address.references || '').trim()
    },
    fbp: tracking.fbp || '',
    fbc: tracking.fbc || '',
    eventSourceUrl: tracking.eventSourceUrl || '',
    clientIp: forwardedFor || (req.socket && req.socket.remoteAddress) || '',
    userAgent: req.headers['user-agent'] || ''
  });

  const oxxoRef = paymentMethod === 'oxxo'
    ? String(d.voucher_reference || (d.instruction && d.instruction.reference) || d.code || '').trim()
    : '';
  const barcodeUrl = paymentMethod === 'oxxo'
    ? String(d.barcode || (d.instruction && d.instruction.barcode) || '').trim()
    : '';

  return sendJson(res, 200, {
    ok: true,
    sandbox: false,
    paymentMethod,
    linkCode,
    external_id: d.reference,
    reference: d.reference,
    clabe: paymentMethod === 'spei' ? (d.clabe || d.code || '') : '',
    bank_name: d.bank || 'FINCO PAY',
    beneficiary: d.beneficiary || 'XPag Global',
    oxxo_reference: oxxoRef,
    barcode_url: barcodeUrl,
    amount,
    subtotal,
    shippingCost,
    shippingMethod,
    currency: d.currency || 'MXN',
    status: 'pending',
    expiresInSeconds: (Number(d.expire_minutes) || 1440) * 60
  });
};
