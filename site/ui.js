/** JoinKit - tiny UI toolkit (no framework): element builder, modal, forms, tables, toast, scanner, labels, csv */
import { renderQrToCanvas } from "./qr-engine.js";

// DOM helpers accept arrays / null / false everywhere (append, prepend, replaceChildren).
for (const m of ["append", "prepend", "replaceChildren"]) {
  for (const P of [Element.prototype, DocumentFragment.prototype]) {
    const orig = P[m];
    P[m] = function (...a) { return orig.apply(this, a.flat(Infinity).filter((x) => x !== null && x !== undefined && x !== false)); };
  }
}

export const $ = (s, r = document) => r.querySelector(s);
export const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
export function h(tag, attrs, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k === "class") el.className = v;
    else if (k === "html") el.innerHTML = v;
    else if (k.startsWith("on") && typeof v === "function") el.addEventListener(k.slice(2), v);
    else if (k === "value") el.value = v;
    else el.setAttribute(k, v === true ? "" : v);
  }
  kids.flat().forEach((c) => { if (c !== null && c !== undefined && c !== false) el.append(c.nodeType ? c : document.createTextNode(String(c))); });
  return el;
}
export const debounce = (fn, ms = 300) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };
export const today = () => new Date(Date.now() + 5.5 * 3600000).toISOString().slice(0, 10);
export const money = (n, cur = "Rs ") => cur + Number(n || 0).toLocaleString("en-IN", { maximumFractionDigits: 0 });

export function toast(msg, kind = "info") {
  let box = $("#toasts"); if (!box) { box = h("div", { id: "toasts" }); document.body.append(box); }
  const t = h("div", { class: "toast " + kind, role: "status" }, msg);
  box.append(t); setTimeout(() => t.classList.add("out"), kind === "error" ? 6000 : 3200); setTimeout(() => t.remove(), kind === "error" ? 6500 : 3600);
}
export const STATUS_CLASS = { IN_STOCK: "ok", ASSIGNED: "info", IN_REPAIR: "warn", LOST: "bad", RETIRED: "mute", ACTIVE: "ok", INVITED: "mute", ONBOARDING: "info", OFFBOARDING: "warn", NOTICE: "warn", EXITED: "mute", INACTIVE: "mute",
  OPEN: "info", COMPLETED: "ok", CANCELLED: "mute", PENDING: "warn", DONE: "ok", SKIPPED: "mute", PENDING_MANAGER: "warn", PENDING_ADMIN: "warn", APPROVED: "info", FULFILLED: "ok", REJECTED: "bad", ACKNOWLEDGED: "ok", NOT_REQUIRED: "mute", NEW: "ok", GOOD: "ok", FAIR: "warn", DAMAGED: "bad" };
export const badge = (s) => h("span", { class: "badge " + (STATUS_CLASS[s] || "mute") }, String(s || "").replace(/_/g, " "));

// ---- modal -------------------------------------------------------------------
export function modal(title, body, { buttons = [], wide = false, onClose } = {}) {
  const back = h("div", { class: "modal-back", onmousedown: (e) => { if (e.target === back) close(); } });
  const box = h("div", { class: "modal" + (wide ? " wide" : ""), role: "dialog", "aria-modal": "true", "aria-label": title });
  const close = () => { back.remove(); document.removeEventListener("keydown", esc_); if (onClose) onClose(); };
  const esc_ = (e) => { if (e.key === "Escape") close(); };
  document.addEventListener("keydown", esc_);
  box.append(h("div", { class: "modal-head" }, h("h3", {}, title), h("button", { class: "icon-btn", "aria-label": "Close", onclick: close }, "x")), h("div", { class: "modal-body" }, body));
  if (buttons.length) box.append(h("div", { class: "modal-foot" }, buttons.map((b) => h("button", { class: "btn " + (b.kind || ""), onclick: async (ev) => { const btn = ev.currentTarget; if (btn.disabled) return; btn.disabled = true; try { const r = await b.onClick({ close, btn }); if (r !== false && b.close !== false) close(); } catch (e) { toast(e.message, "error"); } finally { btn.disabled = false; } } }, b.label))));
  back.append(box); document.body.append(back);
  const first = box.querySelector("input,select,textarea"); if (first) setTimeout(() => first.focus(), 30);
  return { close, box };
}
export function confirmBox(title, message, okLabel = "Confirm", kind = "primary") {
  return new Promise((res) => { let done = false; const fin = (v) => { if (!done) { done = true; res(v); } };
    modal(title, h("p", {}, message), { onClose: () => fin(false), buttons: [{ label: "Cancel", onClick: () => fin(false) }, { label: okLabel, kind, onClick: () => fin(true) }] }); });
}

