const {
  XPAG_PAY_LINK_STANDARD,
  XPAG_PAY_LINK_EXPRESS,
  checkXpagPayLinkStatus,
  sendJson
} = require('../_lib/xpag');

module.exports = async function handler(req, res) {
  if (req.method !== 'GET') {
    return sendJson(res, 405, { ok: false, error: 'Method not allowed', error_code: 'method_not_allowed' });
  }

  const reqUrl = new URL(req.url, 'http://localhost');
  const ref = (reqUrl.searchParams.get('ref') || reqUrl.searchParams.get('request_number') || '').trim();
  const rawLink = (reqUrl.searchParams.get('link') || '').trim();

  if (!ref) {
    return sendJson(res, 400, { ok: false, error: 'Falta referencia de pago.', error_code: 'missing_reference' });
  }

  const allowedLinks = [XPAG_PAY_LINK_STANDARD, XPAG_PAY_LINK_EXPRESS];
  const linkCode = allowedLinks.includes(rawLink) ? rawLink : XPAG_PAY_LINK_STANDARD;

  const result = await checkXpagPayLinkStatus(linkCode, ref);
  if (!result.ok) {
    return sendJson(res, result.statusCode || 502, {
      ok: false,
      error: result.error,
      error_code: 'status_check_failed'
    });
  }

  return sendJson(res, 200, {
    ok: true,
    paid: result.paid,
    status: result.status,
    redirect: result.redirect,
    ref,
    linkCode
  });
};
