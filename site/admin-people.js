import { h, toast, modal, formModal, table, badge, kv, spinner, confirmBox, qrEmp, qrCanvas, printLabels, pickFile, parseCsv, debounce, downloadFile, saveB64, fileToB64, today } from "./ui.js";
import { A, hooks, call, siteBase, companyId, safe } from "./admin-core.js";
import { assignModal, scanAssign, openAsset } from "./admin-assets.js";

const EMP_COLS = ["full_name", "email", "phone", "department", "designation", "manager_id", "location", "join_date", "employment_type", "role"];
let st = { q: "", status: "" };

export async function viewPeople(el) {
  const list = h("div", {}, spinner());
  const q = h("input", { placeholder: "Search name, ID, e-mail, department...", value: st.q, "aria-label": "Search employees" });
  const stat = h("select", {}, [["", "All statuses"], ...["INVITED", "ONBOARDING", "ACTIVE", "OFFBOARDING", "EXITED", "INACTIVE"].map((s) => [s, s])].map(([v, l]) => h("option", { value: v, selected: v === st.status }, l)));
  const reload = async () => {
    st = { q: q.value.trim(), status: stat.value }; list.replaceChildren(spinner());
    try {
      const r = await call("emp_list", st);
      list.replaceChildren(table([{ h: "ID", f: (e) => h("b", {}, e.emp_id) }, { h: "Name", f: (e) => e.full_name }, { h: "Department", f: (e) => [e.department, e.designation].filter(Boolean).join(" / ") }, { h: "E-mail", f: (e) => e.email },
        { h: "Status", f: (e) => badge(e.status) }, { h: "Portal", f: (e) => e.activated ? "Active" : "Not activated" }, { h: "Assets", f: (e) => e.assets_held }, { h: "Joined", f: (e) => e.join_date }], r.rows, { onRow: (e) => openEmployee(e.emp_id), empty: "No employees yet. Add one or import a CSV." }),
        h("small", { style: "display:block;margin-top:.5rem" }, r.total + " employee(s)"));
    } catch (e) { list.replaceChildren(h("div", { class: "empty" }, e.message)); }
  };
  q.addEventListener("input", debounce(reload, 350)); stat.addEventListener("change", reload);
  hooks.reloadPeople = reload;
  el.append(h("div", { class: "top" }, h("h1", {}, "Employees"), h("span", { class: "spacer" }), h("button", { class: "btn", onclick: importEmps }, "Import CSV"), h("button", { class: "btn primary", onclick: () => editEmp(null) }, "+ Add employee")), h("div", { class: "row", style: "margin-bottom:.7rem" }, q, stat), list);
  reload();
}
async function mgrOptions(exceptId) {
  const r = await call("emp_list", {});
  return [{ v: "", l: "- none -" }, ...r.rows.filter((e) => e.emp_id !== exceptId && ["EXITED", "INACTIVE"].indexOf(e.status) < 0).map((e) => ({ v: e.emp_id, l: e.full_name + " (" + e.emp_id + ")" }))];
}
export async function editEmp(e) {
  e = e || {}; const mg = await mgrOptions(e.emp_id);
  formModal(e.emp_id ? "Edit " + e.emp_id : "Add employee", [
    { k: "full_name", label: "Full name", value: e.full_name || "", required: true, full: true }, { k: "email", label: "E-mail", type: "email", value: e.email || "", hint: "Invitation and notifications go here" }, { k: "phone", label: "Phone", value: e.phone || "" },
    { k: "department", label: "Department", value: e.department || "" }, { k: "designation", label: "Designation", value: e.designation || "" },
    { k: "manager_id", label: "Reporting manager", type: "select", options: mg, value: e.manager_id || "" }, { k: "role", label: "Portal role", type: "select", options: [{ v: "EMPLOYEE", l: "Employee" }, { v: "MANAGER", l: "Manager (approves requests)" }], value: e.role || "EMPLOYEE" },
    { k: "location", label: "Location", value: e.location || "" }, { k: "employment_type", label: "Employment type", type: "select", options: ["Full-time", "Part-time", "Contract", "Intern", "Consultant"], value: e.employment_type || "Full-time" },
    { k: "join_date", label: "Joining date", type: "date", value: e.join_date || "" }, ...(e.emp_id ? [] : [{ k: "emp_id", label: "Custom employee ID (optional)", value: "" }, { k: "send_invite", label: "Send invitation e-mail now", type: "checkbox", value: true }])
  ], async (v) => { const r = await call("emp_upsert", { ...v, emp_id: e.emp_id || v.emp_id }); toast(r.created ? "Created " + r.emp_id + (r.invited ? " - invitation sent" : "") : "Saved", "ok"); if (hooks.reloadPeople) hooks.reloadPeople(); if (r.created) openEmployee(r.emp_id); }, { wide: true });
}

