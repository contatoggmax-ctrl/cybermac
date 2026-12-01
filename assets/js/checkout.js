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

  const sepomexShardCache = {};
  let currentSepomexColonias = [];

  let state = {
    stage: 'email', // empty | email | delivery | payment | confirmed
    email: '',
    address: {
      fullName: '',
      postalCode: '',
      state: '',
      city: '',
      colonia: '',
      street: '',
      extNumber: '',
      intNumber: '',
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
      const recEl = document.getElementById('review-recipient-name');
      if (recEl) {
        const cleanName = normalizeTextCase(state.address.fullName);
        recEl.textContent = cleanName ? ('Enviar a ' + cleanName) : 'Entrega a domicilio';
      }
      document.getElementById('review-address-line').textContent = formatCleanReviewAddress(state.address);
      document.getElementById('review-shipping-line').textContent =
        state.shippingMethod === 'express' ? 'Envío Express · MX$ 49.99' : 'Envío Estándar · Gratis';
    }

    updateTimeline();
    renderSummaryLists();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function isValidEmail(val) {
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(val || '').trim());
  }

  function getSelectedColoniaValue() {
    const sel = document.getElementById('addr-colonia-select');
    const inp = document.getElementById('addr-colonia');
    if (sel && sel.style.display !== 'none' && sel.value && sel.value !== '__other__') {
      return sel.value.trim();
    }
    return (inp?.value || '').trim();
  }

  function showManualColoniaInput(clearVal) {
    const sel = document.getElementById('addr-colonia-select');
    const inp = document.getElementById('addr-colonia');
    const switchBtn = document.getElementById('switch-colonia-select-btn');
    if (sel) sel.style.display = 'none';
    if (inp) {
      inp.style.display = '';
      if (clearVal) inp.value = '';
    }
    if (switchBtn) {
      switchBtn.style.display = currentSepomexColonias.length > 0 ? 'inline-block' : 'none';
    }
  }

  function renderSepomexColonias(colonias, preferredColonia) {
    currentSepomexColonias = Array.isArray(colonias) ? colonias : [];
    const sel = document.getElementById('addr-colonia-select');
    const inp = document.getElementById('addr-colonia');
    const switchBtn = document.getElementById('switch-colonia-select-btn');

    if (!sel || !inp || currentSepomexColonias.length === 0) {
      showManualColoniaInput(false);
      return;
    }

    const pref = String(preferredColonia || '').trim();
    const matchedIdx = pref
      ? currentSepomexColonias.findIndex(function (c) { return c.toLowerCase() === pref.toLowerCase(); })
      : -1;

    // If user already typed a custom colonia not in SEPOMEX list, keep manual input visible
    if (pref && matchedIdx === -1) {
      inp.value = pref;
      showManualColoniaInput(false);
      return;
    }

    sel.innerHTML = currentSepomexColonias.map(function (c) {
      return '<option value="' + escapeHtml(c) + '">' + escapeHtml(c) + '</option>';
    }).join('') + '<option value="__other__">Otra colonia (escribir manualmente)...</option>';

    const chosen = matchedIdx >= 0 ? currentSepomexColonias[matchedIdx] : currentSepomexColonias[0];
    sel.value = chosen;
    inp.value = chosen;
    sel.style.display = '';
    inp.style.display = 'none';
    if (switchBtn) switchBtn.style.display = 'none';
  }

  async function lookupSepomex(cp, preserveCustomColonia) {
    const cleanCp = String(cp || '').replace(/\D/g, '');
    const badge = document.getElementById('cp-status-badge');
    if (cleanCp.length !== 5) {
      currentSepomexColonias = [];
      showManualColoniaInput(false);
      if (badge) {
        badge.textContent = '';
        badge.classList.remove('is-muted');
      }
      return;
    }

    const prefix = cleanCp.slice(0, 2);
    if (badge) {
      badge.textContent = 'Buscando CP...';
      badge.classList.add('is-muted');
    }

    try {
      if (!sepomexShardCache[prefix]) {
        const res = await fetch('assets/data/sepomex/' + prefix + '.json');
        sepomexShardCache[prefix] = res.ok ? await res.json() : {};
      }
      const entry = sepomexShardCache[prefix][cleanCp];
      if (!entry) {
        currentSepomexColonias = [];
        showManualColoniaInput(false);
        if (badge) {
          badge.textContent = 'Ingresa estado y colonia';
          badge.classList.add('is-muted');
        }
        return;
      }

      const stateName = entry[0] || '';
      const municipio = entry[1] || '';
      const colonias = entry[2] || [];

      const stateEl = document.getElementById('addr-state');
      const cityEl = document.getElementById('addr-city');
      if (stateEl && stateName) {
        stateEl.value = stateName;
        stateEl.classList.remove('is-invalid');
        syncStatePickerLabel();
      }
      if (cityEl && municipio) {
        cityEl.value = municipio;
        cityEl.classList.remove('is-invalid');
      }

      const preferred = preserveCustomColonia ? state.address.colonia : '';
      renderSepomexColonias(colonias, preferred);

      if (badge) {
        badge.textContent = colonias.length > 1
          ? ('✓ ' + colonias.length + ' colonias')
          : '✓ Verificado';
        badge.classList.remove('is-muted');
      }

      readAddressFromInputs();
      saveDraft();
    } catch (e) {
      currentSepomexColonias = [];
      showManualColoniaInput(false);
      if (badge) badge.textContent = '';
    }
  }

  function readAddressFromInputs() {
    state.address = {
      fullName: (document.getElementById('addr-name')?.value || '').trim(),
      postalCode: (document.getElementById('addr-cp')?.value || '').replace(/\D/g, ''),
      state: (document.getElementById('addr-state')?.value || '').trim(),
      city: (document.getElementById('addr-city')?.value || '').trim(),
      colonia: getSelectedColoniaValue(),
      street: (document.getElementById('addr-street')?.value || '').trim(),
      extNumber: (document.getElementById('addr-ext')?.value || '').trim(),
      intNumber: (document.getElementById('addr-int')?.value || '').trim(),
      references: (document.getElementById('addr-ref')?.value || '').trim()
    };
  }

  function syncStatePickerLabel() {
    const sel = document.getElementById('addr-state');
    const lbl = document.getElementById('addr-state-trigger-label');
    const trig = document.getElementById('addr-state-trigger');
    if (!sel || !lbl) return;
    const val = (sel.value || '').trim();
    lbl.textContent = val || 'Selecciona un estado';
    lbl.classList.toggle('is-placeholder', !val);
    if (val && trig) trig.classList.remove('is-invalid');
  }

  function populateAddressInputs() {
    if (document.getElementById('addr-name')) document.getElementById('addr-name').value = state.address.fullName || '';
    if (document.getElementById('addr-cp')) document.getElementById('addr-cp').value = state.address.postalCode || '';
    if (document.getElementById('addr-state')) document.getElementById('addr-state').value = state.address.state || '';
    syncStatePickerLabel();
    if (document.getElementById('addr-city')) document.getElementById('addr-city').value = state.address.city || '';
    if (document.getElementById('addr-colonia')) document.getElementById('addr-colonia').value = state.address.colonia || '';
    if (document.getElementById('addr-street')) document.getElementById('addr-street').value = state.address.street || '';
    if (document.getElementById('addr-ext')) document.getElementById('addr-ext').value = state.address.extNumber || '';
    if (document.getElementById('addr-int')) document.getElementById('addr-int').value = state.address.intNumber || '';
    if (document.getElementById('addr-ref')) document.getElementById('addr-ref').value = state.address.references || '';

    if (state.address.postalCode && state.address.postalCode.length === 5) {
      lookupSepomex(state.address.postalCode, true);
    }
  }

  function setFieldInvalid(id, invalid) {
    const el = document.getElementById(id);
    if (el) el.classList.toggle('is-invalid', Boolean(invalid));
  }

  function validateAddress() {
    readAddressFromInputs();
    const a = state.address;
    const checks = {
      name: a.fullName.length >= 2,
      cp: a.postalCode.length === 5,
      state: a.state.length > 0,
      city: a.city.length >= 2,
      colonia: a.colonia.length >= 2,
      street: a.street.length >= 2,
      ext: a.extNumber.length >= 1
    };

    setFieldInvalid('addr-name', !checks.name);
    setFieldInvalid('addr-cp', !checks.cp);
    setFieldInvalid('addr-state', !checks.state);
    setFieldInvalid('addr-state-trigger', !checks.state);
    setFieldInvalid('addr-city', !checks.city);
    setFieldInvalid('addr-colonia', !checks.colonia);
    setFieldInvalid('addr-colonia-select', !checks.colonia);
    setFieldInvalid('addr-street', !checks.street);
    setFieldInvalid('addr-ext', !checks.ext);

    const ok = Object.keys(checks).every(function (k) { return checks[k]; });
    const errEl = document.getElementById('address-form-error');
    if (errEl) {
      if (!ok) {
        if (!checks.cp) {
          errEl.textContent = 'Ingresa un Código Postal válido de 5 dígitos.';
        } else {
          errEl.textContent = 'Por favor completa todos los campos obligatorios marcados con *.';
        }
        errEl.style.display = 'block';
      } else {
        errEl.style.display = 'none';
      }
    }
    return ok;
  }

  function normalizeTextCase(str) {
    const s = String(str || '').trim();
    if (!s) return '';
    // Only normalize if the user typed everything in ALL CAPS
    if (s === s.toUpperCase() && s !== s.toLowerCase()) {
      return s.toLowerCase().replace(/(?:^|\s)\S/g, function (ch) { return ch.toUpperCase(); });
    }
    return s;
  }

  function formatCleanReviewAddress(a) {
    const street = normalizeTextCase(a.street);
    const ext = a.extNumber ? (' ' + a.extNumber) : '';
    const intPart = a.intNumber ? (' (Int. ' + a.intNumber + ')') : '';
    const col = normalizeTextCase(a.colonia);
    return street + ext + intPart + ', Col. ' + col + ' — C.P. ' + a.postalCode + ', ' + a.city + ', ' + a.state;
  }

  function formatFullAddress(a) {
    const street = normalizeTextCase(a.street);
    const ext = a.extNumber ? (' ' + a.extNumber) : '';
    const intPart = a.intNumber ? (' (Int. ' + a.intNumber + ')') : '';
    const col = normalizeTextCase(a.colonia);
    const refPart = a.references ? (' · Ref: ' + a.references) : '';
    return street + ext + intPart + ', Col. ' + col + ' — C.P. ' + a.postalCode + ', ' + a.city + ', ' + a.state + refPart;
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

  async function pollSpeiStatus(isManual) {
    if (!state.speiOrder || !state.speiOrder.reference) return;
    const msgEl = document.getElementById('manualCheckSpeiMsg');
    const btnEl = document.getElementById('manualCheckSpeiBtn');
    if (isManual && btnEl) {
      btnEl.disabled = true;
      btnEl.textContent = 'Verificando transferencia...';
    }
    try {
      const url = '/api/checkout/status?link=' +
        encodeURIComponent(state.speiOrder.linkCode || '') +
        '&ref=' + encodeURIComponent(state.speiOrder.reference);
      const res = await fetch(url);
      const data = await res.json();
      if (data && data.ok && (data.paid === true || data.status === 'confirmed')) {
        showConfirmedScreen(data);
        return;
      }
      if (isManual && msgEl) {
        msgEl.textContent = 'Aún en espera del banco. Esta ventana se actualizará sola en cuanto se acredite tu SPEI.';
        msgEl.style.display = 'block';
      }
    } catch (e) {}
    if (isManual && btnEl) {
      btnEl.disabled = false;
      btnEl.textContent = 'Ya realicé mi transferencia · Verificar pago';
    }
  }

  async function createSpeiChargeInModal() {
    openSpeiModal();

    const loadingEl = document.getElementById('spei-loading');
    const errorEl = document.getElementById('spei-error-box');
    const instEl = document.getElementById('spei-instructions');
    const manualMsgEl = document.getElementById('manualCheckSpeiMsg');

    loadingEl.style.display = 'flex';
    errorEl.style.display = 'none';
    instEl.style.display = 'none';
    if (manualMsgEl) manualMsgEl.style.display = 'none';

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

    const cpInput = document.getElementById('addr-cp');
    if (cpInput) {
      cpInput.addEventListener('input', function () {
        const digits = cpInput.value.replace(/\D/g, '').slice(0, 5);
        if (cpInput.value !== digits) cpInput.value = digits;
        cpInput.classList.remove('is-invalid');
        if (digits.length === 5) {
          lookupSepomex(digits, false);
        } else {
          const badge = document.getElementById('cp-status-badge');
          if (badge) badge.textContent = '';
          currentSepomexColonias = [];
          showManualColoniaInput(false);
        }
      });
    }

    const coloniaSelect = document.getElementById('addr-colonia-select');
    const stateSelect = document.getElementById('addr-state');
    const stateTrigger = document.getElementById('addr-state-trigger');
    const stateBackdrop = document.getElementById('state-picker-backdrop');
    const stateSearch = document.getElementById('state-picker-search');
    const stateList = document.getElementById('state-picker-list');

    if (stateSelect && stateTrigger && stateBackdrop && stateList) {
      const allStates = Array.from(stateSelect.querySelectorAll('option'))
        .map(function (o) { return o.value; })
        .filter(Boolean);

      function stripAccents(s) {
        return String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
      }

      function renderStateOptions(filterText) {
        const q = stripAccents(filterText).trim();
        const cur = stateSelect.value;
        const filtered = q
          ? allStates.filter(function (st) { return stripAccents(st).indexOf(q) !== -1; })
          : allStates;

        stateList.innerHTML = filtered.map(function (st) {
          const isSel = st === cur;
          return (
            '<li class="state-picker-option' + (isSel ? ' is-selected' : '') + '" role="option" data-state="' + escapeHtml(st) + '">' +
              '<span>' + escapeHtml(st) + '</span>' +
              (isSel ? '<span>✓</span>' : '') +
            '</li>'
          );
        }).join('');
      }

      function openStatePicker() {
        if (stateSearch) stateSearch.value = '';
        renderStateOptions('');
        stateBackdrop.classList.add('is-open');
        stateTrigger.setAttribute('aria-expanded', 'true');
        setTimeout(function () {
          if (stateSearch && window.innerWidth > 900) stateSearch.focus();
        }, 30);
      }

      function closeStatePicker() {
        stateBackdrop.classList.remove('is-open');
        stateTrigger.setAttribute('aria-expanded', 'false');
      }

      stateTrigger.addEventListener('click', function () {
        if (stateBackdrop.classList.contains('is-open')) closeStatePicker();
        else openStatePicker();
      });

      if (stateSearch) {
        stateSearch.addEventListener('input', function () {
          renderStateOptions(stateSearch.value);
        });
      }

      stateList.addEventListener('click', function (e) {
        const opt = e.target.closest('.state-picker-option');
        if (!opt) return;
        const chosen = opt.getAttribute('data-state') || '';
        stateSelect.value = chosen;
        syncStatePickerLabel();
        closeStatePicker();
        readAddressFromInputs();
        saveDraft();
      });

      stateBackdrop.addEventListener('click', function (e) {
        if (e.target === stateBackdrop) closeStatePicker();
      });

      document.addEventListener('click', function (e) {
        if (!stateBackdrop.classList.contains('is-open')) return;
        const wrap = document.getElementById('state-picker-wrap');
        if (wrap && !wrap.contains(e.target)) closeStatePicker();
      });
    }
    const coloniaInput = document.getElementById('addr-colonia');
    const switchColoniaBtn = document.getElementById('switch-colonia-select-btn');
    if (coloniaSelect) {
      coloniaSelect.addEventListener('change', function () {
        if (coloniaSelect.value === '__other__') {
          showManualColoniaInput(true);
          coloniaInput?.focus();
        } else {
          if (coloniaInput) coloniaInput.value = coloniaSelect.value;
          coloniaSelect.classList.remove('is-invalid');
          readAddressFromInputs();
          saveDraft();
        }
      });
    }
    if (switchColoniaBtn) {
      switchColoniaBtn.addEventListener('click', function () {
        if (currentSepomexColonias.length > 0) {
          renderSepomexColonias(currentSepomexColonias, '');
        }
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
    document.getElementById('manualCheckSpeiBtn')?.addEventListener('click', function () {
      pollSpeiStatus(true);
    });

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
