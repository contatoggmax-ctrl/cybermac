// Sodimac México — Checkout 3 Etapas + Payment Links XPag Global (SPEI MXN)
(function () {
  'use strict';

  const CART_KEY = 'sodimac_mx_cart_v1';
  const DRAFT_KEY = 'sodimac_mx_checkout_draft_v1';
  const LINK_BASE_PRICE = 599.00;
  const SHIPPING_RATES = {
    standard: 0.00,
    express: 49.99
  };

  let state = {
    stage: 'email', // empty | email | delivery | payment | confirmed
    email: '',
    address: {
      fullName: '',
      phone: '',
      postalCode: '',
      state: '',
      city: '',
      colonia: '',
      street: '',
      references: ''
    },
    shippingMethod: 'standard',
    cartItems: [],
    speiOrder: null,
    pollTimer: null
  };

  function formatMxn(val) {
    const num = Number(val) || 0;
    const parts = num.toFixed(2).split('.');
    parts[0] = parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    return 'MX$ ' + parts.join('.');
  }

  function formatClabe(clabe) {
    const clean = String(clabe || '').replace(/\s+/g, '');
    return clean.replace(/(.{4})/g, '$1 ').trim();
  }

  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function loadCartItems() {
    try {
      const raw = window.localStorage.getItem(CART_KEY);
      const parsed = raw ? JSON.parse(raw) : [];
      if (Array.isArray(parsed)) {
        return parsed.filter(function (it) { return it.selected !== false && (Number(it.qty) || 0) > 0; });
      }
    } catch (e) {}
    return [];
  }

  function clearPurchasedCart() {
    try {
      const raw = window.localStorage.getItem(CART_KEY);
      const parsed = raw ? JSON.parse(raw) : [];
      if (Array.isArray(parsed)) {
        const remaining = parsed.filter(function (it) { return it.selected === false; });
        window.localStorage.setItem(CART_KEY, JSON.stringify(remaining));
      }
    } catch (e) {}
  }

  function saveDraft() {
    try {
      window.sessionStorage.setItem(DRAFT_KEY, JSON.stringify({
        email: state.email,
        address: state.address,
        shippingMethod: state.shippingMethod
      }));
    } catch (e) {}
  }

  function loadDraft() {
    try {
      const raw = window.sessionStorage.getItem(DRAFT_KEY);
      if (raw) {
        const d = JSON.parse(raw);
        if (d.email) state.email = d.email;
        if (d.address) state.address = Object.assign({}, state.address, d.address);
        if (d.shippingMethod === 'express' || d.shippingMethod === 'standard') {
          state.shippingMethod = d.shippingMethod;
        }
      }
    } catch (e) {}
  }

  function getTotals() {
    const subtotal = LINK_BASE_PRICE;
    const shippingCost = SHIPPING_RATES[state.shippingMethod] || 0;
    const total = Math.round((subtotal + shippingCost) * 100) / 100;
    return { subtotal: subtotal, shippingCost: shippingCost, total: total };
  }

  function renderSummaryLists() {
    const totals = getTotals();
    const itemsHtml = state.cartItems.map(function (it, idx) {
      const itemPrice = idx === 0 ? totals.subtotal : 0;
      return (
        '<div class="summary-item-row">' +
          '<img src="' + escapeHtml(it.image) + '" alt="' + escapeHtml(it.name) + '" class="summary-item-img" />' +
          '<div class="summary-item-info">' +
            '<p class="summary-item-name">' + escapeHtml(it.name) + '</p>' +
            '<span class="summary-item-meta">Cant: ' + it.qty + '</span>' +
          '</div>' +
          '<span class="summary-item-price">' + formatMxn(itemPrice) + '</span>' +
        '</div>'
      );
    }).join('');

    const shippingLabel = totals.shippingCost === 0 ? 'Gratis' : formatMxn(totals.shippingCost);
    const shippingColor = totals.shippingCost === 0 ? '#007F2A' : '#333333';

    ['desktop', 'payment', 'mobile'].forEach(function (prefix) {
      const listEl = document.getElementById(prefix + '-summary-items');
      const subEl = document.getElementById(prefix + '-subtotal');
      const shipEl = document.getElementById(prefix + '-shipping');
      const totEl = document.getElementById(prefix + '-total');

      if (listEl) listEl.innerHTML = itemsHtml;
      if (subEl) subEl.textContent = formatMxn(totals.subtotal);
      if (shipEl) {
        shipEl.textContent = shippingLabel;
        shipEl.style.color = shippingColor;
        shipEl.style.fontWeight = '700';
      }
      if (totEl) totEl.textContent = formatMxn(totals.total);
    });
  }

  function updateTimeline() {
    const s1 = document.getElementById('step-indicator-1');
    const s2 = document.getElementById('step-indicator-2');
    const s3 = document.getElementById('step-indicator-3');

    [s1, s2, s3].forEach(function (el) {
      if (el) el.classList.remove('is-active', 'is-completed');
    });

    if (s1) s1.classList.add('is-completed');

    if (state.stage === 'email' || state.stage === 'delivery') {
      if (s2) s2.classList.add('is-active');
    } else if (state.stage === 'payment') {
      if (s2) s2.classList.add('is-completed');
      if (s3) s3.classList.add('is-active');
    } else if (state.stage === 'confirmed') {
      if (s2) s2.classList.add('is-completed');
      if (s3) s3.classList.add('is-completed');
    }
  }

  function setStage(stageName) {
    state.stage = stageName;
    document.querySelectorAll('.checkout-stage').forEach(function (sec) {
      sec.classList.remove('is-active');
    });
    const target = document.getElementById('stage-' + stageName);
    if (target) target.classList.add('is-active');

    const mobBar = document.getElementById('mobile-summary-bar');
    const goToPayMob = document.getElementById('goToPayMobile');
    const paySpeiMob = document.getElementById('payWithSpeiMobile');
    if (mobBar) {
      mobBar.style.display = (stageName === 'delivery' || stageName === 'payment') ? '' : 'none';
    }
    if (goToPayMob) goToPayMob.style.display = stageName === 'delivery' ? 'inline-flex' : 'none';
    if (paySpeiMob) paySpeiMob.style.display = stageName === 'payment' ? 'inline-flex' : 'none';

    if (stageName === 'payment') {
      document.getElementById('review-address-line').textContent = formatFullAddress(state.address);
      document.getElementById('review-shipping-line').textContent =
        state.shippingMethod === 'express' ? 'Envío Express (MX$ 49.99)' : 'Envío Estándar (Gratis)';
    }

    updateTimeline();
    renderSummaryLists();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function isValidEmail(val) {
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(val || '').trim());
  }

  function readAddressFromInputs() {
    state.address = {
      fullName: (document.getElementById('addr-name')?.value || '').trim(),
      phone: (document.getElementById('addr-phone')?.value || '').replace(/\D/g, ''),
      postalCode: (document.getElementById('addr-cp')?.value || '').replace(/\D/g, ''),
      state: (document.getElementById('addr-state')?.value || '').trim(),
      city: (document.getElementById('addr-city')?.value || '').trim(),
      colonia: (document.getElementById('addr-colonia')?.value || '').trim(),
      street: (document.getElementById('addr-street')?.value || '').trim(),
      references: (document.getElementById('addr-ref')?.value || '').trim()
    };
  }

  function populateAddressInputs() {
    if (document.getElementById('addr-name')) document.getElementById('addr-name').value = state.address.fullName || '';
    if (document.getElementById('addr-phone')) document.getElementById('addr-phone').value = state.address.phone || '';
    if (document.getElementById('addr-cp')) document.getElementById('addr-cp').value = state.address.postalCode || '';
    if (document.getElementById('addr-state')) document.getElementById('addr-state').value = state.address.state || '';
    if (document.getElementById('addr-city')) document.getElementById('addr-city').value = state.address.city || '';
    if (document.getElementById('addr-colonia')) document.getElementById('addr-colonia').value = state.address.colonia || '';
    if (document.getElementById('addr-street')) document.getElementById('addr-street').value = state.address.street || '';
    if (document.getElementById('addr-ref')) document.getElementById('addr-ref').value = state.address.references || '';
  }

  function validateAddress() {
    readAddressFromInputs();
    const a = state.address;
    const phoneValid = a.phone.length === 0 || a.phone.length === 10;
    const ok = (
      a.fullName.length >= 2 &&
      phoneValid &&
      a.postalCode.length === 5 &&
      a.state.length > 0 &&
      a.city.length >= 2 &&
      a.colonia.length >= 2 &&
      a.street.length >= 4
    );
    const errEl = document.getElementById('address-form-error');
    if (errEl) {
      if (!ok) {
        if (!phoneValid) {
          errEl.textContent = 'El teléfono debe tener 10 dígitos si decides proporcionarlo.';
        } else {
          errEl.textContent = 'Por favor completa todos los campos obligatorios con datos válidos (CP de 5 dígitos).';
        }
        errEl.style.display = 'block';
      } else {
        errEl.style.display = 'none';
      }
    }
    return ok;
  }

  function formatFullAddress(a) {
    return a.street + ', Col. ' + a.colonia + ', CP ' + a.postalCode + ', ' + a.city + ', ' + a.state;
  }

  function bindCopyButton(btnId, getTextFn, defaultLabel) {
    const btn = document.getElementById(btnId);
    if (!btn) return;
    btn.addEventListener('click', function () {
      const txt = getTextFn();
      if (!txt) return;
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(txt).catch(function () {});
      } else {
        const ta = document.createElement('textarea');
        ta.value = txt;
        document.body.appendChild(ta);
        ta.select();
        try { document.execCommand('copy'); } catch (e) {}
        ta.remove();
      }
      btn.classList.add('is-copied');
      btn.textContent = '¡Copiado!';
      setTimeout(function () {
        btn.classList.remove('is-copied');
        btn.textContent = defaultLabel;
      }, 2200);
    });
  }

  function openSpeiModal() {
    const backdrop = document.getElementById('spei-modal-backdrop');
    if (backdrop) {
      backdrop.classList.add('is-open');
      document.body.style.overflow = 'hidden';
    }
  }

  function closeSpeiModal() {
    const backdrop = document.getElementById('spei-modal-backdrop');
    if (backdrop) {
      backdrop.classList.remove('is-open');
      document.body.style.overflow = '';
    }
    if (state.pollTimer) {
      clearInterval(state.pollTimer);
      state.pollTimer = null;
    }
  }

  function showConfirmedScreen(statusData) {
    closeSpeiModal();

    const order = state.speiOrder || {};
    document.getElementById('conf-order-id').textContent = order.reference || order.external_id || 'SPEI-MX';
    document.getElementById('conf-e2e').textContent = (statusData && statusData.ref) || order.reference || '---';
    document.getElementById('conf-email').textContent = state.email;
    document.getElementById('conf-address').textContent = formatFullAddress(state.address);
    document.getElementById('conf-shipping').textContent =
      state.shippingMethod === 'express' ? 'Envío Express (24 a 48 h) — MX$ 49.99' : 'Envío Estándar (3 a 5 días) — Gratis';
    document.getElementById('conf-total').textContent = formatMxn(order.amount || getTotals().total);

    clearPurchasedCart();
    if (window.CYBERMAC_META && window.CYBERMAC_META.trackPurchase) {
      const totalItems = state.cartItems.reduce(function (acc, it) { return acc + (Number(it.qty) || 1); }, 0) || 1;
      window.CYBERMAC_META.trackPurchase({
        eventId: order.reference || order.external_id || ('spei_' + Date.now()),
        value: Number(order.amount || getTotals().total),
        id: '1428654',
        numItems: totalItems
      });
    }
    setStage('confirmed');
  }

  async function pollSpeiStatus() {
    if (!state.speiOrder || !state.speiOrder.reference) return;
    try {
      const url = '/api/checkout/status?link=' +
        encodeURIComponent(state.speiOrder.linkCode || '') +
        '&ref=' + encodeURIComponent(state.speiOrder.reference);
      const res = await fetch(url);
      const data = await res.json();
      if (data && data.ok && (data.paid === true || data.status === 'confirmed')) {
        showConfirmedScreen(data);
      }
    } catch (e) {}
  }

  async function createSpeiChargeInModal() {
    openSpeiModal();

    const loadingEl = document.getElementById('spei-loading');
    const errorEl = document.getElementById('spei-error-box');
    const instEl = document.getElementById('spei-instructions');

    loadingEl.style.display = 'block';
    errorEl.style.display = 'none';
    instEl.style.display = 'none';

    if (state.pollTimer) { clearInterval(state.pollTimer); state.pollTimer = null; }

    try {
      const tracking = (window.CYBERMAC_META && window.CYBERMAC_META.getTrackingParams)
        ? window.CYBERMAC_META.getTrackingParams()
        : { fbp: '', fbc: '' };
      tracking.eventSourceUrl = window.location.href;

      const res = await fetch('/api/checkout/create-spei', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: state.email,
          address: state.address,
          shippingMethod: state.shippingMethod,
          items: state.cartItems.map(function (it) { return { id: it.id, qty: it.qty }; }),
          tracking: tracking
        })
      });
      const data = await res.json();

      if (!res.ok || !data.ok) {
        loadingEl.style.display = 'none';
        errorEl.style.display = 'block';
        document.getElementById('spei-error-msg').textContent =
          (data && data.error) || 'No pudimos generar la transferencia SPEI.';
        return;
      }

      state.speiOrder = data;
      loadingEl.style.display = 'none';
      instEl.style.display = 'block';

      document.getElementById('spei-clabe-display').textContent = formatClabe(data.clabe);
      document.getElementById('spei-amount-display').textContent = formatMxn(data.amount);
      document.getElementById('spei-bank-display').textContent = data.bank_name || 'FINCO PAY';
      document.getElementById('spei-beneficiary-display').textContent = data.beneficiary || 'XPag Global';
      document.getElementById('spei-ref-display').textContent = data.reference || data.external_id;

      state.pollTimer = setInterval(pollSpeiStatus, 4000);
    } catch (err) {
      loadingEl.style.display = 'none';
      errorEl.style.display = 'block';
      document.getElementById('spei-error-msg').textContent =
        'Error de conexión al generar el pago SPEI. Por favor intenta de nuevo.';
    }
  }

  document.addEventListener('DOMContentLoaded', function () {
    state.cartItems = loadCartItems();
    if (state.cartItems.length === 0) {
      setStage('empty');
      return;
    }

    loadDraft();

    if (window.CYBERMAC_META && window.CYBERMAC_META.trackInitiateCheckout) {
      const totals = getTotals();
      const totalItems = state.cartItems.reduce(function (acc, it) { return acc + (Number(it.qty) || 1); }, 0) || 1;
      window.CYBERMAC_META.trackInitiateCheckout({
        id: '1428654',
        value: totals.total,
        numItems: totalItems
      });
    }

    const step1 = document.getElementById('step-indicator-1');
    if (step1) {
      step1.addEventListener('click', function () {
        window.location.href = 'product.html';
      });
    }

    const step2 = document.getElementById('step-indicator-2');
    if (step2) {
      step2.addEventListener('click', function () {
        if (state.stage === 'payment') setStage('delivery');
      });
    }

    const emailInput = document.getElementById('email');
    const continueBtn = document.getElementById('continueButton');
    const emailErr = document.getElementById('email-error');

    if (state.email && emailInput) emailInput.value = state.email;

    function syncEmailBtn() {
      const ok = isValidEmail(emailInput.value);
      continueBtn.disabled = !ok;
      if (emailInput.value.trim().length > 0 && !ok) {
        emailErr.classList.add('is-visible');
        emailInput.classList.add('is-invalid');
      } else {
        emailErr.classList.remove('is-visible');
        emailInput.classList.remove('is-invalid');
      }
    }

    if (emailInput) {
      emailInput.addEventListener('input', syncEmailBtn);
      emailInput.addEventListener('keydown', function (e) {
        if (e.key === 'Enter' && !continueBtn.disabled) {
          e.preventDefault();
          continueBtn.click();
        }
      });
      syncEmailBtn();
    }

    if (continueBtn) {
      continueBtn.addEventListener('click', function () {
        if (!isValidEmail(emailInput.value)) return;
        state.email = emailInput.value.trim();
        saveDraft();
        populateAddressInputs();
        setStage('delivery');
      });
    }

    document.querySelectorAll('.delivery-option-card').forEach(function (card) {
      card.addEventListener('click', function () {
        const method = card.getAttribute('data-shipping');
        state.shippingMethod = method === 'express' ? 'express' : 'standard';
        document.querySelectorAll('.delivery-option-card').forEach(function (c) {
          const isMatch = c.getAttribute('data-shipping') === state.shippingMethod;
          c.classList.toggle('is-selected', isMatch);
          const radio = c.querySelector('input[type="radio"]');
          if (radio) radio.checked = isMatch;
        });
        saveDraft();
        renderSummaryLists();
      });
    });

    const mobToggle = document.getElementById('mobile-summary-toggle');
    const mobDrawer = document.getElementById('mobile-summary-drawer');
    const mobArrow = document.getElementById('mobile-summary-arrow');
    if (mobToggle && mobDrawer) {
      mobToggle.addEventListener('click', function () {
        const open = mobDrawer.classList.toggle('is-open');
        if (mobArrow) mobArrow.textContent = open ? 'Ocultar ▼' : 'Ver detalle ▲';
      });
    }

    // Stage 2 -> Stage 3 (opens Payment Method Selection screen without generating CLABE yet)
    ['goToPayDesktop', 'goToPayMobile'].forEach(function (btnId) {
      const btn = document.getElementById(btnId);
      if (btn) {
        btn.addEventListener('click', function () {
          if (!validateAddress()) {
            document.getElementById('address-form')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
            return;
          }
          saveDraft();
          setStage('payment');
        });
      }
    });

    // Stage 3 -> Click "Pagar con SPEI" opens Modal and generates CLABE
    ['payWithSpeiDesktop', 'payWithSpeiMobile'].forEach(function (btnId) {
      const btn = document.getElementById(btnId);
      if (btn) {
        btn.addEventListener('click', createSpeiChargeInModal);
      }
    });

    document.getElementById('backToDeliveryBtn')?.addEventListener('click', function () {
      closeSpeiModal();
      setStage('delivery');
    });

    document.getElementById('closeSpeiModalBtn')?.addEventListener('click', closeSpeiModal);
    document.getElementById('spei-modal-backdrop')?.addEventListener('click', function (e) {
      if (e.target === this) closeSpeiModal();
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') closeSpeiModal();
    });

    document.getElementById('retrySpeiBtn')?.addEventListener('click', createSpeiChargeInModal);

    bindCopyButton('copy-clabe-btn', function () {
      return state.speiOrder ? String(state.speiOrder.clabe || '').replace(/\s+/g, '') : '';
    }, 'Copiar CLABE');

    bindCopyButton('copy-amount-btn', function () {
      return state.speiOrder ? Number(state.speiOrder.amount).toFixed(2) : '';
    }, 'Copiar monto');

    bindCopyButton('copy-ref-btn', function () {
      return state.speiOrder ? (state.speiOrder.reference || state.speiOrder.external_id) : '';
    }, 'Copiar');

    setStage('email');
  });
})();
