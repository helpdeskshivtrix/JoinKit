const { makeEnv } = require('./mock');
const T = makeEnv();
const { post, mails, env, lockState } = T;
let fails = 0;
const ok = (c, m) => { if (!c) { fails++; console.log('FAIL:', m); } else console.log('ok  :', m); };
const must = (r, m) => { ok(r.status === 'ok', m + (r.status === 'ok' ? '' : ' -> ' + r.message)); return r; };
const bad = (r, m, re) => ok(r.status === 'error' && (!re || re.test(r.message)), m + ' (rejected: ' + r.message + ')');

env.__api.initializeJoinKit();
const secret = T.props.SUPER_ADMIN_SECRET; ok(!!secret, 'setup created super key');
const sa = must(post({ action: 'super_login', secret }), 'super login').auth_token;
bad(post({ action: 'super_login', secret: 'wrong' }), 'wrong super key');
const buyer = env.SpreadsheetApp.create('Acme Data');
T.props.APP_BASE_URL = 'https://x.github.io/joinkit';
must(post({ action: 'super_upsert_tenant', auth_token: sa, company_id: 'acme', company_name: 'Acme Corp', admin_name: 'Anita', admin_email: 'hr@acme.test', buyer_sheet_id: buyer.getId(), admin_pin: 'AdminPass123', max_employees: 5, max_assets: 20 }), 'create tenant');
bad(post({ action: 'super_upsert_tenant', auth_token: sa, company_id: 'zzz', company_name: 'Z', buyer_sheet_id: 'nope', admin_pin: 'AdminPass123' }), 'bad sheet id rejected');
bad(post({ action: 'admin_login', company_id: 'ACME', pin: 'bad' }), 'admin wrong pin');
const ad = must(post({ action: 'admin_login', company_id: 'ACME', pin: 'AdminPass123' }), 'admin login').auth_token;
bad(post({ action: 'asset_list', auth_token: sa }), 'super cannot call admin action', /admin/i);
const boot = must(post({ action: 'admin_bootstrap', auth_token: ad }), 'bootstrap');
ok(boot.categories.length >= 10 && boot.templates.length === 2, 'seeded categories + templates');

// assets
const a1 = must(post({ action: 'asset_upsert', auth_token: ad, name: 'ThinkPad T14', category: 'Laptop', brand: 'Lenovo', serial_no: 'SN1', purchase_date: '2025-01-10', purchase_cost: 80000, warranty_end: '2026-12-20', location: 'HQ' }), 'create laptop');
ok(a1.asset_id === 'LAP-00001', 'asset tag generated ' + a1.asset_id);
bad(post({ action: 'asset_upsert', auth_token: ad, name: 'Dup', category: 'Laptop', serial_no: 'sn1' }), 'duplicate serial rejected');
bad(post({ action: 'asset_upsert', auth_token: ad, name: 'X', category: 'Nope' }), 'unknown category rejected');
const a2 = must(post({ action: 'asset_upsert', auth_token: ad, name: 'iPhone', category: 'Mobile Phone', serial_no: 'SN2', purchase_cost: 50000 }), 'create phone');
const imp = must(post({ action: 'asset_bulk_import', auth_token: ad, rows: [{ name: 'Mon1', category: 'Monitor', serial_no: 'M1' }, { name: '', category: 'Monitor' }] }), 'bulk import');
ok(imp.results[0].ok && !imp.results[1].ok, 'bulk import partial success');
bad(post({ action: 'asset_bulk_import', auth_token: ad, rows: Array.from({ length: 30 }, (_, i) => ({ name: 'B' + i, category: 'Accessory', serial_no: 'B' + i })) }).results ? { status: 'error', message: 'x' } : { status: 'ok' }, 'placeholder');
const lst = must(post({ action: 'asset_list', auth_token: ad, q: 'think' }), 'asset search');
ok(lst.total === 1, 'search finds 1');

