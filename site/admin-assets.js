import { h, toast, modal, formModal, formEl, table, badge, kv, spinner, confirmBox, openScanner, parseCdQr, qrAsset, qrEmp, qrCanvas, printLabels, pickFile, parseCsv, debounce, money, today, downloadFile, toCsv } from "./ui.js";
import { A, hooks, call, cats, currency, siteBase, companyId, safe } from "./admin-core.js";

const ASSET_COLS = ["name", "category", "brand", "model", "serial_no", "purchase_date", "purchase_cost", "vendor", "warranty_end", "location", "condition", "notes"];
let st = { q: "", status: "", category: "", location: "", page: 1 };

export async function viewAssets(el) {
  const list = h("div", {}, spinner());
  const q = h("input", { placeholder: "Search tag, name, serial, holder...", value: st.q, "aria-label": "Search assets" });
  const stat = h("select", {}, [["", "All statuses"], ...A.boot.constants.statuses.map((s) => [s, s.replace("_", " ")])].map(([v, l]) => h("option", { value: v, selected: v === st.status }, l)));
  const cat = h("select", {}, [["", "All categories"], ...cats().map((c) => [c.category, c.category])].map(([v, l]) => h("option", { value: v, selected: v === st.category }, l)));
  const reload = async () => {
    st = { q: q.value.trim(), status: stat.value, category: cat.value, location: "", page: st.page };
    list.replaceChildren(spinner());
    try {
      const r = await call("asset_list", { ...st, limit: 50 });
      const pages = Math.max(1, Math.ceil(r.total / r.limit));
      list.replaceChildren(table([
        { h: "Tag", f: (a) => h("b", {}, a.asset_id) }, { h: "Name", f: (a) => a.name + (a.brand ? " - " + a.brand + " " + a.model : "") }, { h: "Category", f: (a) => a.category }, { h: "Serial", f: (a) => a.serial_no },
        { h: "Status", f: (a) => badge(a.status) }, { h: "With", f: (a) => a.assignee_name || "" }, { h: "Location", f: (a) => a.location }, { h: "Warranty", f: (a) => a.warranty_end }
      ], r.rows, { onRow: (a) => openAsset(a.asset_id), empty: "No assets match. Add your first asset or import a CSV." }),
        h("div", { class: "row", style: "margin-top:.6rem" }, h("small", {}, r.total + " asset(s)"), h("span", { class: "spacer" }),
          h("button", { class: "btn sm", disabled: st.page <= 1, onclick: () => { st.page--; reload(); } }, "Prev"), h("small", {}, "Page " + st.page + " / " + pages), h("button", { class: "btn sm", disabled: st.page >= pages, onclick: () => { st.page++; reload(); } }, "Next")));
    } catch (e) { list.replaceChildren(h("div", { class: "empty" }, e.message)); }
  };
  const rl = () => { st.page = 1; reload(); };
  q.addEventListener("input", debounce(rl, 350)); stat.addEventListener("change", rl); cat.addEventListener("change", rl);
  hooks.reloadAssets = reload;
  el.append(h("div", { class: "top" }, h("h1", {}, "Assets"), h("span", { class: "spacer" }),
    h("button", { class: "btn", onclick: scanAny }, "Scan"), h("button", { class: "btn", onclick: scanAssign }, "Assign by scan"), h("button", { class: "btn", onclick: importAssets }, "Import CSV"), h("button", { class: "btn primary", onclick: () => editAsset(null) }, "+ Add asset")),
    h("div", { class: "row", style: "margin-bottom:.7rem" }, q, stat, cat), list);
  reload();
}

