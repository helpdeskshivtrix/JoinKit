# Architecture

```
Browser / PWA / APK / EXE  --HTTPS POST (text/plain JSON)-->  Apps Script Web App (Code.gs)
                                                              |-- Master registry sheet  (tab SaaS_Tenants)
                                                              |-- Company workbook x N   (one per tenant, tabs below)
                                                              |-- Drive: JoinKit_Documents, JoinKit_Backups
                                                              |-- MailApp  or  signed call to mail-relay -> smtp.gmail.com
```
Request envelope: `{ action, auth_token?, ...fields }` -> `{ status: "ok"|"error", message?, ...data }`. A handler's own `status` field is returned as `state`.

## Company workbook tabs
Employees, Assets, Asset_Ledger, Asset_Categories, Maintenance, Audit_Sessions, Audit_Scans, Templates, Template_Tasks, Workflows, Workflow_Tasks, Requests, Documents, Notifications, Mail_Log, Audit_Log, Settings (key/value + counters). All cells are stored as text; columns are append-only (never reorder).

## Status models
- Asset: `IN_STOCK -> ASSIGNED -> IN_STOCK | IN_REPAIR | LOST | RETIRED` (repair -> stock, lost -> stock when found)
- Employee: `INVITED -> ACTIVE <-> ONBOARDING`, `ACTIVE -> OFFBOARDING -> EXITED`, `INACTIVE` (login disabled)
- Request: `PENDING_MANAGER -> PENDING_ADMIN -> APPROVED -> FULFILLED` or `REJECTED / CANCELLED` (repair/return/lost requests execute on approval)
- Workflow: `OPEN -> COMPLETED | CANCELLED`; task `PENDING -> DONE | SKIPPED`

## Actions (role)
public: ping, super_login, admin_login, staff_login, staff_activate, staff_forgot, asset_public_info
super: super_list_tenants, super_upsert_tenant, super_toggle_status
admin: admin_bootstrap, admin_dashboard, asset_list/get/upsert/bulk_import/assign/bulk_assign/return/transfer/status, maintenance_add, category_upsert/list, emp_list/get/upsert/bulk_import/set_status/invite/set_pin, tpl_list/upsert/delete, wf_start/list/get/task_update/add_task/complete/cancel, doc_upload/delete, req_list/decide/fulfil, audit_start/scan/close/list, report_export, settings_save, mail_test, backup_run, log_list
staff: my_home, my_task_done, my_doc_upload, my_asset_ack, my_profile_update, my_change_pin, my_request_create/cancel, team_req_decide (managers)
admin or staff: scan_lookup, doc_download, notif_read, auth_logout

## Performance design
Read-only actions run without the global lock; tenant registry cached 2 min (cleared on change); employee-active check cached 60 s (cleared on change); workbook schema check cached 10 min; reads in the browser retry with back-off and are de-duplicated; writes never auto-retry; one background scheduler per page (hidden tabs pause); mails go out after the lock is released, extra mails are queued and sent by a 5-minute trigger.

## Tests
`node tests/backend_test.js` runs about 144 checks against an in-memory Sheets/Apps Script mock (login, activation, assets, assignment, requests, workflows, exits, audits, reports, limits, suspension, mail queue, locking). `node tests/ui_test.js` drives every screen in headless Chromium against the same mock.
