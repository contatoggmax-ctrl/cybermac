const crypto = require('crypto');

const META_PIXEL_ID = (process.env.META_PIXEL_ID || '1648273092808661').trim();
const META_CAPI_TOKEN = (process.env.META_CAPI_TOKEN || '').trim();
const META_API_VERSION = (process.env.META_API_VERSION || 'v21.0').trim();

function sha256Normalized(value) {
  const clean = String(value || '').trim().toLowerCase();
  if (!clean) return undefined;
  return crypto.createHash('sha256').update(clean).digest('hex');
}

function normalizeMxPhone(phone) {
  const digits = String(phone || '').replace(/\D/g, '');
  if (!digits) return undefined;
  if (digits.length === 10) return '52' + digits;
  return digits;
}

async function sendMetaPurchaseEvent({
  eventId,
  email,
  phone,
  fullName,
  value,
  currency = 'MXN',
  fbp,
  fbc,
  clientIp,
  userAgent,
  eventSourceUrl
}) {
  if (!META_PIXEL_ID || !META_CAPI_TOKEN) {
    return { ok: false, skipped: true, reason: 'missing_meta_capi_token' };
  }

  const nameParts = String(fullName || '').trim().split(/\s+/).filter(Boolean);
  const firstName = nameParts[0] || '';
  const lastName = nameParts.length > 1 ? nameParts.slice(1).join(' ') : '';

  const userData = {};
  const emHash = sha256Normalized(email);
  const phHash = sha256Normalized(normalizeMxPhone(phone));
  const fnHash = sha256Normalized(firstName);
  const lnHash = sha256Normalized(lastName);
  const countryHash = sha256Normalized('mx');

  if (emHash) userData.em = [emHash];
  if (phHash) userData.ph = [phHash];
  if (fnHash) userData.fn = [fnHash];
  if (lnHash) userData.ln = [lnHash];
  if (countryHash) userData.country = [countryHash];
  if (fbp) userData.fbp = String(fbp).trim();
  if (fbc) userData.fbc = String(fbc).trim();
  if (clientIp) userData.client_ip_address = String(clientIp).trim();
  if (userAgent) userData.client_user_agent = String(userAgent).trim();

  const payload = {
    data: [
      {
        event_name: 'Purchase',
        event_time: Math.floor(Date.now() / 1000),
        event_id: String(eventId || `spei_${Date.now()}`),
        action_source: 'website',
        event_source_url: eventSourceUrl || 'https://cybermac.vercel.app/checkout.html',
        user_data: userData,
        custom_data: {
          currency: String(currency || 'MXN').toUpperCase(),
          value: Number(value) || 599.00,
          content_ids: ['1428654'],
          content_type: 'product',
          num_items: 1
        }
      }
    ]
  };

  if (process.env.META_TEST_EVENT_CODE) {
    payload.test_event_code = process.env.META_TEST_EVENT_CODE.trim();
  }

  const url = `https://graph.facebook.com/${META_API_VERSION}/${encodeURIComponent(META_PIXEL_ID)}/events?access_token=${encodeURIComponent(META_CAPI_TOKEN)}`;

  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    const data = await res.json().catch(() => ({}));
    return { ok: res.ok, status: res.status, data };
  } catch (err) {
    return { ok: false, error: err.message };
  }
}

module.exports = {
  META_PIXEL_ID,
  sendMetaPurchaseEvent
};