export function assetFields(a) {
  a = a || {};
  return [
    { k: "name", label: "Asset name", value: a.name || "", required: true, full: true },
    { k: "category", label: "Category", type: "select", options: cats().map((c) => c.category), value: a.category || (cats()[0] && cats()[0].category), required: true },
    { k: "condition", label: "Condition", type: "select", options: A.boot.constants.conditions, value: a.condition || "NEW" },
    { k: "brand", label: "Brand", value: a.brand || "" }, { k: "model", label: "Model", value: a.model || "" },
    { k: "serial_no", label: "Serial / IMEI", value: a.serial_no || "" }, { k: "vendor", label: "Vendor", value: a.vendor || "" },
    { k: "purchase_date", label: "Purchase date", type: "date", value: a.purchase_date || "" }, { k: "purchase_cost", label: "Purchase cost", type: "number", step: "0.01", min: "0", value: a.purchase_cost || "" },
    { k: "warranty_end", label: "Warranty ends", type: "date", value: a.warranty_end || "" }, { k: "salvage_value", label: "Salvage value", type: "number", step: "0.01", min: "0", value: a.salvage_value || "" },
    { k: "location", label: "Location", value: a.location || "" }, ...(a.asset_id ? [] : [{ k: "asset_id", label: "Custom tag (optional)", value: "", hint: "Leave empty to auto-generate" }]),
    { k: "notes", label: "Notes", type: "textarea", value: a.notes || "", full: true }
  ];
}
export function editAsset(a) {
  formModal(a ? "Edit " + a.asset_id : "Add asset", assetFields(a), async (v) => {
    const r = await call("asset_upsert", { ...v, asset_id: a ? a.asset_id : v.asset_id }); toast((r.created ? "Created " : "Saved ") + r.asset_id, "ok");
    if (hooks.reloadAssets) hooks.reloadAssets(); if (r.created) openAsset(r.asset_id);
  }, { wide: true });
}

export async function openAsset(id) {
  const body = h("div", {}, spinner());
  const m = modal("Asset " + id, body, { wide: true });
  const refresh = async () => {
    try {
      const d = await call("asset_get", { asset_id: id }); const a = d.asset; const url = qrAsset(siteBase(), companyId(), a.asset_id, a.qr_token);
      const act = (label, fn, kind) => h("button", { class: "btn sm " + (kind || ""), onclick: fn }, label);
      const afterChange = async () => { await refresh(); if (hooks.reloadAssets) hooks.reloadAssets(); };
      body.replaceChildren(h("div", { class: "grid g2" },
        h("div", {}, h("div", { class: "row" }, h("h2", { style: "margin:0" }, a.name), badge(a.status), badge(a.condition)),
          kv([["Tag", a.asset_id], ["Category", a.category], ["Brand / model", [a.brand, a.model].filter(Boolean).join(" ")], ["Serial", a.serial_no], ["Location", a.location], ["Vendor", a.vendor], ["Purchased", a.purchase_date + (a.purchase_cost ? "  (" + money(a.purchase_cost, currency()) + ")" : "")],
            ["Book value", a.purchase_cost ? money(a.book_value, currency()) : ""], ["Warranty", a.warranty_end ? a.warranty_end + (a.warranty_end < today() ? " (expired)" : "") : ""], ["With", d.holder ? d.holder.full_name + " (" + d.holder.emp_id + ") since " + a.assigned_on : ""], ["Notes", a.notes]])),
        h("div", { style: "text-align:center" }, qrCanvas(url, 170), h("div", {}, h("small", {}, a.asset_id)), h("div", { class: "row", style: "justify-content:center;margin-top:.4rem" },
          act("Print label", () => printLabels([{ line1: a.asset_id, line2: a.name, line3: a.serial_no, qr: url, brand: A.boot.tenant.company_name }], { title: a.asset_id })), act("Copy link", async () => { try { await navigator.clipboard.writeText(url); toast("Link copied", "ok"); } catch (_) { toast(url, "info"); } })))),
        h("div", { class: "row", style: "margin:.8rem 0" },
          a.status === "IN_STOCK" ? act("Assign", () => assignModal([a.asset_id], afterChange), "primary") : null,
          a.status === "ASSIGNED" ? act("Receive return", () => returnModal(a, afterChange), "primary") : null,
          a.status === "ASSIGNED" ? act("Transfer", () => transferModal(a, afterChange)) : null,
          a.status !== "ASSIGNED" && a.status !== "IN_REPAIR" && a.status !== "RETIRED" && a.status !== "LOST" ? act("Send to repair", () => statusModal(a, "IN_REPAIR", afterChange)) : null,
          a.status === "IN_REPAIR" ? act("Back in stock", () => maintModal(a, afterChange, true)) : null,
          a.status === "LOST" ? act("Found - restock", () => statusModal(a, "IN_STOCK", afterChange)) : null,
          a.status === "ASSIGNED" || a.status === "IN_STOCK" ? act("Mark lost", () => statusModal(a, "LOST", afterChange), "danger") : null,
          a.status !== "RETIRED" && a.status !== "ASSIGNED" ? act("Retire", () => statusModal(a, "RETIRED", afterChange)) : null,
          act("Log maintenance", () => maintModal(a, afterChange, false)), act("Edit", () => { m.close(); editAsset(a); })),
        h("h3", {}, "History"), table([{ h: "Time", f: (x) => x.time }, { h: "Action", f: (x) => x.action }, { h: "Employee", f: (x) => x.emp_name || x.emp_id }, { h: "Condition", f: (x) => x.condition }, { h: "Acknowledged", f: (x) => x.ack_status ? badge(x.ack_status) + (x.ack_method ? " " + x.ack_method : "") : "" }, { h: "Notes", f: (x) => (x.accessories ? "Accessories: " + x.accessories + ". " : "") + x.notes }], d.history),
        d.maintenance.length ? h("div", {}, h("h3", { style: "margin-top:1rem" }, "Maintenance"), table([{ h: "Time", f: (x) => x.time }, { h: "Type", f: (x) => x.type }, { h: "Vendor", f: (x) => x.vendor }, { h: "Cost", f: (x) => x.cost || "" }, { h: "Notes", f: (x) => x.notes }, { h: "Next due", f: (x) => x.next_due }], d.maintenance)) : null);
    } catch (e) { body.replaceChildren(h("div", { class: "empty" }, e.message)); }
  };
  refresh();
}
hooks.openAsset = openAsset;

