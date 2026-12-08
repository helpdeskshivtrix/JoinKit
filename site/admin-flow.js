import { h, toast, modal, formModal, table, badge, kv, spinner, confirmBox, openScanner, parseCdQr, saveB64, today } from "./ui.js";
import { A, hooks, call, safe } from "./admin-core.js";
import { openAsset } from "./admin-assets.js";

// ---------------------------------------------------------------- onboarding / offboarding
export function viewFlow(type) {
  return async (el) => {
    const list = h("div", {}, spinner()); const isOn = type === "ONBOARD";
    const reload = async () => {
      try {
        const r = await call("wf_list", { type }); const open = r.workflows.filter((w) => w.status === "OPEN"), closed = r.workflows.filter((w) => w.status !== "OPEN");
        const cols = [{ h: "ID", f: (w) => w.workflow_id }, { h: "Employee", f: (w) => w.emp_name + " (" + w.emp_id + ")" }, { h: "Dept", f: (w) => w.department }, { h: isOn ? "Join / target" : "Last day", f: (w) => w.target_date },
          { h: "Progress", f: (w) => h("div", { style: "min-width:120px" }, h("div", { class: "bar" }, h("i", { style: "width:" + (w.progress.required ? Math.round(100 * w.progress.required_done / w.progress.required) : 100) + "%" })), h("small", {}, w.progress.required_done + "/" + w.progress.required + (w.progress.overdue ? " - " + w.progress.overdue + " overdue" : ""))) },
          { h: "Status", f: (w) => w.status === "OPEN" && w.progress.ready ? h("span", { class: "badge ok" }, "READY TO CLOSE") : badge(w.status) }];
        list.replaceChildren(h("h2", {}, "In progress (" + open.length + ")"), table(cols, open, { onRow: (w) => openWorkflow(w.workflow_id), empty: "Nothing in progress." }), h("h2", { style: "margin-top:1.2rem" }, "History"), table(cols, closed.slice(0, 60), { onRow: (w) => openWorkflow(w.workflow_id), empty: "No history yet." }));
      } catch (e) { list.replaceChildren(h("div", { class: "empty" }, e.message)); }
    };
    hooks.reloadFlow = reload;
    el.append(h("div", { class: "top" }, h("h1", {}, isOn ? "Onboarding" : "Offboarding"), h("span", { class: "spacer" }), h("button", { class: "btn primary", onclick: () => startFlow(type) }, isOn ? "+ Start onboarding" : "+ Start offboarding")), list);
    reload();
  };
}
export async function startFlow(type, empId) {
  const isOn = type === "ONBOARD";
  const emps = (await call("emp_list", {})).rows.filter((e) => ["EXITED", "INACTIVE", "OFFBOARDING"].indexOf(e.status) < 0);
  if (!emps.length) return toast("Add an employee first.", "error");
  const tpls = A.boot.templates.filter((t) => t.type === type && t.active);
  if (!tpls.length) return toast("Create a " + type.toLowerCase() + " template first.", "error");
  const def = A.boot.settings[isOn ? "default_onboard_template" : "default_offboard_template"];
  formModal(isOn ? "Start onboarding" : "Start offboarding", [
    { k: "emp_id", label: "Employee", type: "select", options: emps.map((e) => ({ v: e.emp_id, l: e.full_name + " (" + e.emp_id + ") - " + e.status })), value: empId || "", required: true, full: true },
    { k: "template_id", label: "Checklist template", type: "select", options: tpls.map((t) => ({ v: t.template_id, l: t.name + " (" + t.tasks.length + " tasks)" })), value: def, full: true },
    isOn ? { k: "join_date", label: "Joining date", type: "date", value: today() } : { k: "exit_date", label: "Last working day", type: "date", required: true },
    ...(isOn ? [] : [{ k: "reason", label: "Reason for leaving", type: "select", options: ["Resignation", "Termination", "End of contract", "Retirement", "Absconding", "Other"], value: "Resignation" }])
  ], async (v) => { const r = await call("wf_start", { type, ...v }); toast(r.workflow_id + " started: " + r.tasks + " tasks" + (r.assets_to_return ? ", " + r.assets_to_return + " asset(s) to recover" : ""), "ok"); if (hooks.reloadFlow) hooks.reloadFlow(); openWorkflow(r.workflow_id); }, { submitLabel: "Start" });
}
hooks.startFlow = startFlow;

