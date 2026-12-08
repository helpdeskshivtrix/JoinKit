import { h, toast, modal, formModal, formEl, table, badge, kv, spinner, confirmBox, qrAsset, qrEmp, printLabels, toCsv, downloadFile, money, today, debounce } from "./ui.js";
import { A, hooks, call, cats, currency, siteBase, companyId, safe } from "./admin-core.js";
import { openAsset } from "./admin-assets.js";

// ---------------------------------------------------------------- dashboard
export async function viewDashboard(el) {
  const box = h("div", {}, spinner());
  el.append(h("div", { class: "top" }, h("h1", {}, "Dashboard"), h("span", { class: "spacer" }), h("button", { class: "btn", onclick: () => hooks.go("assets") }, "Assets"), h("button", { class: "btn primary", onclick: () => hooks.startFlow("ONBOARD") }, "+ Onboard"), h("button", { class: "btn danger", onclick: () => hooks.startFlow("OFFBOARD") }, "+ Offboard")), box);
  try {
    const d = await call("admin_dashboard"); const c = currency(), S = d.assets.by_status;
    const kpi = (v, l, go) => h("div", { class: "card kpi" + (go ? " click" : ""), style: go ? "cursor:pointer" : "", onclick: go ? () => hooks.go(go) : null }, h("b", {}, String(v)), h("span", {}, l));
    box.replaceChildren(
      h("div", { class: "grid g4" }, kpi(d.assets.total, "Total assets", "assets"), kpi(S.ASSIGNED || 0, "Assigned", "assets"), kpi(S.IN_STOCK || 0, "In stock", "assets"), kpi((S.IN_REPAIR || 0), "In repair", "assets"), kpi(S.LOST || 0, "Lost"),
        kpi(d.employees.total, "Employees", "people"), kpi(d.flows.filter((f) => f.type === "ONBOARD").length, "Onboarding now", "onboarding"), kpi(d.flows.filter((f) => f.type === "OFFBOARD").length, "Offboarding now", "offboarding"), kpi(d.requests_open, "Open requests", "requests"), kpi(d.overdue_total, "Overdue tasks"),
        kpi(money(d.assets.cost, c), "Purchase value"), kpi(money(d.assets.book_value, c), "Book value today")),
      h("div", { class: "grid g2", style: "margin-top:1rem" },
        h("div", { class: "card" }, h("h3", {}, "Checklists in progress"), d.flows.length ? d.flows.map((f) => h("div", { style: "margin:.5rem 0;cursor:pointer", onclick: () => hooks.openWorkflow(f.workflow_id) }, h("div", { class: "row" }, h("b", {}, f.emp_name), badge(f.type === "ONBOARD" ? "ONBOARDING" : "OFFBOARDING"), f.progress.ready ? h("span", { class: "badge ok" }, "READY TO CLOSE") : null, h("span", { class: "spacer" }), h("small", {}, f.target_date)), h("div", { class: "bar" }, h("i", { style: "width:" + (f.progress.required ? Math.round(100 * f.progress.required_done / f.progress.required) : 100) + "%" })))) : h("div", { class: "empty" }, "None right now.")),
        h("div", { class: "card" }, h("h3", {}, "Overdue tasks"), d.overdue.length ? table([{ h: "Task", f: (t) => t.title }, { h: "For", f: (t) => t.emp_name }, { h: "Owner", f: (t) => t.owner }, { h: "Due", f: (t) => t.due_date }], d.overdue, { onRow: (t) => hooks.openWorkflow(t.workflow_id) }) : h("div", { class: "empty" }, "Nothing overdue.")),
        h("div", { class: "card" }, h("h3", {}, "Warranty watch (" + A.boot.settings.warranty_alert_days + " days)"), d.warranty.length ? table([{ h: "Asset", f: (a) => a.asset_id + " " + a.name }, { h: "Ends", f: (a) => a.warranty_end + (a.expired ? " (expired)" : "") }, { h: "With", f: (a) => a.holder }], d.warranty, { onRow: (a) => openAsset(a.asset_id) }) : h("div", { class: "empty" }, "No warranties ending soon.")),
        h("div", { class: "card" }, h("h3", {}, "Joining / leaving soon (14 days)"), d.joining_soon.length + d.exiting_soon.length ? [d.joining_soon.map((x) => h("div", {}, "Joins " + x.date + " - " + x.name)), d.exiting_soon.map((x) => h("div", {}, "Last day " + x.date + " - " + x.name))] : h("div", { class: "empty" }, "No joiners or leavers."))),
      h("div", { class: "grid g2", style: "margin-top:1rem" },
        h("div", { class: "card" }, h("h3", {}, "Assets by category"), Object.keys(d.assets.by_category).sort().map((k) => { const x = d.assets.by_category[k]; return h("div", { style: "margin:.4rem 0" }, h("div", { class: "row" }, h("span", {}, k), h("span", { class: "spacer" }), h("small", {}, x.assigned + " / " + x.total + " assigned")), h("div", { class: "bar" }, h("i", { style: "width:" + Math.round(100 * x.assigned / Math.max(1, x.total)) + "%" }))); })),
        h("div", { class: "card" }, h("div", { class: "row" }, h("h3", { style: "margin:0" }, "Notifications"), h("span", { class: "spacer" }), h("button", { class: "btn sm ghost", onclick: async () => { await safe(() => call("notif_read")); hooks.go("dashboard"); } }, "Mark read")),
          d.notifications.length ? d.notifications.slice(0, 8).map((n) => h("div", { style: "padding:.3rem 0;border-bottom:1px solid var(--line)" }, h("b", {}, n.title + (n.unread ? " *" : "")), h("div", { class: "muted" }, n.message), h("small", {}, n.time))) : h("div", { class: "empty" }, "No notifications."),
          d.mail_quota !== null ? h("small", { style: "display:block;margin-top:.6rem" }, "Google mail quota left today: " + d.mail_quota) : null)));
  } catch (e) { box.replaceChildren(h("div", { class: "empty" }, e.message)); }
}

