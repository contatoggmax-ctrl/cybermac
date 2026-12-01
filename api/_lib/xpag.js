const crypto = require('crypto');

const XPAG_BASE_URL = (process.env.XPAG_BASE_URL || 'https://api.xpag.global').replace(/\/+$/, '');
const XPAG_PAY_ORIGIN = (process.env.XPAG_PAY_ORIGIN || 'https://xpag.global').replace(/\/+$/, '');
const XPAG_PAY_LINK_STANDARD = (process.env.XPAG_PAY_LINK_STANDARD || 'QHIEQGjr').trim();
const XPAG_PAY_LINK_EXPRESS = (process.env.XPAG_PAY_LINK_EXPRESS || 'qbgPlK2l').trim();

const XPAG_ENV = (process.env.XPAG_ENV || 'production').toLowerCase();
const XPAG_CLIENT_ID = process.env.XPAG_CLIENT_ID || '';
const XPAG_CLIENT_SECRET = process.env.XPAG_CLIENT_SECRET || '';
const XPAG_WEBHOOK_SECRET = process.env.XPAG_WEBHOOK_SECRET || '';
const XPAG_AUTO_CONVERT_TO = (process.env.XPAG_AUTO_CONVERT_TO || 'BRL').trim().toUpperCase();

const orderTrackingMap = new Map();

function saveOrderTrackingContext(reference, ctx) {
  if (!reference) return;
  if (orderTrackingMap.size >= 500) {
    const firstKey = orderTrackingMap.keys().next().value;
    orderTrackingMap.delete(firstKey);
  }
  orderTrackingMap.set(String(reference), Object.assign({ savedAt: Date.now() }, ctx || {}));
}

function getOrderTrackingContext(reference) {
  return reference ? (orderTrackingMap.get(String(reference)) || null) : null;
}

function getPayLinkCode(shippingMethod) {
  return shippingMethod === 'express' ? XPAG_PAY_LINK_EXPRESS : XPAG_PAY_LINK_STANDARD;
}

async function chargeXpagPayLink(linkCode, { email, name, phone, method = 'spei', fbp = '', fbc = '' }) {
  const payMethod = String(method || 'spei').toLowerCase() === 'oxxo' ? 'oxxo' : 'spei';
  const referer = `${XPAG_PAY_ORIGIN}/pay/${linkCode}`;

  // 1. Obtain Sanctum CSRF cookie & session cookie from api.xpag.global
  const csrfRes = await fetch(`${XPAG_BASE_URL}/sanctum/csrf-cookie`, {
    method: 'GET',
    headers: {
      'Accept': 'application/json',
      'Origin': XPAG_PAY_ORIGIN,
      'Referer': referer,
      'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'
    }
  });

  const setCookies = typeof csrfRes.headers.getSetCookie === 'function'
    ? csrfRes.headers.getSetCookie()
    : (csrfRes.headers.get('set-cookie') ? [csrfRes.headers.get('set-cookie')] : []);

  const cookieHeader = setCookies
    .map(c => String(c).split(';')[0].trim())
    .filter(Boolean)
    .join('; ');

  const xsrfMatch = cookieHeader.match(/XSRF-TOKEN=([^;]+)/);
  const xsrfToken = xsrfMatch ? decodeURIComponent(xsrfMatch[1]) : '';

  const chargePayload = {
    method: payMethod,
    bumps: [],
    name: String(name || '').trim(),
    email: String(email || '').trim(),
    phone: String(phone || '').trim(),
    document: '',
    coupon: ''
  };
  if (fbp) chargePayload.fbp = String(fbp).trim();
  if (fbc) chargePayload.fbc = String(fbc).trim();

  // 2. Call /api/v1/pay/{code}/charge with SPEI or OXXO + real customer email/name/phone
  const chargeRes = await fetch(`${XPAG_BASE_URL}/api/v1/pay/${encodeURIComponent(linkCode)}/charge`, {
    method: 'POST',
    headers: {
      'Accept': 'application/json',
      'Content-Type': 'application/json',
      'Origin': XPAG_PAY_ORIGIN,
      'Referer': referer,
      'Cookie': cookieHeader,
      'X-XSRF-TOKEN': xsrfToken,
      'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'
    },
    body: JSON.stringify(chargePayload)
  });

  const rawText = await chargeRes.text();
  let json;
  try {
    json = JSON.parse(rawText);
  } catch (e) {
    json = { message: rawText || `HTTP ${chargeRes.status}` };
  }

  const d = json && json.data;
  const hasValidInstruction = payMethod === 'oxxo'
    ? Boolean(d && (d.voucher_reference || d.code || (d.instruction && d.instruction.reference)))
    : Boolean(d && (d.clabe || d.code));

  if (!chargeRes.ok || !hasValidInstruction) {
    const defaultErr = payMethod === 'oxxo'
      ? 'No pudimos generar la ficha de pago OXXO desde XPag.'
      : 'No pudimos generar la CLABE SPEI desde XPag.';
    return {
      ok: false,
      status: chargeRes.status || 422,
      error: (json && (json.message || json.error)) || defaultErr,
      error_code: (json && json.error_code) || 'paylink_charge_failed'
    };
  }

  return {
    ok: true,
    status: 200,
    linkCode,
    paymentMethod: payMethod,
    data: d
  };
}

