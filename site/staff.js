import { h, $, toast, modal, formModal, formEl, table, badge, kv, spinner, confirmBox, openScanner, parseCdQr, pickFile, fileToB64, saveB64, money } from "./ui.js";
import { api, getToken, setToken, getApiUrl, APP } from "./config.js";
import { createSyncManager } from "./sync-manager.js";

const app = $("#app");
const call = (a, p) => api(a, p, "staff");
const params = new URLSearchParams(location.search);
const CO_KEY = APP.companyKey, CACHE_KEY = "cd_staff_home";
let home = null, tab = "home";
const sync = createSyncManager();

window.addEventListener("cd-auth-lost", (e) => { if (e.detail.role === "staff") { setToken("staff", ""); showLogin("Your session ended. Please sign in again."); } });
window.addEventListener("online", () => render());
window.addEventListener("offline", () => render());

// ---------------------------------------------------------------- auth screens
function authShell(title, ...kids) { app.replaceChildren(h("div", { class: "auth" }, h("div", { class: "card" }, h("h1", {}, title), ...kids))); }
function showLogin(note) {
  const co = h("input", { placeholder: "Company ID", value: params.get("c") || localStorage.getItem(CO_KEY) || "", autocapitalize: "characters", "aria-label": "Company ID" });
  const id = h("input", { placeholder: "Employee ID or e-mail", value: localStorage.getItem("cd_emp") || "", autocapitalize: "off", "aria-label": "Employee ID" });
  const pw = h("input", { type: "password", placeholder: "Password", autocomplete: "current-password", "aria-label": "Password" });
  const err = h("div", { class: "err" }, note || "");
  const go = async () => {
    try { err.textContent = ""; const r = await api("staff_login", { company_id: co.value.trim(), emp_id: id.value.trim(), pin: pw.value });
      localStorage.setItem(CO_KEY, r.company.company_id); localStorage.setItem("cd_emp", id.value.trim()); setToken("staff", r.auth_token); boot(); } catch (e) { err.textContent = e.message; }
  };
  pw.addEventListener("keydown", (e) => { if (e.key === "Enter") go(); });
  authShell("Employee portal", co, h("div", { style: "height:.5rem" }), id, h("div", { style: "height:.5rem" }), pw,
    h("div", { class: "row", style: "margin-top:.7rem" }, h("button", { class: "btn primary", onclick: go }, "Sign in"), h("button", { class: "btn ghost", onclick: () => forgot(co.value, id.value) }, "Forgot password?")), err,
    h("p", { class: "muted", style: "font-size:.8rem" }, "First time? Use the activation link in your invitation e-mail."), h("a", { href: "./index.html", class: "muted" }, "Settings"));
}
function forgot(c, e) {
  formModal("Reset password", [{ k: "company_id", label: "Company ID", value: c, required: true }, { k: "emp_id", label: "Employee ID or e-mail", value: e, required: true }],
    async (v) => { const r = await api("staff_forgot", v); toast(r.message, "ok"); }, { submitLabel: "Send reset link" });
}
function showActivate() {
  const pw = h("input", { type: "password", placeholder: "New password (8+ characters)", autocomplete: "new-password" }), pw2 = h("input", { type: "password", placeholder: "Repeat password", autocomplete: "new-password" });
  const err = h("div", { class: "err" });
  const go = async () => {
    try { err.textContent = ""; if (pw.value !== pw2.value) throw new Error("Passwords do not match.");
      await api("staff_activate", { company_id: params.get("c"), emp_id: params.get("e"), token: params.get("t"), new_pin: pw.value });
      history.replaceState(null, "", "staff.html?c=" + encodeURIComponent(params.get("c"))); params.delete("t"); params.delete("e"); toast("Password set. Please sign in.", "ok"); showLogin(); } catch (e) { err.textContent = e.message; }
  };
  authShell("Activate your account", h("p", {}, "Company ", h("b", {}, params.get("c")), " - Employee ", h("b", {}, params.get("e"))), pw, h("div", { style: "height:.5rem" }), pw2, h("div", { class: "row", style: "margin-top:.7rem" }, h("button", { class: "btn primary", onclick: go }, "Set password")), err);
}

