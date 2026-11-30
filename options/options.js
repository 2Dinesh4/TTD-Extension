document.addEventListener('DOMContentLoaded', async () => {
  let state = await PilgrimStorage.getAll();
  let selectedId = state.activeProfileId || state.profiles[0]?.id || null;

  const profileListEl = document.getElementById('profileList');
  const emptyStateEl = document.getElementById('emptyState');
  const editorContainer = document.getElementById('editorContainer');
  const bannerEl = document.getElementById('banner');

  const profileNameInput = document.getElementById('profileName');
  const serviceTypeSelect = document.getElementById('serviceType');
  const contactMobile = document.getElementById('contactMobile');
  const contactEmail = document.getElementById('contactEmail');
  const contactPincode = document.getElementById('contactPincode');
  const contactAddress = document.getElementById('contactAddress');
  const contactCity = document.getElementById('contactCity');
  const contactState = document.getElementById('contactState');
  const contactCountry = document.getElementById('contactCountry');

  const pilgrimsContainer = document.getElementById('pilgrimsContainer');
  const pilgrimCountEl = document.getElementById('pilgrimCount');
  const autoContinueDelay = document.getElementById('autoContinueDelay');
  const highlightFilled = document.getElementById('highlightFilled');
  const showToast = document.getElementById('showToast');
  const reminderLabel = document.getElementById('reminderLabel');
  const reminderDateTime = document.getElementById('reminderDateTime');
  const reminderEnabled = document.getElementById('reminderEnabled');

  function calcAgeFromDob(dobStr) {
    if (!dobStr) return '';
    const dob = new Date(dobStr);
    if (Number.isNaN(dob.getTime())) return '';
    const today = new Date();
    let age = today.getFullYear() - dob.getFullYear();
    const m = today.getMonth() - dob.getMonth();
    if (m < 0 || (m === 0 && today.getDate() < dob.getDate())) age--;
    return age >= 0 ? String(age) : '';
  }

  // Populate service types
  PilgrimStorage.SERVICE_TYPES.forEach((svc) => {
    const opt = document.createElement('option');
    opt.value = svc.id;
    opt.textContent = svc.label;
    serviceTypeSelect.appendChild(opt);
  });

  function showBanner(msg, type = 'success') {
    bannerEl.textContent = msg;
    bannerEl.className = `banner ${type}`;
    setTimeout(() => {
      bannerEl.className = 'banner hidden';
    }, 3500);
  }

  function getSelectedProfile() {
    return state.profiles.find((p) => p.id === selectedId) || null;
  }

  function renderSidebar() {
    profileListEl.innerHTML = '';
    state.profiles.forEach((p) => {
      const li = document.createElement('li');
      li.className = `profile-item ${p.id === selectedId ? 'active' : ''}`;
      li.innerHTML = `
        <span class="profile-item-name"></span>
        <span class="profile-item-count">${p.pilgrims?.length || 0}</span>
      `;
      li.querySelector('.profile-item-name').textContent = p.name || 'Unnamed';
      li.addEventListener('click', async () => {
        selectedId = p.id;
        state.activeProfileId = p.id;
        await PilgrimStorage.setActiveProfileId(p.id);
        renderAll();
      });
      profileListEl.appendChild(li);
    });
  }

  function renderPilgrims(profile) {
    pilgrimsContainer.innerHTML = '';
    const pilgrims = profile.pilgrims || [];
    pilgrimCountEl.textContent = String(pilgrims.length);

    pilgrims.forEach((p, idx) => {
      const card = document.createElement('div');
      card.className = 'pilgrim-card';

      const header = document.createElement('div');
      header.className = 'pilgrim-card-header';
      header.innerHTML = `<span class="pilgrim-card-title">Pilgrim #${idx + 1}</span>`;

      const controls = document.createElement('div');
      controls.className = 'btn-group';

      if (idx > 0) {
        const upBtn = document.createElement('button');
        upBtn.className = 'btn btn-outline btn-sm';
        upBtn.textContent = '↑';
        upBtn.title = 'Move Up';
        upBtn.addEventListener('click', () => {
          [pilgrims[idx - 1], pilgrims[idx]] = [pilgrims[idx], pilgrims[idx - 1]];
          renderPilgrims(profile);
        });
        controls.appendChild(upBtn);
      }

      const removeBtn = document.createElement('button');
      removeBtn.className = 'btn btn-danger btn-sm';
      removeBtn.textContent = 'Remove';
      removeBtn.addEventListener('click', () => {
        pilgrims.splice(idx, 1);
        renderPilgrims(profile);
      });
      controls.appendChild(removeBtn);
      header.appendChild(controls);
      card.appendChild(header);

      const grid = document.createElement('div');
      grid.className = 'pilgrim-grid';

      const addInput = (label, key, type = 'text', placeholder = '') => {
        const field = document.createElement('div');
        field.className = 'field';
        const lbl = document.createElement('label');
        lbl.textContent = label;
        const input = document.createElement('input');
        input.type = type;
        input.value = p[key] || '';
        input.placeholder = placeholder;
        input.addEventListener('input', (e) => {
          p[key] = e.target.value;
        });
        field.appendChild(lbl);
        field.appendChild(input);
        grid.appendChild(field);
      };

      const addSelect = (label, key, options) => {
        const field = document.createElement('div');
        field.className = 'field';
        const lbl = document.createElement('label');
        lbl.textContent = label;
        const sel = document.createElement('select');
        options.forEach((optVal) => {
          const opt = document.createElement('option');
          opt.value = optVal;
          opt.textContent = optVal;
          if (p[key] === optVal) opt.selected = true;
          sel.appendChild(opt);
        });
        sel.addEventListener('change', (e) => {
          p[key] = e.target.value;
        });
        field.appendChild(lbl);
        field.appendChild(sel);
        grid.appendChild(field);
      };

      addInput('Full Name (as per ID)', 'name', 'text', 'Full Name');
      // Date of Birth (optional — auto-calculates Age)
      const dobField = document.createElement('div');
      dobField.className = 'field';
      const dobLbl = document.createElement('label');
      dobLbl.textContent = 'Date of Birth (Auto Age)';
      const dobInput = document.createElement('input');
      dobInput.type = 'date';
      dobInput.value = p.dob || '';
      dobField.appendChild(dobLbl);
      dobField.appendChild(dobInput);
      grid.appendChild(dobField);

      addInput('Age', 'age', 'number', 'Age');
      const ageInputRef = grid.lastElementChild.querySelector('input');
      dobInput.addEventListener('change', (e) => {
        p.dob = e.target.value;
        const computed = calcAgeFromDob(p.dob);
        if (computed) {
          p.age = computed;
          if (ageInputRef) ageInputRef.value = computed;
        }
      });

      addSelect('Gender', 'gender', ['Male', 'Female', 'Other']);
      addSelect('Photo ID Type', 'idType', PilgrimStorage.ID_TYPES);
      addInput('ID Number', 'idNumber', 'text', 'Aadhaar / ID No.');
      addInput('Gothram (Sevas)', 'gothram', 'text', 'Optional');
      addInput('Nakshatram (Sevas)', 'nakshatram', 'text', 'Optional');
      addInput('Relation', 'relation', 'text', 'Self / Spouse / Child');

      card.appendChild(grid);
      pilgrimsContainer.appendChild(card);
    });
  }

  function renderEditor() {
    const profile = getSelectedProfile();
    if (!profile) {
      emptyStateEl.classList.remove('hidden');
      editorContainer.classList.add('hidden');
      return;
    }

    emptyStateEl.classList.add('hidden');
    editorContainer.classList.remove('hidden');

    profileNameInput.value = profile.name || '';
    serviceTypeSelect.value = profile.serviceType || 'SED';

    const c = profile.contact || {};
    contactMobile.value = c.mobile || '';
    contactEmail.value = c.email || '';
    contactPincode.value = c.pincode || '';
    contactAddress.value = c.address || '';
    contactCity.value = c.city || '';
    contactState.value = c.state || '';
    contactCountry.value = c.country || 'India';

    autoContinueDelay.value = state.settings.autoContinueDelayMs ?? 600;
    highlightFilled.checked = state.settings.highlightFilled !== false;
    showToast.checked = state.settings.showToast !== false;

    chrome.storage.local.get([PilgrimStorage.STORAGE_KEYS.REMINDER], (res) => {
      const rem = res[PilgrimStorage.STORAGE_KEYS.REMINDER] || {};
      reminderLabel.value = rem.label || '';
      reminderDateTime.value = rem.targetIso || '';
      reminderEnabled.checked = Boolean(rem.enabled);
    });

    renderPilgrims(profile);
  }

  function renderAll() {
    renderSidebar();
    renderEditor();
  }

  function syncFormToProfile() {
    const profile = getSelectedProfile();
    if (!profile) return;

    profile.name = profileNameInput.value.trim() || 'Unnamed Profile';
    profile.serviceType = serviceTypeSelect.value;
    profile.contact = {
      mobile: contactMobile.value.trim(),
      email: contactEmail.value.trim(),
      pincode: contactPincode.value.trim(),
      address: contactAddress.value.trim(),
      city: contactCity.value.trim(),
      state: contactState.value.trim(),
      country: contactCountry.value.trim() || 'India'
    };
    profile.updatedAt = new Date().toISOString();

    state.settings = {
      ...state.settings,
      autoContinueDelayMs: Math.max(100, Number(autoContinueDelay.value) || 600),
      highlightFilled: highlightFilled.checked,
      showToast: showToast.checked
    };
  }

  async function createNewProfile() {
    const num = state.profiles.length + 1;
    const p = PilgrimStorage.createEmptyProfile(`Family Group ${num}`);
    state.profiles.push(p);
    selectedId = p.id;
    state.activeProfileId = p.id;
    await PilgrimStorage.saveProfiles(state.profiles, selectedId);
    renderAll();
  }

  document.getElementById('newProfileBtn').addEventListener('click', createNewProfile);
  document.getElementById('emptyCreateBtn').addEventListener('click', createNewProfile);

  document.getElementById('saveProfileBtn').addEventListener('click', async () => {
    syncFormToProfile();
    await PilgrimStorage.saveProfiles(state.profiles, selectedId);
    await PilgrimStorage.saveSettings(state.settings);

    const reminder = {
      label: reminderLabel.value.trim() || 'TTD Booking Slot',
      targetIso: reminderDateTime.value,
      enabled: reminderEnabled.checked
    };
    await new Promise((resolve) =>
      chrome.storage.local.set({ [PilgrimStorage.STORAGE_KEYS.REMINDER]: reminder }, resolve)
    );
    chrome.runtime.sendMessage({ type: 'UPDATE_REMINDERS', reminder });

    renderSidebar();
    showBanner('Profile, settings, and reminders saved locally.');
  });

  document.getElementById('duplicateProfileBtn').addEventListener('click', async () => {
    syncFormToProfile();
    const orig = getSelectedProfile();
    if (!orig) return;
    const copy = JSON.parse(JSON.stringify(orig));
    copy.id = 'prof_' + Date.now();
    copy.name = `${orig.name} (Copy)`;
    state.profiles.push(copy);
    selectedId = copy.id;
    state.activeProfileId = copy.id;
    await PilgrimStorage.saveProfiles(state.profiles, selectedId);
    renderAll();
    showBanner('Profile duplicated.');
  });

  document.getElementById('deleteProfileBtn').addEventListener('click', async () => {
    if (!selectedId) return;
    state.profiles = state.profiles.filter((p) => p.id !== selectedId);
    selectedId = state.profiles[0]?.id || null;
    state.activeProfileId = selectedId;
    await PilgrimStorage.saveProfiles(state.profiles, selectedId);
    renderAll();
    showBanner('Profile deleted.');
  });

  document.getElementById('addPilgrimBtn').addEventListener('click', () => {
    const profile = getSelectedProfile();
    if (!profile) return;
    profile.pilgrims.push(PilgrimStorage.createEmptyPilgrim());
    renderPilgrims(profile);
  });

  // Download sample CSV
  document.getElementById('downloadSampleCsvBtn').addEventListener('click', () => {
    const sample = [
      'Name,Age,Gender,ID Type,ID Number,Gothram,Nakshatram,Relation',
      'Ravi Kumar,42,Male,Aadhaar Card,123456789012,Bharadwaja,Rohini,Self',
      'Lakshmi Devi,38,Female,Aadhaar Card,987654321098,Bharadwaja,Ashwini,Spouse'
    ].join('\n');
    downloadTextFile('pilgrims-sample.csv', sample, 'text/csv');
  });

  // Export current profile pilgrims to CSV
  document.getElementById('exportCsvBtn').addEventListener('click', () => {
    const profile = getSelectedProfile();
    if (!profile) return;
    const csv = PilgrimStorage.pilgrimsToCsv(profile.pilgrims || []);
    downloadTextFile(`${(profile.name || 'pilgrims').replace(/\s+/g, '_')}.csv`, csv, 'text/csv');
  });

  // Import CSV/TXT file
  document.getElementById('importCsvInput').addEventListener('change', (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const parsed = PilgrimStorage.parseDelimitedPilgrims(reader.result);
      const profile = getSelectedProfile();
      if (!profile) return;
      if (parsed.length === 0) {
        showBanner('No valid pilgrim rows found in file.', 'error');
        return;
      }
      profile.pilgrims.push(...parsed);
      renderPilgrims(profile);
      showBanner(`Imported ${parsed.length} pilgrims. Click "Save Changes" to persist.`);
    };
    reader.readAsText(file);
    e.target.value = '';
  });

  // Paste import buttons
  const handlePasteImport = (replace) => {
    const raw = document.getElementById('pasteCsvArea').value;
    const parsed = PilgrimStorage.parseDelimitedPilgrims(raw);
    const profile = getSelectedProfile();
    if (!profile) return;
    if (parsed.length === 0) {
      showBanner('No valid rows found in pasted text.', 'error');
      return;
    }
    if (replace) {
      profile.pilgrims = parsed;
    } else {
      profile.pilgrims.push(...parsed);
    }
    renderPilgrims(profile);
    showBanner(`Imported ${parsed.length} pilgrims. Click "Save Changes" to persist.`);
  };

  document.getElementById('pasteAppendBtn').addEventListener('click', () => handlePasteImport(false));
  document.getElementById('pasteReplaceBtn').addEventListener('click', () => handlePasteImport(true));

  // Export all profiles as JSON
  document.getElementById('exportJsonBtn').addEventListener('click', () => {
    syncFormToProfile();
    const data = JSON.stringify({ profiles: state.profiles, settings: state.settings }, null, 2);
    downloadTextFile('pilgrim-profiles-backup.json', data, 'application/json');
  });

  // Import JSON backup
  document.getElementById('importJsonInput').addEventListener('change', (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const parsed = JSON.parse(reader.result);
        const importedProfiles = Array.isArray(parsed) ? parsed : parsed.profiles;
        if (!Array.isArray(importedProfiles)) throw new Error('Invalid JSON structure');
        state.profiles = importedProfiles;
        selectedId = state.profiles[0]?.id || null;
        state.activeProfileId = selectedId;
        await PilgrimStorage.saveProfiles(state.profiles, selectedId);
        renderAll();
        showBanner(`Restored ${state.profiles.length} profiles from JSON.`);
      } catch (err) {
        showBanner(`Failed to import JSON: ${err.message}`, 'error');
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  });

  function downloadTextFile(filename, content, mimeType) {
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  }

  renderAll();
});

