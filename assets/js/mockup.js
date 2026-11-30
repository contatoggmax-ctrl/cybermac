// Sodimac México — Offline Visual Mockup & Cart Drawer Controller (v2)
(function () {
  'use strict';

  const STORAGE_KEY = 'sodimac_mx_cart_v1';

  const DEFAULT_PDP_PRODUCT = {
    id: '1428654',
    brand: 'Total',
    name: 'Set Taladro Percutor 20V 66Nm Brushless + Herramientas Manuales — 166 Piezas con Maletín',
    price: 599,
    oldPrice: 2409,
    discount: '-75%',
    image: 'assets/images/taladro/1.jpg',
    maxQty: 81
  };

  let memoryCart = [];

  function loadCart() {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          memoryCart = parsed;
          return memoryCart;
        }
      }
    } catch (e) {}
    return memoryCart;
  }

  function saveCart(items) {
    memoryCart = items;
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
    } catch (e) {}
  }

  function formatMxn(amount) {
    const n = Math.max(0, Math.round(Number(amount) || 0));
    return n.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  }

  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function buildCartItemHtml(item) {
    const isChecked = item.selected !== false;
    const isMinQty = item.qty <= 1;
    const isMaxQty = item.qty >= (item.maxQty || 81);

    return (
      '<div data-testid="cart-item" data-product-id="' + escapeHtml(item.id) + '" class="jsx-3144482293 cs-cart-item">' +
        '<div class="jsx-3144482293 cs-cart-item-main">' +
          '<div class="jsx-3144482293 cs-cart-item-media">' +
            '<div class="jsx-3144482293 cs-cart-item-select">' +
              '<label data-testid="checkbox" class="jsx-3612063680 checkbox-container">' +
                '<input type="checkbox" aria-label="Seleccionar producto" class="jsx-3612063680 hidden"' + (isChecked ? ' checked=""' : '') + '>' +
                '<div class="jsx-3612063680 checkbox' + (isChecked ? ' checkbox--selected checkbox--primary' : '') + '">' +
                  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 36 24" fill="none" stroke="currentColor" stroke-width="2.5" width="14.58" height="10.42" data-testid="checkbox-icon"><path stroke-linecap="round" stroke-linejoin="round" d="M1.25 12 L12 22.75 L34.75 1.25"></path></svg>' +
                '</div>' +
              '</label>' +
            '</div>' +
            '<div class="jsx-3144482293 cs-cart-item-image">' +
              '<img src="' + escapeHtml(item.image) + '" alt="' + escapeHtml(item.name) + '" class="jsx-1975547009 image" style="object-fit: contain;">' +
            '</div>' +
          '</div>' +
          '<div class="jsx-3144482293 cs-cart-item-details">' +
            '<div class="jsx-3144482293 cs-cart-item-header">' +
              '<div class="jsx-3144482293 cs-cart-item-title">' +
                '<span class="jsx-2325152765 brand">' + escapeHtml(item.brand) + '</span>' +
                '<span aria-hidden="true" class="jsx-3144482293 cs-cart-item-title-divider"></span>' +
                '<span class="jsx-1763816528 name">' + escapeHtml(item.name) + '</span>' +
              '</div>' +
              '<button type="button" aria-label="Eliminar producto" data-testid="cart-item-remove" class="jsx-3144482293 cs-cart-item-remove">' +
                '<svg width="14" height="16" viewBox="0 0 14 16" fill="none" xmlns="http://www.w3.org/2000/svg" class="cs-cart-item-remove-icon" aria-hidden="true"><path fill-rule="evenodd" clip-rule="evenodd" d="M10 2H12.5C13.327 2 14 2.673 14 3.5V4.5C14 5.165 13.562 5.725 12.96 5.92L12.598 9.55C12.572 9.808 12.354 10 12.101 10C12.084 10 12.067 9.999 12.05 9.997C11.775 9.97 11.575 9.725 11.603 9.45L11.947 6H2.053L2.898 14.455C2.927 14.745 3.208 15 3.5 15H10.5C10.792 15 11.073 14.745 11.102 14.455L11.203 13.45C11.23 13.176 11.474 12.979 11.75 13.003C12.025 13.03 12.225 13.275 12.198 13.55L12.097 14.555C12.018 15.352 11.301 16 10.5 16H3.5C2.699 16 1.982 15.352 1.903 14.555L1.04 5.92C0.438 5.725 0 5.165 0 4.5V3.5C0 2.673 0.673 2 1.5 2H4V1.5C4 0.673 4.673 0 5.5 0H8.5C9.327 0 10 0.673 10 1.5V2ZM12.5 5C12.776 5 13 4.775 13 4.5V3.5C13 3.225 12.776 3 12.5 3H1.5C1.224 3 1 3.225 1 3.5V4.5C1 4.775 1.224 5 1.5 5H12.5ZM5.5 1C5.224 1 5 1.225 5 1.5V2H9V1.5C9 1.225 8.776 1 8.5 1H5.5Z" fill="currentColor"></path><path d="M6.5 13.5V7.5C6.5 7.224 6.724 7 7 7C7.276 7 7.5 7.224 7.5 7.5V13.5C7.5 13.776 7.276 14 7 14C6.724 14 6.5 13.776 6.5 13.5Z" fill="currentColor"></path><path d="M3.9585 7.002C3.6835 7.024 3.4795 7.267 3.5015 7.542L4.0015 13.542C4.0235 13.803 4.2425 14 4.4995 14C4.5135 14 4.5275 13.999 4.5415 13.998C4.8165 13.976 5.0205 13.733 4.9985 13.458L4.4985 7.458C4.4755 7.183 4.2385 6.981 3.9585 7.002Z" fill="currentColor"></path><path d="M9.002 13.458L9.502 7.458C9.524 7.183 9.755 6.981 10.042 7.002C10.317 7.024 10.521 7.267 10.498 7.542L9.998 13.542C9.977 13.803 9.758 14 9.501 14C9.487 14 9.473 13.999 9.459 13.998C9.183 13.976 8.979 13.733 9.002 13.458Z" fill="currentColor"></path></svg>' +
              '</button>' +
            '</div>' +
            '<div class="jsx-3144482293 cs-cart-item-pricing">' +
              '<div data-testid="cart-item-prices" class="jsx-1485786765 cs-cart-item-prices">' +
                '<div data-testid="cross-price-wrapper" class="jsx-894333770 cross-price-wrapper">' +
                  '<div class="jsx-894333770 price-wrapper">' +
                    '<div class="jsx-894333770 ">' +
                      '<div data-testid="cross-price" class="jsx-117617630 cross-price">' +
                        (item.discount
                          ? '<div class="jsx-117617630 price-badge-wrapper"><span class="jsx-893646702 badge-content"><span class="jsx-893646702 badge" style="background-color: rgb(228, 2, 45); color: rgb(255, 255, 255);">' + escapeHtml(item.discount) + '</span></span></div>'
                          : '') +
                        '<div data-testid="cross-price-container" class="jsx-117617630 cross-price-container">' +
                          '<div data-testid="cross-price-item-container" class="jsx-2240793000 cross-price-item cross-small-size-price">' +
                            '<span data-testid="price-symbol" class="jsx-2240793000 price-symbol">$ </span>' +
                            '<span data-testid="price-value" class="jsx-2240793000 price-value">' + formatMxn(item.price) + '</span>' +
                          '</div>' +
                        '</div>' +
                      '</div>' +
                    '</div>' +
                    (item.oldPrice
                      ? '<div class="jsx-894333770 ">' +
                          '<div data-testid="cross-price" class="jsx-117617630 cross-price">' +
                            '<div class="jsx-117617630 price-badge-wrapper"></div>' +
                            '<div data-testid="cross-price-container" class="jsx-117617630 cross-price-container">' +
                              '<div data-testid="cross-price-item-container" class="jsx-2240793000 cross-price-item cross-small-size-price">' +
                                '<span data-testid="price-symbol" class="jsx-2240793000 price-symbol crossed small-text">$ </span>' +
                                '<span data-testid="price-value" class="jsx-2240793000 price-value crossed">' + formatMxn(item.oldPrice) + '</span>' +
                              '</div>' +
                            '</div>' +
                          '</div>' +
                        '</div>'
                      : '') +
                  '</div>' +
                '</div>' +
              '</div>' +
            '</div>' +
            '<div class="jsx-3144482293 cs-cart-item-quantity">' +
              '<div aria-busy="false" class="jsx-3144482293 cs-cart-item-stepper">' +
                '<div data-testid="quantity-input" aria-disabled="false">' +
                  '<div data-testid="counter-input" class="jsx-3554436588 counter-input">' +
                    '<button type="button"' + (isMinQty ? ' disabled=""' : '') + ' data-testid="counter-input-decrement" class="jsx-729647226 button button--generic button--medium" style="width: 32px; height: 32px; padding: 0px;">' +
                      '<div class="jsx-3554436588 icon"><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 2" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" width="16" height="2"><path d="M1 1h14"></path></svg></div>' +
                    '</button>' +
                    '<div class="jsx-2762109935 input-box">' +
                      '<input type="number" min="1" max="' + (item.maxQty || 81) + '" data-testid="counter-input-value" class="jsx-2762109935 input-box__content" value="' + item.qty + '" style="width: 48px;">' +
                    '</div>' +
                    '<button type="button"' + (isMaxQty ? ' disabled=""' : '') + ' data-testid="counter-input-increment" class="jsx-729647226 button button--generic button--medium" style="width: 32px; height: 32px; padding: 0px;">' +
                      '<div class="jsx-3554436588 icon"><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" width="15" height="15"><path d="M1 8h14"></path><path d="M8 1v14"></path></svg></div>' +
                    '</button>' +
                  '</div>' +
                '</div>' +
              '</div>' +
            '</div>' +
          '</div>' +
        '</div>' +
      '</div>'
    );
  }

  function initCartDrawer() {
    const overlay = document.querySelector('.cs-drawer-overlay');
    const drawer = document.querySelector('.cs-drawer-panel');
    if (!drawer || !overlay) return null;

    const closeBtn = drawer.querySelector('[data-testid="cart-drawer-close"]');
    const handleBar = drawer.querySelector('[data-testid="cart-drawer-handle"]');
    const headerTitle = drawer.querySelector('[data-testid="cart-drawer-title"], .cs-drawer-header h1');
    const listContainer = drawer.querySelector('.cs-cart-sidebar-list');
    const footerEl = drawer.querySelector('.cs-cart-sidebar-footer');
    const totalValueEl = drawer.querySelector('.cs-cart-sidebar-summary-value');
    const secondaryBtn = drawer.querySelector('[data-testid="cart-sidebar-secondary-action"]');
    const primaryBtn = drawer.querySelector('[data-testid="cart-sidebar-primary-action"]');

    function updateHeaderBadges(items) {
      const totalQty = items.reduce(function (sum, it) { return sum + (Number(it.qty) || 0); }, 0);
      document.querySelectorAll('[class*="UserActions-module_has-count-desktop"], [class*="UserActions-module_cart-count-value"]').forEach(function (badge) {
        badge.textContent = String(totalQty);
      });
    }

    function renderCart() {
      const items = loadCart();
      updateHeaderBadges(items);

      const totalUnits = items.reduce(function (sum, it) { return sum + (Number(it.qty) || 0); }, 0);
      const selectedUnits = items.reduce(function (sum, it) {
        return it.selected !== false ? sum + (Number(it.qty) || 0) : sum;
      }, 0);
      const selectedTotal = items.reduce(function (sum, it) {
        return it.selected !== false ? sum + (Number(it.price) || 0) * (Number(it.qty) || 0) : sum;
      }, 0);

      if (headerTitle) {
        headerTitle.textContent = 'Tus productos (' + totalUnits + ')';
      }

      if (items.length === 0) {
        if (listContainer) {
          listContainer.innerHTML =
            '<div class="cs-cart-empty-state" data-testid="cart-empty-state">' +
              '<svg width="48" height="48" viewBox="0 0 27 27" fill="none" xmlns="http://www.w3.org/2000/svg"><path fill-rule="evenodd" clip-rule="evenodd" d="M0.78125 0.5C0.349778 0.5 0 0.849778 0 1.28125C0 1.71272 0.349778 2.0625 0.78125 2.0625H3.52073C3.74176 2.0625 3.93276 2.21691 3.97908 2.43303L7.30561 17.9569C7.5063 18.8934 8.33396 19.5625 9.29177 19.5625H22.6562C23.0877 19.5625 23.4375 19.2127 23.4375 18.7812C23.4375 18.3498 23.0877 18 22.6562 18H9.29177C9.07074 18 8.87974 17.8456 8.83343 17.6295L8.44407 15.8125H22.6327C23.5909 15.8125 24.4188 15.1429 24.6191 14.2058L26.2222 6.70584C26.4924 5.44164 25.5286 4.25 24.2358 4.25H5.9664L5.50689 2.10564C5.3062 1.16909 4.47854 0.5 3.52073 0.5H0.78125ZM6.30122 5.8125L8.10925 14.25H22.6327C22.8538 14.25 23.0449 14.0955 23.0911 13.8792L24.6942 6.37923C24.7566 6.08749 24.5342 5.8125 24.2358 5.8125H6.30122ZM11.4062 24.7188C12.2692 24.7188 12.9688 24.0192 12.9688 23.1562C12.9688 22.2933 12.2692 21.5938 11.4062 21.5938C10.5433 21.5938 9.84375 22.2933 9.84375 23.1562C9.84375 24.0192 10.5433 24.7188 11.4062 24.7188ZM11.4062 26.2812C13.1321 26.2812 14.5312 24.8821 14.5312 23.1562C14.5312 21.4304 13.1321 20.0312 11.4062 20.0312C9.68036 20.0312 8.28125 21.4304 8.28125 23.1562C8.28125 24.8821 9.68036 26.2812 11.4062 26.2812ZM21.7188 23.1562C21.7188 24.0192 21.0192 24.7188 20.1562 24.7188C19.2933 24.7188 18.5938 24.0192 18.5938 23.1562C18.5938 22.2933 19.2933 21.5938 20.1562 21.5938C21.0192 21.5938 21.7188 22.2933 21.7188 23.1562ZM23.2812 23.1562C23.2812 24.8821 21.8821 26.2812 20.1562 26.2812C18.4304 26.2812 17.0312 24.8821 17.0312 23.1562C17.0312 21.4304 18.4304 20.0312 20.1562 20.0312C21.8821 20.0312 23.2812 21.4304 23.2812 23.1562Z" fill="#9CA3AF"/></svg>' +
              '<p class="cs-cart-empty-state__title">Tu carro está vacío</p>' +
              '<p class="cs-cart-empty-state__subtitle">Agrega productos para verlos aquí.</p>' +
            '</div>';
        }
        if (totalValueEl) totalValueEl.textContent = '$ 0';
        if (primaryBtn) primaryBtn.setAttribute('disabled', '');
        if (footerEl) footerEl.style.display = 'block';
        return;
      }

      if (listContainer) {
        listContainer.innerHTML = items.map(buildCartItemHtml).join('');
      }
      if (totalValueEl) {
        totalValueEl.textContent = '$ ' + formatMxn(selectedTotal);
      }
      if (primaryBtn) {
        if (selectedUnits > 0) primaryBtn.removeAttribute('disabled');
        else primaryBtn.setAttribute('disabled', '');
      }
    }

    function openDrawer() {
      renderCart();
      overlay.classList.add('is-open');
      drawer.classList.add('is-open');
      document.body.style.overflow = 'hidden';
    }

    function closeDrawer() {
      overlay.classList.remove('is-open');
      drawer.classList.remove('is-open');
      document.body.style.overflow = '';
    }

    function addItemAndOpen(product, qtyToAdd) {
      const qty = Math.max(1, Math.min(product.maxQty || 81, Number(qtyToAdd) || 1));
      const items = loadCart().slice();
      const idx = items.findIndex(function (it) { return it.id === product.id; });
      if (idx >= 0) {
        items[idx].qty = Math.min(product.maxQty || 81, (Number(items[idx].qty) || 0) + qty);
        items[idx].selected = true;
      } else {
        items.push({
          id: product.id,
          brand: product.brand,
          name: product.name,
          price: product.price,
          oldPrice: product.oldPrice,
          discount: product.discount,
          image: product.image,
          maxQty: product.maxQty || 81,
          qty: qty,
          selected: true
        });
      }
      saveCart(items);
      openDrawer();
    }

    // Event delegation inside listContainer for checkbox, +, -, input, and remove
    if (listContainer) {
      listContainer.addEventListener('click', function (e) {
        const itemEl = e.target.closest('[data-testid="cart-item"]');
        if (!itemEl) return;
        const pid = itemEl.getAttribute('data-product-id');
        const items = loadCart().slice();
        const idx = items.findIndex(function (it) { return it.id === pid; });
        if (idx < 0) return;

        // 1. Remove button
        if (e.target.closest('[data-testid="cart-item-remove"]')) {
          e.preventDefault();
          items.splice(idx, 1);
          saveCart(items);
          renderCart();
          return;
        }

        // 2. Increment button
        if (e.target.closest('[data-testid="counter-input-increment"]')) {
          e.preventDefault();
          const maxQ = items[idx].maxQty || 81;
          if (items[idx].qty < maxQ) {
            items[idx].qty += 1;
            saveCart(items);
            renderCart();
          }
          return;
        }

        // 3. Decrement button
        if (e.target.closest('[data-testid="counter-input-decrement"]')) {
          e.preventDefault();
          if (items[idx].qty > 1) {
            items[idx].qty -= 1;
            saveCart(items);
            renderCart();
          }
          return;
        }

        // 4. Checkbox label toggle (handle on label click, prevent double-firing on hidden input)
        const checkboxLabel = e.target.closest('[data-testid="checkbox"]');
        if (checkboxLabel && e.target.tagName !== 'INPUT') {
          e.preventDefault();
          items[idx].selected = !(items[idx].selected !== false);
          saveCart(items);
          renderCart();
        }
      });

      listContainer.addEventListener('change', function (e) {
        const itemEl = e.target.closest('[data-testid="cart-item"]');
        if (!itemEl) return;
        const pid = itemEl.getAttribute('data-product-id');
        const items = loadCart().slice();
        const idx = items.findIndex(function (it) { return it.id === pid; });
        if (idx < 0) return;

        if (e.target.matches('input[type="checkbox"]')) {
          items[idx].selected = !!e.target.checked;
          saveCart(items);
          renderCart();
        } else if (e.target.matches('[data-testid="counter-input-value"]')) {
          const maxQ = items[idx].maxQty || 81;
          const val = Math.max(1, Math.min(maxQ, parseInt(e.target.value, 10) || 1));
          items[idx].qty = val;
          saveCart(items);
          renderCart();
        }
      });
    }

    // Close triggers
    if (closeBtn) closeBtn.addEventListener('click', closeDrawer);
    if (secondaryBtn) secondaryBtn.addEventListener('click', closeDrawer);
    overlay.addEventListener('click', closeDrawer);
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && drawer.classList.contains('is-open')) {
        closeDrawer();
      }
    });

    // Primary button ("Ir al carro"): Navigate directly to 3-step Checkout
    if (primaryBtn) {
      primaryBtn.addEventListener('click', function (e) {
        e.preventDefault();
        if (!primaryBtn.hasAttribute('disabled')) {
          window.location.href = 'checkout.html';
        }
      });
    }

    // Mobile swipe-down on handle bar to dismiss
    if (handleBar) {
      let startY = 0;
      handleBar.addEventListener('touchstart', function (e) {
        if (e.touches && e.touches[0]) startY = e.touches[0].clientY;
      }, { passive: true });
      handleBar.addEventListener('touchend', function (e) {
        if (e.changedTouches && e.changedTouches[0]) {
          if (e.changedTouches[0].clientY - startY > 45) closeDrawer();
        }
      }, { passive: true });
    }

    // Initial badge sync on page load
    renderCart();

    return {
      openDrawer: openDrawer,
      closeDrawer: closeDrawer,
      addItemAndOpen: addItemAndOpen
    };
  }

  function initViewportRoot(root, cartApi) {
    if (!root) return;

    // 1. Neutralize '#' links so clicking never jumps scroll to top
    root.querySelectorAll('a[href="#"], a[href="javascript:void(0)"]').forEach(function (a) {
      a.addEventListener('click', function (e) {
        e.preventDefault();
      });
    });

    // 2. Neutralize form submissions
    root.querySelectorAll('form').forEach(function (form) {
      form.addEventListener('submit', function (e) {
        e.preventDefault();
      });
    });

    // 3. Header Cart Icon -> Open Cart Drawer
    root.querySelectorAll('[class*="UserActions-module_basket-icon"], #testId-UserAction-basket').forEach(function (cartTrigger) {
      cartTrigger.style.cursor = 'pointer';
      cartTrigger.addEventListener('click', function (e) {
        e.preventDefault();
        e.stopPropagation();
        if (cartApi) cartApi.openDrawer();
      });
    });

    // 4. Logo -> index.html
    root.querySelectorAll('[class*="Logo-module_logo"], #testId-logo-btn, a[name*="logo"]').forEach(function (el) {
      el.style.cursor = 'pointer';
      el.addEventListener('click', function (e) {
        e.preventDefault();
        window.location.href = 'index.html';
      });
    });

    // 5. Product Cards & "Ver producto" buttons on Home -> product.html
    const productCardSelectors = [
      'button[data-testid^="button-"]',
      '[class*="PopularityCardstyle__ProductButton"]',
      '[class*="PopularityCardstyle__CardContainer"]',
      '[class*="ProductPriceCard"]',
      '[class*="ProductCardCarousel"] [class*="CardContainer"]'
    ];
    root.querySelectorAll(productCardSelectors.join(', ')).forEach(function (el) {
      el.style.cursor = 'pointer';
      el.addEventListener('click', function (e) {
        if (e.target.closest('.carousel-v2-control-prev, .carousel-v2-control-next, .carousel-indicators')) {
          return;
        }
        window.location.href = 'product.html';
      });
    });

    // 6. PDP Quantity Stepper (.product-count) + "Agregar al Carro" buttons
    root.querySelectorAll('.product-count').forEach(function (countBox) {
      const decBtn = countBox.querySelector('.decrement');
      const incBtn = countBox.querySelector('.increment');
      const qtyInput = countBox.querySelector('input.product-count-value-input, input');
      if (!qtyInput) return;

      function syncPdpQty(newVal) {
        const clamped = Math.max(1, Math.min(81, parseInt(newVal, 10) || 1));
        qtyInput.value = String(clamped);
        if (decBtn) {
          if (clamped <= 1) decBtn.setAttribute('disabled', '');
          else decBtn.removeAttribute('disabled');
        }
        if (incBtn) {
          if (clamped >= 81) incBtn.setAttribute('disabled', '');
          else incBtn.removeAttribute('disabled');
        }
      }

      if (decBtn) {
        decBtn.addEventListener('click', function (e) {
          e.preventDefault();
          syncPdpQty((parseInt(qtyInput.value, 10) || 1) - 1);
        });
      }
      if (incBtn) {
        incBtn.addEventListener('click', function (e) {
          e.preventDefault();
          syncPdpQty((parseInt(qtyInput.value, 10) || 1) + 1);
        });
      }
      qtyInput.addEventListener('change', function () {
        syncPdpQty(qtyInput.value);
      });
    });

    // Wire "Agregar al Carro" (Desktop #add-to-cart-button & Mobile .fa--add-to-cart__mobile button)
    const addToCartBtns = root.querySelectorAll(
      '#add-to-cart-button, .fa--add-to-cart__mobile button, [data-testid="product-quantity-selection__add-to-cart"] button.button-mkp-primary'
    );
    addToCartBtns.forEach(function (btn) {
      btn.style.cursor = 'pointer';
      btn.addEventListener('click', function (e) {
        e.preventDefault();
        e.stopPropagation();
        const pdpQtyInput = root.querySelector('input.product-count-value-input');
        const selectedQty = pdpQtyInput ? (parseInt(pdpQtyInput.value, 10) || 1) : 1;
        if (cartApi) {
          cartApi.addItemAndOpen(DEFAULT_PDP_PRODUCT, selectedQty);
        }
        if (window.CYBERMAC_META && window.CYBERMAC_META.trackAddToCart) {
          window.CYBERMAC_META.trackAddToCart({
            id: DEFAULT_PDP_PRODUCT.id,
            name: DEFAULT_PDP_PRODUCT.name,
            value: DEFAULT_PDP_PRODUCT.price * selectedQty,
            qty: selectedQty
          });
        }
      });
    });

    // 7. All .carousel-v2 components (V-Vitrina Hero Showcase + Popularity + Price Carousels)
    root.querySelectorAll('.carousel-v2').forEach(function (carousel) {
      const inner = carousel.querySelector('.carousel-inner');
      if (!inner) return;
      const slides = Array.from(inner.children);
      if (slides.length <= 1) return;

      const indicators = Array.from(carousel.querySelectorAll('.carousel-indicators li'));
      const prevBtn = carousel.querySelector('.carousel-v2-control-prev, [class*="control-prev"]');
      const nextBtn = carousel.querySelector('.carousel-v2-control-next, [class*="control-next"]');

      let activeIdx = slides.findIndex(function (s) { return s.classList.contains('active'); });
      if (activeIdx < 0) activeIdx = 0;

      function setSlide(idx) {
        activeIdx = ((idx % slides.length) + slides.length) % slides.length;
        slides.forEach(function (s, i) {
          s.classList.toggle('active', i === activeIdx);
        });
        indicators.forEach(function (dot, i) {
          dot.classList.toggle('active', i === activeIdx);
        });
      }

      indicators.forEach(function (dot, i) {
        dot.style.cursor = 'pointer';
        dot.addEventListener('click', function (e) {
          e.preventDefault();
          e.stopPropagation();
          setSlide(i);
        });
      });

      if (prevBtn) {
        prevBtn.style.cursor = 'pointer';
        prevBtn.addEventListener('click', function (e) {
          e.preventDefault();
          e.stopPropagation();
          setSlide(activeIdx - 1);
        });
      }

      if (nextBtn) {
        nextBtn.style.cursor = 'pointer';
        nextBtn.addEventListener('click', function (e) {
          e.preventDefault();
          e.stopPropagation();
          setSlide(activeIdx + 1);
        });
      }

      if (carousel.closest('[data-wrapper="V-Vitrina"]')) {
        let hovered = false;
        carousel.addEventListener('mouseenter', function () { hovered = true; });
        carousel.addEventListener('mouseleave', function () { hovered = false; });
        setInterval(function () {
          if (!hovered && root.offsetParent !== null) {
            setSlide(activeIdx + 1);
          }
        }, 6500);
      }
    });

    // 8. Sticky Section Navigation Menu on Home
    const stickyItems = Array.from(root.querySelectorAll('[class*="HorizontalMenu"] a, [class*="HorizontalMenu"] button, [class*="StickyMenu"] a'));
    if (stickyItems.length > 0) {
      stickyItems.forEach(function (item) {
        item.addEventListener('click', function (e) {
          const label = (item.textContent || '').trim().toLowerCase();
          if (!label) return;
          const headings = Array.from(root.querySelectorAll('h2, h3, [class*="Title"]'));
          const match = headings.find(function (h) {
            const t = (h.textContent || '').trim().toLowerCase();
            if (label.includes('jardín')) return t.includes('jardín');
            if (label.includes('blanca')) return t.includes('blanca');
            if (label.includes('organiza')) return t.includes('organiza');
            if (label.includes('herramienta')) return t.includes('herramienta');
            if (label.includes('terminaciones')) return t.includes('necesitas para tu hogar') || t.includes('ferretería');
            if (label.includes('muebles')) return t.includes('muebles en oferta');
            return false;
          });
          if (match) {
            e.preventDefault();
            match.scrollIntoView({ behavior: 'smooth', block: 'start' });
          }
        });
      });
    }

    // 9. PDP Desktop Gallery: HD Thumbnail Click + Left/Right Chevron Controls
    const desktopGallery = root.querySelector('.modern-image-gallery');
    if (desktopGallery) {
      const thumbItems = Array.from(desktopGallery.querySelectorAll('.image-gallery-carousel__item'));
      const preloadImgs = Array.from(desktopGallery.querySelectorAll('.image-gallery-headline__preload img'));
      const mainImg = desktopGallery.querySelector('.image-headline-figure img');
      const leftArrow = desktopGallery.querySelector('[id*="PDP_swipe_photo_left"], .image-gallery-control-buttons__button--left');
      const rightArrow = desktopGallery.querySelector('[id*="PDP_swipe_photo_right"], .image-gallery-control-buttons__button--right');

      const hdSources = preloadImgs.length > 0
        ? preloadImgs.map(function (img) { return img.getAttribute('src'); }).filter(Boolean)
        : thumbItems.map(function (t) {
            const ti = t.querySelector('img');
            return ti ? ti.getAttribute('src') : null;
          }).filter(Boolean);

      let currentPhotoIdx = 0;

      function selectDesktopPhoto(idx) {
        if (hdSources.length === 0 || !mainImg) return;
        currentPhotoIdx = ((idx % hdSources.length) + hdSources.length) % hdSources.length;
        mainImg.setAttribute('src', hdSources[currentPhotoIdx]);
        mainImg.removeAttribute('srcset');
        thumbItems.forEach(function (item, i) {
          item.classList.toggle('image-gallery-carousel__item--active', i === currentPhotoIdx);
        });
      }

      thumbItems.forEach(function (item, i) {
        item.style.cursor = 'pointer';
        item.addEventListener('click', function (e) {
          e.preventDefault();
          selectDesktopPhoto(i);
        });
      });

      if (leftArrow) {
        leftArrow.style.cursor = 'pointer';
        leftArrow.addEventListener('click', function (e) {
          e.preventDefault();
          selectDesktopPhoto(currentPhotoIdx - 1);
        });
      }

      if (rightArrow) {
        rightArrow.style.cursor = 'pointer';
        rightArrow.addEventListener('click', function (e) {
          e.preventDefault();
          selectDesktopPhoto(currentPhotoIdx + 1);
        });
      }
    }

    // 10. PDP Mobile Swipe Gallery (.image-slider > .image-wrapper)
    const mobileSlider = root.querySelector('.image-slider');
    if (mobileSlider) {
      const wrapper = mobileSlider.querySelector('.image-wrapper');
      const figures = wrapper ? Array.from(wrapper.querySelectorAll('figure.image-headline')) : [];
      const dotsContainer = mobileSlider.parentElement
        ? mobileSlider.parentElement.querySelector('[class*="indicator"], [class*="dots"], [class*="bullet"]')
        : null;
      const dots = dotsContainer ? Array.from(dotsContainer.children) : [];

      if (wrapper && figures.length > 1) {
        const firstAlt = figures[0].querySelector('img')?.getAttribute('alt') || '';
        const hasLoopClones = !firstAlt.includes('Principal') && (figures[1]?.querySelector('img')?.getAttribute('alt') || '').includes('Principal');
        let mobIdx = hasLoopClones ? 1 : 0;
        const minIdx = hasLoopClones ? 1 : 0;
        const maxIdx = hasLoopClones ? figures.length - 2 : figures.length - 1;

        function updateMobileSlider(animate) {
          const w = mobileSlider.clientWidth || 390;
          figures.forEach(function (f) {
            f.style.minWidth = w + 'px';
            f.style.width = w + 'px';
          });
          wrapper.style.transition = animate ? 'transform 0.3s ease' : 'none';
          wrapper.style.transform = 'translateX(' + (-mobIdx * w) + 'px)';
          const logicalIdx = mobIdx - minIdx;
          dots.forEach(function (d, i) {
            d.classList.toggle('active', i === logicalIdx);
          });
        }

        window.addEventListener('resize', function () { updateMobileSlider(false); });
        setTimeout(function () { updateMobileSlider(false); }, 60);

        let touchStartX = 0;
        mobileSlider.addEventListener('touchstart', function (e) {
          if (e.touches && e.touches[0]) touchStartX = e.touches[0].clientX;
        }, { passive: true });
        mobileSlider.addEventListener('touchend', function (e) {
          if (!e.changedTouches || !e.changedTouches[0]) return;
          const dx = e.changedTouches[0].clientX - touchStartX;
          if (Math.abs(dx) > 35) {
            if (dx < 0 && mobIdx < maxIdx) mobIdx++;
            else if (dx > 0 && mobIdx > minIdx) mobIdx--;
            updateMobileSlider(true);
          }
        }, { passive: true });

        dots.forEach(function (d, i) {
          d.style.cursor = 'pointer';
          d.addEventListener('click', function () {
            mobIdx = Math.min(maxIdx, minIdx + i);
            updateMobileSlider(true);
          });
        });
      }
    }

    // 11. PDP Accordions ("Descripción", "Ficha técnica", "Satisfacción garantizada")
    root.querySelectorAll('.accordion__item').forEach(function (item) {
      const btn = item.querySelector('.accordion__header');
      const panel = item.querySelector('[class*="accordion__panel"], [id^="accordion-panel"]');
      if (!btn) return;
      btn.addEventListener('click', function (e) {
        e.preventDefault();
        const isOpen = item.classList.toggle('accordion__item--open');
        btn.setAttribute('aria-expanded', isOpen ? 'true' : 'false');
        if (panel) {
          panel.style.display = isOpen ? 'block' : 'none';
        }
      });

      const showMoreBtn = item.querySelector('.accordion__show-more-btn');
      const inner = item.querySelector('.accordion__content-inner');
      const gradient = item.querySelector('.accordion__content-gradient');
      if (showMoreBtn && inner) {
        showMoreBtn.addEventListener('click', function (e) {
          e.preventDefault();
          const isCollapsed = inner.classList.contains('accordion__content-inner--truncated') ||
            (inner.style.maxHeight && inner.style.maxHeight !== 'none');
          if (isCollapsed) {
            inner.classList.remove('accordion__content-inner--truncated');
            inner.style.maxHeight = 'none';
            inner.style.overflow = 'visible';
            if (gradient) gradient.style.display = 'none';
            showMoreBtn.textContent = 'Mostrar menos';
          } else {
            inner.classList.add('accordion__content-inner--truncated');
            inner.style.maxHeight = '160px';
            inner.style.overflow = 'hidden';
            if (gradient) gradient.style.display = '';
            showMoreBtn.textContent = 'Mostrar más';
          }
        });
      }
    });
  }

  window.selectImg = function (idx, src, btnEl) {
    const gallery = btnEl && btnEl.closest ? btnEl.closest('.product-gallery') : null;
    const scope = gallery || document;
    const mainImg = scope.querySelector('.product-main-img');
    if (mainImg && src) mainImg.src = src;
    scope.querySelectorAll('.thumb-btn').forEach(function (b, i) {
      b.classList.toggle('active', i === idx);
    });
  };

  function initMobileSideMenu(cartApi) {
    const triggers = document.querySelectorAll('.SiSMenuMobile-module_menuButton__21P2q');
    if (!triggers.length) return;

    let backdrop = document.getElementById('cyber-menu-backdrop');
    if (!backdrop) {
      const desktopCatLinks = Array.from(
        document.querySelectorAll('.SideMenu-module_navigation__6ct-4 .SideMenu-module_itemWrapper__v14rv')
      ).slice(0, 10);

      const catHtml = desktopCatLinks.map(function (a) {
        const label = (a.textContent || '').trim();
        const img = a.querySelector('img');
        const iconSrc = img ? img.getAttribute('src') : '';
        const targetHref = /herramienta|campa/i.test(label) ? 'product.html' : 'index.html';
        return (
          '<a href="' + targetHref + '" class="cyber-menu-item">' +
            (iconSrc ? '<img src="' + escapeHtml(iconSrc) + '" alt="" class="cyber-menu-item-icon" />' : '') +
            '<span>' + escapeHtml(label) + '</span>' +
            '<span class="cyber-menu-chevron">›</span>' +
          '</a>'
        );
      }).join('');

      backdrop = document.createElement('div');
      backdrop.id = 'cyber-menu-backdrop';
      backdrop.className = 'cyber-menu-backdrop';
      backdrop.setAttribute('role', 'dialog');
      backdrop.setAttribute('aria-modal', 'true');
      backdrop.setAttribute('aria-label', 'Menú de navegación');
      backdrop.innerHTML =
        '<nav class="cyber-menu-drawer">' +
          '<div class="cyber-menu-header">' +
            '<img src="assets/icons/logo-cybermac.png" alt="Cybermac" class="cyber-menu-logo" />' +
            '<button type="button" class="cyber-menu-close" aria-label="Cerrar menú">' +
              '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path stroke-linecap="round" d="M4 4L20 20M20 4L4 20"/></svg>' +
            '</button>' +
          '</div>' +
          '<div class="cyber-menu-body">' +
            '<div class="cyber-menu-section-title">Accesos rápidos</div>' +
            '<a href="index.html" class="cyber-menu-item is-primary-link"><span>Inicio</span><span class="cyber-menu-chevron">›</span></a>' +
            '<a href="product.html" class="cyber-menu-item is-primary-link"><span>Oferta Cyber Days: Taladro 166 Piezas</span><span class="cyber-menu-chevron">›</span></a>' +
            '<button type="button" id="cyber-menu-open-cart" class="cyber-menu-item is-primary-link"><span>Ver mi carrito</span><span class="cyber-menu-chevron">›</span></button>' +
            '<a href="checkout.html" class="cyber-menu-item is-primary-link"><span>Finalizar compra</span><span class="cyber-menu-chevron">›</span></a>' +
            (catHtml ? '<div class="cyber-menu-section-title" style="margin-top:12px;">Categorías</div>' + catHtml : '') +
          '</div>' +
        '</nav>';
      document.body.appendChild(backdrop);
    }

    function openMenu() {
      backdrop.classList.add('is-open');
      document.body.style.overflow = 'hidden';
    }

    function closeMenu() {
      backdrop.classList.remove('is-open');
      document.body.style.overflow = '';
    }

    triggers.forEach(function (btn) {
      btn.style.cursor = 'pointer';
      btn.setAttribute('role', 'button');
      btn.setAttribute('tabindex', '0');
      btn.setAttribute('aria-label', 'Abrir menú');
      btn.addEventListener('click', function (e) {
        e.preventDefault();
        openMenu();
      });
      btn.addEventListener('keydown', function (e) {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          openMenu();
        }
      });
    });

    const closeBtn = backdrop.querySelector('.cyber-menu-close');
    if (closeBtn) closeBtn.addEventListener('click', closeMenu);
    backdrop.addEventListener('click', function (e) {
      if (e.target === backdrop) closeMenu();
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && backdrop.classList.contains('is-open')) closeMenu();
    });

    const openCartBtn = backdrop.querySelector('#cyber-menu-open-cart');
    if (openCartBtn) {
      openCartBtn.addEventListener('click', function () {
        closeMenu();
        if (cartApi && cartApi.openDrawer) cartApi.openDrawer();
      });
    }
  }

  document.addEventListener('DOMContentLoaded', function () {
    const cartApi = initCartDrawer();
    document.querySelectorAll('.sodimac-desktop-viewport, .sodimac-mobile-viewport').forEach(function (root) {
      initViewportRoot(root, cartApi);
    });
    initMobileSideMenu(cartApi);
  });
})();
