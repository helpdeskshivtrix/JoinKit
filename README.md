# JoinKit

Asset management + employee onboarding / offboarding for small and medium companies.
Multi-tenant SaaS on **Google Sheets + Google Apps Script** (same backbone as Attandance Pro): one master registry sheet lists the companies, and every company gets its own data workbook.

| Area | What you get |
| --- | --- |
| **Assets** | Register with auto tags (LAP-00001), categories, serial/warranty/cost, depreciation (straight-line book value), assign / return / transfer / repair / lost / retire, full movement ledger, maintenance log, CSV import, stock-take (audit) by scanning |
| **QR** | Printable QR label for every asset and badge for every employee. Scan to open the asset, assign by scan (scan employee, scan assets, confirm), employees confirm receipt by scanning the item, stock-take by scan. Anyone who scans a label sees a **lost-and-found page** (company + contact only, never the holder) |
| **Onboarding** | Template checklists with owners (Employee / Manager / HR / IT / Asset / Finance), due dates, document upload tasks, policy acknowledgements, auto-complete "issue laptop" when a laptop is assigned |
| **Offboarding** | Exit checklist + one task per asset the person holds (closed automatically when the return is recorded), exit cannot complete while assets are out, portal access closes the moment the exit is completed |
| **Employee portal** | Mobile-first PWA: my assets (+ confirm receipt), my tasks, upload documents, request an asset / report fault / return / lost, profile, change password. Managers also get team view and approvals |
| **E-mail** | Invitations (single-use activation links), password reset, asset assigned / returned receipts, task assignments, request decisions, exit confirmation, daily overdue reminders, weekly warranty digest, stock-take summary. Google mail service by default, or real **SMTP with a Gmail App Password** through the included relay |
| **Admin** | Dashboard, requests inbox, reports (9, CSV), activity audit trail, settings, categories, template editor, weekly Drive backup |
| **Platforms** | Web + installable PWA (GitHub Pages), Android APK, Windows EXE, iOS (unsigned IPA) built by GitHub Actions |

## Bundle layout
```
backend/            Code.gs (paste into Apps Script) + appsscript.json (manifest)
site/               the web app (static files, no build step)
mail-relay/         optional SMTP relay (Node) - Gmail App Password sending
mobile-wrapper/     Capacitor config (Android / iOS)
desktop-wrapper/    Electron wrapper (Windows)
scripts/            Android manifest patcher (camera permission)
tests/              backend end-to-end tests + browser UI tests
.github/workflows/  0 CI, 1 Pages, 2 Android, 3 iOS, 4 Windows, 5 optional Apps Script deploy
SETUP.md            step-by-step installation   <- start here
ARCHITECTURE.md     data model, API, flows
SECURITY.md         security model and limits
```

## Quick start
Read **SETUP.md**. In short: paste `backend/Code.gs` into a new Apps Script project, run `initializeJoinKit`, deploy as Web App, push this folder to GitHub (Pages), paste the `/exec` URL on the home page, create your first company in *Platform admin*.

Icons are intentionally not included. Put `icon-192.png` and `icon-512.png` in `site/icons/` when ready.