// ---- form builder ------------------------------------------------------------
// field: {k,label,type:text|email|date|number|select|textarea|checkbox|password, options:[{v,l}|string], required, value, placeholder, hint, full}
export function formEl(fields) {
  const form = h("form", { class: "grid-form", onsubmit: (e) => e.preventDefault() });
  fields.forEach((f) => {
    let input;
    const val = f.value ?? "";
    if (f.type === "select") input = h("select", { name: f.k }, (f.options || []).map((o) => { const v = typeof o === "string" ? o : o.v, l = typeof o === "string" ? o : o.l; return h("option", { value: v, selected: String(v) === String(val) }, l); }));
    else if (f.type === "textarea") input = h("textarea", { name: f.k, rows: f.rows || 3, placeholder: f.placeholder || "" }, val);
    else if (f.type === "checkbox") input = h("input", { type: "checkbox", name: f.k, checked: !!val });
    else input = h("input", { type: f.type || "text", name: f.k, value: val, placeholder: f.placeholder || "", autocomplete: f.type === "password" ? "new-password" : "off", min: f.min, max: f.max, step: f.step });
    if (f.required) input.required = true;
    if (f.readonly) input.readOnly = true;
    form.append(h("label", { class: "field" + (f.full ? " full" : "") + (f.type === "checkbox" ? " check" : "") }, h("span", {}, f.label + (f.required ? " *" : "")), input, f.hint ? h("small", {}, f.hint) : null));
  });
  form.values = () => { const o = {}; fields.forEach((f) => { const el = form.elements[f.k]; if (!el) return; o[f.k] = f.type === "checkbox" ? el.checked : el.value.trim(); }); return o; };
  form.validate = () => { if (!form.reportValidity()) throw new Error("Please complete the highlighted fields."); return form.values(); };
  return form;
}
export function formModal(title, fields, onSubmit, { submitLabel = "Save", wide = false, extra } = {}) {
  const form = formEl(fields);
  const body = h("div", {}, form, extra || null);
  return modal(title, body, { wide, buttons: [{ label: "Cancel", onClick: () => {} }, { label: submitLabel, kind: "primary", onClick: async (ctx) => { const v = form.validate(); return onSubmit(v, ctx); } }] });
}

// ---- tables ------------------------------------------------------------------
export function table(cols, rows, { onRow, empty = "Nothing here yet." } = {}) {
  if (!rows.length) return h("div", { class: "empty" }, empty);
  const t = h("table", { class: "tbl" }, h("thead", {}, h("tr", {}, cols.map((c) => h("th", { class: c.cls || "" }, c.h)))),
    h("tbody", {}, rows.map((r) => h("tr", { class: onRow ? "click" : "", tabindex: onRow ? "0" : null, onclick: onRow ? () => onRow(r) : null, onkeydown: onRow ? (e) => { if (e.key === "Enter") onRow(r); } : null },
      cols.map((c) => { const v = c.f(r); return h("td", { class: c.cls || "", "data-label": c.h }, v instanceof Node ? v : (v ?? "")); })))));
  return h("div", { class: "tbl-wrap" }, t);
}
export const kv = (pairs) => h("dl", { class: "kv" }, pairs.filter((p) => p[1] !== "" && p[1] !== null && p[1] !== undefined).map((p) => [h("dt", {}, p[0]), h("dd", {}, p[1] instanceof Node ? p[1] : String(p[1]))]));
export const spinner = (t = "Loading...") => h("div", { class: "loading" }, h("span", { class: "spin" }), t);

