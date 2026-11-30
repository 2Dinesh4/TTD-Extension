(() => {
  if (window.__pilgrimAutofillLoaded) return;
  window.__pilgrimAutofillLoaded = true;

  /* ───────────────────────── TOAST ───────────────────────── */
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
      position: 'fixed', bottom: '20px', right: '20px', zIndex: '2147483647',
      background: palette.bg, color: '#f8fafc', borderLeft: `4px solid ${palette.border}`,
      padding: '12px 16px', borderRadius: '8px',
      fontFamily: 'system-ui, -apple-system, Segoe UI, Roboto, sans-serif',
      fontSize: '13px', fontWeight: '500', boxShadow: '0 10px 25px rgba(0,0,0,0.35)',
      maxWidth: '360px', lineHeight: '1.4', transition: 'opacity 0.25s ease'
    });
    document.body.appendChild(toast);
    setTimeout(() => { toast.style.opacity = '0'; setTimeout(() => toast.remove(), 260); }, 4500);
  }

  /* ───────────────────── HELPERS ─────────────────────── */
  function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }

  function isVisible(el) {
    if (!el) return false;
    if (el.closest && (el.closest('#pilgrim-autofill-widget') || el.closest('#pilgrim-autofill-toast'))) {
      return false;
    }
    if (el.disabled || el.getAttribute('aria-hidden') === 'true') return false;
    if (el.tagName === 'INPUT' && el.tabIndex === -1) return false;
    const style = window.getComputedStyle(el);
    if (style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0') return false;
    const rect = el.getBoundingClientRect();
    return rect.width >= 4 && rect.height >= 4;
  }

  function highlightElement(el, enabled) {
    if (!enabled || !el) return;
    const prev = { outline: el.style.outline, bg: el.style.backgroundColor };
    el.style.outline = '2px solid #10b981';
    el.style.backgroundColor = '#ecfdf5';
    setTimeout(() => { el.style.outline = prev.outline; el.style.backgroundColor = prev.bg; }, 1500);
  }

  /* ─────────── SET VALUE (React/Angular/MUI compatible) ─────────── */
  function setNativeValue(el, value) {
    const strVal = String(value ?? '');
    const tag = el.tagName;

    el.focus();
    el.dispatchEvent(new FocusEvent('focus', { bubbles: true }));
    el.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));

    // For text inputs: use execCommand for trusted events
    if ((tag === 'INPUT' || tag === 'TEXTAREA') && el.type !== 'radio' && el.type !== 'checkbox') {
      try {
        if (typeof el.select === 'function') el.select();
        const inserted = document.execCommand('insertText', false, strVal);
        if (inserted && el.value === strVal) {
          el.dispatchEvent(new Event('change', { bubbles: true }));
          el.dispatchEvent(new FocusEvent('blur', { bubbles: true }));
          el.dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
          return;
        }
      } catch (_) {}
    }

    // Fallback: native setter + React _valueTracker reset
    const proto = tag === 'TEXTAREA' ? HTMLTextAreaElement.prototype
      : tag === 'SELECT' ? HTMLSelectElement.prototype
      : HTMLInputElement.prototype;

    const prevVal = el.value;
    const descriptor = Object.getOwnPropertyDescriptor(proto, 'value');
    if (descriptor && descriptor.set) {
      descriptor.set.call(el, strVal);
    } else {
      el.value = strVal;
    }

    // Reset React's _valueTracker so React sees the change
    if (el._valueTracker) {
      el._valueTracker.setValue(prevVal === strVal ? '' : prevVal);
    }

    if (tag === 'INPUT' || tag === 'TEXTAREA') {
      el.dispatchEvent(new InputEvent('input', { bubbles: true, cancelable: true, data: strVal, inputType: 'insertText' }));
    } else {
      el.dispatchEvent(new Event('input', { bubbles: true }));
    }
    el.dispatchEvent(new Event('change', { bubbles: true }));
    el.dispatchEvent(new FocusEvent('blur', { bubbles: true }));
    el.dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
  }

  /* ─────────── SELECT DROPDOWN (native <select>) ─────────── */
  function fillNativeSelect(selectEl, targetValue, aliases) {
    const options = Array.from(selectEl.options || []);
    const candidates = [targetValue, ...aliases].filter(Boolean).map(s => s.toLowerCase().trim());

    for (const candidate of candidates) {
      let found = options.find(o => o.value.toLowerCase().trim() === candidate || o.textContent.toLowerCase().trim() === candidate);
      if (!found) found = options.find(o => o.value.toLowerCase().includes(candidate) || o.textContent.toLowerCase().includes(candidate));
      if (found) {
        selectEl.value = found.value;
        // Reset React _valueTracker
        if (selectEl._valueTracker) selectEl._valueTracker.setValue('');
        selectEl.dispatchEvent(new Event('input', { bubbles: true }));
        selectEl.dispatchEvent(new Event('change', { bubbles: true }));
        selectEl.dispatchEvent(new FocusEvent('blur', { bubbles: true }));
        return true;
      }
    }
    return false;
  }

  /* ─────── CUSTOM DROPDOWN (MUI/React/Tailwind/Custom Input) ─────── */
  function findVisibleDropdownOptions(triggerEl, knownTextsBefore = null) {
    const ariaSelectors = [
      '[role="option"]',
      '[role="listbox"] li',
      '.MuiMenu-list li',
      '.MuiAutocomplete-option',
      '.dropdown-menu li'
    ];
    let options = Array.from(document.querySelectorAll(ariaSelectors.join(', '))).filter((node) => {
      if (node.closest('#pilgrim-autofill-widget') || node.closest('#pilgrim-autofill-toast')) return false;
      const rect = node.getBoundingClientRect();
      return rect.width > 0 && rect.height > 0 && window.getComputedStyle(node).display !== 'none';
    });

    // Check newly-appeared elements anywhere in document (or inside the field's container)
    if (options.length === 0 && knownTextsBefore) {
      options = Array.from(document.querySelectorAll('li, div, span, p, a, button')).filter((node) => {
        if (knownTextsBefore.has(node)) return false;
        if (triggerEl === node || triggerEl.contains(node)) return false;
        if (node.closest('#pilgrim-autofill-widget') || node.closest('#pilgrim-autofill-toast')) return false;
        if (node.children.length > 2) return false;
        const rect = node.getBoundingClientRect();
        if (rect.width <= 0 || rect.height <= 0) return false;
        const txt = (node.textContent || '').trim();
        return txt.length > 0 && txt.length < 60;
      });
    }

    // Also check inside triggerEl's immediate wrapper/parent for hidden-until-open dropdown items
    if (options.length === 0) {
      const wrap = triggerEl.parentElement?.parentElement || triggerEl.parentElement;
      if (wrap) {
        options = Array.from(wrap.querySelectorAll('li, option, div, span, p, a, button')).filter((node) => {
          if (triggerEl === node || triggerEl.contains(node)) return false;
          if (node.children.length > 1) return false;
          const rect = node.getBoundingClientRect();
          if (rect.width <= 0 || rect.height <= 0) return false;
          const txt = (node.textContent || '').trim();
          return txt.length > 0 && txt.length < 60;
        });
      }
    }
    return options;
  }

  function snapshotVisibleOptionCandidates() {
    const set = new Set();
    document.querySelectorAll('li, div, span, p, a, button').forEach((node) => {
      const style = window.getComputedStyle(node);
      if (style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0') return;
      const rect = node.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) set.add(node);
    });
    return set;
  }

  function optionMatchesCandidate(opt, candidate) {
    const txt = (opt.textContent || '').toLowerCase().trim();
    const dataVal = (opt.getAttribute('data-value') || '').toLowerCase().trim();
    const c = String(candidate || '').toLowerCase().trim();
    if (!c) return false;
    if (txt === c || dataVal === c) return true;
    if (c.length <= 2) return false;
    const escaped = c.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const re = new RegExp(`\\b${escaped}\\b`, 'i');
    return re.test(txt) || re.test(dataVal);
  }

  async function fillCustomDropdown(el, candidates, highlight) {
    const currentText = (el.value || el.textContent || '').toLowerCase().trim();
    if (
      candidates.some((c) => {
        if (c.length <= 2) return currentText === c;
        const escaped = c.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        return new RegExp(`\\b${escaped}\\b`, 'i').test(currentText);
      })
    ) {
      highlightElement(el, highlight);
      return true;
    }

    // Standard DOM click check for standard ARIA/MUI dropdowns (non-isTrusted-gated pages)
    const beforeSnapshot = snapshotVisibleOptionCandidates();
    el.click();
    await sleep(120);
    const options = findVisibleDropdownOptions(el, beforeSnapshot);
    let match = null;
    for (const c of candidates) {
      match =
        options.find((o) => (o.textContent || '').toLowerCase().trim() === c) ||
        options.find((o) => optionMatchesCandidate(o, c));
      if (match) break;
    }

    if (match) {
      match.scrollIntoView({ block: 'nearest' });
      match.click();
      await sleep(80);
      highlightElement(el, highlight);
      return true;
    }

    return false;
  }

  /* ───────────────── FIELD LABEL DETECTION ───────────────── */
  function getFieldLabel(el) {
    const parts = [
      el.name,
      el.id,
      el.placeholder,
      el.getAttribute('aria-label'),
      el.getAttribute('formcontrolname'),
      el.getAttribute('data-field'),
      el.className
    ];

    const lblBy = el.getAttribute('aria-labelledby');
    if (lblBy) {
      lblBy.split(/\s+/).forEach((id) => {
        const ref = document.getElementById(id);
        if (ref) parts.push(ref.textContent);
      });
    }

    if (el.id) {
      const lbl = document.querySelector(`label[for="${CSS.escape(el.id)}"]`);
      if (lbl) parts.push(lbl.textContent);
    }
    const parentLabel = el.closest('label');
    if (parentLabel) parts.push(parentLabel.textContent);

    // Check immediate previous sibling or parent's previous sibling (common in stacked forms)
    [el.previousElementSibling, el.parentElement?.previousElementSibling].forEach((sib) => {
      if (sib && sib.textContent && sib.textContent.trim().length > 1 && sib.textContent.length < 70) {
        if (!sib.querySelector('input, select, textarea')) {
          parts.push(sib.textContent);
        }
      }
    });

    // Check closest form-control container first
    const muiRoot = el.closest('.MuiFormControl-root, .MuiTextField-root, .form-group, .field, .input-group, td');
    if (muiRoot) {
      const labels = muiRoot.querySelectorAll('label, .MuiInputLabel-root, .label, legend');
      labels.forEach((l) => {
        if (l.textContent && l.textContent.length < 80) parts.push(l.textContent);
      });
    }

    // Walk up single-control ancestors (ignoring aria-hidden inputs like MuiSelect-nativeInput)
    let cur = el.parentElement;
    for (let depth = 0; depth < 5 && cur; depth++) {
      const visibleControlsInCur = Array.from(
        cur.querySelectorAll(
          'input:not([type="hidden"]):not([aria-hidden="true"]):not([tabindex="-1"]), select, textarea, [role="combobox"], [aria-haspopup="listbox"], .MuiSelect-select'
        )
      ).filter((c) => c === el || isVisible(c));

      if (visibleControlsInCur.length > 1) break;

      const labelsInCur = cur.querySelectorAll('label, .MuiInputLabel-root, .label, legend');
      if (labelsInCur.length > 1) break;
      if (labelsInCur.length === 1 && /[a-zA-Z]{2,}/.test(labelsInCur[0].textContent)) {
        parts.push(labelsInCur[0].textContent);
        break;
      }

      const fallbackSpan = Array.from(cur.querySelectorAll('span, p, div')).find((node) => {
        if (el.contains(node) || node.contains(el)) return false;
        if (node.classList.contains('MuiFormHelperText-root')) return false;
        if (node.querySelector('input, select, textarea, [role="combobox"]')) return false;
        const txt = (node.textContent || '').trim();
        return /[a-zA-Z]{2,}/.test(txt) && txt.length < 60;
      });
      if (fallbackSpan) {
        parts.push(fallbackSpan.textContent);
        // Do not break on fallbackSpan unless we haven't checked a higher <label>; keep scanning up
      }
      cur = cur.parentElement;
    }

    return parts.filter(Boolean).join(' ').toLowerCase();
  }

  /* ───────────── FIELD CLASSIFIER ───────────── */
  const ID_TYPE_ALIASES = {
    'Aadhaar Card': ['aadhaar', 'aadhar', 'uid', 'aadhaar card', 'aadhar card'],
    'PAN Card': ['pan', 'pan card'],
    'Voter ID': ['voter', 'voter id', 'epic'],
    'Passport': ['passport'],
    'Driving License': ['driving', 'driving license', 'driving licence', 'dl']
  };

  function classifyField(label, el) {
    const type = (el.type || '').toLowerCase();
    if (['hidden', 'submit', 'button', 'file'].includes(type)) return null;
    if (label.includes('captcha') || label.includes('otp') || label.includes('card number') || label.includes('cvv')) return null;

    const isSelect = el.tagName === 'SELECT' || el.getAttribute('role') === 'combobox' || 
                     el.getAttribute('aria-haspopup') === 'listbox' || el.getAttribute('aria-haspopup') === 'true' ||
                     el.classList.contains('MuiSelect-select') ||
                     (el.tagName !== 'INPUT' && el.tagName !== 'TEXTAREA');

    // --- Photo ID Type (must check photoidtype / idtype BEFORE generic photo id!) ---
    if (
      label.includes('photoidtype') ||
      label.includes('idtype') ||
      label.includes('id_type') ||
      label.includes('id type') ||
      label.includes('proof type') ||
      label.includes('document type')
    ) {
      return 'idType';
    }

    // --- Photo ID Number ---
    if (
      label.includes('photoidnumber') ||
      label.includes('idnumber') ||
      label.includes('id_number') ||
      label.includes('photo id number') ||
      label.includes('photo id card number') ||
      label.includes('id card number') ||
      label.includes('id number') ||
      label.includes('id no') ||
      label.includes('proof no') ||
      label.includes('proof number')
    ) {
      return 'idNumber';
    }

    // If it's a dropdown mentioning photo/id/proof → it's the ID Type selector
    if (isSelect && (label.includes('photo id') || label.includes('id proof') || label.includes('proof'))) return 'idType';

    // Non-dropdown text field mentioning photo id / id proof → ID number
    if (!isSelect && (label.includes('photo id') || label.includes('id proof'))) return 'idNumber';
    
    // ID keywords in non-dropdown → idNumber
    if (!isSelect && (label.includes('aadhaar') || label.includes('aadhar') || label.includes('passport') || label.includes('pan no') || label.includes('voter'))) return 'idNumber';

    if (label.includes('gender') || label.includes('sex')) return 'gender';
    if (label.includes('dob') || label.includes('date of birth') || label.includes('birth date')) return 'dob';
    if (label.includes('age') && !label.includes('page') && !label.includes('village') && !label.includes('message')) return 'age';
    if (label.includes('gothra') || label.includes('gotra')) return 'gothram';
    if (label.includes('nakshatra') || label.includes('star')) return 'nakshatram';
    if (label.includes('relation')) return 'relation';
    if (label.includes('mobile') || label.includes('phone') || label.includes('contact no')) return 'mobile';
    if (label.includes('email') || label.includes('e-mail')) return 'email';
    if (label.includes('pin') || label.includes('zip') || label.includes('postal')) return 'pincode';
    if (label.includes('city') || label.includes('town') || label.includes('district')) return 'city';
    if (label.includes('state') || label.includes('province')) return 'state';
    if (label.includes('country')) return 'country';
    if (label.includes('address') || label.includes('street') || label.includes('door') || label.includes('house') || label.includes('flat') || label.includes('locality') || label.includes('village')) return 'address';
    if (label.includes('name') || label.includes('pilgrim') || label.includes('devotee')) return 'name';

    return null;
  }

  /* ───────── FILL A SINGLE FIELD ───────── */
  async function fillField(el, fieldKey, pilgrim, contact, highlight) {
    const isSelect = el.tagName === 'SELECT';
    const isRadio = (el.type || '').toLowerCase() === 'radio';
    // Treat gender and idType fields as custom dropdowns even when rendered as <input class="floating-input">
    const isCustomDropdown =
      !isSelect &&
      !isRadio &&
      (el.getAttribute('role') === 'combobox' ||
        el.getAttribute('aria-haspopup') === 'listbox' ||
        el.getAttribute('aria-haspopup') === 'true' ||
        el.classList.contains('MuiSelect-select') ||
        (el.tagName !== 'INPUT' && el.tagName !== 'TEXTAREA') ||
        fieldKey === 'gender' ||
        fieldKey === 'idType');

    let value = null;
    let aliases = [];

    switch (fieldKey) {
      case 'name': value = pilgrim?.name; break;
      case 'age': value = pilgrim?.age; break;
      case 'dob': value = pilgrim?.dob; break;
      case 'gender':
        value = pilgrim?.gender;
        const g = String(value || '').toLowerCase();
        aliases = g === 'male' ? ['male', 'm'] : g === 'female' ? ['female', 'f'] : ['other', 'o', 'transgender'];
        break;
      case 'idType':
        value = pilgrim?.idType;
        aliases = ID_TYPE_ALIASES[value] || [];
        break;
      case 'idNumber': value = pilgrim?.idNumber; break;
      case 'gothram': value = pilgrim?.gothram; break;
      case 'nakshatram': value = pilgrim?.nakshatram; break;
      case 'relation': value = pilgrim?.relation; break;
      case 'mobile': value = contact?.mobile; break;
      case 'email': value = contact?.email; break;
      case 'address': value = contact?.address; break;
      case 'city': value = contact?.city; break;
      case 'state': value = contact?.state; break;
      case 'pincode': value = contact?.pincode; break;
      case 'country': value = contact?.country; break;
      default: return false;
    }

    if (!value && value !== 0) return false;

    // Handle radio buttons
    if (isRadio) {
      const radioVal = (el.value || '').toLowerCase();
      const target = String(value).toLowerCase();
      const allAliases = [target, ...aliases];
      if (allAliases.some(a => radioVal === a || radioVal.startsWith(a[0]))) {
        if (!el.checked) { el.click(); el.dispatchEvent(new Event('change', { bubbles: true })); }
        highlightElement(el.closest('label') || el, highlight);
        return true;
      }
      return false;
    }

    // Handle native <select>
    if (isSelect) {
      const filled = fillNativeSelect(el, String(value), aliases);
      if (filled) highlightElement(el, highlight);
      return filled;
    }

    // Handle custom dropdown
    if (isCustomDropdown) {
      const candidates = [String(value), ...aliases].filter(Boolean).map(s => s.toLowerCase().trim());
      return fillCustomDropdown(el, candidates, highlight);
    }

    // Handle DOB field
    if (fieldKey === 'dob') {
      const dobVal = (el.type || '').toLowerCase() === 'date' ? value : formatDob(value);
      setNativeValue(el, dobVal);
      highlightElement(el, highlight);
      return true;
    }

    // Handle regular text/number input
    setNativeValue(el, value);
    highlightElement(el, highlight);
    return true;
  }

  function formatDob(dobStr) {
    if (!dobStr) return '';
    const parts = String(dobStr).split('-');
    if (parts.length === 3 && parts[0].length === 4) return `${parts[2]}/${parts[1]}/${parts[0]}`;
    return dobStr;
  }

  /* ────────── FIND PILGRIM ROWS ────────── */
  function findPilgrimRows(root) {
    const selectors = ['[data-pilgrim-row]', '.pilgrim-row', '.pilgrim-card', '.passenger-row', 'tbody tr', 'fieldset'];
    for (const sel of selectors) {
      const rows = Array.from(root.querySelectorAll(sel)).filter(r => {
        const inputs = r.querySelectorAll('input, select');
        return inputs.length >= 2 && isVisible(r);
      });
      if (rows.length > 0) return rows;
    }
    return null;
  }

  /* ────────── CONSENT CHECKBOXES ────────── */
  function autoCheckConsent(root, highlight) {
    let checked = 0;
    const boxes = Array.from(root.querySelectorAll('input[type="checkbox"]')).filter(isVisible);
    for (const box of boxes) {
      if (box.checked) continue;
      const label = getFieldLabel(box);
      if (label.includes('agree') || label.includes('accept') || label.includes('terms') ||
          label.includes('condition') || label.includes('declar') || label.includes('confirm') ||
          label.includes('i have read')) {
        box.click();
        box.dispatchEvent(new Event('change', { bubbles: true }));
        highlightElement(box.closest('label') || box, highlight);
        checked++;
      }
    }
    return checked;
  }

  /* ────────── PAYMENT/CAPTCHA GATE ────────── */
  function isSecurityGate() {
    const bodyText = (document.body?.innerText || '').toLowerCase();
    const inputs = Array.from(document.querySelectorAll('input')).filter(isVisible);
    if (inputs.some(el => { const l = getFieldLabel(el); return l.includes('captcha') || l.includes('otp'); })) {
      return 'CAPTCHA or OTP detected. Stopped for manual entry.';
    }
    const payKw = ['payment gateway', 'select payment mode', 'make payment', 'pay now', 'credit card', 'debit card', 'net banking', 'upi id', 'razorpay', 'billdesk', 'paytm'];
    if (payKw.some(k => bodyText.includes(k)) || inputs.some(el => { const l = getFieldLabel(el); return l.includes('card number') || l.includes('cvv') || l.includes('upi'); })) {
      return 'Payment page detected. Stopped for manual review.';
    }
    return null;
  }

  /* ────────── FIND CONTINUE BUTTON ────────── */
  function findContinueBtn() {
    const btns = Array.from(document.querySelectorAll('button, input[type="submit"], input[type="button"], a.btn')).filter(isVisible);
    const blocked = ['pay', 'payment', 'cancel', 'back', 'reset', 'clear', 'delete', 'remove', 'logout'];
    const good = ['continue', 'next', 'proceed', 'save & continue', 'submit'];
    for (const word of good) {
      const btn = btns.find(b => {
        const txt = (b.textContent || b.value || '').toLowerCase().trim();
        if (!txt || blocked.some(bw => txt.includes(bw))) return false;
        return txt === word || txt.includes(word);
      });
      if (btn) return btn;
    }
    return null;
  }

  /* ═══════════════════ MAIN AUTOFILL ═══════════════════ */
  async function autofillForm(profile, settings, mode) {
    if (!profile || !Array.isArray(profile.pilgrims) || profile.pilgrims.length === 0) {
      showToast('No pilgrim profiles found. Open extension Options to add pilgrims.', 'warning');
      return { filledCount: 0, stoppedReason: 'no_profile' };
    }

    // Detect modal/dialog popup
    const dialogs = Array.from(document.querySelectorAll('[role="dialog"], [aria-modal="true"], .MuiDialog-root, .modal.show')).filter(isVisible);
    const scopeRoot = dialogs.length > 0 ? dialogs[dialogs.length - 1] : document;

    const pilgrims = profile.pilgrims;
    const contact = profile.contact || {};
    const highlight = settings?.highlightFilled !== false;
    let filledCount = 0;

    const controlSelector =
      'input, select, textarea, [role="combobox"], [aria-haspopup="listbox"], [aria-haspopup="true"], .MuiSelect-select';
    const isDropdownEl = (el) =>
      el.tagName === 'SELECT' ||
      el.getAttribute('role') === 'combobox' ||
      el.getAttribute('aria-haspopup') === 'listbox' ||
      el.getAttribute('aria-haspopup') === 'true' ||
      el.classList.contains('MuiSelect-select');

    const standardControls = Array.from(scopeRoot.querySelectorAll(controlSelector)).filter(isVisible);

    // Also include custom non-ARIA dropdown buttons/divs for Gender / Photo ID Proof
    const customDropdowns = Array.from(
      scopeRoot.querySelectorAll('button, [tabindex="0"], div[class*="select" i]')
    ).filter((el) => {
      if (standardControls.includes(el) || !isVisible(el)) return false;
      const txt = (el.textContent || '').toLowerCase().trim();
      if (txt.length > 40) return false;
      const label = getFieldLabel(el);
      return label.includes('gender') || label.includes('photo id') || label.includes('id proof');
    });

    const allControls = [...standardControls, ...customDropdowns];
    const contactKeys = ['mobile', 'email', 'address', 'city', 'state', 'pincode', 'country'];

    async function fillControlList(controls, fixedPilgrim = null) {
      const occ = {};
      const dropdownQueue = [];

      // Pass 1: Fill text/date/radio inputs first so dropdown backdrops don't interfere
      for (const el of controls) {
        const label = getFieldLabel(el);
        const key = classifyField(label, el);
        console.info('[PilgrimAutofill] Control:', el.tagName, el.className, '| Label:', label, '| Key:', key);
        if (!key) continue;

        const idx = occ[key] || 0;
        const pilgrim = fixedPilgrim || (contactKeys.includes(key) ? null : (pilgrims[idx] || pilgrims[0]));

        if (isDropdownEl(el) || customDropdowns.includes(el) || key === 'gender' || key === 'idType') {
          dropdownQueue.push({ el, key, pilgrim });
        } else {
          if (await fillField(el, key, pilgrim, contact, highlight)) filledCount++;
        }

        if ((el.type || '').toLowerCase() !== 'radio') {
          occ[key] = idx + 1;
        }
      }

      // Pass 2: Fill dropdowns sequentially
      for (const item of dropdownQueue) {
        if (await fillField(item.el, item.key, item.pilgrim, contact, highlight)) filledCount++;
      }

      // Pass 3: Re-query DOM after dropdowns change (e.g. Photo Id Number enables after ID Proof is chosen)
      if (dropdownQueue.length > 0) {
        await sleep(150);
        const freshControls = Array.from(scopeRoot.querySelectorAll(controlSelector)).filter(isVisible);
        const postOcc = {};
        for (const el of freshControls) {
          if (isDropdownEl(el) || (el.type || '').toLowerCase() === 'radio') continue;
          const label = getFieldLabel(el);
          const key = classifyField(label, el);
          if (!key || key === 'gender' || key === 'idType') continue;
          const idx = postOcc[key] || 0;
          postOcc[key] = idx + 1;
          if (!String(el.value || '').trim()) {
            const pilgrim = fixedPilgrim || (contactKeys.includes(key) ? null : (pilgrims[idx] || pilgrims[0]));
            if (await fillField(el, key, pilgrim, contact, highlight)) filledCount++;
          }
        }
      }
    }

    // Try structured pilgrim rows first
    const rows = findPilgrimRows(scopeRoot);
    if (rows && rows.length > 0) {
      for (let idx = 0; idx < rows.length; idx++) {
        const pilgrim = pilgrims[idx];
        if (!pilgrim) continue;
        const rowControls = Array.from(rows[idx].querySelectorAll(controlSelector)).filter(isVisible);
        await fillControlList(rowControls, pilgrim);
      }
    } else {
      await fillControlList(allControls);
    }

    // Fill any remaining contact fields not in pilgrim rows
    for (const el of allControls) {
      const label = getFieldLabel(el);
      const key = classifyField(label, el);
      if (key && contactKeys.includes(key) && contact[key]) {
        const currentVal = (el.value || '').trim();
        if (!currentVal) {
          if (await fillField(el, key, null, contact, highlight)) filledCount++;
        }
      }
    }

    // Auto-check consent checkboxes
    filledCount += autoCheckConsent(scopeRoot, highlight);

    const showMsg = settings?.showToast !== false;

    if (mode === 'fill_continue') {
      const gate = isSecurityGate();
      if (gate) {
        if (showMsg) showToast(`Filled ${filledCount} fields. ${gate}`, 'warning');
        return { filledCount, stoppedReason: gate };
      }
      const delay = Number(settings?.autoContinueDelayMs ?? 600);
      setTimeout(() => {
        const btn = findContinueBtn();
        if (btn) {
          if (showMsg) showToast(`Filled ${filledCount} fields. Continuing...`, 'success');
          btn.click();
        } else if (showMsg) {
          showToast(`Filled ${filledCount} fields. No Continue button found.`, 'info');
        }
      }, delay);
    } else if (showMsg) {
      showToast(
        filledCount > 0 ? `⚡ Filled ${filledCount} fields using "${profile.name}".` : 'No matching fields found on this page.',
        filledCount > 0 ? 'success' : 'warning'
      );
    }

    return { filledCount, stoppedReason: null };
  }

  /* ═══════════════ FLOATING WIDGET ═══════════════ */
  const WIDGET_ID = 'pilgrim-autofill-widget';

  function createFloatingWidget() {
    if (document.getElementById(WIDGET_ID)) return;

    const widget = document.createElement('div');
    widget.id = WIDGET_ID;
    widget.innerHTML = `
      <style>
        #${WIDGET_ID} {
          position: fixed; bottom: 80px; right: 16px; z-index: 2147483646;
          font-family: system-ui, -apple-system, Segoe UI, Roboto, sans-serif;
          user-select: none;
        }
        #${WIDGET_ID} .pw-panel {
          background: #fff; border: 1px solid #e2e8f0; border-radius: 14px;
          box-shadow: 0 12px 40px rgba(0,0,0,0.18); width: 260px; overflow: hidden;
          display: none; flex-direction: column;
        }
        #${WIDGET_ID} .pw-panel.open { display: flex; }
        #${WIDGET_ID} .pw-header {
          background: linear-gradient(135deg, #312e81 0%, #5b21b6 65%, #b45309 100%);
          color: #fff; padding: 10px 14px; display: flex; align-items: center; justify-content: space-between;
        }
        #${WIDGET_ID} .pw-header h3 { margin: 0; font-size: 13px; font-weight: 700; }
        #${WIDGET_ID} .pw-header small { font-size: 10px; color: #fde68a; display: block; }
        #${WIDGET_ID} .pw-close { background: none; border: none; color: #fff; font-size: 18px; cursor: pointer; padding: 0 2px; }
        #${WIDGET_ID} .pw-body { padding: 10px 14px; display: flex; flex-direction: column; gap: 8px; }
        #${WIDGET_ID} .pw-profile-select { width: 100%; padding: 7px 8px; border: 1px solid #cbd5e1; border-radius: 7px; font-size: 12px; }
        #${WIDGET_ID} .pw-pilgrim-preview { font-size: 11px; color: #475569; max-height: 80px; overflow-y: auto; display: flex; flex-direction: column; gap: 3px; }
        #${WIDGET_ID} .pw-pilgrim-row { background: #f1f5f9; padding: 4px 8px; border-radius: 5px; display: flex; justify-content: space-between; align-items: center; }
        #${WIDGET_ID} .pw-pilgrim-row .pw-copy { background: #e2e8f0; border: none; border-radius: 3px; padding: 1px 5px; font-size: 10px; cursor: pointer; color: #1e293b; }
        #${WIDGET_ID} .pw-pilgrim-row .pw-copy:hover { background: #cbd5e1; }
        #${WIDGET_ID} .pw-actions { display: flex; flex-direction: column; gap: 6px; }
        #${WIDGET_ID} .pw-btn { width: 100%; padding: 9px; border: none; border-radius: 8px; font-size: 12px; font-weight: 700; cursor: pointer; display: flex; align-items: center; justify-content: space-between; }
        #${WIDGET_ID} .pw-btn-fill { background: #0f172a; color: #fff; }
        #${WIDGET_ID} .pw-btn-fill:hover { background: #1e293b; }
        #${WIDGET_ID} .pw-btn-turbo { background: linear-gradient(135deg, #2563eb, #7c3aed); color: #fff; }
        #${WIDGET_ID} .pw-btn-turbo:hover { background: linear-gradient(135deg, #1d4ed8, #6d28d9); }
        #${WIDGET_ID} .pw-toggle-row { display: flex; align-items: center; gap: 6px; font-size: 11px; color: #312e81; font-weight: 600; }
        #${WIDGET_ID} .pw-toggle-row input { accent-color: #4f46e5; }
        #${WIDGET_ID} .pw-fab {
          width: 50px; height: 50px; border-radius: 50%; border: none; cursor: pointer;
          background: linear-gradient(135deg, #312e81 0%, #5b21b6 65%, #b45309 100%);
          color: #fff; font-size: 22px; font-weight: 900;
          box-shadow: 0 6px 20px rgba(49, 46, 129, 0.45);
          display: flex; align-items: center; justify-content: center;
          margin-left: auto; margin-top: 8px; transition: transform 0.15s ease;
        }
        #${WIDGET_ID} .pw-fab:hover { transform: scale(1.08); }
        #${WIDGET_ID} .pw-status { font-size: 11px; padding: 5px 8px; border-radius: 6px; display: none; }
        #${WIDGET_ID} .pw-status.show { display: block; }
        #${WIDGET_ID} .pw-status.ok { background: #ecfdf5; color: #065f46; }
        #${WIDGET_ID} .pw-status.err { background: #fef2f2; color: #991b1b; }
      </style>
      <div class="pw-panel" id="pw-panel">
        <div class="pw-header">
          <div><h3>⚡ Pilgrim Autofill</h3><small>Free TTD Super Helper</small></div>
          <button class="pw-close" id="pw-close">×</button>
        </div>
        <div class="pw-body">
          <select class="pw-profile-select" id="pw-profile-select"></select>
          <div class="pw-pilgrim-preview" id="pw-pilgrim-preview"></div>
          <div class="pw-actions">
            <button class="pw-btn pw-btn-fill" id="pw-fill-only">Fill Only <span style="font-size:10px;opacity:0.7">Alt+A</span></button>
            <button class="pw-btn pw-btn-turbo" id="pw-fill-continue">⚡ Fill & Auto Continue <span style="font-size:10px;opacity:0.7">Alt+Shift+A</span></button>
          </div>
          <label class="pw-toggle-row">
            <input type="checkbox" id="pw-auto-watch" /> Auto-fill popups & new steps
          </label>
          <div class="pw-status" id="pw-status"></div>
        </div>
      </div>
      <button class="pw-fab" id="pw-fab" title="Pilgrim Autofill">🙏</button>
    `;
    document.body.appendChild(widget);

    // State
    let profiles = [];
    let activeId = null;
    let settings = {};

    const panel = document.getElementById('pw-panel');
    const fab = document.getElementById('pw-fab');
    const closeBtn = document.getElementById('pw-close');
    const selectEl = document.getElementById('pw-profile-select');
    const previewEl = document.getElementById('pw-pilgrim-preview');
    const fillOnlyBtn = document.getElementById('pw-fill-only');
    const fillContinueBtn = document.getElementById('pw-fill-continue');
    const autoWatchEl = document.getElementById('pw-auto-watch');
    const statusEl = document.getElementById('pw-status');

    function showStatus(msg, ok = true) {
      statusEl.textContent = msg;
      statusEl.className = `pw-status show ${ok ? 'ok' : 'err'}`;
      setTimeout(() => { statusEl.className = 'pw-status'; }, 3500);
    }

    async function loadData() {
      if (!chrome?.runtime?.id) {
        showToast('Extension was reloaded — please refresh this page (F5).', 'warning');
        return false;
      }
      return new Promise(resolve => {
        try {
          chrome.storage.local.get(['pilgrim_profiles', 'active_profile_id', 'pilgrim_settings'], res => {
            if (chrome.runtime.lastError) {
              showToast('Extension reloaded — please refresh this page (F5).', 'warning');
              resolve(false);
              return;
            }
            profiles = Array.isArray(res?.pilgrim_profiles) ? res.pilgrim_profiles : [];
            activeId = res?.active_profile_id || profiles[0]?.id;
            settings = res?.pilgrim_settings || {};
            autoWatchEl.checked = Boolean(settings.autoWatch);
            resolve(true);
          });
        } catch (_e) {
          showToast('Extension was reloaded — please refresh this page (F5).', 'warning');
          resolve(false);
        }
      });
    }

    function renderSelect() {
      selectEl.innerHTML = '';
      if (profiles.length === 0) {
        selectEl.innerHTML = '<option>No profiles – click extension icon</option>';
        return;
      }
      profiles.forEach(p => {
        const opt = document.createElement('option');
        opt.value = p.id;
        opt.textContent = `${p.name} (${p.pilgrims?.length || 0})`;
        if (p.id === activeId) opt.selected = true;
        selectEl.appendChild(opt);
      });
    }

    function renderPreview() {
      previewEl.innerHTML = '';
      const profile = profiles.find(p => p.id === activeId) || profiles[0];
      if (!profile || !profile.pilgrims) return;
      profile.pilgrims.forEach((p, i) => {
        const row = document.createElement('div');
        row.className = 'pw-pilgrim-row';
        row.innerHTML = `<span>${i + 1}. ${p.name || '?'} (${p.age || '?'}, ${(p.gender || '?')[0]})</span>`;
        const copyBtn = document.createElement('button');
        copyBtn.className = 'pw-copy';
        copyBtn.textContent = 'Copy ID';
        copyBtn.addEventListener('click', async () => {
          if (p.idNumber) {
            await navigator.clipboard.writeText(p.idNumber);
            copyBtn.textContent = '✓';
            setTimeout(() => { copyBtn.textContent = 'Copy ID'; }, 800);
          }
        });
        row.appendChild(copyBtn);
        previewEl.appendChild(row);
      });
    }

    async function runFill(mode) {
      await loadData();
      const profile = profiles.find(p => p.id === activeId) || profiles[0];
      if (!profile) { showStatus('No profile found!', false); return; }
      const result = await autofillForm(profile, settings, mode);
      if (result.filledCount > 0) {
        showStatus(`⚡ Filled ${result.filledCount} fields!`, true);
      } else {
        showStatus('No matching fields found.', false);
      }
    }

    fab.addEventListener('click', async () => {
      const isOpen = panel.classList.contains('open');
      if (isOpen) {
        panel.classList.remove('open');
      } else {
        await loadData();
        renderSelect();
        renderPreview();
        panel.classList.add('open');
      }
    });

    closeBtn.addEventListener('click', () => panel.classList.remove('open'));

    selectEl.addEventListener('change', () => {
      activeId = selectEl.value;
      chrome.storage.local.set({ active_profile_id: activeId });
      renderPreview();
    });

    fillOnlyBtn.addEventListener('click', () => runFill('fill_only'));
    fillContinueBtn.addEventListener('click', () => runFill('fill_continue'));

    autoWatchEl.addEventListener('change', () => {
      settings.autoWatch = autoWatchEl.checked;
      chrome.storage.local.set({ pilgrim_settings: settings });
      showStatus(autoWatchEl.checked ? 'Auto-fill enabled!' : 'Auto-fill disabled.', true);
    });

    // Listen for storage changes
    chrome.storage.onChanged.addListener(async () => {
      await loadData();
      renderSelect();
      renderPreview();
    });
  }

  /* ═══════════ AUTO-WATCH (MutationObserver) ═══════════ */
  let autoWatchEnabled = false;
  let watchDebounce = null;
  let isAutoRunning = false;
  const seenElements = new WeakSet();

  function loadWatchSetting() {
    if (!chrome?.storage?.local) return;
    chrome.storage.local.get(['pilgrim_settings'], res => {
      autoWatchEnabled = Boolean(res?.pilgrim_settings?.autoWatch);
    });
  }

  if (chrome?.storage?.onChanged) {
    chrome.storage.onChanged.addListener(changes => {
      if (changes.pilgrim_settings) autoWatchEnabled = Boolean(changes.pilgrim_settings.newValue?.autoWatch);
    });
  }

  loadWatchSetting();

  const observer = new MutationObserver((mutations) => {
    if (!autoWatchEnabled || isAutoRunning) return;
    const onlyOwnWidget = mutations.every(
      (m) => m.target?.closest?.('#pilgrim-autofill-widget') || m.target?.closest?.('#pilgrim-autofill-toast')
    );
    if (onlyOwnWidget) return;
    const scope = document;
    const controls = Array.from(scope.querySelectorAll('input, select, textarea')).filter(isVisible);
    const hasNew = controls.some((el) => !seenElements.has(el) && !String(el.value || '').trim());
    if (!hasNew) return;

    clearTimeout(watchDebounce);
    watchDebounce = setTimeout(() => {
      if (!autoWatchEnabled || isAutoRunning) return;
      isAutoRunning = true;
      chrome.storage.local.get(['pilgrim_profiles', 'active_profile_id', 'pilgrim_settings'], async res => {
        try {
          const profs = Array.isArray(res.pilgrim_profiles) ? res.pilgrim_profiles : [];
          const aId = res.active_profile_id || profs[0]?.id;
          const prof = profs.find(p => p.id === aId) || profs[0];
          const sett = res.pilgrim_settings || {};
          if (prof) {
            Array.from(scope.querySelectorAll('input, select, textarea')).filter(isVisible).forEach(el => seenElements.add(el));
            await autofillForm(prof, sett, 'fill_only');
            Array.from(scope.querySelectorAll('input, select, textarea')).filter(isVisible).forEach(el => seenElements.add(el));
          }
        } finally {
          setTimeout(() => { isAutoRunning = false; }, 1200);
        }
      });
    }, 450);
  });

  if (document.body) {
    observer.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['disabled']
    });
  }

  /* ═══════════ MESSAGE LISTENER ═══════════ */
  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (msg && msg.type === 'RUN_AUTOFILL') {
      autofillForm(msg.profile, msg.settings, msg.mode || 'fill_only').then(result => {
        sendResponse({ ok: true, ...result });
      });
      return true;
    }
    return false;
  });

  /* ═══════════ INIT FLOATING WIDGET ═══════════ */
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', createFloatingWidget);
  } else {
    createFloatingWidget();
  }
})();
