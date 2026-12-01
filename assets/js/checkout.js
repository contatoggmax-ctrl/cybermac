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
    paymentMethod: 'spei',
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
        shippingMethod: state.shippingMethod,
        paymentMethod: state.paymentMethod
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
        if (d.paymentMethod === 'oxxo' || d.paymentMethod === 'spei') {
          state.paymentMethod = d.paymentMethod;
        }
      }
    } catch (e) {}
  }

  function syncPaymentMethodUI() {
    const isOxxo = state.paymentMethod === 'oxxo';
    document.querySelectorAll('.payment-method-card').forEach(function (card) {
      const m = card.getAttribute('data-payment');
      const match = m === state.paymentMethod;
      card.classList.toggle('is-selected', match);
      const radio = card.querySelector('input[type="radio"]');
      if (radio) radio.checked = match;
    });
    const ctaText = isOxxo ? 'Pagar en OXXO' : 'Pagar con SPEI';
    ['payWithSpeiDesktop', 'payWithSpeiMobile'].forEach(function (id) {
      const btn = document.getElementById(id);
      if (btn) btn.textContent = ctaText;
    });
  }

  // Code-128B SVG fallback generator if external barcode PNG is blocked
  const CODE128_PATTERNS = [
    '11011001100','11001101100','11001100110','10010011000','10010001100','10001001100','10011001000','10011000100',
    '10001100100','11001001000','11001000100','11000100100','10110011100','10011011100','10011001110','10111001100',
    '10011101100','10011100110','11001110010','11001011100','11001001110','11011100100','11001110100','11101101110',
    '11101001100','11100101100','11100100110','11101100100','11100110100','11100110010','11011011000','11011000110',
    '11000110110','10100011000','10001011000','10001000110','10110001000','10001101000','10001100010','11010001000',
    '11000101000','11000100010','10110111000','10110001110','10001101110','10111011000','10111000110','10001110110',
    '11101110110','11010001110','11000101110','11011101000','11011100010','11011101110','11101011000','11101000110',
    '11100010110','11101101000','11101100010','11100011010','11101111010','11001000010','11110001010','10100110000',
    '10100001100','10010110000','10010000110','10000101100','10000100110','10110010000','10110000100','10011010000',
    '10011000010','10000110100','10000110010','11000010010','11001010000','11110111010','11000010100','10001111010',
    '10100111100','10010111100','10010011110','10111100100','10011110100','10011110010','11110100100','11110010100',
    '11110010010','11011011110','11011110110','11110110110','10101111000','10100011110','10001011110','10111101000',
    '10111100010','11110101000','11110100010','10111011110','10111101110','11101011110','11110101110','11010000100',
    '11010010000','11010011100','1100011101011'
  ];

  function buildCode128Svg(text) {
    const clean = String(text || '').replace(/\s+/g, '');
    if (!clean) return '';
    const codes = [104]; // Start Code B
    let checksum = 104;
    for (let i = 0; i < clean.length; i++) {
      const val = clean.charCodeAt(i) - 32;
      if (val < 0 || val > 95) continue;
      codes.push(val);
      checksum += val * (i + 1);
    }
    codes.push(checksum % 103);
    codes.push(106); // Stop
    const bits = codes.map(function (c) { return CODE128_PATTERNS[c] || ''; }).join('');
    const quiet = 10;
    const totalW = bits.length + quiet * 2;
    let rects = '';
    let i = 0;
    while (i < bits.length) {
      if (bits[i] === '1') {
        let run = 1;
        while (i + run < bits.length && bits[i + run] === '1') run++;
        rects += '<rect x="' + (quiet + i) + '" y="0" width="' + run + '" height="54" fill="#111111"/>';
        i += run;
      } else {
        i++;
      }
    }
    return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + totalW + ' 68" role="img" aria-label="Código de barras ' + escapeHtml(clean) + '">' +
      '<rect width="' + totalW + '" height="68" fill="#FFFFFF"/>' +
      rects +
      '<text x="' + (totalW / 2) + '" y="65" text-anchor="middle" font-family="monospace" font-size="9" font-weight="700" fill="#111111">' + escapeHtml(clean) + '</text>' +
      '</svg>';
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
    const isOxxo = order.paymentMethod === 'oxxo' || state.paymentMethod === 'oxxo';
    const subEl = document.getElementById('conf-subtitle');
    if (subEl) {
      subEl.textContent = isOxxo
        ? 'Tu pago en efectivo en OXXO ha sido confirmado exitosamente.'
        : 'Tu pago vía SPEI ha sido confirmado exitosamente.';
    }
    document.getElementById('conf-order-id').textContent = order.reference || order.external_id || (isOxxo ? 'OXXO-MX' : 'SPEI-MX');
    document.getElementById('conf-e2e').textContent = (statusData && statusData.ref) || order.oxxo_reference || order.reference || '---';
    document.getElementById('conf-email').textContent = state.email;
    document.getElementById('conf-address').textContent = formatFullAddress(state.address);
    document.getElementById('conf-shipping').textContent =
      state.shippingMethod === 'express' ? 'Envío Express (24 a 48 h) — MX$ 49.99' : 'Envío Estándar (3 a 5 días) — Gratis';
    document.getElementById('conf-total').textContent = formatMxn(order.amount || getTotals().total);

    clearPurchasedCart();
    if (window.CYBERMAC_META && window.CYBERMAC_META.trackPurchase) {
      const totalItems = state.cartItems.reduce(function (acc, it) { return acc + (Number(it.qty) || 1); }, 0) || 1;
      window.CYBERMAC_META.trackPurchase({
        eventId: order.reference || order.external_id || ('pay_' + Date.now()),
        value: Number(order.amount || getTotals().total),
        id: '1428654',
        numItems: totalItems
      });
    }
    setStage('confirmed');
  }

  async function pollSpeiStatus(isManual) {
    if (!state.speiOrder || !state.speiOrder.reference) return;
    const isOxxo = state.speiOrder.paymentMethod === 'oxxo';
    const msgEl = document.getElementById(isOxxo ? 'manualCheckOxxoMsg' : 'manualCheckSpeiMsg');
    const btnEl = document.getElementById(isOxxo ? 'manualCheckOxxoBtn' : 'manualCheckSpeiBtn');
    const defaultBtnLabel = isOxxo
      ? 'Ya realicé mi pago en OXXO · Verificar estado'
      : 'Ya realicé mi transferencia · Verificar pago';

    if (isManual && btnEl) {
      btnEl.disabled = true;
      btnEl.textContent = 'Verificando estado del pago...';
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
        msgEl.textContent = isOxxo
          ? 'Aún en espera de confirmación de OXXO. Esta ventana se actualizará automáticamente en cuanto se registre tu pago.'
          : 'Aún en espera del banco. Esta ventana se actualizará sola en cuanto se acredite tu SPEI.';
        msgEl.style.display = 'block';
      }
    } catch (e) {}
    if (isManual && btnEl) {
      btnEl.disabled = false;
      btnEl.textContent = defaultBtnLabel;
    }
  }

  async function createSpeiChargeInModal() {
    const chosenMethod = state.paymentMethod === 'oxxo' ? 'oxxo' : 'spei';
    const isOxxo = chosenMethod === 'oxxo';

    const modalLogo = document.getElementById('pay-modal-logo');
    const modalTitle = document.getElementById('spei-modal-title');
    const loadingTitle = document.getElementById('spei-loading-title');
    const loadingSub = document.getElementById('spei-loading-subtitle');

    if (modalLogo) {
      modalLogo.src = isOxxo ? 'assets/icons/oxxo-logo.svg' : 'assets/icons/spei-logo.svg';
      modalLogo.alt = isOxxo ? 'OXXO' : 'SPEI';
    }
    if (modalTitle) {
      modalTitle.textContent = isOxxo ? 'Ficha de Pago en OXXO' : 'Transferencia Bancaria SPEI';
    }
    if (loadingTitle) {
      loadingTitle.textContent = isOxxo ? 'Generando tu ficha de pago OXXO...' : 'Generando tu CLABE SPEI única...';
    }
    if (loadingSub) {
      loadingSub.textContent = isOxxo
        ? 'Conectando de forma cifrada con la red OXXO Pay en México'
        : 'Conexión cifrada con el sistema interbancario de México';
    }

    openSpeiModal();

    const loadingEl = document.getElementById('spei-loading');
    const errorEl = document.getElementById('spei-error-box');
    const speiInstEl = document.getElementById('spei-instructions');
    const oxxoInstEl = document.getElementById('oxxo-instructions');
    const manualSpeiMsg = document.getElementById('manualCheckSpeiMsg');
    const manualOxxoMsg = document.getElementById('manualCheckOxxoMsg');

    loadingEl.style.display = 'flex';
    errorEl.style.display = 'none';
    if (speiInstEl) speiInstEl.style.display = 'none';
    if (oxxoInstEl) oxxoInstEl.style.display = 'none';
    if (manualSpeiMsg) manualSpeiMsg.style.display = 'none';
    if (manualOxxoMsg) manualOxxoMsg.style.display = 'none';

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
          paymentMethod: chosenMethod,
          items: state.cartItems.map(function (it) { return { id: it.id, qty: it.qty }; }),
          tracking: tracking
        })
      });
      const data = await res.json();

      if (!res.ok || !data.ok) {
        loadingEl.style.display = 'none';
        errorEl.style.display = 'block';
        document.getElementById('spei-error-msg').textContent =
          (data && data.error) || (isOxxo ? 'No pudimos generar la ficha OXXO.' : 'No pudimos generar la transferencia SPEI.');
        return;
      }

      state.speiOrder = data;
      loadingEl.style.display = 'none';

      if (data.paymentMethod === 'oxxo') {
        if (oxxoInstEl) oxxoInstEl.style.display = 'block';
        const oxxoCode = String(data.oxxo_reference || '').trim();
        document.getElementById('oxxo-code-display').textContent = formatClabe(oxxoCode);
        document.getElementById('oxxo-amount-display').textContent = formatMxn(data.amount);

        const bcImg = document.getElementById('oxxo-barcode-img');
        const bcFallback = document.getElementById('oxxo-barcode-fallback');
        if (bcFallback) {
          bcFallback.innerHTML = buildCode128Svg(oxxoCode);
        }
        if (bcImg && data.barcode_url) {
          bcImg.style.display = 'block';
          if (bcFallback) bcFallback.style.display = 'none';
          bcImg.onerror = function () {
            bcImg.style.display = 'none';
            if (bcFallback) bcFallback.style.display = 'block';
          };
          bcImg.src = data.barcode_url;
        } else {
          if (bcImg) bcImg.style.display = 'none';
          if (bcFallback) bcFallback.style.display = 'block';
        }
      } else {
        if (speiInstEl) speiInstEl.style.display = 'block';
        document.getElementById('spei-clabe-display').textContent = formatClabe(data.clabe);
        document.getElementById('spei-amount-display').textContent = formatMxn(data.amount);
        document.getElementById('spei-bank-display').textContent = data.bank_name || 'FINCO PAY';
        document.getElementById('spei-beneficiary-display').textContent = data.beneficiary || 'XPag Global';
        document.getElementById('spei-ref-display').textContent = data.reference || data.external_id;
      }

      state.pollTimer = setInterval(pollSpeiStatus, 4000);
    } catch (err) {
      loadingEl.style.display = 'none';
      errorEl.style.display = 'block';
      document.getElementById('spei-error-msg').textContent = isOxxo
        ? 'Error de conexión al generar la ficha OXXO. Por favor intenta de nuevo.'
        : 'Error de conexión al generar el pago SPEI. Por favor intenta de nuevo.';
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

    // Stage 3 -> Payment Method Radio Cards (SPEI vs OXXO)
    document.querySelectorAll('.payment-method-card').forEach(function (card) {
      card.addEventListener('click', function () {
        const method = card.getAttribute('data-payment');
        state.paymentMethod = method === 'oxxo' ? 'oxxo' : 'spei';
        syncPaymentMethodUI();
        saveDraft();
      });
    });
    syncPaymentMethodUI();

    // Stage 3 -> Click "Pagar con SPEI" / "Pagar en OXXO" opens Modal and generates fresh code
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
    document.getElementById('manualCheckOxxoBtn')?.addEventListener('click', function () {
      pollSpeiStatus(true);
    });

    bindCopyButton('copy-clabe-btn', function () {
      return state.speiOrder ? String(state.speiOrder.clabe || '').replace(/\s+/g, '') : '';
    }, 'Copiar CLABE');

    bindCopyButton('copy-oxxo-btn', function () {
      return state.speiOrder ? String(state.speiOrder.oxxo_reference || '').replace(/\s+/g, '') : '';
    }, 'Copiar código');

    bindCopyButton('copy-amount-btn', function () {
      return state.speiOrder ? Number(state.speiOrder.amount).toFixed(2) : '';
    }, 'Copiar monto');

    bindCopyButton('copy-ref-btn', function () {
      return state.speiOrder ? (state.speiOrder.reference || state.speiOrder.external_id) : '';
    }, 'Copiar');

    setStage('email');
  });
})();