// ---- csv ---------------------------------------------------------------------
export function toCsv(columns, rows) {
  const q = (v) => { let s = String(v ?? ""); if (/^[=+\-@]/.test(s) && isNaN(Number(s))) s = "'" + s; return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };   // also blocks spreadsheet formula injection
  return "\ufeff" + [columns, ...rows].map((r) => r.map(q).join(",")).join("\r\n");
}
export function downloadFile(name, text, mime = "text/csv;charset=utf-8") {
  const url = URL.createObjectURL(new Blob([text], { type: mime }));
  const a = h("a", { href: url, download: name }); document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 2000);
}
export function parseCsv(text) {
  const rows = []; let row = [], cur = "", inQ = false;
  text = text.replace(/^\ufeff/, "");
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inQ) { if (c === '"') { if (text[i + 1] === '"') { cur += '"'; i++; } else inQ = false; } else cur += c; }
    else if (c === '"') inQ = true;
    else if (c === ",") { row.push(cur); cur = ""; }
    else if (c === "\n" || c === "\r") { if (c === "\r" && text[i + 1] === "\n") i++; row.push(cur); cur = ""; if (row.some((x) => x.trim() !== "")) rows.push(row); row = []; }
    else cur += c;
  }
  row.push(cur); if (row.some((x) => x.trim() !== "")) rows.push(row);
  if (rows.length < 2) return [];
  const head = rows[0].map((x) => x.trim().toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, ""));
  return rows.slice(1).map((r) => { const o = {}; head.forEach((k, i) => { o[k] = (r[i] || "").trim(); }); return o; });
}
export function pickFile(accept) {
  return new Promise((res) => { const i = h("input", { type: "file", accept, style: "display:none", onchange: () => { res(i.files[0] || null); i.remove(); } }); document.body.append(i); i.click(); });
}
export const fileToB64 = (file) => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(",")[1]); r.onerror = () => rej(new Error("Could not read the file.")); r.readAsDataURL(file); });
export function saveB64(name, b64, mime) { const bin = atob(b64); const u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); const url = URL.createObjectURL(new Blob([u], { type: mime })); const a = h("a", { href: url, download: name }); document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 3000); }

// ---- QR payloads, canvases, labels --------------------------------------------
export function appBase(settingsUrl) {
  const s = String(settingsUrl || "").replace(/\/+$/, "");
  return s || (location.origin + location.pathname.replace(/\/[^/]*$/, ""));
}
export const qrAsset = (base, cid, id, token) => `${appBase(base)}/scan.html?c=${encodeURIComponent(cid)}&a=${encodeURIComponent(id)}&k=${encodeURIComponent(token)}`;
export const qrEmp = (base, cid, id, token) => `${appBase(base)}/scan.html?c=${encodeURIComponent(cid)}&e=${encodeURIComponent(id)}&k=${encodeURIComponent(token)}`;
export function parseCdQr(text) {
  const t = String(text || "").trim();
  try { const u = new URL(t); const p = u.searchParams; if (p.get("k") && (p.get("a") || p.get("e"))) return { c: p.get("c") || "", kind: p.get("a") ? "A" : "E", id: p.get("a") || p.get("e"), k: p.get("k") }; } catch (_) {}
  return null;
}
export function qrCanvas(text, px = 180) { const c = h("canvas", { class: "qr" }); renderQrToCanvas(c, text, px); return c; }
export function printLabels(items, { title = "Labels", cols = 3 } = {}) {
  // items: [{line1, line2, line3, qr}] -> opens a printable sheet (each label in a bordered cell)
  const cells = items.map((it) => { const c = document.createElement("canvas"); renderQrToCanvas(c, it.qr, 170); return `<div class="lab"><img src="${c.toDataURL("image/png")}"><div class="t"><b>${esc(it.line1)}</b><span>${esc(it.line2 || "")}</span><span>${esc(it.line3 || "")}</span><i>${esc(it.brand || "")}</i></div></div>`; }).join("");
  const w = window.open("", "_blank");
  if (!w) { toast("Allow pop-ups to print labels.", "error"); return; }
  w.document.write(`<!doctype html><title>${esc(title)}</title><style>@page{size:A4;margin:8mm}body{font-family:Arial,sans-serif;margin:0}.sheet{display:grid;grid-template-columns:repeat(${cols},1fr);gap:3mm}.lab{display:flex;gap:2mm;align-items:center;border:1px dashed #888;padding:2.5mm;break-inside:avoid}.lab img{width:24mm;height:24mm}.t{display:flex;flex-direction:column;font-size:8.5pt;line-height:1.25;overflow:hidden}.t b{font-size:10pt}.t i{font-size:7pt;color:#555;margin-top:1mm}@media screen{body{padding:10px}}</style><div class="sheet">${cells}</div><script>setTimeout(function(){window.print()},400)<\/script>`);
  w.document.close();
}

