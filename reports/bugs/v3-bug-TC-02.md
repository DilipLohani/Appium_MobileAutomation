# Empty-name validation toast says "Please enter you name" (missing "r")

- Build: v3-bug · Tests: TC-02 [empty], TC-02 [whitespace] · Severity: minor · Found by: /heal
## Expected
Submitting the form with no name (empty, or only spaces) shows the toast **"Please enter your name"**
and stays on the form. Source of truth: `tests/specs/form.e2e.ts:19` (TC-02), and the v1 app.
## Actual
The toast reads **"Please enter you name"**. The form does stay on screen, so only the text is wrong.
## Steps to reproduce
1. Install `builds/general-store-v3-bug.apk` and open General Store.
2. Leave "Your Name" empty (or type only spaces).
3. Tap **Let's Shop**.
4. Read the toast.
## Evidence
- Live check (Appium MCP, 2026-12-20): `//android.widget.Toast` text = `Please enter you name`.
- Suite (RETRIES=0): `expected "Please enter your name" · received "Please enter you name"` for both TC-02 rows
  (`reports/v3-bug/results.json`).
- Level 1: no heal events; the button and toast were found by their known locators.
## Why this is not drift
§2: an assertion failed on a value the user sees (toast text). Changing the expected text would be a
product decision, never a test edit.
