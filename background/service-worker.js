/**
 * Background Service Worker (Manifest V3)
 * Handles keyboard shortcuts (Alt+A, Alt+Shift+A), injects/triggers autofill,
 * and manages TTD booking-time reminders (30m, 15m, 5m prior).
 */

const STORAGE_KEYS = {
  PROFILES: 'pilgrim_profiles',
  ACTIVE_PROFILE_ID: 'active_profile_id',
  SETTINGS: 'pilgrim_settings',
  REMINDER: 'pilgrim_reminder'
};

const DEFAULT_SETTINGS = {
  defaultMode: 'fill_only',
  autoContinueDelayMs: 600,
  highlightFilled: true,
  showToast: true,
  autoWatch: false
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

async function scheduleReminders(reminder) {
  await chrome.alarms.clearAll();
  if (!reminder || !reminder.enabled || !reminder.targetIso) return;

  const targetMs = new Date(reminder.targetIso).getTime();
  if (Number.isNaN(targetMs)) return;

  const now = Date.now();
  const offsets = [
    { mins: 30, name: 'ttd_reminder_30' },
    { mins: 15, name: 'ttd_reminder_15' },
    { mins: 5, name: 'ttd_reminder_5' }
  ];

  for (const o of offsets) {
    const when = targetMs - o.mins * 60 * 1000;
    if (when > now) {
      chrome.alarms.create(o.name, { when });
    }
  }
}

chrome.alarms.onAlarm.addListener((alarm) => {
  if (!alarm.name.startsWith('ttd_reminder_')) return;
  const mins = alarm.name.replace('ttd_reminder_', '');
  chrome.storage.local.get([STORAGE_KEYS.REMINDER], (res) => {
    const label = res[STORAGE_KEYS.REMINDER]?.label || 'TTD Booking Slot';
    chrome.notifications.create(alarm.name, {
      type: 'basic',
      iconUrl: '../icons/icon128.png',
      title: `TTD Booking Reminder (${mins} min left)`,
      message: `${label} opens in ${mins} minutes! Log in to ttdevasthanams.ap.gov.in and keep your profile ready.`,
      priority: 2
    });
  });
});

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
  if (msg && msg.type === 'UPDATE_REMINDERS') {
    scheduleReminders(msg.reminder).then(() => sendResponse({ ok: true }));
    return true;
  }
  return false;
});