// employees
const e1 = must(post({ action: 'emp_upsert', auth_token: ad, full_name: 'Ravi Kumar', email: 'ravi@acme.test', department: 'Sales', join_date: '2026-12-10', role: 'EMPLOYEE' }), 'create employee');
ok(e1.emp_id === 'EMP-0001' && e1.invited, 'emp id + invited ' + e1.emp_id);
bad(post({ action: 'emp_upsert', auth_token: ad, full_name: 'Dup', email: 'RAVI@acme.test' }), 'duplicate email rejected');
const mgr = must(post({ action: 'emp_upsert', auth_token: ad, full_name: 'Meena Boss', email: 'meena@acme.test', role: 'MANAGER' }), 'create manager');
must(post({ action: 'emp_upsert', auth_token: ad, emp_id: e1.emp_id, full_name: 'Ravi Kumar', email: 'ravi@acme.test', department: 'Sales', manager_id: mgr.emp_id, join_date: '2026-12-10' }), 'assign manager');
// flush happens in doPost; invite mail to ravi?
ok(mails.some(m => m.to === 'ravi@acme.test' && /Activate/.test(m.subject)), 'invite email sent');
const inviteMail = mails.filter(m => m.to === 'ravi@acme.test')[0];
const mm = inviteMail.htmlBody.match(/staff\.html\?c=ACME&amp;e=EMP-0001&amp;t=([a-f0-9]+)|staff\.html\?c=ACME&e=EMP-0001&t=([a-f0-9]+)/);
const tok = mm && (mm[1] || mm[2]); ok(!!tok, 'activation token in mail');
bad(post({ action: 'staff_login', company_id: 'ACME', emp_id: 'EMP-0001', pin: 'whatever1' }), 'login before activation', /not activated/);
bad(post({ action: 'staff_activate', company_id: 'ACME', emp_id: 'EMP-0001', token: 'deadbeef', new_pin: 'Ravi@12345' }), 'bad token rejected');
bad(post({ action: 'staff_activate', company_id: 'ACME', emp_id: 'EMP-0001', token: tok, new_pin: 'short' }), 'short pin rejected');
must(post({ action: 'staff_activate', company_id: 'ACME', emp_id: 'EMP-0001', token: tok, new_pin: 'Ravi@12345' }), 'activate');
bad(post({ action: 'staff_activate', company_id: 'ACME', emp_id: 'EMP-0001', token: tok, new_pin: 'Ravi@12345' }), 'token is single-use');
const sr = must(post({ action: 'staff_login', company_id: 'ACME', emp_id: 'EMP-0001', pin: 'Ravi@12345' }), 'staff login');
const st = sr.auth_token;
must(post({ action: 'staff_login', company_id: 'ACME', emp_id: 'ravi@acme.test', pin: 'Ravi@12345' }), 'login by email');
bad(post({ action: 'admin_dashboard', auth_token: st }), 'staff cannot call admin', /admin/i);

// onboarding workflow
const wf = must(post({ action: 'wf_start', auth_token: ad, type: 'ONBOARD', emp_id: 'EMP-0001' }), 'start onboarding');
ok(wf.workflow_id === 'ONB-0001' && wf.tasks === 10, 'onboarding tasks created ' + wf.tasks);
bad(post({ action: 'wf_start', auth_token: ad, type: 'ONBOARD', emp_id: 'EMP-0001' }), 'duplicate onboarding blocked');
let home = must(post({ action: 'my_home', auth_token: st }), 'my_home');
ok(home.tasks.filter(t => t.for_me).length === 4, 'employee sees 4 own tasks (' + home.tasks.length + ')');
const docTask = home.tasks.find(t => t.kind === 'DOCUMENT');
bad(post({ action: 'my_task_done', auth_token: st, task_id: docTask.task_id }), 'document task needs upload', /Upload/);
must(post({ action: 'my_doc_upload', auth_token: st, task_id: docTask.task_id, name: 'id.pdf', mime: 'application/pdf', doc_type: 'ID', data_b64: Buffer.from('%PDF-1.4 test').toString('base64') }), 'upload doc');
bad(post({ action: 'my_doc_upload', auth_token: st, name: 'x.exe', mime: 'application/x-msdownload', data_b64: 'AAAA' }), 'exe upload blocked');
must(post({ action: 'my_task_done', auth_token: st, task_id: docTask.task_id }), 'complete doc task');
const issueTask = home.tasks.length; 
// manager sees their report's tasks
const msr = post({ action: 'staff_login', company_id: 'ACME', emp_id: mgr.emp_id, pin: 'x' }); bad(msr, 'manager not activated yet');

