# Pilgrim Form Autofill (Free TTD Helper)

A free, 100% local Chrome Extension (Manifest V3) for quickly autofilling pilgrim details on Tirumala Tirupati Devasthanams (TTD) online booking forms (`ttdevasthanams.ap.gov.in`).

## Features
- **One-Click Autofill & Shortcuts:**
  - `Alt + A`: **Fill Only** — fills all matching pilgrim and contact fields on the current page.
  - `Alt + Shift + A`: **Fill & Auto Continue** — fills the form and clicks **Continue / Next**, automatically stopping before any Payment Gateway, CAPTCHA, or OTP step for manual review.
- **All TTD Services Supported:** Special Entry Darshan (₹300), Arjitha Sevas (including Gothram & Nakshatram), Accommodation, and Senior Citizen / Differently Abled forms.
- **Multiple Profiles:** Save separate profiles for family, parents, friends, or groups.
- **Bulk Import & Export:** Import pilgrims from `.csv`, `.txt` (comma, tab, or pipe-separated), or paste directly; export/backup profiles as `.json` or `.csv`.
- **100% Private & Local:** All data stays in `chrome.storage.local`. Zero external servers, zero accounts, zero tracking.
- **Safety Compliant:** Never bypasses CAPTCHAs or OTPs and never submits payments automatically.

## Installation (Load Unpacked in Chrome)
1. Open Google Chrome and navigate to `chrome://extensions/`.
2. Enable **Developer mode** (toggle in the top-right corner).
3. Click **Load unpacked** and select this folder:
   `c:\Users\gsdin\OneDrive - ORY Folks Private Limited\Desktop\extention`
4. Click the extension icon in your toolbar → **Manage Profiles / Import TXT & CSV** to add your pilgrim details.
5. (Optional) Open `test/mock-ttd-form.html` in Chrome to test autofill and auto-continue locally.