// ---------------------------------------------------------------- data
async function load(quiet) {
  try { home = await call("my_home"); localStorage.setItem(CACHE_KEY, JSON.stringify(home)); return true; }
  catch (e) {
    if (e.isOffline || e.isNetwork || e.isTimeout) { if (!home) { try { home = JSON.parse(localStorage.getItem(CACHE_KEY) || "null"); } catch (_) {} } if (!quiet) toast("Showing last saved data (offline).", "info"); return !!home; }
    throw e;
  }
}
async function boot() {
  if (!getApiUrl()) return location.replace("./index.html");
  if (params.get("t") && params.get("e") && params.get("c") && !getToken("staff")) return showActivate();
  if (!getToken("staff")) return showLogin();
  app.replaceChildren(h("div", { class: "auth" }, spinner()));
  try { if (!(await load())) return showLogin(); } catch (e) { setToken("staff", ""); return showLogin(e.message); }
  render();
  if (params.get("k") && (params.get("a") || params.get("e"))) { const q = { kind: params.get("a") ? "A" : "E", id: params.get("a") || params.get("e"), k: params.get("k") }; history.replaceState(null, "", "staff.html"); params.delete("a"); params.delete("k"); handleScan(q); }
  sync.add("refresh", { everyMs: 60000, when: () => !!getToken("staff") && navigator.onLine, run: async () => { await load(true); render(true); } });
  sync.start();
}

// ---------------------------------------------------------------- shell
const TABS = () => [["home", "Home"], ["assets", "My assets"], ["tasks", "Tasks"], ["requests", "Requests"], ...(home.team ? [["team", "Team"]] : []), ["me", "Profile"]];
function badgeCount(t) { return t === "tasks" ? home.tasks.filter((x) => x.status === "PENDING").length : t === "assets" ? home.assets.filter((a) => a.ack_status === "PENDING").length : t === "team" ? (home.approvals || []).length : 0; }
function render(keepScroll) {
  if (!home) return;
  const y = window.scrollY;
  const mkNav = () => TABS().map(([k, l]) => { const n = badgeCount(k); return h("a", { href: "#" + k, class: tab === k ? "on" : "", onclick: (e) => { e.preventDefault(); tab = k; render(); window.scrollTo(0, 0); } }, l + (n ? " (" + n + ")" : "")); });
  const view = h("div", {});
  ({ home: vHome, assets: vAssets, tasks: vTasks, requests: vRequests, team: vTeam, me: vMe })[tab](view);
  app.replaceChildren(
    navigator.onLine ? null : h("div", { class: "offline" }, "You are offline - showing the last saved data."),
    h("div", { class: "main", style: "max-width:860px;margin:0 auto" },
      h("div", { class: "top" }, h("div", {}, h("h1", {}, home.company_name || "JoinKit"), h("small", {}, home.profile.full_name + " - " + home.profile.emp_id)), h("span", { class: "spacer" }),
        h("button", { class: "btn primary", onclick: () => scanFlow() }, "Scan QR"), h("button", { class: "btn", onclick: async () => { await load(); render(); toast("Refreshed", "ok"); } }, "Refresh")),
      h("div", { class: "tabs" }, mkNav()), view),
    h("nav", { class: "bottom" }, mkNav()));
  if (keepScroll) window.scrollTo(0, y);
}

