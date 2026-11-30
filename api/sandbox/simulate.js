const { XPAG_ENV, xpagRequest, readJsonBody, sendJson } = require('../_lib/xpag');

module.exports = async function handler(req, res) {
  if (req.method !== 'POST') {
    return sendJson(res, 405, { ok: false, error: 'Method not allowed' });
  }

  if (XPAG_ENV !== 'sandbox') {
    return sendJson(res, 403, { ok: false, error: 'Simulación disponible solo en modo sandbox.' });
  }

  let body;
  try {
    body = await readJsonBody(req);
  } catch (e) {
    return sendJson(res, 400, { ok: false, error: 'JSON inválido.' });
  }

  const transactionId = String(body.transaction_id || '').trim();
  const outcome = ['paid', 'failed', 'expired'].includes(body.outcome) ? body.outcome : 'paid';

  if (!transactionId) {
    return sendJson(res, 400, { ok: false, error: 'Falta transaction_id.' });
  }

  const { status, data } = await xpagRequest('POST', '/sandbox/simulate', {
    transaction_id: transactionId,
    outcome
  });

  return sendJson(res, status, data || { ok: false, error: 'Error simulando pago.' });
};
