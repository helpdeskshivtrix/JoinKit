/**
 * JoinKit by ShivTrix Enterprises - Cloudflare Worker + D1 HRStop-Style Commercial Suite
 * - Primary store: Cloudflare D1 (multi-tenant per client_id across Employees, Attendance, Regularization, Timesheets, Leave, Expenses, Loans/Advances, Payroll w/ PF/ESI/PT/LOP, Assets, Onboarding/Offboarding, Records)
 * - Optional backup: Google Apps Script /exec Web App updating a dedicated company Google Sheet snapshot without duplicate rows
 */

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization",
  "Access-Control-Max-Age": "86400"
};

function jsonRes(obj, status = 200) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: {
      "Content-Type": "application/json;charset=utf-8",
      "Cache-Control": "no-store",
      ...CORS_HEADERS
    }
  });
}

function normCode(v) {
  return String(v || "").trim().toUpperCase().replace(/[^A-Z0-9_-]/g, "_");
}

function normUser(u) {
  return String(u || "").trim().toLowerCase().replace(/[^a-z0-9@._-]/g, "");
}

function bufToHex(buf) {
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function hexToBuf(hex) {
  const bytes = new Uint8Array(hex.length / 2);
  for (let i = 0; i < bytes.length; i++) bytes[i] = parseInt(hex.substr(i * 2, 2), 16);
  return bytes;
}

async function hashPassword(pw) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(String(pw)), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", salt, iterations: 100000, hash: "SHA-256" }, key, 256);
  return `pbkdf2$100000$${bufToHex(salt)}$${bufToHex(bits)}`;
}

async function verifyPassword(pw, stored) {
  const parts = String(stored || "").split("$");
  if (parts.length !== 4 || parts[0] !== "pbkdf2") return false;
  const iters = Number(parts[1]);
  const salt = hexToBuf(parts[2]);
  const expected = parts[3];
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(String(pw)), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", salt, iterations: iters, hash: "SHA-256" }, key, 256);
  const actual = bufToHex(bits);
  if (actual.length !== expected.length) return false;
  let diff = 0;
  for (let i = 0; i < actual.length; i++) diff |= actual.charCodeAt(i) ^ expected.charCodeAt(i);
  return diff === 0;
}

function timingSafeEqual(a, b) {
  const sa = String(a || "");
  const sb = String(b || "");
  if (!sa || sa.length !== sb.length) return false;
  let diff = 0;
  for (let i = 0; i < sa.length; i++) diff |= sa.charCodeAt(i) ^ sb.charCodeAt(i);
  return diff === 0;
}