// ---------------------------------------------------------------- views
const dateOnly = (s) => String(s || "").slice(0, 10);
function vHome(el) {
  const pend = home.tasks.filter((t) => t.status === "PENDING"), ack = home.assets.filter((a) => a.ack_status === "PENDING");
  const mine = pend.filter((t) => t.for_me), late = pend.filter((t) => t.due_date && t.due_date < new Date().toISOString().slice(0, 10));
  el.append(h("div", { class: "grid g4" },
    h("div", { class: "card kpi" }, h("b", {}, String(home.assets.length)), h("span", {}, "Assets with me")),
    h("div", { class: "card kpi" }, h("b", {}, String(pend.length)), h("span", {}, "Open tasks" + (late.length ? " (" + late.length + " overdue)" : ""))),
    h("div", { class: "card kpi" }, h("b", {}, String(ack.length)), h("span", {}, "Assets to confirm")),
    h("div", { class: "card kpi" }, h("b", {}, String(home.requests.filter((r) => /^PENDING/.test(r.status)).length)), h("span", {}, "Pending requests"))));
  home.workflows.forEach((w) => el.append(h("div", { class: "card", style: "margin-top:.8rem" }, h("div", { class: "row" }, h("b", {}, w.type === "ONBOARD" ? "Onboarding checklist" : "Exit checklist"), h("span", { class: "spacer" }), badge(w.status)),
    h("div", { class: "bar", style: "margin:.5rem 0" }, h("i", { style: "width:" + (w.progress.required ? Math.round(100 * w.progress.required_done / w.progress.required) : 100) + "%" })), h("small", {}, w.progress.required_done + " of " + w.progress.required + " required steps done" + (w.type === "OFFBOARD" ? " - last working day " + w.target_date : "")))));
  if (ack.length) el.append(h("div", { class: "card", style: "margin-top:.8rem;border-color:var(--warn)" }, h("b", {}, "Please confirm you received:"), ack.map((a) => h("div", { class: "row", style: "margin-top:.4rem" }, h("span", {}, a.name + " (" + a.asset_id + ")"), h("span", { class: "spacer" }), h("button", { class: "btn sm primary", onclick: () => ackAsset(a, true) }, "Scan to confirm")))));
  if (mine.length) el.append(h("h2", { style: "margin-top:1rem" }, "Your next steps"), mine.slice(0, 4).map(taskCard));
  if (home.notifications.length) {
    const rows = home.notifications.slice(0, 8).map((n) => h("div", { style: "padding:.35rem 0;border-bottom:1px solid var(--line)" }, h("b", {}, n.title + (n.unread ? " *" : "")), h("div", { class: "muted" }, n.message), h("small", {}, n.time)));
    el.append(h("h2", { style: "margin-top:1rem" }, "Updates"), h("div", { class: "card" }, rows),
      h("button", { class: "btn sm ghost", onclick: async () => { await call("notif_read"); await load(true); render(true); } }, "Mark all read"));
  }
  if (home.support_email || home.support_phone) el.append(h("p", { class: "muted", style: "margin-top:1rem" }, "Need help? " + [home.support_email, home.support_phone].filter(Boolean).join(" - ")));
}
function vAssets(el) {
  if (!home.assets.length) return el.append(h("div", { class: "empty" }, "No company assets are assigned to you."));
  home.assets.forEach((a) => el.append(h("div", { class: "card", style: "margin-bottom:.7rem" },
    h("div", { class: "row" }, h("b", {}, a.name), h("span", { class: "spacer" }), badge(a.ack_status === "PENDING" ? "PENDING" : a.ack_status === "ACKNOWLEDGED" ? "ACKNOWLEDGED" : "NOT_REQUIRED")),
    kv([["Tag", a.asset_id], ["Category", a.category], ["Brand / model", [a.brand, a.model].filter(Boolean).join(" ")], ["Serial", a.serial_no], ["Condition", a.condition], ["With you since", a.assigned_on], ["Accessories", a.accessories], ["Warranty until", a.warranty_end]]),
    h("div", { class: "row" },
      a.ack_status === "PENDING" ? h("button", { class: "btn primary sm", onclick: () => ackAsset(a, true) }, "Scan QR to confirm") : null,
      a.ack_status === "PENDING" ? h("button", { class: "btn sm", onclick: () => ackAsset(a, false) }, "Confirm without scanning") : null,
      h("button", { class: "btn sm", onclick: () => assetRequest(a, "REPAIR") }, "Report fault"), h("button", { class: "btn sm", onclick: () => assetRequest(a, "RETURN") }, "Return"), h("button", { class: "btn sm danger", onclick: () => assetRequest(a, "LOST") }, "Lost / stolen")))));
}
async function ackAsset(a, scan) {
  if (!scan) { if (!(await confirmBox("Confirm receipt", "I confirm that I received " + a.name + " (" + a.asset_id + ") in the condition recorded and I am responsible for it.", "I confirm"))) return; await send(() => call("my_asset_ack", { asset_id: a.asset_id })); return; }
  await openScanner({ title: "Scan the label on " + a.asset_id, hint: "Scan the QR sticker on the item to prove you have it.", onScan: async (t, { close }) => {
    const q = parseCdQr(t); if (!q || q.kind !== "A" || q.id.toUpperCase() !== a.asset_id) throw new Error("That is not the QR label for " + a.asset_id + ".");
    await call("my_asset_ack", { asset_id: a.asset_id, scan_token: q.k }); await load(true); render(true); toast("Receipt confirmed", "ok"); close(); } });
}
function assetRequest(a, type) {
  const label = { REPAIR: "Report a fault", RETURN: "Request to return", LOST: "Report lost / stolen" }[type];
  formModal(label + ": " + a.name, [{ k: "reason", label: type === "REPAIR" ? "What is wrong?" : type === "LOST" ? "What happened?" : "Why are you returning it?", type: "textarea", required: true, full: true }],
    async (v) => { await call("my_request_create", { type, asset_id: a.asset_id, reason: v.reason }); toast("Request sent", "ok"); await load(true); tab = "requests"; render(); }, { submitLabel: "Send" });
}
function taskCard(t) {
  const late = t.status === "PENDING" && t.due_date && t.due_date < new Date().toISOString().slice(0, 10);
  const docs = t.documents || [];
  return h("div", { class: "task" + (t.status !== "PENDING" ? " done" : "") }, h("div", { class: "grow" },
    h("div", { class: "row" }, h("b", {}, t.title), t.required ? null : h("small", {}, "(optional)"), h("span", { class: "spacer" }), badge(t.status)),
    h("div", { class: "muted" }, t.description || ""), h("small", {}, (t.for_me ? "" : "For " + t.for_name + " - ") + "due " + (t.due_date || "-") + (late ? " - OVERDUE" : "")),
    docs.length ? h("div", {}, docs.map((d) => h("small", {}, "File: " + d.name + "  "))) : null,
    t.status === "PENDING" ? h("div", { class: "row", style: "margin-top:.4rem" },
      t.kind === "DOCUMENT" ? h("button", { class: "btn sm", onclick: () => uploadDoc(t) }, docs.length ? "Replace file" : "Upload file") : null,
      ["ASSET_ISSUE", "ASSET_RETURN"].indexOf(t.kind) >= 0 ? h("small", {}, "Handled by the asset team") : h("button", { class: "btn sm primary", onclick: () => doneTask(t) }, t.kind === "ACK" ? "I have read and agree" : "Mark done")) : null));
}
async function doneTask(t) {
  if (t.kind === "ACK" && !(await confirmBox(t.title, t.description || "Confirm that you have read and agree.", "I agree"))) return;
  await send(() => call("my_task_done", { task_id: t.task_id }));
}
async function uploadDoc(t, docType) {
  const f = await pickFile("application/pdf,image/png,image/jpeg,image/webp"); if (!f) return;
  if (f.size > 2400000) return toast("File is larger than 2.4 MB. Please compress it.", "error");
  await send(async () => call("my_doc_upload", { task_id: t ? t.task_id : "", name: f.name, mime: f.type, doc_type: docType || (t ? t.title.slice(0, 20) : "OTHER"), data_b64: await fileToB64(f) }));
}
function vTasks(el) {
  const open = home.tasks.filter((t) => t.status === "PENDING"), done = home.tasks.filter((t) => t.status !== "PENDING");
  if (!home.tasks.length) return el.append(h("div", { class: "empty" }, "No checklist tasks right now."));
  const mine = open.filter((t) => t.for_me), others = open.filter((t) => !t.for_me);
  el.append(h("h2", {}, "My tasks (" + mine.length + ")"), mine.length ? mine.map(taskCard) : h("div", { class: "empty" }, "All done - nice work."));
  if (others.length) el.append(h("h2", { style: "margin-top:1rem" }, "Tasks for my team (" + others.length + ")"), others.map(taskCard));
  if (done.length) el.append(h("details", { style: "margin-top:1rem" }, h("summary", {}, "Completed (" + done.length + ")"), done.map(taskCard)));
}
function vRequests(el) {
  el.append(h("div", { class: "row" }, h("button", { class: "btn primary", onclick: newRequest }, "+ Request an asset")));
  el.append(h("div", { style: "height:.7rem" }), table([{ h: "Request", f: (r) => r.req_id }, { h: "Type", f: (r) => r.type.replace("_", " ").toLowerCase() }, { h: "Item", f: (r) => r.category || r.asset_id }, { h: "Reason", f: (r) => r.reason },
    { h: "Status", f: (r) => badge(r.status) }, { h: "Note", f: (r) => r.admin_note || r.manager_note }, { h: "", f: (r) => /^PENDING/.test(r.status) ? h("button", { class: "btn sm", onclick: async () => { if (await confirmBox("Cancel request?", r.req_id, "Cancel request", "danger")) await send(() => call("my_request_cancel", { req_id: r.req_id })); } }, "Cancel") : "" }], home.requests, { empty: "No requests yet." }));
}
function newRequest() {
  formModal("Request an asset", [{ k: "category", label: "What do you need?", type: "select", options: home.requestable, required: true }, { k: "reason", label: "Why do you need it?", type: "textarea", required: true, full: true }],
    async (v) => { const r = await call("my_request_create", { type: "ASSET_NEW", ...v }); toast(r.state === "PENDING_MANAGER" ? "Sent to your manager for approval" : "Sent to the asset team", "ok"); await load(true); render(); }, { submitLabel: "Submit request" });
}
function vTeam(el) {
  el.append(h("h2", {}, "Approvals (" + (home.approvals || []).length + ")"), table([{ h: "Employee", f: (r) => r.emp_name }, { h: "Request", f: (r) => r.category }, { h: "Reason", f: (r) => r.reason },
    { h: "", f: (r) => h("span", { class: "row" }, h("button", { class: "btn sm primary", onclick: () => decide(r, "APPROVE") }, "Approve"), h("button", { class: "btn sm danger", onclick: () => decide(r, "REJECT") }, "Decline")) }], home.approvals || [], { empty: "Nothing waiting for you." }),
    h("h2", { style: "margin-top:1rem" }, "My team"), table([{ h: "Name", f: (m) => m.full_name + " (" + m.emp_id + ")" }, { h: "Status", f: (m) => badge(m.status) }, { h: "Open tasks", f: (m) => m.open_tasks }, { h: "Assets", f: (m) => m.assets.map((a) => a.name).join(", ") }], home.team, { empty: "No one reports to you." }));
}
function decide(r, d) { formModal((d === "APPROVE" ? "Approve " : "Decline ") + r.category + " for " + r.emp_name, [{ k: "note", label: "Note (optional)", type: "textarea", full: true }], async (v) => { await call("team_req_decide", { req_id: r.req_id, decision: d, note: v.note }); toast("Done", "ok"); await load(true); render(); }); }
function vMe(el) {
  const p = home.profile;
  el.append(h("div", { class: "card" }, h("h2", {}, p.full_name), kv([["Employee ID", p.emp_id], ["Status", badge(p.status)], ["Role", p.role], ["Department", p.department], ["Designation", p.designation], ["E-mail", p.email], ["Phone", p.phone], ["Manager", home.manager ? home.manager.full_name : ""], ["Joined", p.join_date], ["Emergency contact", p.emergency_contact], ["Address", p.address]]),
    h("div", { class: "row" }, h("button", { class: "btn", onclick: editProfile }, "Edit contact details"), h("button", { class: "btn", onclick: changePw }, "Change password"), h("button", { class: "btn", onclick: () => uploadDoc(null, "OTHER") }, "Upload a document"),
      h("button", { class: "btn danger", onclick: async () => { try { await call("auth_logout"); } catch (_) {} setToken("staff", ""); localStorage.removeItem(CACHE_KEY); home = null; showLogin(); } }, "Sign out"))));
  el.append(h("h2", { style: "margin-top:1rem" }, "My documents"), table([{ h: "Name", f: (d) => d.name }, { h: "Type", f: (d) => d.doc_type }, { h: "Uploaded", f: (d) => dateOnly(d.uploaded_at) },
    { h: "", f: (d) => h("button", { class: "btn sm", onclick: async () => { try { const r = await call("doc_download", { doc_id: d.doc_id }); saveB64(d.name, r.data_b64, d.mime); } catch (e) { toast(e.message, "error"); } } }, "Download") }], home.documents, { empty: "No documents uploaded." }));
}
function editProfile() { const p = home.profile; formModal("Contact details", [{ k: "phone", label: "Phone", value: p.phone }, { k: "emergency_contact", label: "Emergency contact (name, phone)", value: p.emergency_contact, full: true }, { k: "address", label: "Address", type: "textarea", value: p.address, full: true }], async (v) => { await call("my_profile_update", v); toast("Saved", "ok"); await load(true); render(); }); }
function changePw() { formModal("Change password", [{ k: "old_pin", label: "Current password", type: "password", required: true, full: true }, { k: "new_pin", label: "New password (8+ chars)", type: "password", required: true, full: true }], async (v) => { await call("my_change_pin", v); toast("Password changed", "ok"); }); }

