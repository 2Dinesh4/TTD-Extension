/**
 * Shared storage, profile schema, and TXT/CSV/JSON import/export utilities.
 * All data is stored strictly in chrome.storage.local (never sent to any server).
 */

const PilgrimStorage = (() => {
  const STORAGE_KEYS = {
    PROFILES: 'pilgrim_profiles',
    ACTIVE_PROFILE_ID: 'active_profile_id',
    SETTINGS: 'pilgrim_settings',
    REMINDER: 'pilgrim_reminder'
  };

  const DEFAULT_SETTINGS = {
    defaultMode: 'fill_only', // 'fill_only' | 'fill_continue'
    autoContinueDelayMs: 600,
    highlightFilled: true,
    showToast: true,
    autoWatch: false
  };

  const SERVICE_TYPES = [
    { id: 'SED', label: 'Special Entry Darshan (₹300)' },
    { id: 'SEVA', label: 'Arjitha Seva / Electronic Dip' },
    { id: 'ACCOMMODATION', label: 'Accommodation' },
    { id: 'SENIOR_CITIZEN', label: 'Senior Citizen / Differently Abled' }
  ];

  const ID_TYPES = [
    'Aadhaar Card',
    'PAN Card',
    'Voter ID',
    'Passport',
    'Driving License'
  ];

  function createEmptyPilgrim() {
    return {
      name: '',
      dob: '',
      age: '',
      gender: 'Male',
      idType: 'Aadhaar Card',
      idNumber: '',
      gothram: '',
      nakshatram: '',
      relation: 'Self'
    };
  }

  function createEmptyProfile(name = 'New Profile') {
    return {
      id: 'prof_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7),
      name,
      serviceType: 'SED',
      contact: {
        mobile: '',
        email: '',
        address: '',
        city: '',
        state: '',
        pincode: '',
        country: 'India'
      },
      pilgrims: [createEmptyPilgrim()],
      updatedAt: new Date().toISOString()
    };
  }

  async function getAll() {
    return new Promise((resolve) => {
      chrome.storage.local.get(
        [STORAGE_KEYS.PROFILES, STORAGE_KEYS.ACTIVE_PROFILE_ID, STORAGE_KEYS.SETTINGS],
        (res) => {
          const profiles = Array.isArray(res[STORAGE_KEYS.PROFILES]) ? res[STORAGE_KEYS.PROFILES] : [];
          const activeProfileId = res[STORAGE_KEYS.ACTIVE_PROFILE_ID] || (profiles[0]?.id ?? null);
          const settings = { ...DEFAULT_SETTINGS, ...(res[STORAGE_KEYS.SETTINGS] || {}) };
          resolve({ profiles, activeProfileId, settings });
        }
      );
    });
  }

  async function saveProfiles(profiles, activeProfileId = undefined) {
    const payload = { [STORAGE_KEYS.PROFILES]: profiles };
    if (activeProfileId !== undefined) {
      payload[STORAGE_KEYS.ACTIVE_PROFILE_ID] = activeProfileId;
    }
    return new Promise((resolve) => {
      chrome.storage.local.set(payload, resolve);
    });
  }

  async function setActiveProfileId(activeProfileId) {
    return new Promise((resolve) => {
      chrome.storage.local.set({ [STORAGE_KEYS.ACTIVE_PROFILE_ID]: activeProfileId }, resolve);
    });
  }

  async function saveSettings(settings) {
    return new Promise((resolve) => {
      chrome.storage.local.set({ [STORAGE_KEYS.SETTINGS]: { ...DEFAULT_SETTINGS, ...settings } }, resolve);
    });
  }

  function normalizeIdType(raw) {
    const val = String(raw || '').trim().toLowerCase();
    if (!val) return 'Aadhaar Card';
    if (val.includes('aadhar') || val.includes('aadhaar') || val.includes('uid')) return 'Aadhaar Card';
    if (val.includes('pan')) return 'PAN Card';
    if (val.includes('voter') || val.includes('epic')) return 'Voter ID';
    if (val.includes('pass')) return 'Passport';
    if (val.includes('driv') || val.includes('dl') || val.includes('licen')) return 'Driving License';
    return 'Aadhaar Card';
  }

  function normalizeGender(raw) {
    const val = String(raw || '').trim().toLowerCase();
    if (val.startsWith('f')) return 'Female';
    if (val.startsWith('o') || val.startsWith('t')) return 'Other';
    return 'Male';
  }

  /**
   * Parses CSV or TXT (comma, tab, or pipe separated) into an array of pilgrim objects.
   * Supports optional header row:
   * Name, Age, Gender, ID Type, ID Number, Gothram, Nakshatram, Relation
   */
  function parseDelimitedPilgrims(text) {
    const lines = String(text || '')
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => l && !l.startsWith('#'));

    if (lines.length === 0) return [];

    // Detect delimiter (tab, pipe, or comma)
    const first = lines[0];
    let delimiter = ',';
    if (first.includes('\t')) delimiter = '\t';
    else if (first.includes('|')) delimiter = '|';

    const splitRow = (row) => {
      const cells = [];
      let current = '';
      let inQuotes = false;
      for (let i = 0; i < row.length; i++) {
        const ch = row[i];
        if (ch === '"') {
          inQuotes = !inQuotes;
        } else if (ch === delimiter && !inQuotes) {
          cells.push(current.trim());
          current = '';
        } else {
          current += ch;
        }
      }
      cells.push(current.trim());
      return cells;
    };

    const rows = lines.map(splitRow);
    const headerCandidate = rows[0].map((c) => c.toLowerCase());
    const hasHeader = headerCandidate.some(
      (c) => c.includes('name') || c.includes('age') || c.includes('id') || c.includes('gender')
    );

    let colMap = {
      name: 0,
      age: 1,
      gender: 2,
      idType: 3,
      idNumber: 4,
      gothram: 5,
      nakshatram: 6,
      relation: 7
    };

    let startIndex = 0;
    if (hasHeader) {
      startIndex = 1;
      colMap = {
        name: headerCandidate.findIndex((h) => h.includes('name')),
        age: headerCandidate.findIndex((h) => h.includes('age')),
        gender: headerCandidate.findIndex((h) => h.includes('gender') || h.includes('sex')),
        idType: headerCandidate.findIndex((h) => h.includes('type') || h.includes('proof')),
        idNumber: headerCandidate.findIndex((h) => h.includes('number') || h.includes('no') || h === 'id'),
        gothram: headerCandidate.findIndex((h) => h.includes('gothra')),
        nakshatram: headerCandidate.findIndex((h) => h.includes('nakshatra') || h.includes('star')),
        relation: headerCandidate.findIndex((h) => h.includes('relat'))
      };
    }

    const pilgrims = [];
    for (let i = startIndex; i < rows.length; i++) {
      const r = rows[i];
      const getVal = (idx) => (idx >= 0 && idx < r.length ? r[idx].trim() : '');
      const name = getVal(colMap.name);
      if (!name) continue;
      pilgrims.push({
        name,
        age: getVal(colMap.age),
        gender: normalizeGender(getVal(colMap.gender)),
        idType: normalizeIdType(getVal(colMap.idType)),
        idNumber: getVal(colMap.idNumber),
        gothram: getVal(colMap.gothram),
        nakshatram: getVal(colMap.nakshatram),
        relation: getVal(colMap.relation) || 'Family'
      });
    }
    return pilgrims;
  }

  function pilgrimsToCsv(pilgrims) {
    const header = ['Name', 'Age', 'Gender', 'ID Type', 'ID Number', 'Gothram', 'Nakshatram', 'Relation'];
    const escapeCell = (val) => {
      const s = String(val ?? '');
      return s.includes(',') || s.includes('"') ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const lines = [header.join(',')];
    for (const p of pilgrims) {
      lines.push(
        [p.name, p.age, p.gender, p.idType, p.idNumber, p.gothram, p.nakshatram, p.relation]
          .map(escapeCell)
          .join(',')
      );
    }
    return lines.join('\n');
  }

  return {
    STORAGE_KEYS,
    DEFAULT_SETTINGS,
    SERVICE_TYPES,
    ID_TYPES,
    createEmptyPilgrim,
    createEmptyProfile,
    getAll,
    saveProfiles,
    setActiveProfileId,
    saveSettings,
    parseDelimitedPilgrims,
    pilgrimsToCsv
  };
})();

