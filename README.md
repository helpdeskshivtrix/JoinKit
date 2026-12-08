# JoinKit by ShivTrix Enterprises (Commercial Edition)

Commercial operations, onboarding/offboarding, and asset/crew tracking platform built on **Cloudflare Workers + Cloudflare D1** (primary database & auth) with an **optional per-company Google Apps Script + dedicated Google Sheet backup** and **optional SMTP mail relay** (defaulting to Google `MailApp` when Apps Script email notifications are used).

## Architecture & Data Isolation
* **Primary Cloud Database (`Cloudflare D1`)**: Stores `clients`, `sessions`, and `client_records` keyed per `client_id` so each company's data stays isolated with zero cross-company overwrites.
* **Optional Google Apps Script + Separate Company Google Sheet**: Each client can optionally provide an Apps Script `/exec` URL and optional `sheet_id`. Backups replace that company's `Current_Data` snapshot cleanly without appending duplicate rows or touching other companies.
* **Email Delivery**: Uses Google's built-in `MailApp` by default when triggered from Apps Script (no password needed, subject to Google account daily sending limits), with `mail-relay/` included if you want a signed SMTP relay using a Gmail App Password.
* **Frontend (`site/`)**: Static web app / PWA ready for Cloudflare Workers static asset hosting or GitHub Pages.

## Quick Setup
1. Create your Cloudflare D1 database (`joinkit-db`), put its `database_id` in `wrangler.toml`, and apply `schema.sql`.
2. Set `SUPER_ADMIN_SECRET` in Cloudflare Worker Secrets (`npx wrangler secret put SUPER_ADMIN_SECRET`).
3. Push the repository to GitHub and deploy via Cloudflare Workers (or Wrangler).
4. Open `/superadmin.html` to create client accounts, then open `/admin.html` to sign in and manage records.
