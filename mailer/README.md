# ELM QA Standalone Mailer (Google Apps Script)

This standalone Google Apps Script web app sends invitation emails, digests, and alerts on behalf of the Cloudflare Worker using the school account's `MailApp`. It is completely separate from the legacy QA Dashboard and Lesson Observation Apps Script projects.

## Setup (once by the owner)

1. Open [script.google.com](https://script.google.com) signed in as the school account.
2. Create a **New project** named `ELM QA Mailer`.
3. Replace `Code.gs` with the contents of `Code.js`, and in **Project Settings** tick *Show "appsscript.json" manifest file in editor* and replace it with `appsscript.json`.
4. Generate a random 64-character hex secret (without printing or committing it) and save it in **Project Settings -> Script Properties** under key `MAILER_KEY`.
5. Run `authoriseMailer` once from the editor to approve `MailApp` permission.
6. Click **Deploy -> New deployment -> Web app**:
   - **Execute as:** `Me`
   - **Who has access:** `Anyone`
7. Copy the deployed `/exec` Web App URL and add both secrets to Cloudflare:
   - `npx wrangler secret put MAILER_URL --env staging`
   - `npx wrangler secret put MAILER_KEY --env staging`
