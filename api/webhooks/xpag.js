const {
  XPAG_AUTO_CONVERT_TO,
  verifyWebhookSignature,
  xpagRequest,
  readRawBody,
  sendJson
} = require('../_lib/xpag');

async function handler(req, res) {
  if (req.method !== 'POST') {
    return sendJson(res, 405, { ok: false, error: 'Method not allowed' });
  }

  let rawBody;
  try {
    rawBody = await readRawBody(req);
  } catch (e) {
    return sendJson(res, 400, { ok: false, error: 'Invalid body' });
  }

  const signature = req.headers['x-webhook-signature'];
  if (!verifyWebhookSignature(rawBody, signature)) {
    return sendJson(res, 401, { ok: false, error: 'Invalid signature' });
  }

  let event;
  try {
    event = JSON.parse(rawBody.toString('utf8'));
  } catch (e) {
    return sendJson(res, 400, { ok: false, error: 'Invalid JSON' });
  }

  let conversionResult = null;

  // Auto-convert confirmed MXN cash-in net_amount to BRL (or configured target currency)
  if (
    event &&
    event.type === 'cashin' &&
    event.status === 'confirmed' &&
    String(event.currency || '').toUpperCase() === 'MXN' &&
    XPAG_AUTO_CONVERT_TO &&
    XPAG_AUTO_CONVERT_TO !== 'OFF' &&
    XPAG_AUTO_CONVERT_TO !== 'MXN'
  ) {
    const netAmount = Number(event.net_amount != null ? event.net_amount : event.amount);
    if (netAmount > 0) {
      const convExternalId = `CONV-${event.e2e || event.transaction_id || event.external_id || Date.now()}`.slice(0, 64);
      const { status, data } = await xpagRequest('POST', '/conversion', {
        from: 'MXN',
        to: XPAG_AUTO_CONVERT_TO,
        amount: netAmount,
        external_id: convExternalId
      });
      // Treat 409 conversion_in_progress as idempotent success (never re-send)
      conversionResult = { status, ok: Boolean(data && data.ok) || status === 409, data };
    }
  }

  // Optional forwarding to external automation / tracking webhook (e.g. n8n, UTMify, CAPI)
  const forwardUrl = (process.env.FORWARD_WEBHOOK_URL || '').trim();
  if (forwardUrl) {
    try {
      await fetch(forwardUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          source: 'sodimac-mx-xpag',
          event,
          conversion: conversionResult
        })
      });
    } catch (e) {
      console.warn('[Webhook Forward Error]', e.message);
    }
  }

  return sendJson(res, 200, {
    ok: true,
    received: true,
    external_id: event ? event.external_id : null,
    status: event ? event.status : null,
    auto_converted_to: conversionResult ? XPAG_AUTO_CONVERT_TO : null
  });
}

handler.config = {
  api: {
    bodyParser: false
  }
};

module.exports = handler;
module.exports.config = handler.config;