// ---------------------------------------------------------------- QR labels
export async function viewLabels(el) {
  let kind = "assets", rows = [], sel = new Set();
  const box = h("div", {}, spinner());
  const catSel = h("select", {}, [h("option", { value: "" }, "All categories"), ...cats().map((c) => h("option", { value: c.category }, c.category))]);
  const statSel = h("select", {}, [h("option", { value: "" }, "Any status"), ...A.boot.constants.statuses.map((s) => h("option", { value: s }, s.replace("_", " ")))]);
  const q = h("input", { placeholder: "Filter...", "aria-label": "Filter" });
  const load = async () => {
    box.replaceChildren(spinner()); sel = new Set();
    try {
      rows = kind === "assets" ? (await call("asset_list", { category: catSel.value, status: statSel.value, q: q.value.trim(), limit: 200, with_tokens: true })).rows : (await call("emp_list", { q: q.value.trim(), with_tokens: true })).rows.filter((e) => e.status !== "EXITED");
      draw();
    } catch (e) { box.replaceChildren(h("div", { class: "empty" }, e.message)); }
  };
  const key = (r) => (kind === "assets" ? r.asset_id : r.emp_id);
  const draw = () => {
    box.replaceChildren(h("div", { class: "row", style: "margin-bottom:.6rem" }, h("button", { class: "btn sm", onclick: () => { rows.forEach((r) => sel.add(key(r))); draw(); } }, "Select all (" + rows.length + ")"), h("button", { class: "btn sm", onclick: () => { sel.clear(); draw(); } }, "Clear"),
      h("span", { class: "spacer" }), h("small", {}, sel.size + " selected"), h("button", { class: "btn primary", disabled: !sel.size, onclick: print }, "Print labels")),
      table([{ h: "", f: (r) => h("input", { type: "checkbox", checked: sel.has(key(r)), "aria-label": "Select " + key(r), onclick: (e) => { e.stopPropagation(); if (e.target.checked) sel.add(key(r)); else sel.delete(key(r)); draw(); } }) }, { h: "ID", f: (r) => key(r) }, { h: "Name", f: (r) => (kind === "assets" ? r.name : r.full_name) }, { h: kind === "assets" ? "Category" : "Department", f: (r) => (kind === "assets" ? r.category : r.department) }], rows, { empty: "Nothing to label." }));
  };
  const print = () => {
    const base = siteBase(), cid = companyId(), brand = A.boot.tenant.company_name;
    const items = rows.filter((r) => sel.has(key(r))).map((r) => (kind === "assets" ? { line1: r.asset_id, line2: r.name, line3: r.serial_no, qr: qrAsset(base, cid, r.asset_id, r.qr_token), brand } : { line1: r.full_name, line2: r.emp_id, line3: r.department, qr: qrEmp(base, cid, r.emp_id, r.qr_token), brand }));
    printLabels(items, { title: "JoinKit labels", cols: 3 });
  };
  const tabs = h("div", { class: "tabs" }, [["assets", "Asset labels"], ["emps", "Employee badges"]].map(([k, l]) => h("button", { class: kind === k ? "on" : "", onclick: (e) => { kind = k; [...tabs.children].forEach((b) => b.classList.remove("on")); e.target.classList.add("on"); catSel.style.display = statSel.style.display = k === "assets" ? "" : "none"; load(); } }, l)));
  [catSel, statSel].forEach((s) => s.addEventListener("change", load)); q.addEventListener("input", debounce(load, 350));
  el.append(h("div", { class: "top" }, h("h1", {}, "QR labels")), h("p", { class: "muted" }, "Print on A4 sticker sheets. Each asset label opens a lost-and-found page for anyone who scans it, and lets staff and admins act on it inside the app. " + (A.boot.site_url ? "" : "Set the Site URL in Settings first so labels point to your hosted app.")), tabs, h("div", { class: "row", style: "margin-bottom:.6rem" }, catSel, statSel, q), box);
  load();
}