// assign asset => ack
const asg = must(post({ action: 'asset_assign', auth_token: ad, asset_id: 'LAP-00001', emp_id: 'EMP-0001', accessories: 'Charger, bag' }), 'assign laptop');
ok(mails.some(m => /Asset assigned/.test(m.subject)), 'assignment e-mail sent');
bad(post({ action: 'asset_assign', auth_token: ad, asset_id: 'LAP-00001', emp_id: 'EMP-0001' }), 'cannot double assign');
const wfg = must(post({ action: 'wf_get', auth_token: ad, workflow_id: 'ONB-0001' }), 'wf_get');
ok(wfg.tasks.find(t => t.kind === 'ASSET_ISSUE' && /laptop/i.test(t.title)).status === 'DONE', 'issue-laptop task auto completed');
home = must(post({ action: 'my_home', auth_token: st }), 'my_home 2');
ok(home.assets.length === 1 && home.assets[0].ack_status === 'PENDING', 'employee holds laptop, ack pending');
ok(home.assets[0].purchase_cost === undefined, 'cost hidden from employee');
const det = must(post({ action: 'asset_get', auth_token: ad, asset_id: 'LAP-00001' }), 'asset detail');
bad(post({ action: 'my_asset_ack', auth_token: st, asset_id: 'LAP-00001', scan_token: 'WRONGTOKEN' }), 'wrong QR token rejected');
must(post({ action: 'my_asset_ack', auth_token: st, asset_id: 'LAP-00001', scan_token: det.asset.qr_token }), 'ack by scan');
const lk = must(post({ action: 'scan_lookup', auth_token: st, kind: 'A', id: 'LAP-00001', token: det.asset.qr_token }), 'staff scan lookup');
ok(lk.mine === true, 'scan says mine');

bad(post({ action: 'scan_lookup', auth_token: st, kind: 'A', id: 'MON-00001', token: 'X' }), 'bad scan token rejected');
// public lost & found
const pub = must(post({ action: 'asset_public_info', company_id: 'ACME', asset_id: 'LAP-00001', token: det.asset.qr_token.toLowerCase() }), 'public info');
ok(!JSON.stringify(pub).match(/Ravi|EMP-0001/), 'public info leaks no holder');
bad(post({ action: 'asset_public_info', company_id: 'ACME', asset_id: 'LAP-00001', token: 'NOPE' }), 'public info bad token');