export async function openEmployee(id) {
  const body = h("div", {}, spinner()); const m = modal("Employee " + id, body, { wide: true });
  const refresh = async () => {
    try {
      const d = await call("emp_get", { emp_id: id }); const e = d.employee; const url = qrEmp(siteBase(), companyId(), e.emp_id, e.qr_token);
      const after = async () => { await refresh(); if (hooks.reloadPeople) hooks.reloadPeople(); };
      const openWf = d.workflows.filter((w) => w.status === "OPEN"); const canExit = ["EXITED", "INACTIVE", "OFFBOARDING"].indexOf(e.status) < 0;
      body.replaceChildren(h("div", { class: "grid g2" },
        h("div", {}, h("div", { class: "row" }, h("h2", { style: "margin:0" }, e.full_name), badge(e.status), e.role === "MANAGER" ? badge("MANAGER") : null),
          kv([["Employee ID", e.emp_id], ["E-mail", e.email], ["Phone", e.phone], ["Department", e.department], ["Designation", e.designation], ["Manager", d.manager ? d.manager.full_name : ""], ["Location", e.location], ["Joined", e.join_date], ["Type", e.employment_type],
            ["Portal", e.activated ? "Activated" : "Not activated yet"], ["Last working day", e.exit_date], ["Exit reason", e.exit_reason], ["Emergency contact", e.emergency_contact], ["Address", e.address]])),
        h("div", { style: "text-align:center" }, qrCanvas(url, 150), h("div", {}, h("small", {}, "Employee badge QR")), h("div", { class: "row", style: "justify-content:center;margin-top:.4rem" },
          h("button", { class: "btn sm", onclick: () => printLabels([{ line1: e.full_name, line2: e.emp_id, line3: e.department, qr: url, brand: A.boot.tenant.company_name }], { title: e.emp_id }) }, "Print badge")))),
        h("div", { class: "row", style: "margin:.8rem 0" },
          h("button", { class: "btn sm", onclick: () => { m.close(); editEmp(e); } }, "Edit"),
          e.email && ["EXITED", "INACTIVE"].indexOf(e.status) < 0 ? h("button", { class: "btn sm", onclick: async () => { const r = await safe(() => call("emp_invite", { emp_id: e.emp_id }), "E-mail sent"); if (r && !A.boot.site_url) toast("Tip: set the Site URL in Settings so links in e-mails work.", "info"); } }, e.activated ? "Send password reset" : "Resend invitation") : null,
          ["EXITED", "INACTIVE"].indexOf(e.status) < 0 ? h("button", { class: "btn sm", onclick: () => setPw(e) }, "Set password") : null,
          canExit ? h("button", { class: "btn sm", onclick: () => hooks.startFlow("ONBOARD", e.emp_id) }, "Start onboarding") : null,
          canExit ? h("button", { class: "btn sm danger", onclick: () => hooks.startFlow("OFFBOARD", e.emp_id) }, "Start offboarding") : null,
          ["ACTIVE", "ONBOARDING", "INVITED"].indexOf(e.status) >= 0 ? h("button", { class: "btn sm", onclick: async () => { if (await confirmBox("Deactivate " + e.full_name + "?", "They will not be able to sign in. Assets must be returned first.", "Deactivate", "danger")) { await safe(() => call("emp_set_status", { emp_id: e.emp_id, status: "INACTIVE" }), "Deactivated"); after(); } } }, "Deactivate") : null,
          e.status === "INACTIVE" ? h("button", { class: "btn sm", onclick: async () => { await safe(() => call("emp_set_status", { emp_id: e.emp_id, status: "ACTIVE" }), "Reactivated"); after(); } }, "Reactivate") : null),
        h("div", { class: "row" }, h("h3", { style: "margin:0" }, "Assets held (" + d.assets.length + ")"), h("span", { class: "spacer" }),
          canExit ? h("button", { class: "btn sm", onclick: () => scanAssign(e.emp_id) }, "Assign by scan") : null),
        table([{ h: "Tag", f: (a) => a.asset_id }, { h: "Item", f: (a) => a.name }, { h: "Since", f: (a) => a.assigned_on }, { h: "Acknowledged", f: (a) => badge(a.ack_status || "NOT_REQUIRED") }], d.assets, { onRow: (a) => openAsset(a.asset_id), empty: "No assets assigned." }),
        h("h3", { style: "margin-top:1rem" }, "Onboarding / offboarding"), table([{ h: "Workflow", f: (w) => w.workflow_id }, { h: "Type", f: (w) => w.type }, { h: "Status", f: (w) => badge(w.status) }, { h: "Target", f: (w) => w.target_date }], d.workflows, { onRow: (w) => hooks.openWorkflow(w.workflow_id), empty: "No workflows." }),
        h("div", { class: "row", style: "margin-top:1rem" }, h("h3", { style: "margin:0" }, "Documents"), h("span", { class: "spacer" }), h("button", { class: "btn sm", onclick: () => uploadFor(e, after) }, "Upload")),
        table([{ h: "Name", f: (x) => x.name }, { h: "Type", f: (x) => x.doc_type }, { h: "By", f: (x) => x.uploaded_by }, { h: "Date", f: (x) => x.uploaded_at.slice(0, 10) },
          { h: "", f: (x) => h("span", { class: "row" }, h("button", { class: "btn sm", onclick: async () => { const r = await safe(() => call("doc_download", { doc_id: x.doc_id })); if (r) saveB64(x.name, r.data_b64, x.mime); } }, "Download"), h("button", { class: "btn sm danger", onclick: async () => { if (await confirmBox("Delete document?", x.name, "Delete", "danger")) { await safe(() => call("doc_delete", { doc_id: x.doc_id }), "Deleted"); after(); } } }, "Delete")) }], d.documents, { empty: "No documents." }),
        d.reports.length ? h("div", {}, h("h3", { style: "margin-top:1rem" }, "Direct reports"), h("p", {}, d.reports.map((r) => r.full_name + " (" + r.emp_id + ")").join(", "))) : null);
    } catch (err) { body.replaceChildren(h("div", { class: "empty" }, err.message)); }
  };
  refresh();
}
hooks.openEmployee = openEmployee;
async function uploadFor(e, done) {
  const f = await pickFile("application/pdf,image/png,image/jpeg,image/webp"); if (!f) return;
  if (f.size > 2400000) return toast("File is larger than 2.4 MB.", "error");
  await safe(async () => call("doc_upload", { emp_id: e.emp_id, name: f.name, mime: f.type, doc_type: "OTHER", data_b64: await fileToB64(f) }), "Uploaded"); done();
}
function setPw(e) { formModal("Set password for " + e.full_name, [{ k: "pin", label: "New password (8+ characters)", type: "password", required: true, full: true, hint: "Prefer the invitation e-mail - then only the employee knows the password." }], async (v) => { await call("emp_set_pin", { emp_id: e.emp_id, pin: v.pin }); toast("Password set", "ok"); }); }
async function importEmps() {
  const sample = EMP_COLS.join(",") + "\r\nAsha Verma,asha@example.com,9876543210,Finance,Accountant,,Kolkata,2026-12-15,Full-time,EMPLOYEE";
  const sendBox = h("label", { class: "field check" }, h("input", { type: "checkbox", id: "impInv" }), h("span", {}, "Send invitation e-mails (first 6 go out immediately, the rest within minutes)"));
  modal("Import employees", h("div", {}, h("p", {}, "CSV columns (header row required):"), h("code", { style: "word-break:break-all" }, EMP_COLS.join(", ")), h("p", { class: "muted" }, "Up to 100 rows per upload. manager_id must already exist."), h("button", { class: "btn sm", onclick: () => downloadFile("employees-template.csv", sample) }, "Download template"), sendBox),
    { buttons: [{ label: "Cancel", onClick: () => {} }, { label: "Choose CSV and import", kind: "primary", close: false, onClick: async ({ close }) => {
      const f = await pickFile(".csv,text/csv"); if (!f) return false; const rows = parseCsv(await f.text()); if (!rows.length) throw new Error("No data rows found.");
      const r = await call("emp_bulk_import", { rows: rows.slice(0, 100), send_invite: document.getElementById("impInv").checked }); const bad = r.results.filter((x) => !x.ok);
      close(); toast((r.results.length - bad.length) + " imported" + (bad.length ? ", " + bad.length + " skipped" : ""), bad.length ? "info" : "ok");
      if (bad.length) modal("Import issues", table([{ h: "Line", f: (x) => x.line + 1 }, { h: "Problem", f: (x) => x.error }], bad)); if (hooks.reloadPeople) hooks.reloadPeople();
    } }] });
}