// ---------------------------------------------------------------- templates
export function viewTemplates(el) {
  const draw = () => {
    el.replaceChildren(h("div", { class: "top" }, h("h1", {}, "Checklist templates"), h("span", { class: "spacer" }), h("button", { class: "btn", onclick: () => editTpl(null, "ONBOARD") }, "+ Onboarding template"), h("button", { class: "btn", onclick: () => editTpl(null, "OFFBOARD") }, "+ Offboarding template")),
      table([{ h: "ID", f: (t) => t.template_id }, { h: "Name", f: (t) => t.name }, { h: "Type", f: (t) => badge(t.type === "ONBOARD" ? "ONBOARDING" : "OFFBOARDING") }, { h: "Tasks", f: (t) => t.tasks.length }, { h: "Default", f: (t) => (A.boot.settings.default_onboard_template === t.template_id || A.boot.settings.default_offboard_template === t.template_id ? "Yes" : "") }], A.boot.templates, { onRow: (t) => editTpl(t, t.type) }));
  };
  hooks.redrawTemplates = draw; draw();
}
async function refreshBoot() { const b = await call("admin_bootstrap"); A.boot = b; return b; }
function editTpl(t, type) {
  const name = h("input", { value: t ? t.name : "", placeholder: "Template name", "aria-label": "Template name" });
  const tasks = (t ? t.tasks : [{ title: "", owner: "HR", due_offset_days: 0, required: true, kind: "TASK", description: "" }]).map((x) => ({ ...x }));
  const list = h("div", {});
  const sel = (opts, v, on) => h("select", { onchange: (e) => on(e.target.value) }, opts.map((o) => h("option", { value: o, selected: o === v }, o)));
  const draw = () => list.replaceChildren(...tasks.map((x, i) => h("div", { class: "task" }, h("div", { class: "grow" },
    h("div", { class: "row" }, h("input", { value: x.title, placeholder: "Task title", "aria-label": "Task title", oninput: (e) => { x.title = e.target.value; } }),
      sel(A.boot.constants.owners, x.owner, (v) => { x.owner = v; if (v !== "EMPLOYEE" && ["DOCUMENT", "ACK"].indexOf(x.kind) >= 0) { x.kind = "TASK"; draw(); } }), sel(A.boot.constants.kinds, x.kind, (v) => { x.kind = v; if (["DOCUMENT", "ACK"].indexOf(v) >= 0) { x.owner = "EMPLOYEE"; draw(); } })),
    h("div", { class: "row", style: "margin-top:.3rem" }, h("input", { value: x.description, placeholder: "Instructions (for ASSET_ISSUE put the asset category, e.g. Laptop)", oninput: (e) => { x.description = e.target.value; } }),
      h("input", { type: "number", value: x.due_offset_days, style: "max-width:90px", title: "Due offset in days (negative = before last day)", "aria-label": "Due offset days", oninput: (e) => { x.due_offset_days = Number(e.target.value) || 0; } }),
      h("label", { class: "row" }, h("input", { type: "checkbox", checked: x.required, onchange: (e) => { x.required = e.target.checked; } }), "Required"),
      h("button", { class: "btn sm", disabled: i === 0, onclick: () => { [tasks[i - 1], tasks[i]] = [tasks[i], tasks[i - 1]]; draw(); } }, "Up"), h("button", { class: "btn sm danger", onclick: () => { tasks.splice(i, 1); draw(); } }, "Remove"))))));
  draw();
  const body = h("div", {}, h("div", { class: "row" }, name), h("p", { class: "muted" }, "Due offset: days after the " + (type === "ONBOARD" ? "joining date" : "last working day (use negative numbers for before)") + ". For ASSET_ISSUE tasks, put the asset category in Instructions so issuing e.g. a Laptop completes the task automatically."), list, h("button", { class: "btn", onclick: () => { tasks.push({ title: "", owner: "HR", due_offset_days: 0, required: true, kind: "TASK", description: "" }); draw(); } }, "+ Add task"));
  modal((t ? "Edit " : "New ") + (type === "ONBOARD" ? "onboarding" : "offboarding") + " template", body, { wide: true, buttons: [
    ...(t ? [{ label: "Delete", kind: "danger", onClick: async () => { if (!(await confirmBox("Delete template?", t.name, "Delete", "danger"))) return false; await call("tpl_delete", { template_id: t.template_id }); await refreshBoot(); toast("Deleted", "ok"); hooks.redrawTemplates(); } }] : []),
    { label: "Cancel", onClick: () => {} }, { label: "Save template", kind: "primary", onClick: async () => { await call("tpl_upsert", { template_id: t ? t.template_id : "", type, name: name.value, tasks: tasks.map((x) => ({ title: x.title, owner: x.owner, kind: x.kind, due_offset_days: x.due_offset_days, required: x.required, description: x.description })) }); await refreshBoot(); toast("Template saved", "ok"); hooks.redrawTemplates(); } }] });
}