// ---- scanner -----------------------------------------------------------------
let qrLib = null;
export function loadScannerLib() {
  if (window.Html5Qrcode) return Promise.resolve();
  if (qrLib) return qrLib;
  qrLib = new Promise((res, rej) => { const s = document.createElement("script"); s.src = "./vendor/html5-qrcode.min.js"; s.onload = () => (window.Html5Qrcode ? res() : rej(new Error("Scanner library missing."))); s.onerror = () => { qrLib = null; rej(new Error("Could not load the scanner.")); }; document.head.append(s); });
  return qrLib;
}
/** openScanner({title, hint, onScan(text, helpers)}) - keeps scanning until closed. Manual entry works without a camera. */
export async function openScanner({ title = "Scan QR", hint = "", onScan }) {
  const region = "scan-" + Math.random().toString(36).slice(2, 8);
  const status = h("div", { class: "scan-status" }, "Starting camera...");
  const manual = h("input", { placeholder: "Or type / paste the asset tag or QR link", "aria-label": "Manual entry" });
  const feed = h("div", {}); // list of recent results
  const body = h("div", {}, hint ? h("p", { class: "muted" }, hint) : null, h("div", { id: region, class: "scan-box" }), status,
    h("div", { class: "row" }, manual, h("button", { class: "btn", onclick: () => handle(manual.value) }, "Use")), feed);
  let scanner = null, last = "", lastAt = 0, stopped = false, busy = false;
  const stop = async () => { stopped = true; if (scanner) { try { await scanner.stop(); } catch (_) {} try { scanner.clear(); } catch (_) {} scanner = null; } };
  const m = modal(title, body, { onClose: stop, buttons: [{ label: "Done", kind: "primary", onClick: () => {} }] });
  const handle = async (text) => {
    text = String(text || "").trim(); if (!text || busy) return;
    const now = Date.now(); if (text === last && now - lastAt < 2500) return; last = text; lastAt = now; busy = true;
    try { if (navigator.vibrate) navigator.vibrate(60); const msg = await onScan(text, { close: m.close }); if (msg) feed.prepend(h("div", { class: "feed-item" }, msg)); manual.value = ""; }
    catch (e) { feed.prepend(h("div", { class: "feed-item bad" }, e.message)); } finally { busy = false; }
  };
  manual.addEventListener("keydown", (e) => { if (e.key === "Enter") handle(manual.value); });
  try {
    await loadScannerLib();
    scanner = new window.Html5Qrcode(region, { verbose: false });
    await scanner.start({ facingMode: "environment" }, { fps: 10, qrbox: { width: 240, height: 240 } }, (t) => { if (!stopped) handle(t); }, () => {});
    status.textContent = "Point the camera at a QR code.";
  } catch (e) { status.textContent = "Camera unavailable (" + (e && e.message ? e.message : e) + "). Use manual entry below."; }
  return m;
}
