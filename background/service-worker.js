/**
 * Background Service Worker (Manifest V3)
 * Handles keyboard shortcuts (Alt+A, Alt+Shift+A) and injects/triggers autofill on the active tab.
 */

const STORAGE_KEYS = {
  PROFILES: 'pilgrim_profiles',
  ACTIVE_PROFILE_ID: 'active_profile_id',
  SETTINGS: 'pilgrim_settings'
};

const DEFAULT_SETTINGS = {
  defaultMode: 'fill_only',
  autoContinueDelayMs: 600,
  highlightFilled: true,
  showToast: true
};

async function getActiveProfileAndSettings() {
  return new Promise((resolve) => {
    chrome.storage.local.get(
      [STORAGE_KEYS.PROFILES, STORAGE_KEYS.ACTIVE_PROFILE_ID, STORAGE_KEYS.SETTINGS],
      (res) => {
        const profiles = Array.isArray(res[STORAGE_KEYS.PROFILES]) ? res[STORAGE_KEYS.PROFILES] : [];
        const activeId = res[STORAGE_KEYS.ACTIVE_PROFILE_ID] || profiles[0]?.id;
        const profile = profiles.find((p) => p.id === activeId) || profiles[0] || null;
        const settings = { ...DEFAULT_SETTINGS, ...(res[STORAGE_KEYS.SETTINGS] || {}) };
        resolve({ profile, settings });
      }
    );
  });
}

async function runAutofillOnTab(tabId, mode) {
  if (!tabId) return { ok: false, error: 'No active tab' };

  const { profile, settings } = await getActiveProfileAndSettings();
  if (!profile) {
    chrome.runtime.openOptionsPage();
    return { ok: false, error: 'No profile configured. Opening Profile Manager.' };
  }

  try {
    // Ensure content script is injected (works on TTD and any activeTab when user triggers)
    await chrome.scripting.executeScript({
      target: { tabId },
      files: ['content/autofill.js']
    });
  } catch (err) {
    return { ok: false, error: err?.message || 'Cannot access this page (restricted browser URL).' };
  }

  return new Promise((resolve) => {
    chrome.tabs.sendMessage(
      tabId,
      {
        type: 'RUN_AUTOFILL',
        profile,
        settings,
        mode
      },
      (response) => {
        if (chrome.runtime.lastError) {
          resolve({ ok: false, error: chrome.runtime.lastError.message });
        } else {
          resolve(response || { ok: true });
        }
      }
    );
  });
}

chrome.commands.onCommand.addListener(async (command) => {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id) return;

  if (command === 'autofill-only') {
    await runAutofillOnTab(tab.id, 'fill_only');
  } else if (command === 'autofill-continue') {
    await runAutofillOnTab(tab.id, 'fill_continue');
  }
});

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg && msg.type === 'TRIGGER_AUTOFILL_FROM_POPUP') {
    runAutofillOnTab(msg.tabId, msg.mode).then(sendResponse);
    return true;
  }
  return false;
});