// ---------------------------------------------------------------- reports
const REPORTS = [["asset_register", "Asset register", "Every asset with status and holder"], ["assignments", "Current assignments", "Who holds what, with acknowledgement"], ["ledger", "Asset movement ledger", "Assign / return / repair history (date range)"], ["depreciation", "Depreciation (straight-line)", "Book value per asset today"], ["warranty", "Warranty expiry", "Warranties ending in 90 days"], ["employees", "Employee directory", "With assets held and exit details"], ["workflows", "Onboarding / offboarding status", "Progress of every checklist"], ["mail_log", "E-mail log", "Delivery status of notifications"], ["audit_log", "Audit trail", "Who changed what"]];
export function viewReports(el) {
  const out = h("div", {});
  el.append(h("div", { class: "top" }, h("h1", {}, "Reports")), h("div", { class: "grid g2" }, REPORTS.map(([k, t, d]) => h("div", { class: "card" }, h("b", {}, t), h("p", { class: "muted" }, d), h("div", { class: "row" },
    h("button", { class: "btn sm", onclick: () => run(k, t, false) }, "Preview"), h("button", { class: "btn sm primary", onclick: () => run(k, t, true) }, "Download CSV"))))), out);
  async function run(k, t, dl) {
    const p = { type: k }; if (k === "ledger") { p.from = prompt("From date (YYYY-MM-DD), blank for all", "") || ""; p.to = prompt("To date (YYYY-MM-DD), blank for all", "") || ""; }
    out.replaceChildren(spinner());
    try { const r = await call("report_export", p); if (dl) { downloadFile(k + "-" + today() + ".csv", toCsv(r.columns, r.rows)); out.replaceChildren(h("p", { class: "ok" }, r.rows.length + " rows downloaded.")); return; }
      out.replaceChildren(h("h2", { style: "margin-top:1rem" }, t + " (" + r.rows.length + " rows)"), table(r.columns.map((c, i) => ({ h: c, f: (row) => row[i] })), r.rows.slice(0, 100), { empty: "No data." })); } catch (e) { out.replaceChildren(h("div", { class: "empty" }, e.message)); }
  }
}