export async function openWorkflow(id) {
  const body = h("div", {}, spinner()); modal("Workflow " + id, body, { wide: true });
  const refresh = async () => {
    try {
      const d = await call("wf_get", { workflow_id: id }); const w = d.workflow, open = w.status === "OPEN", p = d.progress;
      const after = async () => { await refresh(); if (hooks.reloadFlow) hooks.reloadFlow(); if (hooks.reloadPeople) hooks.reloadPeople(); };
      const setTask = async (t, status, extra) => { await safe(() => call("wf_task_update", { task_id: t.task_id, status, ...extra }), "Updated"); after(); };
      body.replaceChildren(
        h("div", { class: "row" }, h("h2", { style: "margin:0" }, (w.type === "ONBOARD" ? "Onboarding: " : "Offboarding: ") + (d.employee ? d.employee.full_name : w.emp_id)), badge(w.status), h("span", { class: "spacer" }), h("small", {}, "Target " + w.target_date)),
        h("div", { class: "bar", style: "margin:.6rem 0" }, h("i", { style: "width:" + (p.required ? Math.round(100 * p.required_done / p.required) : 100) + "%" })),
        h("small", {}, p.required_done + " of " + p.required + " required tasks done" + (p.overdue ? " - " + p.overdue + " overdue" : "") + (w.reason ? " - Reason: " + w.reason : "")),
        d.assets_held.length && w.type === "OFFBOARD" && open ? h("div", { class: "card", style: "margin:.8rem 0;border-color:var(--warn)" }, h("b", {}, "Assets still with the employee"), d.assets_held.map((a) => h("div", { class: "row", style: "margin-top:.3rem" }, h("span", {}, a.asset_id + " - " + a.name), h("span", { class: "spacer" }), h("button", { class: "btn sm primary", onclick: () => openAsset(a.asset_id) }, "Open and receive")))) : null,
        h("h3", { style: "margin-top:1rem" }, "Checklist"),
        d.tasks.map((t) => h("div", { class: "task" + (t.status !== "PENDING" ? " done" : "") }, h("div", { class: "grow" },
          h("div", { class: "row" }, h("b", {}, t.title), t.required ? null : h("small", {}, "(optional)"), h("span", { class: "spacer" }), badge(t.status)),
          h("small", {}, t.owner + (t.assignee_name ? " - " + t.assignee_name : "") + " - due " + t.due_date + (t.status === "PENDING" && t.due_date < today() ? " - OVERDUE" : "") + (t.done_by ? " - done by " + t.done_by : "")),
          t.description ? h("div", { class: "muted" }, t.description) : null,
          t.documents.length ? h("div", { class: "row" }, t.documents.map((x) => h("button", { class: "btn sm", onclick: async () => { const r = await safe(() => call("doc_download", { doc_id: x.doc_id })); if (r) saveB64(x.name, r.data_b64, x.mime); } }, "File: " + x.name))) : null,
          open ? h("div", { class: "row", style: "margin-top:.4rem" },
            t.status === "PENDING" ? [h("button", { class: "btn sm primary", onclick: () => t.kind === "DOCUMENT" && !t.documents.length ? confirmBox("No document uploaded", "Mark this task done without a document?", "Mark done").then((ok) => ok && setTask(t, "DONE", { override: true })) : setTask(t, "DONE") }, "Mark done"), h("button", { class: "btn sm", onclick: () => setTask(t, "SKIPPED") }, "Skip")] : h("button", { class: "btn sm", onclick: () => setTask(t, "PENDING") }, "Re-open"),
            t.kind === "ASSET_RETURN" && t.status === "PENDING" ? h("button", { class: "btn sm", onclick: () => openAsset(t.asset_id) }, "Open asset") : null) : null))),
        open ? h("div", { class: "row", style: "margin-top:1rem" },
          h("button", { class: "btn", onclick: () => addTask(w.workflow_id, after) }, "+ Add task"), h("span", { class: "spacer" }),
          h("button", { class: "btn danger", onclick: () => formModal("Cancel workflow", [{ k: "reason", label: "Reason", full: true }], async (v) => { await call("wf_cancel", { workflow_id: w.workflow_id, reason: v.reason }); toast("Cancelled", "ok"); after(); }, { submitLabel: "Cancel workflow" }) }, "Cancel workflow"),
          p.ready ? h("button", { class: "btn primary", onclick: async () => { if (await confirmBox(w.type === "OFFBOARD" ? "Complete exit?" : "Complete onboarding?", w.type === "OFFBOARD" ? "The employee's portal access will be closed immediately." : "The employee will be marked ACTIVE.", "Complete", "primary")) { await safe(() => call("wf_complete", { workflow_id: w.workflow_id }), "Completed"); after(); } } }, w.type === "OFFBOARD" ? "Complete exit" : "Complete onboarding")
            : h("button", { class: "btn", onclick: async () => { if (await confirmBox("Close anyway?", "Pending required tasks will be marked SKIPPED.", "Close anyway", "danger")) { await safe(() => call("wf_complete", { workflow_id: w.workflow_id, force: true }), "Completed"); after(); } } }, "Close anyway")) : null);
    } catch (e) { body.replaceChildren(h("div", { class: "empty" }, e.message)); }
  };
  refresh();
}
hooks.openWorkflow = openWorkflow;
function addTask(wid, done) {
  formModal("Add task", [{ k: "title", label: "Task", required: true, full: true }, { k: "owner", label: "Owner", type: "select", options: A.boot.constants.owners, value: "HR" }, { k: "kind", label: "Type", type: "select", options: ["TASK", "DOCUMENT", "ACK"] },
    { k: "due_date", label: "Due", type: "date", value: today() }, { k: "required", label: "Required to complete", type: "checkbox", value: true }, { k: "description", label: "Instructions", type: "textarea", full: true }],
    async (v) => { await call("wf_add_task", { workflow_id: wid, ...v }); toast("Task added", "ok"); done(); });
}