export async function empPicker(statusFilter) {
  const r = await call("emp_list", {});
  return r.rows.filter((e) => ["EXITED", "INACTIVE", "OFFBOARDING"].indexOf(e.status) < 0).map((e) => ({ v: e.emp_id, l: e.full_name + " (" + e.emp_id + ")" + (e.department ? " - " + e.department : "") }));
}
export async function assignModal(assetIds, done, presetEmp) {
  const emps = await empPicker();
  if (!emps.length) return toast("Add an employee first.", "error");
  formModal("Assign " + (assetIds.length > 1 ? assetIds.length + " assets" : assetIds[0]), [
    { k: "emp_id", label: "Employee", type: "select", options: emps, value: presetEmp || "", full: true, required: true }, { k: "accessories", label: "Accessories handed over", placeholder: "Charger, bag, mouse...", full: true },
    { k: "condition", label: "Condition at hand-over", type: "select", options: A.boot.constants.conditions.filter((c) => c !== "DAMAGED"), value: "GOOD" }, { k: "notes", label: "Notes", full: true }
  ], async (v) => {
    if (assetIds.length === 1) { await call("asset_assign", { asset_id: assetIds[0], ...v }); toast("Assigned - employee notified", "ok"); }
    else { const r = await call("asset_bulk_assign", { asset_ids: assetIds, emp_id: v.emp_id, accessories: v.accessories, notes: v.notes }); const bad = r.results.filter((x) => !x.ok); toast((r.results.length - bad.length) + " assigned" + (bad.length ? ", " + bad.length + " failed: " + bad[0].error : ""), bad.length ? "error" : "ok"); }
    if (done) done();
  }, { submitLabel: "Assign" });
}
function returnModal(a, done) {
  formModal("Receive " + a.asset_id + " from " + a.assignee_name, [
    { k: "condition", label: "Condition on return", type: "select", options: A.boot.constants.conditions, value: "GOOD" },
    { k: "next", label: "Then", type: "select", options: [{ v: "", l: "Auto (stock, or repair if damaged)" }, { v: "IN_STOCK", l: "Back in stock" }, { v: "IN_REPAIR", l: "Send to repair" }, { v: "RETIRED", l: "Retire" }, { v: "LOST", l: "Mark lost" }] },
    { k: "accessories", label: "Accessories received", full: true }, { k: "notes", label: "Notes", full: true }
  ], async (v) => { await call("asset_return", { asset_id: a.asset_id, ...v }); toast("Return recorded", "ok"); if (done) done(); }, { submitLabel: "Record return" });
}
async function transferModal(a, done) {
  const emps = (await empPicker()).filter((e) => e.v !== a.assigned_to);
  formModal("Transfer " + a.asset_id, [{ k: "emp_id", label: "New holder", type: "select", options: emps, required: true, full: true }, { k: "accessories", label: "Accessories", full: true }, { k: "notes", label: "Notes", full: true }],
    async (v) => { await call("asset_transfer", { asset_id: a.asset_id, ...v }); toast("Transferred", "ok"); if (done) done(); }, { submitLabel: "Transfer" });
}
function statusModal(a, to, done) {
  const fields = [{ k: "notes", label: to === "LOST" ? "What happened?" : "Notes", type: "textarea", full: true, required: to === "LOST" }];
  if (to === "IN_REPAIR") fields.unshift({ k: "vendor", label: "Repair vendor", full: true });
  formModal({ IN_REPAIR: "Send to repair", LOST: "Mark as lost", RETIRED: "Retire asset", IN_STOCK: "Restock asset" }[to] + " - " + a.asset_id, fields, async (v) => { await call("asset_status", { asset_id: a.asset_id, status: to, ...v }); toast("Updated", "ok"); if (done) done(); }, { submitLabel: "Confirm" });
}
function maintModal(a, done, back) {
  formModal(back ? "Repair complete - " + a.asset_id : "Log maintenance - " + a.asset_id, [
    { k: "type", label: "Type", type: "select", options: ["SERVICE", "REPAIR", "UPGRADE", "INSPECTION", "CALIBRATION"] }, { k: "vendor", label: "Vendor" }, { k: "cost", label: "Cost", type: "number", step: "0.01", min: "0" }, { k: "next_due", label: "Next due", type: "date" },
    { k: "notes", label: "Notes", type: "textarea", full: true }, ...(a.status === "IN_REPAIR" ? [{ k: "back_in_stock", label: "Mark as repaired and put back in stock", type: "checkbox", value: back, full: true }] : [])
  ], async (v) => { await call("maintenance_add", { asset_id: a.asset_id, ...v }); toast("Logged", "ok"); if (done) done(); });
}

