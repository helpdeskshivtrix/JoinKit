"use strict";
/**
 * JoinKit mail relay.
 *   Apps Script  --HTTPS POST /send (HMAC signed)-->  this service  --SMTP (465/587)-->  smtp.gmail.com
 * Environment:
 *   SMTP_USER       full Gmail / Google Workspace address
 *   SMTP_PASS       16-character Google "App password" (2-Step Verification must be ON)
 *   RELAY_SECRET    long random string, SAME value as Script Property SMTP_RELAY_SECRET
 *   SMTP_HOST       default smtp.gmail.com        SMTP_PORT default 465 (secure) or 587 (STARTTLS)
 *   FROM_ADDRESS    default SMTP_USER             PORT default 8080
 *   RELAY_DRY_RUN   "1" = validate everything but do not actually send (for testing)
 */
const http = require("http");
const crypto = require("crypto");

const PORT = Number(process.env.PORT || 8080);
const SECRET = process.env.RELAY_SECRET || "";
const DRY = process.env.RELAY_DRY_RUN === "1";
const MAX_BODY = 300 * 1024;
const WINDOW_MS = 5 * 60 * 1000;
const RATE_PER_MIN = Number(process.env.RATE_PER_MIN || 60);

if (!SECRET || SECRET.length < 24) { console.error("RELAY_SECRET must be set (24+ characters)."); process.exit(1); }
if (!DRY && (!process.env.SMTP_USER || !process.env.SMTP_PASS)) { console.error("SMTP_USER and SMTP_PASS are required."); process.exit(1); }

let transporter = null;
if (!DRY) {
  const nodemailer = require("nodemailer");
  const port = Number(process.env.SMTP_PORT || 465);
  transporter = nodemailer.createTransport({ host: process.env.SMTP_HOST || "smtp.gmail.com", port, secure: port === 465, auth: { user: process.env.SMTP_USER, pass: String(process.env.SMTP_PASS).replace(/\s+/g, "") }, pool: true, maxConnections: 2, maxMessages: 100 });
}

const hits = [];                       // simple sliding-window rate limit
const seen = new Map();                // replay protection: signature -> expiry
function rateOk() { const now = Date.now(); while (hits.length && now - hits[0] > 60000) hits.shift(); if (hits.length >= RATE_PER_MIN) return false; hits.push(now); return true; }
function emailOk(v) { return /^[^\s@<>()\[\]\\,;:"]+@[^\s@<>()\[\]\\,;:"]+\.[A-Za-z]{2,}$/.test(String(v || "")); }
function clean(s, n) { return String(s || "").replace(/[\r\n]+/g, " ").slice(0, n); }
function send(res, code, obj) { res.writeHead(code, { "content-type": "application/json", "cache-control": "no-store" }); res.end(JSON.stringify(obj)); }

function verify(ts, body, sig) {
  const t = Number(ts);
  if (!t || Math.abs(Date.now() - t) > WINDOW_MS) return false;
  const expected = crypto.createHmac("sha256", SECRET).update(ts + "." + body).digest("hex");
  const a = Buffer.from(expected), b = Buffer.from(String(sig || ""));
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return false;
  if (seen.has(sig)) return false;                       // each signed request works once
  seen.set(sig, Date.now() + WINDOW_MS);
  for (const [k, exp] of seen) if (exp < Date.now()) seen.delete(k);
  return true;
}

const server = http.createServer((req, res) => {
  if (req.method === "GET" && req.url === "/health") return send(res, 200, { ok: true, service: "joinkit-mail-relay", dry_run: DRY });
  if (req.method !== "POST" || req.url !== "/send") return send(res, 404, { ok: false, error: "not found" });
  let size = 0; const chunks = [];
  req.on("data", (c) => { size += c.length; if (size > MAX_BODY) { send(res, 413, { ok: false, error: "too large" }); req.destroy(); } else chunks.push(c); });
  req.on("end", async () => {
    if (res.writableEnded) return;
    const body = Buffer.concat(chunks).toString("utf8");
    if (!verify(req.headers["x-joinkit-timestamp"], body, req.headers["x-joinkit-signature"])) return send(res, 401, { ok: false, error: "bad signature" });
    if (!rateOk()) return send(res, 429, { ok: false, error: "rate limited" });
    let m; try { m = JSON.parse(body); } catch (_) { return send(res, 400, { ok: false, error: "bad json" }); }
    const to = String(m.to || "").split(",").map((x) => x.trim()).filter(Boolean);
    if (!to.length || to.length > 5 || !to.every(emailOk)) return send(res, 400, { ok: false, error: "bad recipients" });
    const subject = clean(m.subject, 200), html = String(m.html || "").slice(0, 200000);
    if (!subject || !html) return send(res, 400, { ok: false, error: "subject and html required" });
    if (m.replyTo && !emailOk(m.replyTo)) return send(res, 400, { ok: false, error: "bad reply-to" });
    if (DRY) return send(res, 200, { ok: true, dry_run: true });
    try {
      const fromAddr = process.env.FROM_ADDRESS || process.env.SMTP_USER;
      await transporter.sendMail({ from: { name: clean(m.fromName, 80) || "JoinKit", address: fromAddr }, to, subject, html, text: html.replace(/<style[\s\S]*?<\/style>/gi, "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim().slice(0, 4000), replyTo: m.replyTo || undefined });
      send(res, 200, { ok: true });
    } catch (e) { console.error("send failed:", e && e.message); send(res, 502, { ok: false, error: "smtp failed" }); }
  });
});
server.listen(PORT, () => console.log("JoinKit mail relay listening on " + PORT + (DRY ? " (DRY RUN)" : "")));