async function ensureTables(db) {
  await db.batch([
    db.prepare(`CREATE TABLE IF NOT EXISTS clients (
      client_id TEXT PRIMARY KEY,
      username TEXT UNIQUE NOT NULL,
      password_hash TEXT NOT NULL,
      company_name TEXT NOT NULL,
      contact_name TEXT DEFAULT '',
      email TEXT DEFAULT '',
      phone TEXT DEFAULT '',
      apps_script_url TEXT DEFAULT '',
      sheet_id TEXT DEFAULT '',
      plan_notes TEXT DEFAULT 'HRStop-Style Commercial Suite',
      status TEXT DEFAULT 'ACTIVE',
      created_at TEXT DEFAULT '',
      updated_at TEXT DEFAULT ''
    )`),
    db.prepare(`CREATE TABLE IF NOT EXISTS sessions (
      token TEXT PRIMARY KEY,
      role TEXT NOT NULL,
      client_id TEXT NOT NULL,
      username TEXT NOT NULL,
      expires_at INTEGER NOT NULL
    )`),
    db.prepare(`CREATE TABLE IF NOT EXISTS client_records (
      record_id TEXT PRIMARY KEY,
      client_id TEXT NOT NULL,
      date TEXT NOT NULL,
      title TEXT NOT NULL,
      qty INTEGER DEFAULT 1,
      updated_at TEXT NOT NULL
    )`),
    db.prepare(`CREATE TABLE IF NOT EXISTS hr_employees (
      emp_id TEXT NOT NULL,
      client_id TEXT NOT NULL,
      full_name TEXT NOT NULL,
      email TEXT DEFAULT '',
      phone TEXT DEFAULT '',
      department TEXT DEFAULT 'General',
      designation TEXT DEFAULT 'Staff',
      shift_name TEXT DEFAULT 'General (09:30-18:30)',
      manager_name TEXT DEFAULT '',
      join_date TEXT DEFAULT '',
      exit_date TEXT DEFAULT '',
      status TEXT DEFAULT 'ACTIVE',
      basic_salary REAL DEFAULT 0,
      allowances REAL DEFAULT 0,
      deductions REAL DEFAULT 0,
      pf_enabled INTEGER DEFAULT 1,
      esi_enabled INTEGER DEFAULT 0,
      pt_amount REAL DEFAULT 200,
      updated_at TEXT NOT NULL,
      PRIMARY KEY (client_id, emp_id)
    )`),
    db.prepare(`CREATE TABLE IF NOT EXISTS hr_attendance (
      att_id TEXT PRIMARY KEY,
      client_id TEXT NOT NULL,
      emp_id TEXT NOT NULL,
      emp_name TEXT NOT NULL,
      work_date TEXT NOT NULL,
      check_in TEXT DEFAULT '',
      check_out TEXT DEFAULT '',
      mode TEXT DEFAULT 'WEB',
      geo_tag TEXT DEFAULT '',
      status TEXT DEFAULT 'PRESENT',
      notes TEXT DEFAULT '',
      updated_at TEXT NOT NULL
    )`),
    db.prepare(`CREATE TABLE IF NOT EXISTS hr_regularizations (
      reg_id TEXT PRIMARY KEY,
      client_id TEXT NOT NULL,
      emp_id TEXT NOT NULL,
      emp_name TEXT NOT NULL,
      work_date TEXT NOT NULL,
      requested_in TEXT DEFAULT '09:30',
      requested_out TEXT DEFAULT '18:30',
      reason TEXT DEFAULT '',
      status TEXT DEFAULT 'PENDING',
      updated_at TEXT NOT NULL
    )`),
    db.prepare(`CREATE TABLE IF NOT EXISTS hr_timesheets (
      ts_id TEXT PRIMARY KEY,
      client_id TEXT NOT NULL,
      emp_id TEXT NOT NULL,
      emp_name TEXT NOT NULL,
      project_name TEXT NOT NULL,
      task_summary TEXT NOT NULL,
      work_date TEXT NOT NULL,
      hours REAL DEFAULT 8,
      billable INTEGER DEFAULT 1,
      status TEXT DEFAULT 'SUBMITTED',
      updated_at TEXT NOT NULL
    )`),
    db.prepare(`CREATE TABLE IF NOT EXISTS hr_leaves (
      leave_id TEXT PRIMARY KEY,
      client_id TEXT NOT NULL,
      emp_id TEXT NOT NULL,
      emp_name TEXT NOT NULL,
      leave_type TEXT DEFAULT 'CASUAL',
      from_date TEXT NOT NULL,
      to_date TEXT NOT NULL,
      days REAL DEFAULT 1,
      reason TEXT DEFAULT '',
      status TEXT DEFAULT 'PENDING',
      updated_at TEXT NOT NULL
    )`),
    db.prepare(`CREATE TABLE IF NOT EXISTS hr_expenses (
      expense_id TEXT PRIMARY KEY,
      client_id TEXT NOT NULL,
      emp_id TEXT NOT NULL,
      emp_name TEXT NOT NULL,
      category TEXT DEFAULT 'TRAVEL',
      amount REAL DEFAULT 0,
      expense_date TEXT NOT NULL,
      notes TEXT DEFAULT '',
      status TEXT DEFAULT 'PENDING',
      updated_at TEXT NOT NULL
    )`),
    db.prepare(`CREATE TABLE IF NOT EXISTS hr_loans (
      loan_id TEXT PRIMARY KEY,
      client_id TEXT NOT NULL,
      emp_id TEXT NOT NULL,
      emp_name TEXT NOT NULL,
      loan_type TEXT DEFAULT 'ADVANCE',
      principal REAL DEFAULT 0,
      monthly_emi REAL DEFAULT 0,
      balance REAL DEFAULT 0,
      status TEXT DEFAULT 'ACTIVE',
      updated_at TEXT NOT NULL
    )`),
    db.prepare(`CREATE TABLE IF NOT EXISTS hr_payroll (
      payroll_id TEXT PRIMARY KEY,
      client_id TEXT NOT NULL,
      pay_period TEXT NOT NULL,
      emp_id TEXT NOT NULL,
      emp_name TEXT NOT NULL,
      gross_pay REAL DEFAULT 0,
      lop_days REAL DEFAULT 0,
      lop_deduction REAL DEFAULT 0,
      pf_deduction REAL DEFAULT 0,
      esi_deduction REAL DEFAULT 0,
      pt_deduction REAL DEFAULT 0,
      loan_deduction REAL DEFAULT 0,
      other_deductions REAL DEFAULT 0,
      net_pay REAL DEFAULT 0,
      status TEXT DEFAULT 'GENERATED',
      updated_at TEXT NOT NULL
    )`),
    db.prepare(`CREATE TABLE IF NOT EXISTS hr_assets (
      asset_id TEXT NOT NULL,
      client_id TEXT NOT NULL,
      name TEXT NOT NULL,
      category TEXT DEFAULT 'Hardware',
      serial_no TEXT DEFAULT '',
      assigned_to TEXT DEFAULT '',
      status TEXT DEFAULT 'IN_STOCK',
      notes TEXT DEFAULT '',
      updated_at TEXT NOT NULL,
      PRIMARY KEY (client_id, asset_id)
    )`),
    db.prepare(`CREATE TABLE IF NOT EXISTS hr_workflows (
      flow_id TEXT PRIMARY KEY,
      client_id TEXT NOT NULL,
      emp_id TEXT NOT NULL,
      emp_name TEXT NOT NULL,
      flow_type TEXT DEFAULT 'ONBOARD',
      checklist_item TEXT NOT NULL,
      due_date TEXT DEFAULT '',
      status TEXT DEFAULT 'OPEN',
      updated_at TEXT NOT NULL
    )`)
  ]);
}

async function createSession(db, role, clientId, username) {
  const token = bufToHex(crypto.getRandomValues(new Uint8Array(24)));
  const expiresAt = Date.now() + 12 * 60 * 60 * 1000;
  await db.prepare("DELETE FROM sessions WHERE expires_at < ?").bind(Date.now()).run();
  await db.prepare("INSERT INTO sessions (token, role, client_id, username, expires_at) VALUES (?, ?, ?, ?, ?)")
    .bind(token, role, clientId, username, expiresAt).run();
  return token;
}

async function requireSession(db, token, expectedRole) {
  const clean = String(token || "").trim();
  if (!clean) throw new Error("Session expired or missing. Please sign in again.");
  const row = await db.prepare("SELECT * FROM sessions WHERE token = ?").bind(clean).first();
  if (!row || Number(row.expires_at) < Date.now()) {
    if (row) await db.prepare("DELETE FROM sessions WHERE token = ?").bind(clean).run();
    throw new Error("Session expired. Please sign in again.");
  }
  if (expectedRole && row.role !== expectedRole) {
    throw new Error("Unauthorized for this role.");
  }
  return row;
}