// ---- scanning ------------------------------------------------------------------
export async function scanAny() {
  await openScanner({ title: "Scan an asset or employee QR", onScan: async (t, { close }) => { const q = parseCdQr(t) || (/^[A-Za-z0-9_-]{3,}$/.test(t) ? { kind: "A", id: t.toUpperCase(), k: "" } : null); if (!q) throw new Error("Not a JoinKit QR code."); close(); if (q.kind === "A") openAsset(q.id.toUpperCase()); else hooks.openEmployee(q.id.toUpperCase()); } });
}
/** Assign-by-scan: 1) scan the employee badge  2) scan every asset  3) confirm once. */
export async function scanAssign(presetEmp) {
  let emp = presetEmp ? { emp_id: presetEmp } : null; const items = []; const list = h("div", {}); const head = h("div", { class: "feed-item" }, emp ? "Employee: " + presetEmp : "Step 1: scan the employee's badge QR (or type the employee ID).");
  const draw = () => list.replaceChildren(...items.map((a) => h("div", { class: "feed-item" }, a.asset_id + " - " + a.name)));
  const sc = await openScanner({ title: "Assign by scan", hint: "Scan the employee badge first, then every asset. Press Done and confirm.", onScan: async (t) => {
    const q = parseCdQr(t) || (/^[A-Za-z0-9_-]{3,}$/.test(t) ? { kind: emp ? "A" : "E", id: t.toUpperCase(), k: "" } : null);
    if (!q) throw new Error("Not a JoinKit QR code.");
    if (q.kind === "E") { if (q.k) { const r = await call("scan_lookup", { kind: "E", id: q.id, token: q.k }); emp = r.employee; } else emp = { emp_id: q.id.toUpperCase() }; head.textContent = "Employee: " + (emp.full_name || emp.emp_id) + " - now scan assets."; return "Employee " + (emp.full_name || emp.emp_id); }
    if (!emp) throw new Error("Scan the employee badge first.");
    if (items.some((a) => a.asset_id === q.id.toUpperCase())) throw new Error(q.id + " already in the list.");
    const r = await call("scan_lookup", { kind: "A", id: q.id, token: q.k }).catch(async (e) => { if (q.k) throw e; const d = await call("asset_get", { asset_id: q.id }); return { asset: d.asset }; });
    if (r.asset.status !== "IN_STOCK") throw new Error(r.asset.asset_id + " is " + r.asset.status + " - not available.");
    items.push(r.asset); draw(); return "Added " + r.asset.asset_id;
  } });
  sc.box.querySelector(".modal-body").prepend(head, list);
  const foot = sc.box.querySelector(".modal-foot"); foot.replaceChildren(h("button", { class: "btn", onclick: () => sc.close() }, "Cancel"), h("button", { class: "btn primary", onclick: async () => {
    if (!emp || !items.length) return toast("Scan an employee and at least one asset.", "error");
    const r = await safe(() => call("asset_bulk_assign", { asset_ids: items.map((a) => a.asset_id), emp_id: emp.emp_id }));
    if (r) { const bad = r.results.filter((x) => !x.ok); toast((r.results.length - bad.length) + " assigned" + (bad.length ? "; " + bad.map((b) => b.asset_id + ": " + b.error).join(" | ") : ""), bad.length ? "error" : "ok"); sc.close(); if (hooks.reloadAssets) hooks.reloadAssets(); }
  } }, "Confirm assignment"));
}