// ---------------------------------------------------------------- settings
export function viewSettings(el) {
  const S = A.boot.settings;
  const tplOpts = (t) => A.boot.templates.filter((x) => x.type === t).map((x) => ({ v: x.template_id, l: x.name }));
  const form = formEl([
    { k: "company_display_name", label: "Company name (shown in e-mails and labels)", value: S.company_display_name, full: true }, { k: "support_email", label: "Support e-mail (lost-and-found + help)", type: "email", value: S.support_email }, { k: "support_phone", label: "Support phone", value: S.support_phone },
    { k: "reply_to", label: "Reply-to e-mail", type: "email", value: S.reply_to }, { k: "notify_emails", label: "Admin alert e-mails (comma separated)", value: S.notify_emails },
    { k: "site_url", label: "Site URL (where this app is hosted)", value: S.site_url, placeholder: "https://yourname.github.io/joinkit", hint: "Used inside e-mail links and printed QR codes", full: true },
    { k: "ack_required", label: "Employees must confirm asset receipt", type: "select", options: [{ v: "Y", l: "Yes" }, { v: "N", l: "No" }], value: S.ack_required }, { k: "mail_enabled", label: "Send e-mails", type: "select", options: [{ v: "Y", l: "Yes" }, { v: "N", l: "No (in-app only)" }], value: S.mail_enabled },
    { k: "digest_enabled", label: "Daily / weekly digests", type: "select", options: [{ v: "Y", l: "Yes" }, { v: "N", l: "No" }], value: S.digest_enabled }, { k: "warranty_alert_days", label: "Warranty alert (days before)", type: "number", value: S.warranty_alert_days },
    { k: "emp_id_prefix", label: "Employee ID prefix", value: S.emp_id_prefix }, { k: "asset_tag_digits", label: "Asset tag digits", type: "number", value: S.asset_tag_digits },
    { k: "default_onboard_template", label: "Default onboarding template", type: "select", options: tplOpts("ONBOARD"), value: S.default_onboard_template }, { k: "default_offboard_template", label: "Default offboarding template", type: "select", options: tplOpts("OFFBOARD"), value: S.default_offboard_template },
    { k: "currency_symbol", label: "Currency symbol", value: S.currency_symbol }
  ]);
  const catBox = h("div", {});
  const drawCats = () => catBox.replaceChildren(table([{ h: "Category", f: (c) => c.category }, { h: "Tag prefix", f: (c) => c.prefix }, { h: "Life (yrs)", f: (c) => c.dep_years }, { h: "Employees can request", f: (c) => (c.requestable ? "Yes" : "No") }], cats(), { onRow: (c) => editCat(c) }));
  const editCat = (c) => formModal(c ? "Edit category" : "New category", [{ k: "category", label: "Name", value: c ? c.category : "", required: true, readonly: !!c }, { k: "prefix", label: "Tag prefix (2-5 letters)", value: c ? c.prefix : "", required: true }, { k: "dep_years", label: "Useful life (years)", type: "number", value: c ? c.dep_years : 3 }, { k: "requestable", label: "Employees can request this", type: "checkbox", value: c ? c.requestable : false }],
    async (v) => { await call("category_upsert", v); await refreshBoot(); toast("Saved", "ok"); drawCats(); });
  drawCats();
  el.append(h("div", { class: "top" }, h("h1", {}, "Settings")),
    h("div", { class: "card" }, form, h("div", { class: "row", style: "margin-top:.8rem" }, h("button", { class: "btn primary", onclick: async () => { const v = form.validate(); const r = await safe(() => call("settings_save", { settings: v }), "Settings saved"); if (r) { await refreshBoot(); } } }, "Save settings"))),
    h("div", { class: "card", style: "margin-top:1rem" }, h("h3", {}, "E-mail"), h("p", { class: "muted" }, A.boot.mail_relay ? "Sending through your SMTP relay (Gmail app password), with Google's own mail service as fallback." : "Sending through Google's built-in mail service from the account that owns the script (about 100/day on free Gmail, 1500/day on Workspace). Connect the SMTP relay in the server settings for app-password sending."),
      h("div", { class: "row" }, h("button", { class: "btn", onclick: () => formModal("Send test e-mail", [{ k: "to", label: "Send to", type: "email", required: true, full: true }], async (v) => { const r = await call("mail_test", v); toast("Sent via " + r.transport, "ok"); }) }, "Send test e-mail"), h("button", { class: "btn", onclick: () => hooks.go("reports") }, "See e-mail log in Reports"))),
    h("div", { class: "card", style: "margin-top:1rem" }, h("div", { class: "row" }, h("h3", { style: "margin:0" }, "Asset categories"), h("span", { class: "spacer" }), h("button", { class: "btn sm primary", onclick: () => editCat(null) }, "+ Category")), catBox),
    h("div", { class: "card", style: "margin-top:1rem" }, h("h3", {}, "Data and backup"), h("p", { class: "muted" }, "All data lives in your Google Sheet. A weekly backup copy is also made automatically (last 8 kept in Drive)."),
      h("div", { class: "row" }, h("a", { class: "btn", href: A.boot.tenant.sheet_url, target: "_blank", rel: "noopener" }, "Open Google Sheet"), h("button", { class: "btn", onclick: async () => { const r = await safe(() => call("backup_run"), "Backup created"); if (r) window.open(r.url, "_blank"); } }, "Back up now"))));
}

// ---------------------------------------------------------------- activity
export async function viewActivity(el) {
  const box = h("div", {}, spinner()); el.append(h("div", { class: "top" }, h("h1", {}, "Activity log")), box);
  try { const r = await call("log_list"); box.replaceChildren(table([{ h: "Time", f: (l) => l.time }, { h: "Who", f: (l) => l.role + (l.actor ? " " + l.actor : "") }, { h: "Action", f: (l) => l.action }, { h: "Item", f: (l) => (l.entity + " " + l.entity_id).trim() }, { h: "Details", f: (l) => l.details }], r.rows)); }
  catch (e) { box.replaceChildren(h("div", { class: "empty" }, e.message)); }
}
