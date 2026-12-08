# Security model

- **Tenant isolation**: each company has its own workbook. After login the company ID comes only from the server-side session, never from the browser. Public actions (login, activation, lost-and-found) take a company ID but only touch that company's data after credentials/token checks.
- **Sessions**: random 256-bit tokens, stored hashed in Apps Script CacheService, 6 hours. Suspending a company or exiting an employee blocks existing sessions immediately (caches are cleared on change).
- **Passwords**: salted, iterated HMAC-SHA256 (see `PBKDF_ITER`), minimum 8 characters, never returned by any API. Login, activation, reset and password-change attempts are rate-limited.
- **Invitations / resets**: single-use random links, stored only as a SHA-256 hash, 72 h (invite) / 2 h (reset) expiry. "Forgot password" never reveals whether an account exists.
- **Roles**: `super` (platform owner), `admin` (company), `staff` (employee, optionally manager). Every action is mapped to one role in one table (`ROUTES`). Employees can only read/modify their own records; cost, vendor and book value are hidden from employees.
- **QR labels**: contain a random per-item token. Scanning without logging in shows only company name, item name and the company's contact details; the holder is never disclosed. Looks-ups are throttled.
- **Writes** run under one script lock; reads are lock-free. Asset hand-over rules (only IN_STOCK can be assigned, no issue to leavers, no exit while assets are out) are enforced on the server.
- **Documents**: type and size checked, stored privately in Drive, served only through the API with ownership checks.
- **Mail relay** (optional): HMAC-SHA256 signed requests, 5-minute window, replay protection, recipient/size limits, rate limit, header-injection stripping.
- **CSV exports** neutralise spreadsheet formula injection.
- **Audit trail**: every change is recorded in the `Audit_Log` tab (kept to the latest 5000 rows) and shown under *Activity*.

Known limits: the Apps Script web app is public by design (the browser calls it directly) so abuse protection relies on throttling and Google quotas; there is no per-IP control. The data owner (the Google account running the script) can read every tenant's sheets - choose that account carefully. Lost super-admin key: run `resetSuperAdminKey` in the editor.
