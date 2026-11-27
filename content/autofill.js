(() => {
  if (window.__pilgrimAutofillLoaded) return;
  window.__pilgrimAutofillLoaded = true;

  const TOAST_ID = 'pilgrim-autofill-toast';

  function showToast(message, type = 'info') {
    const existing = document.getElementById(TOAST_ID);
    if (existing) existing.remove();

    const colors = {
      info: { bg: '#1e293b', border: '#3b82f6' },
      success: { bg: '#064e3b', border: '#10b981' },
      warning: { bg: '#78350f', border: '#f59e0b' },
      error: { bg: '#7f1d1d', border: '#ef4444' }
    };
    const palette = colors[type] || colors.info;

    const toast = document.createElement('div');
    toast.id = TOAST_ID;
    toast.textContent = message;
    Object.assign(toast.style, {
      position: 'fixed',
      bottom: '20px',
      right: '20px',
      zIndex: '2147483647',
      background: palette.bg,
      color: '#f8fafc',
      borderLeft: `4px solid ${palette.border}`,
      padding: '12px 16px',
      borderRadius: '8px',
      fontFamily: 'system-ui, -apple-system, Segoe UI, Roboto, sans-serif',
      fontSize: '13px',
      fontWeight: '500',
      boxShadow: '0 10px 25px rgba(0,0,0,0.35)',
      maxWidth: '360px',
      lineHeight: '1.4',
      transition: 'opacity 0.25s ease'
    });

    document.body.appendChild(toast);
    setTimeout(() => {
      toast.style.opacity = '0';
      setTimeout(() => toast.remove(), 260);
    }, 4500);
  }

  function isVisible(el) {
    if (!el) return false;
    if (el.disabled || el.readOnly) return false;
    const style = window.getComputedStyle(el);
    if (style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0') return false;
    const rect = el.getBoundingClientRect();
    return rect.width > 0 && rect.height > 0;
  }

  function setNativeValue(el, value) {
    const strVal = String(value ?? '');
    const tag = el.tagName;
    const isTextLike = tag === 'INPUT' || tag === 'TEXTAREA';

    el.focus();
    el.dispatchEvent(new FocusEvent('focus', { bubbles: true }));
    el.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));

    if (isTextLike && el.type !== 'radio' && el.type !== 'checkbox') {
      try {
        if (typeof el.select === 'function') {
          el.select();
        }
        // Real browser text insertion triggers trusted beforeinput/input for React/MUI
        const inserted = document.execCommand('insertText', false, strVal);
        if (inserted && el.value === strVal) {
          el.dispatchEvent(new Event('change', { bubbles: true }));
          el.dispatchEvent(new FocusEvent('blur', { bubbles: true }));
          el.dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
          return;
        }
      } catch (_e) {
        // Fall back to native setter + React _valueTracker reset below
      }
    }

    const proto =
      tag === 'TEXTAREA'
        ? HTMLTextAreaElement.prototype
        : tag === 'SELECT'
        ? HTMLSelectElement.prototype
        : HTMLInputElement.prototype;

    const prevVal = el.value;
    const descriptor = Object.getOwnPropertyDescriptor(proto, 'value');
    if (descriptor && descriptor.set) {
      descriptor.set.call(el, strVal);
    } else {
      el.value = strVal;
    }

    // Reset React's internal _valueTracker so React detects the change and runs onChange
    if (el._valueTracker) {
      el._valueTracker.setValue(prevVal === strVal ? '' : prevVal);
    }

    if (isTextLike) {
      el.dispatchEvent(
        new InputEvent('input', {
          bubbles: true,
          cancelable: true,
          data: strVal,
          inputType: 'insertText'
        })
      );
    } else {
      el.dispatchEvent(new Event('input', { bubbles: true }));
    }

    el.dispatchEvent(new Event('change', { bubbles: true }));
    el.dispatchEvent(new FocusEvent('blur', { bubbles: true }));
    el.dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
  }

  function sleep(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  function highlightElement(el, enabled) {
    if (!enabled || !el) return;
    const prevOutline = el.style.outline;
    const prevBg = el.style.backgroundColor;
    el.style.outline = '2px solid #10b981';
    el.style.backgroundColor = '#ecfdf5';
    setTimeout(() => {
      el.style.outline = prevOutline;
      el.style.backgroundColor = prevBg;
    }, 1400);
  }

  function getFieldDescriptor(el) {
    const parts = [
      el.name,
      el.id,
      el.placeholder,
      el.getAttribute('aria-label'),
      el.getAttribute('formcontrolname'),
      el.getAttribute('data-field'),
      el.className
    ];

    // Check aria-labelledby (used heavily by Material UI Select/TextField)
    const labelledBy = el.getAttribute('aria-labelledby');
    if (labelledBy) {
      labelledBy.split(/\s+/).forEach((id) => {
        const ref = document.getElementById(id);
        if (ref && ref.textContent) parts.push(ref.textContent);
      });
    }

    // Check associated <label>
    if (el.id) {
      const label = document.querySelector(`label[for="${CSS.escape(el.id)}"]`);
      if (label) parts.push(label.textContent);
    }
    const parentLabel = el.closest('label');
    if (parentLabel) parts.push(parentLabel.textContent);

    // Check MUI FormControl / form-group / ancestor containers (skipping el itself)
    const muiControl = el.closest('.MuiFormControl-root, .form-group, .field, .input-group, td');
    if (muiControl) {
      const lbl = muiControl.querySelector('label, .label, .MuiInputLabel-root, span');
      if (lbl && lbl.textContent && lbl.textContent.length < 60) {
        parts.push(lbl.textContent);
      }
    } else if (el.parentElement && el.parentElement.parentElement) {
      const lbl = el.parentElement.parentElement.querySelector('label, .label');
      if (lbl && lbl.textContent && lbl.textContent.length < 60) {
        parts.push(lbl.textContent);
      }
    }

    return parts.filter(Boolean).join(' ').toLowerCase();
  }

  function matchSelectOption(selectEl, targetValue, aliases = []) {
    const options = Array.from(selectEl.options || []);
    const candidates = [targetValue, ...aliases]
      .filter(Boolean)
      .map((s) => s.toLowerCase().trim());

    for (const candidate of candidates) {
      // Exact match on value or text
      let found = options.find(
        (opt) =>
          opt.value.toLowerCase().trim() === candidate ||
          opt.textContent.toLowerCase().trim() === candidate
      );
      if (found) return found.value;

      // Partial match
      found = options.find(
        (opt) =>
          opt.value.toLowerCase().includes(candidate) ||
          opt.textContent.toLowerCase().includes(candidate)
      );
      if (found) return found.value;
    }
    return null;
  }

  const ID_TYPE_ALIASES = {
    'Aadhaar Card': ['aadhaar', 'aadhar', 'uid', 'aadhaar card', 'aadhar card'],
    'PAN Card': ['pan', 'pan card'],
    'Voter ID': ['voter', 'voter id', 'epic'],
    Passport: ['passport'],
    'Driving License': ['driving', 'driving license', 'driving licence', 'dl']
  };

  function isDropdownControl(el) {
    return (
      el.tagName === 'SELECT' ||
      el.getAttribute('role') === 'combobox' ||
      el.getAttribute('aria-haspopup') === 'listbox' ||
      el.classList.contains('MuiSelect-select')
    );
  }

  function classifyField(desc, tagName, inputType, isDropdown = false) {
    if (inputType === 'hidden' || inputType === 'submit' || inputType === 'button' || inputType === 'file') {
      return null;
    }
    if (desc.includes('captcha') || desc.includes('otp') || desc.includes('card number') || desc.includes('cvv')) {
      return null; // Never touch security/payment fields
    }

    // Check explicit ID Number indicators first (so "Photo ID Number" / "ID Proof No" never maps to idType)
    if (
      desc.includes('id number') ||
      desc.includes('id no') ||
      desc.includes('proof no') ||
      desc.includes('proof number') ||
      desc.includes('document no') ||
      desc.includes('document number') ||
      desc.includes('aadhaar') ||
      desc.includes('aadhar') ||
      desc.includes('passport') ||
      desc.includes('voter') ||
      desc.includes('pan no') ||
      desc.includes('card no')
    ) {
      return isDropdown ? 'idType' : 'idNumber';
    }

    if (
      desc.includes('id type') ||
      desc.includes('proof type') ||
      desc.includes('document type') ||
      (isDropdown && (desc.includes('id proof') || desc.includes('photo id') || desc.includes('proof')))
    ) {
      return 'idType';
    }

    // A non-dropdown text/number input mentioning "photo id" or "id proof" is the ID number field
    if (!isDropdown && (desc.includes('id proof') || desc.includes('photo id'))) {
      return 'idNumber';
    }
    if (desc.includes('gender') || desc.includes('sex')) return 'gender';
    if (desc.includes('age') && !desc.includes('page') && !desc.includes('village')) return 'age';
    if (desc.includes('gothra') || desc.includes('gotra')) return 'gothram';
    if (desc.includes('nakshatra') || desc.includes('star')) return 'nakshatram';
    if (desc.includes('relation')) return 'relation';
    if (desc.includes('mobile') || desc.includes('phone') || desc.includes('contact no')) return 'mobile';
    if (desc.includes('email') || desc.includes('e-mail')) return 'email';
    if (desc.includes('pin') || desc.includes('zip') || desc.includes('postal')) return 'pincode';
    if (desc.includes('city') || desc.includes('town') || desc.includes('district')) return 'city';
    if (desc.includes('state') || desc.includes('province')) return 'state';
    if (desc.includes('country')) return 'country';
    if (desc.includes('address') || desc.includes('street') || desc.includes('door')) return 'address';
    if (
      desc.includes('name') ||
      desc.includes('pilgrim') ||
      desc.includes('devotee') ||
      desc.includes('full name')
    ) {
      return 'name';
    }
    return null;
  }

  async function fillCustomDropdown(el, fieldKey, value, highlight) {
    const candidates = [
      value,
      ...(fieldKey === 'idType' ? ID_TYPE_ALIASES[value] || [] : []),
      ...(fieldKey === 'gender'
        ? String(value).toLowerCase() === 'male'
          ? ['male', 'm']
          : String(value).toLowerCase() === 'female'
          ? ['female', 'f']
          : ['other', 'o', 'transgender']
        : [])
    ]
      .filter(Boolean)
      .map((s) => String(s).toLowerCase().trim());

    const currentText = (el.textContent || '').toLowerCase().trim();
    if (candidates.some((c) => currentText === c || currentText.includes(c))) {
      highlightElement(el, highlight);
      return true;
    }

    el.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true, button: 0 }));
    el.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, cancelable: true, button: 0 }));
    el.click();
    await sleep(160);

    const options = Array.from(document.querySelectorAll('[role="option"], ul[role="listbox"] li')).filter(
      isVisible
    );

    let match = null;
    for (const c of candidates) {
      match =
        options.find((opt) => (opt.textContent || '').toLowerCase().trim() === c) ||
        options.find((opt) => (opt.textContent || '').toLowerCase().includes(c));
      if (match) break;
    }

    if (match) {
      match.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true, button: 0 }));
      match.click();
      await sleep(80);
      highlightElement(el, highlight);
      return true;
    }

    // Close menu if no match found
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    return false;
  }

  async function fillSingleField(el, fieldKey, value, highlight) {
    if (!value && value !== 0) return false;
    const tag = el.tagName;
    const type = (el.type || '').toLowerCase();

    if (
      el.getAttribute('role') === 'combobox' ||
      el.getAttribute('aria-haspopup') === 'listbox' ||
      el.classList.contains('MuiSelect-select')
    ) {
      return fillCustomDropdown(el, fieldKey, value, highlight);
    }

    if (tag === 'SELECT') {
      let matched = null;
      if (fieldKey === 'idType') {
        matched = matchSelectOption(el, value, ID_TYPE_ALIASES[value] || []);
      } else if (fieldKey === 'gender') {
        const g = String(value).toLowerCase();
        const aliases = g === 'male' ? ['m', 'male'] : g === 'female' ? ['f', 'female'] : ['o', 'other', 'transgender'];
        matched = matchSelectOption(el, value, aliases);
      } else {
        matched = matchSelectOption(el, value);
      }
      if (matched !== null) {
        setNativeValue(el, matched);
        highlightElement(el, highlight);
        return true;
      }
      return false;
    }

    if (type === 'radio') {
      const radioVal = (el.value || '').toLowerCase();
      const radioLabel = getFieldDescriptor(el);
      const target = String(value).toLowerCase();
      if (
        radioVal === target ||
        radioVal.startsWith(target[0]) ||
        radioLabel.includes(target)
      ) {
        if (!el.checked) {
          el.click();
          el.dispatchEvent(new Event('change', { bubbles: true }));
        }
        highlightElement(el.closest('label') || el, highlight);
        return true;
      }
      return false;
    }

    setNativeValue(el, value);
    highlightElement(el, highlight);
    return true;
  }

  /**
   * Groups form inputs into pilgrim rows when multiple rows exist,
   * or falls back to sequential occurrence indexing.
   */
  function findPilgrimRows() {
    const rowSelectors = [
      '[data-pilgrim-row]',
      '.pilgrim-row',
      '.pilgrim-card',
      '.passenger-row',
      'tbody tr',
      'fieldset'
    ];

    for (const sel of rowSelectors) {
      const candidates = Array.from(document.querySelectorAll(sel)).filter((row) => {
        const inputs = row.querySelectorAll('input, select');
        return inputs.length >= 2 && isVisible(row);
      });
      if (candidates.length > 0) {
        return candidates;
      }
    }
    return null;
  }

  function isPaymentOrSecurityGate() {
    const bodyText = (document.body?.innerText || '').toLowerCase();
    const hasCaptchaInput = Array.from(document.querySelectorAll('input')).some((el) => {
      if (!isVisible(el)) return false;
      const d = getFieldDescriptor(el);
      return d.includes('captcha') || d.includes('otp');
    });

    if (hasCaptchaInput) {
      return 'CAPTCHA or OTP verification detected on this page.';
    }

    const paymentKeywords = [
      'payment gateway',
      'select payment mode',
      'make payment',
      'pay now',
      'credit card',
      'debit card',
      'net banking',
      'upi id',
      'razorpay',
      'billdesk',
      'paytm'
    ];

    const hasPaymentHeading = paymentKeywords.some((kw) => bodyText.includes(kw));
    const hasCardInput = Array.from(document.querySelectorAll('input')).some((el) => {
      if (!isVisible(el)) return false;
      const d = getFieldDescriptor(el);
      return d.includes('card number') || d.includes('cvv') || d.includes('upi');
    });

    if (hasPaymentHeading || hasCardInput) {
      return 'Payment page detected. Stopped for manual review and payment.';
    }

    return null;
  }

  function findContinueButton() {
    const buttons = Array.from(
      document.querySelectorAll('button, input[type="submit"], input[type="button"], a.btn')
    ).filter(isVisible);

    const blockedWords = ['pay', 'payment', 'cancel', 'back', 'reset', 'clear', 'delete', 'remove', 'logout'];
    const continueWords = ['continue', 'next', 'proceed', 'save & continue', 'submit'];

    for (const word of continueWords) {
      const btn = buttons.find((b) => {
        const text = (b.textContent || b.value || '').toLowerCase().trim();
        if (!text) return false;
        if (blockedWords.some((bw) => text.includes(bw))) return false;
        return text === word || text.includes(word);
      });
      if (btn) return btn;
    }
    return null;
  }

  function getFormControls(root = document) {
    return Array.from(
      root.querySelectorAll(
        'input, select, textarea, [role="combobox"], [aria-haspopup="listbox"], .MuiSelect-select'
      )
    ).filter(isVisible);
  }

  async function autofillForm(profile, settings, mode) {
    if (!profile || !Array.isArray(profile.pilgrims) || profile.pilgrims.length === 0) {
      showToast('No pilgrim profiles found. Open extension Options to add pilgrims.', 'warning');
      return { filledCount: 0, stoppedReason: 'no_profile' };
    }

    const pilgrims = profile.pilgrims;
    const contact = profile.contact || {};
    const highlight = settings?.highlightFilled !== false;
    let filledCount = 0;

    // 1. Fill contact / address fields anywhere on the page
    const allInputs = getFormControls(document);
    const contactKeys = ['mobile', 'email', 'address', 'city', 'state', 'pincode', 'country'];

    for (const el of allInputs) {
      const desc = getFieldDescriptor(el);
      const key = classifyField(desc, el.tagName, (el.type || '').toLowerCase(), isDropdownControl(el));
      if (key && contactKeys.includes(key) && contact[key]) {
        if (await fillSingleField(el, key, contact[key], highlight)) {
          filledCount++;
        }
      }
    }

    // 2. Fill pilgrim rows
    const rows = findPilgrimRows();
    if (rows && rows.length > 0) {
      for (let idx = 0; idx < rows.length; idx++) {
        const pilgrim = pilgrims[idx];
        if (!pilgrim) continue;
        const rowInputs = getFormControls(rows[idx]);
        for (const el of rowInputs) {
          const desc = getFieldDescriptor(el);
          const key = classifyField(desc, el.tagName, (el.type || '').toLowerCase(), isDropdownControl(el));
          if (key && !contactKeys.includes(key) && pilgrim[key] !== undefined) {
            if (await fillSingleField(el, key, pilgrim[key], highlight)) {
              filledCount++;
            }
          }
        }
      }
    } else {
      // Fallback: count occurrences of each pilgrim field key sequentially
      const occurrenceIndex = {};
      for (const el of allInputs) {
        const desc = getFieldDescriptor(el);
        const key = classifyField(desc, el.tagName, (el.type || '').toLowerCase(), isDropdownControl(el));
        if (!key || contactKeys.includes(key)) continue;

        const idx = occurrenceIndex[key] || 0;
        const pilgrim = pilgrims[idx];
        if (pilgrim && pilgrim[key] !== undefined) {
          if (await fillSingleField(el, key, pilgrim[key], highlight)) {
            filledCount++;
          }
        }
        // Only advance occurrence index for non-radio or once per radio group
        if ((el.type || '').toLowerCase() !== 'radio') {
          occurrenceIndex[key] = idx + 1;
        }
      }
    }

    const showMsg = settings?.showToast !== false;

    if (mode === 'fill_continue') {
      const gateReason = isPaymentOrSecurityGate();
      if (gateReason) {
        if (showMsg) {
          showToast(`Filled ${filledCount} fields. ${gateReason}`, 'warning');
        }
        return { filledCount, stoppedReason: gateReason };
      }

      const delay = Number(settings?.autoContinueDelayMs ?? 600);
      setTimeout(() => {
        const continueBtn = findContinueButton();
        if (continueBtn) {
          if (showMsg) {
            showToast(`Filled ${filledCount} fields. Continuing to next step...`, 'success');
          }
          continueBtn.click();
        } else if (showMsg) {
          showToast(`Filled ${filledCount} fields. No Continue button found—please review.`, 'info');
        }
      }, delay);
    } else if (showMsg) {
      showToast(
        filledCount > 0
          ? `Filled ${filledCount} fields using "${profile.name}".`
          : 'No matching pilgrim form fields found on this page.',
        filledCount > 0 ? 'success' : 'warning'
      );
    }

    return { filledCount, stoppedReason: null };
  }

  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (msg && msg.type === 'RUN_AUTOFILL') {
      autofillForm(msg.profile, msg.settings, msg.mode || 'fill_only').then((result) => {
        sendResponse({ ok: true, ...result });
      });
      return true;
    }
    return false;
  });
})();