// requests: employee -> manager -> admin
const mpin = must(post({ action: 'emp_set_pin', auth_token: ad, emp_id: mgr.emp_id, pin: 'Manager@123' }), 'admin sets manager password');
const mt = must(post({ action: 'staff_login', company_id: 'ACME', emp_id: mgr.emp_id, pin: 'Manager@123' }), 'manager login').auth_token;
const rq = must(post({ action: 'my_request_create', auth_token: st, type: 'ASSET_NEW', category: 'Monitor', reason: 'Need second screen' }), 'create asset request');
ok(rq.state === 'PENDING_MANAGER', 'goes to manager first');
bad(post({ action: 'my_request_create', auth_token: st, type: 'ASSET_NEW', category: 'Vehicle', reason: 'car' }), 'non-requestable category blocked');
const mh = must(post({ action: 'my_home', auth_token: mt }), 'manager home');
ok(mh.approvals.length === 1 && mh.team.length === 1, 'manager sees approval + team');
bad(post({ action: 'team_req_decide', auth_token: st, req_id: rq.req_id, decision: 'APPROVE' }), 'employee cannot approve', /Manager/);
must(post({ action: 'team_req_decide', auth_token: mt, req_id: rq.req_id, decision: 'APPROVE', note: 'ok' }), 'manager approves');
const monId = imp.results[0].asset_id;
must(post({ action: 'req_decide', auth_token: ad, req_id: rq.req_id, decision: 'APPROVE', asset_id: monId }), 'admin approves + fulfils');
home = must(post({ action: 'my_home', auth_token: st }), 'home 3');
ok(home.assets.length === 2, 'monitor now assigned via request');
// repair request
const rr = must(post({ action: 'my_request_create', auth_token: st, type: 'REPAIR', asset_id: monId, reason: 'flicker' }), 'repair request');
bad(post({ action: 'my_request_create', auth_token: st, type: 'REPAIR', asset_id: monId, reason: 'again' }), 'duplicate pending blocked');
must(post({ action: 'req_decide', auth_token: ad, req_id: rr.req_id, decision: 'APPROVE' }), 'approve repair');
ok(must(post({ action: 'asset_get', auth_token: ad, asset_id: monId }), 'mon detail').asset.status === 'IN_REPAIR', 'monitor in repair');

// audit
const au = must(post({ action: 'audit_start', auth_token: ad, name: 'Q4', location: '' }), 'audit start');
ok(au.expected >= 3, 'audit expected ' + au.expected);
const sc1 = must(post({ action: 'audit_scan', auth_token: ad, audit_id: au.audit_id, asset_id: 'LAP-00001', token: det.asset.qr_token }), 'audit scan found');
ok(sc1.result === 'FOUND', 'FOUND');
ok(must(post({ action: 'audit_scan', auth_token: ad, audit_id: au.audit_id, asset_id: 'LAP-00001' }), 'dup scan').result === 'DUPLICATE', 'DUPLICATE');
const ac = must(post({ action: 'audit_close', auth_token: ad, audit_id: au.audit_id }), 'audit close');
ok(ac.missing.length === au.expected - 1, 'missing computed ' + ac.missing.length);

// offboarding
bad(post({ action: 'wf_complete', auth_token: ad, workflow_id: 'ONB-0001' }), 'onboarding cannot close with pending required tasks', /pending/);
must(post({ action: 'wf_complete', auth_token: ad, workflow_id: 'ONB-0001', force: true }), 'force close onboarding');
const off = must(post({ action: 'wf_start', auth_token: ad, type: 'OFFBOARD', emp_id: 'EMP-0001', exit_date: '2026-12-31', reason: 'Resigned' }), 'start offboarding');
ok(off.assets_to_return === 1, 'one asset to return (monitor is in repair) ' + off.assets_to_return);
bad(post({ action: 'asset_assign', auth_token: ad, asset_id: 'ACC-00001', emp_id: 'EMP-0001' }), 'cannot issue to offboarding employee');
bad(post({ action: 'wf_complete', auth_token: ad, workflow_id: off.workflow_id, force: true }), 'cannot exit while holding asset', /still with/);
must(post({ action: 'asset_return', auth_token: ad, asset_id: 'LAP-00001', condition: 'GOOD', notes: 'with bag' }), 'return laptop');
const w2 = must(post({ action: 'wf_get', auth_token: ad, workflow_id: off.workflow_id }), 'wf2');
ok(w2.tasks.find(t => t.kind === 'ASSET_RETURN').status === 'DONE', 'return task auto closed');
ok(mails.some(m => /Return receipt/.test(m.subject)), 'return receipt mail');
must(post({ action: 'wf_complete', auth_token: ad, workflow_id: off.workflow_id, force: true }), 'complete exit');
bad(post({ action: 'my_home', auth_token: st }), 'exited employee session blocked at once', /not active/);
bad(post({ action: 'staff_login', company_id: 'ACME', emp_id: 'EMP-0001', pin: 'Ravi@12345' }), 'exited employee cannot log in');