async function getClientRecords(db, clientId) {
  const res = await db.prepare(
    "SELECT record_id, client_id, date, title, qty, updated_at FROM client_records WHERE client_id = ? ORDER BY updated_at DESC"
  ).bind(clientId).all();
  return (res.results || []).map((r) => ({
    id: r.record_id,
    date: r.date,
    title: r.title,
    qty: Number(r.qty || 1),
    updated_at: r.updated_at
  }));
}

async function saveClientRecords(db, clientId, rows, nowIso) {
  const cleanRows = Array.isArray(rows) ? rows.slice(0, 1000) : [];
  const statements = [
    db.prepare("DELETE FROM client_records WHERE client_id = ?").bind(clientId)
  ];
  for (let i = 0; i < cleanRows.length; i++) {
    const item = cleanRows[i] || {};
    const recId = String(item.id || `REC-${clientId}-${i + 1}-${Date.now()}`).slice(0, 80);
    const dt = String(item.date || nowIso.slice(0, 10)).slice(0, 20);
    const title = String(item.title || "").trim().slice(0, 300);
    const qty = Math.max(1, Number(item.qty) || 1);
    if (!title) continue;
    statements.push(
      db.prepare("INSERT INTO client_records (record_id, client_id, date, title, qty, updated_at) VALUES (?, ?, ?, ?, ?, ?)")
        .bind(recId, clientId, dt, title, qty, nowIso)
    );
  }
  await db.batch(statements);
  return getClientRecords(db, clientId);
}

async function loadSuiteData(db, clientId) {
  const [empsRes, attRes, regRes, tsRes, leavesRes, expRes, loansRes, payRes, assetsRes, wfRes, records] = await Promise.all([
    db.prepare("SELECT * FROM hr_employees WHERE client_id = ? ORDER BY updated_at DESC").bind(clientId).all(),
    db.prepare("SELECT * FROM hr_attendance WHERE client_id = ? ORDER BY work_date DESC, updated_at DESC").bind(clientId).all(),
    db.prepare("SELECT * FROM hr_regularizations WHERE client_id = ? ORDER BY work_date DESC, updated_at DESC").bind(clientId).all(),
    db.prepare("SELECT * FROM hr_timesheets WHERE client_id = ? ORDER BY work_date DESC, updated_at DESC").bind(clientId).all(),
    db.prepare("SELECT * FROM hr_leaves WHERE client_id = ? ORDER BY from_date DESC, updated_at DESC").bind(clientId).all(),
    db.prepare("SELECT * FROM hr_expenses WHERE client_id = ? ORDER BY expense_date DESC, updated_at DESC").bind(clientId).all(),
    db.prepare("SELECT * FROM hr_loans WHERE client_id = ? ORDER BY updated_at DESC").bind(clientId).all(),
    db.prepare("SELECT * FROM hr_payroll WHERE client_id = ? ORDER BY pay_period DESC, updated_at DESC").bind(clientId).all(),
    db.prepare("SELECT * FROM hr_assets WHERE client_id = ? ORDER BY updated_at DESC").bind(clientId).all(),
    db.prepare("SELECT * FROM hr_workflows WHERE client_id = ? ORDER BY updated_at DESC").bind(clientId).all(),
    getClientRecords(db, clientId)
  ]);

  return {
    employees: empsRes.results || [],
    attendance: attRes.results || [],
    regularizations: regRes.results || [],
    timesheets: tsRes.results || [],
    leaves: leavesRes.results || [],
    expenses: expRes.results || [],
    loans: loansRes.results || [],
    payroll: payRes.results || [],
    assets: assetsRes.results || [],
    workflows: wfRes.results || [],
    records
  };
}

