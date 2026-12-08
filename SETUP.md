# JoinKit - setup guide

Time needed: about 30 minutes. You need one Google account (Gmail or Workspace) that will **own the data**, and a GitHub account.

## 1. Create the backend (Google Apps Script)
1. Open https://script.google.com and click **New project**. Name it `JoinKit API`.
2. Delete the sample code, paste the whole of `backend/Code.gs`, **Save**.
3. Left side **Project Settings** (gear) - tick **Show "appsscript.json" manifest file in editor**. Open `appsscript.json`, replace its content with `backend/appsscript.json`, **Save**.
4. Open `Code.gs`, choose the function **`initializeJoinKit`** in the toolbar and click **Run**. Approve the permissions (Sheets, Drive, send mail, external requests, triggers).
   - It creates the **master registry sheet** automatically (stored in Script Property `MASTER_REGISTRY_SHEET_ID`), the Drive folders, and installs three triggers (daily jobs 8 AM, mail queue every 5 min, weekly backup).
   - Open **Executions -> Logs** and copy the line `ONE-TIME SUPER ADMIN KEY: CD-...`. Keep it private (password manager). Lost it? run `resetSuperAdminKey`.
5. **Deploy -> New deployment -> Web app**. *Execute as:* **Me**. *Who has access:* **Anyone**. Deploy and copy the **Web app URL** (ends with `/exec`).
   - After every later code change use **Deploy -> Manage deployments -> pencil -> New version** (the URL stays the same).
6. (Recommended) **Project Settings -> Script properties -> Add**: `APP_BASE_URL` = the address where you will host the site (step 2), e.g. `https://yourname.github.io/joinkit`. Used inside e-mails and QR codes. (Admins can also set it later in *Settings -> Site URL*.)

## 2. Host the web app (GitHub Pages)
1. Create a GitHub repository, push this whole folder to the `main` branch.
2. Repository **Settings -> Pages -> Source: GitHub Actions**.
3. The workflow **1. Deploy Web & PWA** publishes `site/`. Your address is `https://<user>.github.io/<repo>/`.
4. Open it, expand **Server connection**, paste the `/exec` URL, **Save and test**. (To bake the URL into builds, put it in `DEFAULT_API_URL` in `site/config.js`.)

## 3. Create your first company
1. Open **Platform admin** (`/superadmin.html`), sign in with the super admin key.
2. **New company**: Company ID (e.g. `ACME`), name, admin e-mail, admin password (8+ chars). Leave *Google Sheet* empty - the workbook is created for you in the owner's Drive. (You may also point to an existing Sheet shared with the script owner.)
3. Open **Admin console** (`/admin.html`), sign in with Company ID + admin password.
4. **Settings**: set *Site URL*, support e-mail/phone (shown on the lost-and-found page), admin alert e-mails, categories. Click **Send test e-mail**.

## 4. First data
1. **Employees -> Add employee** (or Import CSV). The employee gets an e-mail with a single-use activation link (valid 72 h) where they choose their own password. No e-mail? Use *Set password*.
2. **Assets -> Add asset** (or Import CSV). Open the asset -> **Print label**, or use **QR labels** to print a whole A4 sheet. Paste labels on the devices.
3. **Assign**: from an asset, or **Assign by scan** (scan employee badge -> scan every asset -> confirm). The employee is notified and confirms receipt by scanning the label on the item.
4. **Onboarding**: employee page or *Onboarding -> Start*. **Offboarding**: *Offboarding -> Start* with the last working day; assets held become return tasks automatically.

## 5. E-mail options
**A. Default - Google mail service (no password).** Sends from the Google account that owns the script. Free Gmail about 100 recipients/day, Workspace about 1,500/day. Nothing to configure.

**B. SMTP with a Gmail App Password (optional).** Google Apps Script cannot open SMTP connections itself, so the bundle includes a small relay (`mail-relay/`) that logs in to `smtp.gmail.com` with an App Password.
1. Google Account -> Security -> turn on **2-Step Verification** -> **App passwords** -> create one named `JoinKit` (16 characters).
2. Deploy `mail-relay/` anywhere that runs Node 18+ or Docker (Render, Railway, Fly.io, a VPS). Environment variables are in `mail-relay/.env.example`: `SMTP_USER`, `SMTP_PASS`, `RELAY_SECRET` (long random string), optional `SMTP_PORT`.
3. Check `https://your-relay/health` returns `{"ok":true}`.
4. In Apps Script **Script properties** add `SMTP_RELAY_URL` = `https://your-relay` and `SMTP_RELAY_SECRET` = the same secret. Optional `MAIL_FALLBACK_GMAIL` = `0` to forbid falling back to the Google mail service.
5. Admin console -> Settings -> **Send test e-mail**: the toast says `SMTP_RELAY` when it works. Requests are HMAC-signed, expire after 5 minutes and cannot be replayed.

## 6. Apps and installers (optional)
- **Android APK**: run workflow **2. Build Android APK**, download the artifact (debug-signed; enable "install unknown apps").
- **Windows EXE**: workflow **4**. **iOS**: workflow **3** gives an *unsigned* IPA; you must sign it with your Apple developer account.
- **PWA install**: needs `icon-192.png` and `icon-512.png` in `site/icons/` (not included).

## 7. Optional: deploy the backend from GitHub
Workflow **5** runs `clasp push` + redeploy. Needs: Apps Script API enabled (https://script.google.com/home/usersettings), repository secrets `CLASPRC_JSON` (contents of `~/.clasprc.json` after `npx @google/clasp login`), `APPS_SCRIPT_ID`, `APPS_SCRIPT_DEPLOYMENT_ID`. Not tested in this bundle; the manual paste in step 1 always works.

## Limits to know
- Google quotas apply (script runtime 6 min/execution, mail quota, Drive storage). Comfortable range: a few hundred employees and a few thousand assets per company. Limits per company are set by the platform admin (`Max employees`, `Max assets`).
- Documents are limited to 2.5 MB (PDF/PNG/JPG/WEBP) and are stored privately in the owner's Drive (`JoinKit_Documents`).
- Passwords are checked with 1000 HMAC rounds (constant `PBKDF_ITER`) to keep logins fast on Apps Script. Time one login after deploying before changing it; changing it later invalidates existing passwords.

## Troubleshooting
| Symptom | Fix |
| --- | --- |
| "Server did not return JSON" | Web app access must be **Anyone**; re-deploy a *new version*. |
| "Setup incomplete: MASTER_REGISTRY_SHEET_ID" | Run `initializeJoinKit` once. |
| Cannot open Sheet when creating a company | Share it with the script owner as *Editor*, or leave the field empty to auto-create. |
| E-mail links open the wrong address | Set *Settings -> Site URL* (or Script Property `APP_BASE_URL`). |
| Camera does not start | Use HTTPS (GitHub Pages is), allow camera permission; manual tag entry works without a camera. |
| Mails stuck as QUEUED | The 5-minute trigger sends them; check *Reports -> E-mail log* for the error (quota, relay). |
| Changed code but nothing changes | Apps Script needs **Deploy -> Manage deployments -> New version**. |