async function send(fn) { try { await fn(); await load(true); render(true); toast("Done", "ok"); } catch (e) { toast(e.message, "error"); } }

// ---------------------------------------------------------------- scanning
async function scanFlow() { await openScanner({ title: "Scan a JoinKit QR", onScan: async (t, { close }) => { const q = parseCdQr(t); if (!q) throw new Error("Not a JoinKit QR code."); close(); await handleScan(q); } }); }
async function handleScan(q) {
  try {
    if (q.kind !== "A") return toast("Employee badges are for administrators.", "info");
    const r = await call("scan_lookup", { kind: "A", id: q.id, token: q.k });
    const a = r.asset;
    modal(a.name, h("div", {}, kv([["Tag", a.asset_id], ["Category", a.category], ["Brand / model", [a.brand, a.model].filter(Boolean).join(" ")], ["Serial", a.serial_no], ["Condition", a.condition], ["Status", badge(a.status)]]),
      r.mine ? h("p", { class: "ok" }, "This item is assigned to you.") : h("p", { class: "muted" }, "This item is not assigned to you.")),
      { buttons: r.can_ack ? [{ label: "Close", onClick: () => {} }, { label: "Confirm I received it", kind: "primary", onClick: async () => { await call("my_asset_ack", { asset_id: a.asset_id, scan_token: q.k }); await load(true); render(true); toast("Receipt confirmed", "ok"); } }] : [{ label: "Close", kind: "primary", onClick: () => {} }] });
  } catch (e) { toast(e.message, "error"); }
}

boot();
if ("serviceWorker" in navigator) navigator.serviceWorker.register("./sw.js").catch(() => {});