// ---------------------------------------------------------------- requests
export async function viewRequests(el) {
  const list = h("div", {}, spinner()); let filter = "OPEN";
  const sel = h("select", { onchange: () => { filter = sel.value; reload(); } }, [["OPEN", "Open"], ["", "All"], ["FULFILLED", "Fulfilled"], ["REJECTED", "Rejected"]].map(([v, l]) => h("option", { value: v }, l)));
  const reload = async () => {
    try {
      const r = await call("req_list", { status: filter });
      list.replaceChildren(table([{ h: "Request", f: (x) => x.req_id }, { h: "Employee", f: (x) => x.emp_name }, { h: "Type", f: (x) => x.type.replace("_", " ").toLowerCase() }, { h: "Item", f: (x) => x.category + (x.asset_id ? " / " + x.asset_id : "") }, { h: "Reason", f: (x) => x.reason },
        { h: "Status", f: (x) => badge(x.status) }, { h: "Date", f: (x) => x.created_at.slice(0, 10) },
        { h: "", f: (x) => /^PENDING|^APPROVED/.test(x.status) ? h("span", { class: "row" }, x.status === "APPROVED" ? h("button", { class: "btn sm primary", onclick: () => decide(x, "FULFIL") }, "Assign asset") : h("button", { class: "btn sm primary", onclick: () => decide(x, "APPROVE") }, "Approve"), x.status !== "APPROVED" ? h("button", { class: "btn sm danger", onclick: () => decide(x, "REJECT") }, "Reject") : null) : "" }], r.requests, { empty: "No requests." }));
    } catch (e) { list.replaceChildren(h("div", { class: "empty" }, e.message)); }
  };
  async function decide(x, d) {
    const needAsset = x.type === "ASSET_NEW" && d !== "REJECT";
    let opts = []; if (needAsset) { const r = await call("asset_list", { status: "IN_STOCK", category: x.category, limit: 100 }); opts = [{ v: "", l: d === "APPROVE" ? "- approve now, assign later -" : "- choose -" }, ...r.rows.filter((a) => a.condition !== "DAMAGED").map((a) => ({ v: a.asset_id, l: a.asset_id + " - " + a.name + " (" + a.condition + ")" }))]; if (d === "FULFIL" && opts.length === 1) return toast("No " + x.category + " in stock.", "error"); }
    formModal((d === "REJECT" ? "Reject " : d === "FULFIL" ? "Assign for " : "Approve ") + x.req_id + " - " + x.emp_name, [
      ...(needAsset ? [{ k: "asset_id", label: "Asset to give", type: "select", options: opts, full: true, required: d === "FULFIL" }] : []), { k: "note", label: "Note to employee", type: "textarea", full: true }],
      async (v) => { if (d === "FULFIL") await call("req_fulfil", { req_id: x.req_id, asset_id: v.asset_id }); else await call("req_decide", { req_id: x.req_id, decision: d, note: v.note, asset_id: v.asset_id }); toast("Done", "ok"); reload(); if (hooks.refreshBadges) hooks.refreshBadges(); });
  }
  el.append(h("div", { class: "top" }, h("h1", {}, "Requests"), h("span", { class: "spacer" }), sel), list); reload();
}

