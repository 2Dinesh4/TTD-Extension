document.addEventListener('DOMContentLoaded', async () => {
  const profileSelect = document.getElementById('profileSelect');
  const serviceBadge = document.getElementById('serviceBadge');
  const pilgrimPreview = document.getElementById('pilgrimPreview');
  const fillOnlyBtn = document.getElementById('fillOnlyBtn');
  const fillContinueBtn = document.getElementById('fillContinueBtn');
  const openOptionsBtn = document.getElementById('openOptionsBtn');
  const manageProfilesLink = document.getElementById('manageProfilesLink');
  const statusBox = document.getElementById('statusBox');

  let state = await PilgrimStorage.getAll();

  function setStatus(text, type = 'success') {
    statusBox.textContent = text;
    statusBox.className = `status ${type}`;
  }

  function renderProfileDetails() {
    const active = state.profiles.find((p) => p.id === state.activeProfileId) || state.profiles[0];
    pilgrimPreview.innerHTML = '';

    if (!active) {
      serviceBadge.textContent = 'No Profile';
      const empty = document.createElement('div');
      empty.className = 'preview-empty';
      empty.textContent = 'No profiles yet. Click "Manage Profiles" below to add one.';
      pilgrimPreview.appendChild(empty);
      fillOnlyBtn.disabled = true;
      fillContinueBtn.disabled = true;
      return;
    }

    fillOnlyBtn.disabled = false;
    fillContinueBtn.disabled = false;

    const svc = PilgrimStorage.SERVICE_TYPES.find((s) => s.id === active.serviceType);
    serviceBadge.textContent = svc ? active.serviceType.replace('_', ' ') : 'SED';

    if (!active.pilgrims || active.pilgrims.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'preview-empty';
      empty.textContent = 'No pilgrims in this profile.';
      pilgrimPreview.appendChild(empty);
      return;
    }

    active.pilgrims.forEach((p, idx) => {
      const item = document.createElement('div');
      item.className = 'preview-item';
      const left = document.createElement('span');
      left.textContent = `${idx + 1}. ${p.name || '(Unnamed)'} (${p.age || '?'}, ${p.gender?.[0] || '?'})`;
      const right = document.createElement('span');
      right.textContent = p.idNumber ? `••••${p.idNumber.slice(-4)}` : 'No ID';
      item.appendChild(left);
      item.appendChild(right);
      pilgrimPreview.appendChild(item);
    });
  }

  function populateSelect() {
    profileSelect.innerHTML = '';
    if (state.profiles.length === 0) {
      const opt = document.createElement('option');
      opt.value = '';
      opt.textContent = '-- Create a profile first --';
      profileSelect.appendChild(opt);
    } else {
      state.profiles.forEach((p) => {
        const opt = document.createElement('option');
        opt.value = p.id;
        opt.textContent = `${p.name} (${p.pilgrims?.length || 0} pilgrims)`;
        if (p.id === state.activeProfileId) opt.selected = true;
        profileSelect.appendChild(opt);
      });
    }
    renderProfileDetails();
  }

  profileSelect.addEventListener('change', async () => {
    state.activeProfileId = profileSelect.value;
    await PilgrimStorage.setActiveProfileId(state.activeProfileId);
    renderProfileDetails();
  });

  async function triggerAutofill(mode) {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab?.id) {
      setStatus('No active browser tab found.', 'error');
      return;
    }

    chrome.runtime.sendMessage(
      {
        type: 'TRIGGER_AUTOFILL_FROM_POPUP',
        tabId: tab.id,
        mode
      },
      (res) => {
        if (chrome.runtime.lastError) {
          setStatus(chrome.runtime.lastError.message, 'error');
          return;
        }
        if (res && res.ok) {
          if (res.stoppedReason) {
            setStatus(`Filled ${res.filledCount} fields. ${res.stoppedReason}`, 'success');
          } else {
            setStatus(`Filled ${res.filledCount} fields on current page.`, 'success');
          }
        } else {
          setStatus(res?.error || 'Could not autofill this page.', 'error');
        }
      }
    );
  }

  fillOnlyBtn.addEventListener('click', () => triggerAutofill('fill_only'));
  fillContinueBtn.addEventListener('click', () => triggerAutofill('fill_continue'));

  const openOptions = () => chrome.runtime.openOptionsPage();
  openOptionsBtn.addEventListener('click', openOptions);
  manageProfilesLink.addEventListener('click', openOptions);

  populateSelect();
});