// ---- CSV import ------------------------------------------------------------------
export async function importAssets() {
  const sample = ASSET_COLS.join(",") + "\r\nDell Latitude 5440,Laptop,Dell,Latitude 5440,SN12345,2025-04-01,65000,Croma,2028-03-31,HQ,NEW,Spare unit";
  const info = h("div", {}, h("p", {}, "Upload a CSV with these columns (header row required):"), h("code", { style: "word-break:break-all" }, ASSET_COLS.join(", ")), h("p", { class: "muted" }, "Category must already exist. Up to 150 rows per upload. Duplicate serial numbers are skipped."),
    h("button", { class: "btn sm", onclick: () => downloadFile("assets-template.csv", sample) }, "Download template"));
  modal("Import assets", info, { buttons: [{ label: "Cancel", onClick: () => {} }, { label: "Choose CSV and import", kind: "primary", close: false, onClick: async ({ close }) => {
    const f = await pickFile(".csv,text/csv"); if (!f) return false;
    const rows = parseCsv(await f.text()); if (!rows.length) throw new Error("No data rows found.");
    const r = await call("asset_bulk_import", { rows: rows.slice(0, 150) }); const bad = r.results.filter((x) => !x.ok);
    close(); toast((r.results.length - bad.length) + " imported" + (bad.length ? ", " + bad.length + " skipped" : ""), bad.length ? "info" : "ok");
    if (bad.length) modal("Import issues", table([{ h: "Line", f: (x) => x.line + 1 }, { h: "Problem", f: (x) => x.error }], bad));
    if (hooks.reloadAssets) hooks.reloadAssets();
  } }] });
}