async function checkXpagPayLinkStatus(linkCode, ref) {
  const url = `${XPAG_BASE_URL}/api/v1/pay/${encodeURIComponent(linkCode)}/status?ref=${encodeURIComponent(ref)}`;
  const res = await fetch(url, {
    method: 'GET',
    headers: {
      'Accept': 'application/json',
      'Origin': XPAG_PAY_ORIGIN,
      'Referer': `${XPAG_PAY_ORIGIN}/pay/${linkCode}`
    }
  });

  const rawText = await res.text();
  let json;
  try {
    json = JSON.parse(rawText);
  } catch (e) {
    json = {};
  }

  if (!res.ok) {
    return {
      ok: false,
      statusCode: res.status,
      error: json.message || 'No se pudo verificar el estado del pago.'
    };
  }

  const isPaid = Boolean(json && json.paid === true);
  return {
    ok: true,
    paid: isPaid,
    status: isPaid ? 'confirmed' : 'pending',
    redirect: (json && json.redirect) || ''
  };
}

async function xpagRequest(method, path, payload = null, attempt = 0) {
  if (!XPAG_CLIENT_ID || !XPAG_CLIENT_SECRET) {
    return {
      status: 500,
      data: { ok: false, error: 'Credenciales de XPag no configuradas.', error_code: 'missing_credentials' }
    };
  }
  const url = `${XPAG_BASE_URL}${path.startsWith('/') ? path : '/' + path}`;
  const options = {
    method,
    headers: {
      'Accept': 'application/json',
      'X-Client-Id': XPAG_CLIENT_ID,
      'X-Client-Secret': XPAG_CLIENT_SECRET
    }
  };
  if (payload !== null && method !== 'GET' && method !== 'HEAD') {
    options.headers['Content-Type'] = 'application/json';
    options.body = JSON.stringify(payload);
  }
  const res = await fetch(url, options);
  const text = await res.text();
  let data;
  try { data = JSON.parse(text); } catch (e) { data = { ok: false, error: text }; }
  if ((res.status === 503 || (data && (data.error_code === 'provider_unavailable' || data.error_code === 'rate_limited'))) && attempt < 2) {
    await new Promise(r => setTimeout(r, 600 * (attempt + 1)));
    return xpagRequest(method, path, payload, attempt + 1);
  }
  return { status: res.status, data };
}

function verifyWebhookSignature(rawBodyBuffer, signatureHeader, secret = (XPAG_WEBHOOK_SECRET || XPAG_CLIENT_SECRET)) {
  if (!secret || !signatureHeader || !rawBodyBuffer) return false;
  const expected = crypto.createHmac('sha256', secret).update(rawBodyBuffer).digest('hex');
  const a = Buffer.from(expected, 'utf8');
  const b = Buffer.from(String(signatureHeader).trim().toLowerCase(), 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

function readRawBody(req) {
  if (Buffer.isBuffer(req.rawBody)) return Promise.resolve(req.rawBody);
  if (Buffer.isBuffer(req.body)) return Promise.resolve(req.body);
  if (typeof req.body === 'string') return Promise.resolve(Buffer.from(req.body, 'utf8'));
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on('data', chunk => chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)));
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

async function readJsonBody(req) {
  if (req.body && typeof req.body === 'object' && !Buffer.isBuffer(req.body)) {
    return req.body;
  }
  const raw = await readRawBody(req);
  if (!raw || raw.length === 0) return {};
  return JSON.parse(raw.toString('utf8'));
}

function sendJson(res, statusCode, payload) {
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(payload));
}

module.exports = {
  XPAG_BASE_URL,
  XPAG_PAY_ORIGIN,
  XPAG_PAY_LINK_STANDARD,
  XPAG_PAY_LINK_EXPRESS,
  XPAG_ENV,
  XPAG_CLIENT_ID,
  XPAG_CLIENT_SECRET,
  XPAG_WEBHOOK_SECRET,
  XPAG_AUTO_CONVERT_TO,
  saveOrderTrackingContext,
  getOrderTrackingContext,
  getPayLinkCode,
  chargeXpagPayLink,
  checkXpagPayLinkStatus,
  xpagRequest,
  verifyWebhookSignature,
  readRawBody,
  readJsonBody,
  sendJson
};