async function handleApi(request, env) {
  if (request.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: CORS_HEADERS });
  }

  const db = env.DB;
  if (!db) {
    return jsonRes({ status: "error", ok: false, message: "Cloudflare D1 binding 'DB' is missing in wrangler.toml." }, 500);
  }
  await ensureTables(db);

  const nowIso = new Date().toISOString();

  if (request.method === "GET") {
    return jsonRes({
      status: "ok",
      ok: true,
      service: "JoinKit by ShivTrix Enterprises HRStop-Style Commercial Suite API (Cloudflare D1)",
      version: "4.0.0-hrstop",
      timestamp: nowIso
    });
  }

  if (request.method !== "POST") {
    return jsonRes({ status: "error", ok: false, message: "Method not allowed" }, 405);
  }

  let body;
  try {
    const raw = await request.text();
    if (raw.length > 3500000) return jsonRes({ status: "error", ok: false, message: "Payload too large" }, 413);
    body = JSON.parse(raw);
  } catch (_) {
    return jsonRes({ status: "error", ok: false, message: "Invalid JSON payload" }, 400);
  }

  const action = String(body.action || "").trim();

  try {
    if (action === "ping") {
      return jsonRes({ status: "ok", ok: true, service: "JoinKit HRStop Suite (Cloudflare D1)", version: "4.0.0-hrstop" });
    }

    if (action === "super_login") {
      const secret = String(env.SUPER_ADMIN_SECRET || "").trim();
      if (!secret || secret.length < 6) {
        return jsonRes({ status: "error", ok: false, message: "SUPER_ADMIN_SECRET is not configured in Cloudflare Worker Secrets." }, 500);
      }
      const supplied = String(body.secret || body.super_secret || "").trim();
      if (!timingSafeEqual(supplied, secret)) {
        return jsonRes({ status: "error", ok: false, message: "Invalid Super Admin key." }, 401);
      }
      const token = await createSession(db, "SUPER", "MASTER", "SUPERADMIN");
      return jsonRes({ status: "ok", ok: true, auth_token: token });
    }

    if (action === "super_list_clients" || action === "super_list_tenants") {
      await requireSession(db, body.auth_token, "SUPER");
      const res = await db.prepare(
        "SELECT client_id, username, company_name, contact_name, email, phone, apps_script_url, sheet_id, plan_notes, status, created_at, updated_at FROM clients ORDER BY created_at DESC"
      ).all();
      const clients = res.results || [];
      return jsonRes({ status: "ok", ok: true, clients, tenants: clients });
    }

    if (action === "super_upsert_client" || action === "super_upsert_tenant") {
      await requireSession(db, body.auth_token, "SUPER");
      const username = normUser(body.username || body.company_id);
      const password = String(body.password || body.admin_pin || "");
      const companyName = String(body.company_name || "").trim();
      const contactName = String(body.contact_name || body.admin_name || "").trim();
      const email = String(body.email || body.admin_email || "").trim();
      const phone = String(body.phone || "").trim();
      const appsScriptUrl = String(body.apps_script_url || env.DEFAULT_APPS_SCRIPT_URL || "").trim();
      const sheetId = String(body.sheet_id || body.buyer_sheet_id || "").trim();
      const planNotes = String(body.plan_notes || "HRStop-Style Commercial Suite").trim();

      if (!username || username.length < 2) {
        return jsonRes({ status: "error", ok: false, message: "Client username is required." }, 400);
      }
      if (!companyName) {
        return jsonRes({ status: "error", ok: false, message: "Client company/business name is required." }, 400);
      }

      const existing = await db.prepare("SELECT * FROM clients WHERE username = ?").bind(username).first();
      if (!existing && password.length < 6) {
        return jsonRes({ status: "error", ok: false, message: "Password must be at least 6 characters for a new client." }, 400);
      }
      if (password && password.length < 6) {
        return jsonRes({ status: "error", ok: false, message: "New password must be at least 6 characters." }, 400);
      }

      const pwHash = password ? await hashPassword(password) : existing.password_hash;

      if (existing) {
        await db.prepare(`
          UPDATE clients
          SET password_hash = ?, company_name = ?, contact_name = ?, email = ?, phone = ?, apps_script_url = ?, sheet_id = ?, plan_notes = ?, status = 'ACTIVE', updated_at = ?
          WHERE client_id = ?
        `).bind(pwHash, companyName, contactName, email, phone, appsScriptUrl, sheetId, planNotes, nowIso, existing.client_id).run();

        const updated = await db.prepare("SELECT client_id, username, company_name, contact_name, email, phone, apps_script_url, sheet_id, plan_notes, status, created_at, updated_at FROM clients WHERE client_id = ?")
          .bind(existing.client_id).first();
        return jsonRes({ status: "ok", ok: true, message: `Updated client ${companyName} (${username})`, client: updated });
      } else {
        const clientId = "CL-" + normCode(username).slice(0, 12) + "-" + Math.random().toString(36).slice(2, 5).toUpperCase();
        await db.prepare(`
          INSERT INTO clients (client_id, username, password_hash, company_name, contact_name, email, phone, apps_script_url, sheet_id, plan_notes, status, created_at, updated_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'ACTIVE', ?, ?)
        `).bind(clientId, username, pwHash, companyName, contactName, email, phone, appsScriptUrl, sheetId, planNotes, nowIso, nowIso).run();

        const created = await db.prepare("SELECT client_id, username, company_name, contact_name, email, phone, apps_script_url, sheet_id, plan_notes, status, created_at, updated_at FROM clients WHERE client_id = ?")
          .bind(clientId).first();
        return jsonRes({ status: "ok", ok: true, message: `Created client ${companyName} (${username})`, client: created });
      }
    }

    if (action === "super_toggle_client" || action === "super_toggle_status") {
      await requireSession(db, body.auth_token, "SUPER");
      const cid = String(body.client_id || body.company_id || "").trim();
      const nextStatus = body.status === "SUSPENDED" ? "SUSPENDED" : "ACTIVE";
      await db.prepare("UPDATE clients SET status = ?, updated_at = ? WHERE client_id = ?").bind(nextStatus, nowIso, cid).run();
      return jsonRes({ status: "ok", ok: true });
    }

    if (action === "client_login" || action === "admin_login") {
      const username = normUser(body.username || body.company_id || body.email);
      const password = String(body.password || body.pin || body.admin_pin || "");
      if (!username || !password) {
        return jsonRes({ status: "error", ok: false, message: "Enter your username and password." }, 400);
      }
      const client = await db.prepare("SELECT * FROM clients WHERE username = ?").bind(username).first();
      if (!client || !(await verifyPassword(password, client.password_hash))) {
        return jsonRes({ status: "error", ok: false, message: "Invalid username or password." }, 401);
      }
      if (String(client.status || "ACTIVE").toUpperCase() !== "ACTIVE") {
        return jsonRes({ status: "error", ok: false, message: "This client account is suspended." }, 403);
      }
      const token = await createSession(db, "CLIENT", client.client_id, client.username);
      const effectiveScriptUrl = client.apps_script_url || String(env.DEFAULT_APPS_SCRIPT_URL || "").trim();
      const suite = await loadSuiteData(db, client.client_id);
      return jsonRes({
        status: "ok", ok: true, authorized: true, auth_token: token, records: suite.records, suite,
        client: {
          client_id: client.client_id, username: client.username, company_name: client.company_name,
          contact_name: client.contact_name || "", email: client.email || "", phone: client.phone || "",
          apps_script_url: effectiveScriptUrl, sheet_id: client.sheet_id || "",
          plan_notes: client.plan_notes || "HRStop-Style Commercial Suite", status: client.status
        }
      });
    }

    if (action === "client_verify") {
      const sess = await requireSession(db, body.auth_token, "CLIENT");
      const client = await db.prepare("SELECT client_id, username, company_name, contact_name, email, phone, apps_script_url, sheet_id, plan_notes, status FROM clients WHERE client_id = ?")
        .bind(sess.client_id).first();
      if (!client || String(client.status).toUpperCase() !== "ACTIVE") {
        return jsonRes({ status: "error", ok: false, message: "Client account inactive or suspended." }, 403);
      }
      const effectiveScriptUrl = client.apps_script_url || String(env.DEFAULT_APPS_SCRIPT_URL || "").trim();
      const suite = await loadSuiteData(db, client.client_id);
      return jsonRes({ status: "ok", ok: true, authorized: true, records: suite.records, suite, client: { ...client, apps_script_url: effectiveScriptUrl } });
    }

    if (action === "hr_suite_load") {
      const sess = await requireSession(db, body.auth_token, "CLIENT");
      const suite = await loadSuiteData(db, sess.client_id);
      return jsonRes({ status: "ok", ok: true, suite, records: suite.records });
    }

    if (action === "client_sync_records") {
      const sess = await requireSession(db, body.auth_token, "CLIENT");
      const saved = await saveClientRecords(db, sess.client_id, body.rows, nowIso);
      return jsonRes({ status: "ok", ok: true, records: saved, count: saved.length });
    }

    if (action === "hr_emp_upsert") {
      const sess = await requireSession(db, body.auth_token, "CLIENT");
      const cid = sess.client_id;
      const fullName = String(body.full_name || "").trim();
      if (!fullName) return jsonRes({ status: "error", ok: false, message: "Employee full name is required." }, 400);
      const empId = normCode(body.emp_id || ("EMP-" + Date.now().toString(36).slice(-5).toUpperCase()));
      await db.prepare(`
        INSERT INTO hr_employees (emp_id, client_id, full_name, email, phone, department, designation, shift_name, manager_name, join_date, exit_date, status, basic_salary, allowances, deductions, pf_enabled, esi_enabled, pt_amount, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(client_id, emp_id) DO UPDATE SET
          full_name = excluded.full_name, email = excluded.email, phone = excluded.phone,
          department = excluded.department, designation = excluded.designation, shift_name = excluded.shift_name,
          manager_name = excluded.manager_name, join_date = excluded.join_date, exit_date = excluded.exit_date,
          status = excluded.status, basic_salary = excluded.basic_salary, allowances = excluded.allowances,
          deductions = excluded.deductions, pf_enabled = excluded.pf_enabled, esi_enabled = excluded.esi_enabled,
          pt_amount = excluded.pt_amount, updated_at = excluded.updated_at
      `).bind(
        empId, cid, fullName, String(body.email || "").trim(), String(body.phone || "").trim(),
        String(body.department || "General").trim(), String(body.designation || "Staff").trim(),
        String(body.shift_name || "General (09:30-18:30)").trim(), String(body.manager_name || "").trim(),
        String(body.join_date || nowIso.slice(0, 10)).trim(), String(body.exit_date || "").trim(),
        String(body.status || "ACTIVE").trim().toUpperCase(),
        Number(body.basic_salary) || 0, Number(body.allowances) || 0, Number(body.deductions) || 0,
        body.pf_enabled === false || body.pf_enabled === 0 ? 0 : 1,
        body.esi_enabled ? 1 : 0,
        body.pt_amount !== undefined ? Number(body.pt_amount) || 0 : 200,
        nowIso
      ).run();
      const suite = await loadSuiteData(db, cid);
      return jsonRes({ status: "ok", ok: true, emp_id: empId, suite });
    }

    if (action === "hr_attendance_punch") {
      const sess = await requireSession(db, body.auth_token, "CLIENT");
      const cid = sess.client_id;
      const empId = normCode(body.emp_id || "EMP-001");
      const empName = String(body.emp_name || empId).trim();
      const workDate = String(body.work_date || nowIso.slice(0, 10)).trim();
      const attId = String(body.att_id || ("ATT-" + cid + "-" + empId + "-" + workDate + "-" + Date.now().toString(36).slice(-4)));
      await db.prepare(`
        INSERT INTO hr_attendance (att_id, client_id, emp_id, emp_name, work_date, check_in, check_out, mode, geo_tag, status, notes, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).bind(
        attId, cid, empId, empName, workDate,
        String(body.check_in || nowIso.slice(11, 16)).trim(), String(body.check_out || "").trim(),
        String(body.mode || "WEB").trim().toUpperCase(), String(body.geo_tag || "").trim(),
        String(body.status || "PRESENT").trim().toUpperCase(), String(body.notes || "").trim(), nowIso
      ).run();
      const suite = await loadSuiteData(db, cid);
      return jsonRes({ status: "ok", ok: true, att_id: attId, suite });
    }

    if (action === "hr_regularization_request") {
      const sess = await requireSession(db, body.auth_token, "CLIENT");
      const cid = sess.client_id;
      const regId = "REG-" + Date.now().toString(36).toUpperCase();
      await db.prepare(`
        INSERT INTO hr_regularizations (reg_id, client_id, emp_id, emp_name, work_date, requested_in, requested_out, reason, status, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'PENDING', ?)
      `).bind(
        regId, cid, normCode(body.emp_id || "EMP-001"), String(body.emp_name || "Employee").trim(),
        String(body.work_date || nowIso.slice(0, 10)).trim(),
        String(body.requested_in || "09:30").trim(), String(body.requested_out || "18:30").trim(),
        String(body.reason || "Missed punch").trim(), nowIso
      ).run();
      const suite = await loadSuiteData(db, cid);
      return jsonRes({ status: "ok", ok: true, reg_id: regId, suite });
    }

    if (action === "hr_regularization_decide") {
      const sess = await requireSession(db, body.auth_token, "CLIENT");
      const cid = sess.client_id;
      const regId = String(body.reg_id || "").trim();
      const nextStatus = String(body.status || "APPROVED").toUpperCase();
      const reg = await db.prepare("SELECT * FROM hr_regularizations WHERE client_id = ? AND reg_id = ?").bind(cid, regId).first();
      await db.prepare("UPDATE hr_regularizations SET status = ?, updated_at = ? WHERE client_id = ? AND reg_id = ?")
        .bind(nextStatus, nowIso, cid, regId).run();
      if (nextStatus === "APPROVED" && reg) {
        const attId = "ATT-REG-" + regId;
        await db.prepare(`
          INSERT INTO hr_attendance (att_id, client_id, emp_id, emp_name, work_date, check_in, check_out, mode, geo_tag, status, notes, updated_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, 'REGULARIZED', '', 'PRESENT', ?, ?)
        `).bind(attId, cid, reg.emp_id, reg.emp_name, reg.work_date, reg.requested_in, reg.requested_out, "Regularized: " + reg.reason, nowIso).run();
      }
      const suite = await loadSuiteData(db, cid);
      return jsonRes({ status: "ok", ok: true, suite });
    }

    if (action === "hr_timesheet_submit") {
      const sess = await requireSession(db, body.auth_token, "CLIENT");
      const cid = sess.client_id;
      const tsId = "TS-" + Date.now().toString(36).toUpperCase();
      await db.prepare(`
        INSERT INTO hr_timesheets (ts_id, client_id, emp_id, emp_name, project_name, task_summary, work_date, hours, billable, status, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'SUBMITTED', ?)
      `).bind(
        tsId, cid, normCode(body.emp_id || "EMP-001"), String(body.emp_name || "Employee").trim(),
        String(body.project_name || "Internal Ops").trim(), String(body.task_summary || "Project work").trim(),
        String(body.work_date || nowIso.slice(0, 10)).trim(), Math.max(0.25, Number(body.hours) || 8),
        body.billable === false || body.billable === 0 ? 0 : 1, nowIso
      ).run();
      const suite = await loadSuiteData(db, cid);
      return jsonRes({ status: "ok", ok: true, ts_id: tsId, suite });
    }

    if (action === "hr_timesheet_decide") {
      const sess = await requireSession(db, body.auth_token, "CLIENT");
      const cid = sess.client_id;
      await db.prepare("UPDATE hr_timesheets SET status = ?, updated_at = ? WHERE client_id = ? AND ts_id = ?")
        .bind(String(body.status || "APPROVED").toUpperCase(), nowIso, cid, String(body.ts_id || "").trim()).run();
      const suite = await loadSuiteData(db, cid);
      return jsonRes({ status: "ok", ok: true, suite });
    }

    if (action === "hr_leave_request") {
      const sess = await requireSession(db, body.auth_token, "CLIENT");
      const cid = sess.client_id;
      const leaveId = "LV-" + Date.now().toString(36).toUpperCase();
      await db.prepare(`
        INSERT INTO hr_leaves (leave_id, client_id, emp_id, emp_name, leave_type, from_date, to_date, days, reason, status, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'PENDING', ?)
      `).bind(
        leaveId, cid, normCode(body.emp_id || "EMP-001"), String(body.emp_name || "Employee").trim(),
        String(body.leave_type || "CASUAL").trim().toUpperCase(),
        String(body.from_date || nowIso.slice(0, 10)).trim(), String(body.to_date || body.from_date || nowIso.slice(0, 10)).trim(),
        Math.max(0.5, Number(body.days) || 1), String(body.reason || "").trim(), nowIso
      ).run();
      const suite = await loadSuiteData(db, cid);
      return jsonRes({ status: "ok", ok: true, leave_id: leaveId, suite });
    }

    if (action === "hr_leave_decide") {
      const sess = await requireSession(db, body.auth_token, "CLIENT");
      const cid = sess.client_id;
      await db.prepare("UPDATE hr_leaves SET status = ?, updated_at = ? WHERE client_id = ? AND leave_id = ?")
        .bind(String(body.status || "APPROVED").toUpperCase(), nowIso, cid, String(body.leave_id || "").trim()).run();
      const suite = await loadSuiteData(db, cid);
      return jsonRes({ status: "ok", ok: true, suite });
    }

    if (action === "hr_expense_submit") {
      const sess = await requireSession(db, body.auth_token, "CLIENT");
      const cid = sess.client_id;
      const expId = "EXP-" + Date.now().toString(36).toUpperCase();
      await db.prepare(`
        INSERT INTO hr_expenses (expense_id, client_id, emp_id, emp_name, category, amount, expense_date, notes, status, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'PENDING', ?)
      `).bind(
        expId, cid, normCode(body.emp_id || "EMP-001"), String(body.emp_name || "Employee").trim(),
        String(body.category || "TRAVEL").trim().toUpperCase(), Math.max(0, Number(body.amount) || 0),
        String(body.expense_date || nowIso.slice(0, 10)).trim(), String(body.notes || "").trim(), nowIso
      ).run();
      const suite = await loadSuiteData(db, cid);
      return jsonRes({ status: "ok", ok: true, expense_id: expId, suite });
    }

    if (action === "hr_expense_decide") {
      const sess = await requireSession(db, body.auth_token, "CLIENT");
      const cid = sess.client_id;
      await db.prepare("UPDATE hr_expenses SET status = ?, updated_at = ? WHERE client_id = ? AND expense_id = ?")
        .bind(String(body.status || "APPROVED").toUpperCase(), nowIso, cid, String(body.expense_id || "").trim()).run();
      const suite = await loadSuiteData(db, cid);
      return jsonRes({ status: "ok", ok: true, suite });
    }

    if (action === "hr_loan_upsert") {
      const sess = await requireSession(db, body.auth_token, "CLIENT");
      const cid = sess.client_id;
      const loanId = String(body.loan_id || ("LN-" + Date.now().toString(36).toUpperCase()));
      const principal = Math.max(0, Number(body.principal) || 0);
      const emi = Math.max(0, Number(body.monthly_emi) || 0);
      const balance = body.balance !== undefined ? Math.max(0, Number(body.balance) || 0) : principal;
      await db.prepare(`
        INSERT INTO hr_loans (loan_id, client_id, emp_id, emp_name, loan_type, principal, monthly_emi, balance, status, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(loan_id) DO UPDATE SET
          monthly_emi = excluded.monthly_emi, balance = excluded.balance, status = excluded.status, updated_at = excluded.updated_at
      `).bind(
        loanId, cid, normCode(body.emp_id || "EMP-001"), String(body.emp_name || "Employee").trim(),
        String(body.loan_type || "ADVANCE").trim().toUpperCase(), principal, emi, balance,
        balance <= 0 ? "CLOSED" : String(body.status || "ACTIVE").trim().toUpperCase(), nowIso
      ).run();
      const suite = await loadSuiteData(db, cid);
      return jsonRes({ status: "ok", ok: true, loan_id: loanId, suite });
    }

    if (action === "hr_payroll_generate") {
      const sess = await requireSession(db, body.auth_token, "CLIENT");
      const cid = sess.client_id;
      const payPeriod = String(body.pay_period || nowIso.slice(0, 7)).trim();
      const [empsRes, attRes, loansRes] = await Promise.all([
        db.prepare("SELECT * FROM hr_employees WHERE client_id = ? AND status != 'EXITED'").bind(cid).all(),
        db.prepare("SELECT * FROM hr_attendance WHERE client_id = ? AND work_date LIKE ?").bind(cid, `${payPeriod}%`).all(),
        db.prepare("SELECT * FROM hr_loans WHERE client_id = ? AND status = 'ACTIVE' AND balance > 0").bind(cid).all()
      ]);
      const emps = empsRes.results || [];
      const atts = attRes.results || [];
      const activeLoans = loansRes.results || [];

      await db.prepare("DELETE FROM hr_payroll WHERE client_id = ? AND pay_period = ?").bind(cid, payPeriod).run();
      const inserts = [];
      for (const emp of emps) {
        const basic = Math.max(0, Number(emp.basic_salary) || 0);
        const allow = Math.max(0, Number(emp.allowances) || 0);
        const gross = basic + allow;
        const lopFromAtt = atts.filter((a) => a.emp_id === emp.emp_id && String(a.status).toUpperCase() === "LOP").length;
        const lopDays = Math.max(lopFromAtt, Number(body.default_lop_days) || 0);
        const lopDed = Math.round((gross / 30) * lopDays * 100) / 100;
        const pfDed = emp.pf_enabled ? Math.round(basic * 0.12 * 100) / 100 : 0;
        const esiDed = emp.esi_enabled && gross <= 21000 ? Math.round(gross * 0.0075 * 100) / 100 : 0;
        const ptDed = emp.pt_amount !== undefined ? Math.max(0, Number(emp.pt_amount) || 0) : 200;

        let loanDed = 0;
        for (const ln of activeLoans.filter((x) => x.emp_id === emp.emp_id)) {
          const take = Math.min(Number(ln.balance) || 0, Number(ln.monthly_emi) || 0);
          loanDed += take;
          const nextBal = Math.max(0, (Number(ln.balance) || 0) - take);
          inserts.push(
            db.prepare("UPDATE hr_loans SET balance = ?, status = ?, updated_at = ? WHERE loan_id = ?")
              .bind(nextBal, nextBal <= 0 ? "CLOSED" : "ACTIVE", nowIso, ln.loan_id)
          );
        }
        loanDed = Math.round(loanDed * 100) / 100;

        const otherDed = Math.max(0, Number(emp.deductions) || 0);
        const netPay = Math.max(0, Math.round((gross - lopDed - pfDed - esiDed - ptDed - loanDed - otherDed) * 100) / 100);
        const payId = `PAY-${payPeriod}-${emp.emp_id}`;
        inserts.push(
          db.prepare(`
            INSERT INTO hr_payroll (payroll_id, client_id, pay_period, emp_id, emp_name, gross_pay, lop_days, lop_deduction, pf_deduction, esi_deduction, pt_deduction, loan_deduction, other_deductions, net_pay, status, updated_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'GENERATED', ?)
          `).bind(payId, cid, payPeriod, emp.emp_id, emp.full_name, gross, lopDays, lopDed, pfDed, esiDed, ptDed, loanDed, otherDed, netPay, nowIso)
        );
      }
      if (inserts.length) await db.batch(inserts);
      const suite = await loadSuiteData(db, cid);
      return jsonRes({ status: "ok", ok: true, pay_period: payPeriod, count: emps.length, suite });
    }

    if (action === "hr_asset_upsert") {
      const sess = await requireSession(db, body.auth_token, "CLIENT");
      const cid = sess.client_id;
      const name = String(body.name || "").trim();
      if (!name) return jsonRes({ status: "error", ok: false, message: "Asset name is required." }, 400);
      const assetId = normCode(body.asset_id || ("AST-" + Date.now().toString(36).slice(-5).toUpperCase()));
      await db.prepare(`
        INSERT INTO hr_assets (asset_id, client_id, name, category, serial_no, assigned_to, status, notes, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(client_id, asset_id) DO UPDATE SET
          name = excluded.name, category = excluded.category, serial_no = excluded.serial_no,
          assigned_to = excluded.assigned_to, status = excluded.status, notes = excluded.notes, updated_at = excluded.updated_at
      `).bind(
        assetId, cid, name, String(body.category || "Hardware").trim(), String(body.serial_no || "").trim(),
        String(body.assigned_to || "").trim(), String(body.status || "IN_STOCK").trim().toUpperCase(),
        String(body.notes || "").trim(), nowIso
      ).run();
      const suite = await loadSuiteData(db, cid);
      return jsonRes({ status: "ok", ok: true, asset_id: assetId, suite });
    }

    if (action === "hr_workflow_upsert") {
      const sess = await requireSession(db, body.auth_token, "CLIENT");
      const cid = sess.client_id;
      const checklistItem = String(body.checklist_item || "").trim();
      if (!checklistItem) return jsonRes({ status: "error", ok: false, message: "Checklist step is required." }, 400);
      const flowId = String(body.flow_id || ("WF-" + Date.now().toString(36).slice(-5).toUpperCase()));
      await db.prepare(`
        INSERT INTO hr_workflows (flow_id, client_id, emp_id, emp_name, flow_type, checklist_item, due_date, status, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(flow_id) DO UPDATE SET status = excluded.status, updated_at = excluded.updated_at
      `).bind(
        flowId, cid, normCode(body.emp_id || "EMP-001"), String(body.emp_name || "Employee").trim(),
        String(body.flow_type || "ONBOARD").trim().toUpperCase(), checklistItem,
        String(body.due_date || nowIso.slice(0, 10)).trim(), String(body.status || "OPEN").trim().toUpperCase(), nowIso
      ).run();
      const suite = await loadSuiteData(db, cid);
      return jsonRes({ status: "ok", ok: true, flow_id: flowId, suite });
    }

    if (action === "backup_to_apps_script") {
      const sess = await requireSession(db, body.auth_token, "CLIENT");
      const client = await db.prepare("SELECT * FROM clients WHERE client_id = ?").bind(sess.client_id).first();
      if (!client) return jsonRes({ status: "error", ok: false, message: "Client account not found." }, 404);

      const scriptUrl = String(body.apps_script_url || client.apps_script_url || env.DEFAULT_APPS_SCRIPT_URL || "").trim();
      if (!/^https:\/\/script\.google(usercontent)?\.com\/[^\s]+\/exec$/.test(scriptUrl)) {
        return jsonRes({ status: "error", ok: false, message: "Optional Google Apps Script /exec URL is not set for this client." }, 400);
      }

      const sheetId = String(body.sheet_id || client.sheet_id || "").trim();
      if (body.apps_script_url || body.sheet_id) {
        await db.prepare("UPDATE clients SET apps_script_url = ?, sheet_id = ?, updated_at = ? WHERE client_id = ?")
          .bind(scriptUrl, sheetId, nowIso, client.client_id).run();
      }

      const suite = await loadSuiteData(db, client.client_id);
      const payload = {
        action: "backup_excel",
        mode: "replace_company_sheet",
        client_id: client.client_id,
        username: client.username,
        company_name: client.company_name,
        email: client.email || "",
        sheet_id: sheetId,
        timestamp: nowIso,
        file_name: String(body.file_name || `${client.client_id}_HRStop_Suite_${nowIso.slice(0, 10)}.csv`),
        csv_content: String(body.csv_content || ""),
        rows: Array.isArray(body.rows) ? body.rows : suite.records,
        suite
      };

      const gasRes = await fetch(scriptUrl, {
        method: "POST",
        redirect: "follow",
        headers: { "Content-Type": "text/plain;charset=utf-8" },
        body: JSON.stringify(payload)
      });
      const gasText = await gasRes.text();
      let gasJson = {};
      try { gasJson = JSON.parse(gasText); } catch (_) { gasJson = { ok: gasRes.ok, raw: gasText }; }

      if (!gasRes.ok || gasJson.ok === false || gasJson.status === "error") {
        throw new Error(gasJson.error || gasJson.message || "Google Apps Script backup failed.");
      }

      return jsonRes({
        status: "ok", ok: true,
        message: gasJson.message || `Updated dedicated Google Sheet for ${client.company_name} with zero duplicates.`,
        sheet_url: gasJson.sheet_url || (sheetId ? `https://docs.google.com/spreadsheets/d/${sheetId}/edit` : ""),
        gas_response: gasJson
      });
    }

    if (action === "auth_logout" || action === "logout") {
      if (body.auth_token) {
        await db.prepare("DELETE FROM sessions WHERE token = ?").bind(String(body.auth_token)).run();
      }
      return jsonRes({ status: "ok", ok: true });
    }

    return jsonRes({ status: "error", ok: false, message: `Unknown action: ${action}` }, 400);
  } catch (err) {
    return jsonRes({ status: "error", ok: false, message: err.message || "Internal server error" }, 401);
  }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === "/api" || url.pathname === "/api/auth" || url.pathname.startsWith("/api/")) {
      return handleApi(request, env);
    }
    if (env.ASSETS) {
      return env.ASSETS.fetch(request);
    }
    return new Response("JoinKit by ShivTrix Enterprises HRStop Commercial Suite Worker active", { status: 200 });
  }
};