// ---------------------------------------------------------------- stock-take
export async function viewAudit(el) {
  const box = h("div", {}, spinner());
  const reload = async () => {
    try {
      const r = await call("audit_list", {}); const open = r.sessions.find((s) => s.status === "OPEN");
      box.replaceChildren(open ? h("div", { class: "card" }, h("h2", {}, open.name + " (" + open.audit_id + ")"), h("p", {}, "Expected " + open.expected + " - scanned " + open.found), h("div", { class: "bar" }, h("i", { style: "width:" + Math.min(100, Math.round(100 * open.found / Math.max(1, open.expected))) + "%" })),
        h("div", { class: "row", style: "margin-top:.8rem" }, h("button", { class: "btn primary", onclick: () => scan(open, reload) }, "Scan assets"), h("button", { class: "btn", onclick: () => closeAudit(open, reload) }, "Close and see missing"))) :
        h("div", { class: "card" }, h("p", {}, "Run a stock-take to verify every tagged asset physically. Scan each QR label; anything not scanned is reported missing."), h("button", { class: "btn primary", onclick: () => startAudit(reload) }, "Start stock-take")),
        h("h2", { style: "margin-top:1.2rem" }, "Past stock-takes"), table([{ h: "ID", f: (s) => s.audit_id }, { h: "Name", f: (s) => s.name }, { h: "Location", f: (s) => s.location || "All" }, { h: "Started", f: (s) => s.started_at }, { h: "Expected", f: (s) => s.expected }, { h: "Found", f: (s) => s.found }, { h: "Missing", f: (s) => s.missing }, { h: "Status", f: (s) => badge(s.status === "OPEN" ? "OPEN" : "COMPLETED") }], r.sessions));
    } catch (e) { box.replaceChildren(h("div", { class: "empty" }, e.message)); }
  };
  el.append(h("div", { class: "top" }, h("h1", {}, "Stock-take")), box); reload();
}
function startAudit(done) { formModal("Start stock-take", [{ k: "name", label: "Name", value: "Stock-take " + today(), full: true }, { k: "location", label: "Only this location (optional)", full: true, hint: "Must match the Location field exactly" }], async (v) => { const r = await call("audit_start", v); toast(r.expected + " assets expected", "ok"); done(); }); }
async function scan(au, done) {
  await openScanner({ title: "Stock-take " + au.audit_id, hint: "Scan each asset's QR label (or type the tag).", onScan: async (t) => {
    const q = parseCdQr(t) || (/^[A-Za-z0-9_-]{3,}$/.test(t) ? { kind: "A", id: t.toUpperCase(), k: "" } : null); if (!q || q.kind !== "A") throw new Error("Not an asset QR.");
    const r = await call("audit_scan", { audit_id: au.audit_id, asset_id: q.id, token: q.k }); done();
    if (r.result === "DUPLICATE") throw new Error(r.asset.asset_id + " was already scanned."); return r.asset.asset_id + " - " + r.asset.name + (r.result === "UNEXPECTED" ? "  (not on the expected list)" : "") + "   [" + r.found + " scanned]"; } });
}
async function closeAudit(au, done) {
  if (!(await confirmBox("Close stock-take?", "Unscanned assets will be reported missing.", "Close"))) return;
  const r = await safe(() => call("audit_close", { audit_id: au.audit_id })); if (!r) return; done();
  modal("Stock-take result", h("div", {}, kv([["Expected", r.expected], ["Found", r.found], ["Missing", r.missing.length]]), r.missing.length ? h("p", {}, r.missing.slice(0, 200).join(", ")) : h("p", { class: "ok" }, "Everything was accounted for.")));
}
