const {
  XPAG_AUTO_CONVERT_TO,
  XPAG_WEBHOOK_SECRET,
  XPAG_CLIENT_SECRET,
  verifyWebhookSignature,
  getOrderTrackingContext,
  xpagRequest,
  readRawBody,
  sendJson
} = require('../_lib/xpag');
const { sendMetaPurchaseEvent } = require('../_lib/meta-capi');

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

  let event;
  try {
    event = JSON.parse(rawBody.toString('utf8'));
  } catch (e) {
    return sendJson(res, 400, { ok: false, error: 'Invalid JSON' });
  }

  const signature = req.headers['x-webhook-signature'];
  const secret = XPAG_WEBHOOK_SECRET || XPAG_CLIENT_SECRET;
  const sigOk =
    verifyWebhookSignature(rawBody, signature, secret) ||
    verifyWebhookSignature(Buffer.from(JSON.stringify(event), 'utf8'), signature, secret);

  if (!sigOk) {
    return sendJson(res, 401, { ok: false, error: 'Invalid signature' });
  }

  const isLinkPaid = Boolean(
    event &&
    event.event === 'checkout.paid' &&
    event.order &&
    String(event.order.status || '').toLowerCase() === 'paid'
  );
  const isCashinConfirmed = Boolean(
    event &&
    event.type === 'cashin' &&
    event.status === 'confirmed'
  );

  let metaCapiResult = null;
  let conversionResult = null;

  if (isLinkPaid) {
    const order = event.order || {};
    const buyer = event.buyer || {};
    const webhookTracking = event.tracking || {};
    const storedCtx = getOrderTrackingContext(order.reference) || {};

    metaCapiResult = await sendMetaPurchaseEvent({
      eventId: order.reference || String(order.id || Date.now()),
      email: buyer.email || storedCtx.email || '',
      phone: buyer.phone || storedCtx.phone || '',
      fullName: buyer.name || storedCtx.fullName || '',
      value: Number(order.amount) || 599.00,
      currency: order.currency || 'MXN',
      fbp: webhookTracking.fbp || storedCtx.fbp || '',
      fbc: webhookTracking.fbc || storedCtx.fbc || '',
      clientIp: storedCtx.clientIp || '',
      userAgent: storedCtx.userAgent || '',
      eventSourceUrl: storedCtx.eventSourceUrl || 'https://cybermac.vercel.app/checkout.html'
    });
  } else if (isCashinConfirmed) {
    metaCapiResult = await sendMetaPurchaseEvent({
      eventId: event.external_id || event.transaction_id || event.e2e || String(Date.now()),
      email: event.payer_email || '',
      value: Number(event.amount) || 599.00,
      currency: event.currency || 'MXN'
    });

    if (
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
        conversionResult = { status, ok: Boolean(data && data.ok) || status === 409, data };
      }
    }
  }

  const forwardUrl = (process.env.FORWARD_WEBHOOK_URL || '').trim();
  if (forwardUrl) {
    try {
      await fetch(forwardUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          source: 'cybermac-mx-xpag',
          event,
          meta_capi: metaCapiResult,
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
    event: event.event || event.type || null,
    reference: (event.order && event.order.reference) || event.external_id || null,
    meta_capi: metaCapiResult ? { ok: metaCapiResult.ok, status: metaCapiResult.status } : null
  });
}

handler.config = {
  api: {
    bodyParser: false
  }
};

module.exports = handler;
module.exports.config = handler.config;
