// Cybermac México — Meta Pixel Event Helpers (Browser + CAPI Deduplication)
(function () {
  'use strict';

  const PIXEL_ID = '1648273092808661';

  function getCookie(name) {
    try {
      const m = document.cookie.match(new RegExp('(?:^|; )' + name + '=([^;]*)'));
      return m ? decodeURIComponent(m[1]) : '';
    } catch (e) {
      return '';
    }
  }

  function getTrackingParams() {
    let fbp = getCookie('_fbp');
    let fbc = getCookie('_fbc');
    try {
      const params = new URLSearchParams(window.location.search || '');
      const fbclid = params.get('fbclid');
      if (fbclid && !fbc) {
        fbc = 'fb.1.' + Date.now() + '.' + fbclid;
        window.sessionStorage.setItem('cybermac_fbc', fbc);
      } else if (!fbc) {
        fbc = window.sessionStorage.getItem('cybermac_fbc') || '';
      }
    } catch (e) {}
    return { fbp: fbp || '', fbc: fbc || '' };
  }

  function track(eventName, params, eventId) {
    if (typeof window.fbq !== 'function') return;
    try {
      if (eventId) {
        window.fbq('track', eventName, params || {}, { eventID: String(eventId) });
      } else {
        window.fbq('track', eventName, params || {});
      }
    } catch (e) {}
  }

  window.CYBERMAC_META = {
    PIXEL_ID: PIXEL_ID,
    getTrackingParams: getTrackingParams,
    trackViewContent: function (opts) {
      const o = opts || {};
      track('ViewContent', {
        content_ids: [String(o.id || '1428654')],
        content_name: o.name || 'Set Taladro Percutor 20V 66Nm Brushless — 166 Piezas con Maletín',
        content_type: 'product',
        value: Number(o.value) || 599.00,
        currency: 'MXN'
      });
    },
    trackAddToCart: function (opts) {
      const o = opts || {};
      track('AddToCart', {
        content_ids: [String(o.id || '1428654')],
        content_name: o.name || 'Set Taladro Percutor 20V 66Nm Brushless — 166 Piezas con Maletín',
        content_type: 'product',
        value: Number(o.value) || 599.00,
        currency: 'MXN',
        num_items: Number(o.qty) || 1
      });
    },
    trackInitiateCheckout: function (opts) {
      const o = opts || {};
      track('InitiateCheckout', {
        content_ids: [String(o.id || '1428654')],
        content_type: 'product',
        value: Number(o.value) || 599.00,
        currency: 'MXN',
        num_items: Number(o.numItems) || 1
      });
    },
    trackPurchase: function (opts) {
      const o = opts || {};
      track('Purchase', {
        content_ids: [String(o.id || '1428654')],
        content_type: 'product',
        value: Number(o.value) || 599.00,
        currency: 'MXN',
        num_items: Number(o.numItems) || 1
      }, o.eventId);
    }
  };
})();