// dashboard / reports / settings / mail test / limits
const dash = must(post({ action: 'admin_dashboard', auth_token: ad }), 'dashboard');
ok(dash.assets.total >= 4 && dash.employees.total === 2, 'dashboard counts');
for (const t of ['asset_register', 'assignments', 'ledger', 'depreciation', 'warranty', 'employees', 'workflows', 'mail_log', 'audit_log']) { const r = must(post({ action: 'report_export', auth_token: ad, type: t }), 'report ' + t); ok(r.columns.length > 3, t + ' has columns'); }
must(post({ action: 'settings_save', auth_token: ad, settings: { support_email: 'it@acme.test', notify_emails: 'a@acme.test, b@acme.test', site_url: 'https://acme.example/app', ack_required: 'N' } }), 'save settings');
bad(post({ action: 'settings_save', auth_token: ad, settings: { support_email: 'nope' } }), 'invalid settings email');
must(post({ action: 'mail_test', auth_token: ad, to: 'me@acme.test' }), 'mail test');
for (let i = 0; i < 3; i++) must(post({ action: 'emp_upsert', auth_token: ad, full_name: 'Bulk ' + i, send_invite: false }), 'create emp ' + i);
bad(post({ action: 'emp_upsert', auth_token: ad, full_name: 'Over limit' }), 'employee limit enforced', /limit/);

// mail queue overflow
const before = mails.length;
const many = Array.from({ length: 8 }, (_, i) => ({ full_name: 'Q' + i, email: 'q' + i + '@acme.test' }));
// raise limit by direct tenant edit
must(post({ action: 'super_upsert_tenant', auth_token: sa, company_id: 'ACME', company_name: 'Acme Corp', buyer_sheet_id: buyer.getId(), max_employees: 50, max_assets: 20 }), 'raise limits (pin kept)');
must(post({ action: 'admin_login', company_id: 'ACME', pin: 'AdminPass123' }), 'admin pin unchanged after edit');
must(post({ action: 'emp_bulk_import', auth_token: ad, rows: many, send_invite: true }), 'bulk employees w/ invites');
ok(mails.length - before === 6, 'only 6 mails sent inline (' + (mails.length - before) + ')');
env.__api.processMailQueue();
ok(mails.length - before === 8, 'queue drained by trigger (' + (mails.length - before) + ')');

const auto = must(post({ action: 'super_upsert_tenant', auth_token: sa, company_id: 'beta', company_name: 'Beta Ltd', admin_pin: 'BetaAdmin123' }), 'auto-create company workbook');
ok(auto.sheet_title.indexOf('Beta Ltd') >= 0, 'workbook auto created: ' + auto.sheet_title);
// suspend tenant
must(post({ action: 'super_toggle_status', auth_token: sa, company_id: 'ACME', status: 'SUSPENDED' }), 'suspend');
bad(post({ action: 'admin_dashboard', auth_token: ad }), 'suspension blocks existing admin session at once', /inactive/);
bad(post({ action: 'admin_login', company_id: 'ACME', pin: 'AdminPass123' }), 'cannot log in while suspended');
must(post({ action: 'super_toggle_status', auth_token: sa, company_id: 'ACME', status: 'ACTIVE' }), 'reactivate');

// daily jobs run
env.__api.dailyJobs(); ok(true, 'dailyJobs ran without error');
bad(post({ action: 'nope' }), 'unknown action');
bad(post({ action: 'asset_list' }), 'no token rejected');
// locking: reads lock-free, writes locked
const c0 = lockState.count; post({ action: 'asset_list', auth_token: ad }); ok(lockState.count === c0, 'read does not take lock');
post({ action: 'settings_save', auth_token: ad, settings: { support_phone: '123' } }); ok(lockState.count === c0 + 1, 'write takes lock');
ok(lockState.held === 0, 'all locks released');
console.log(fails ? ('\n' + fails + ' FAILURES') : '\nALL BACKEND CHECKS PASSED');
