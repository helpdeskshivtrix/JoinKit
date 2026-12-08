/**
 * JoinKit by ShivTrix Enterprises - Cloudflare Worker + D1 API Client
 */
export const DEFAULT_API_URL = (
  typeof location !== "undefined" && location.protocol && location.protocol.startsWith("http")
    ? location.origin
    : ""
) + "/api";

export const APP = {
  name: "JoinKit",
  version: "1.0.0-cf",
  urlKey: "cd_api_url",
  companyKey: "cd_company",
  clientKey: "cd_client_profile",
  tokens: { admin: "cd_admin_token", staff: "cd_staff_token", super: "cd_super_token" },
  READ_TIMEOUT_MS: 15000,
  WRITE_TIMEOUT_MS: 30000,
  UPLOAD_TIMEOUT_MS: 60000,
  LONG_TIMEOUT_MS: 120000
};

const READ_ACTIONS = ["ping", "super_list_clients", "super_list_tenants", "client_verify"];
const PUBLIC_ACTIONS = ["ping", "super_login", "client_login", "admin_login"];

export function getApiUrl() {
  return (localStorage.getItem(APP.urlKey) || DEFAULT_API_URL || "/api").trim();
}
export function setApiUrl(u) {
  localStorage.setItem(APP.urlKey, String(u || "").trim());
}
export function isValidApiUrl(u) {
  const s = String(u || "").trim();
  return /^https?:\/\/.+/.test(s) || s.startsWith("/");
}
export function getToken(role) {
  return (role === "staff" ? localStorage : sessionStorage).getItem(APP.tokens[role]) || "";
}
export function setToken(role, t) {
  const s = role === "staff" ? localStorage : sessionStorage;
  if (t) s.setItem(APP.tokens[role], t);
  else s.removeItem(APP.tokens[role]);
}
export function getClientProfile() {
  try { return JSON.parse(localStorage.getItem(APP.clientKey) || "null"); } catch (_) { return null; }
}
export function setClientProfile(p) {
  if (p) localStorage.setItem(APP.clientKey, JSON.stringify(p));
  else localStorage.removeItem(APP.clientKey);
}
export function isOnline() {
  return navigator.onLine !== false;
}

export async function api(action, payload = {}, role = null) {
  const url = getApiUrl();
  if (!isOnline()) {
    const e = new Error("You are offline.");
    e.isOffline = true;
    throw e;
  }
  const body = { ...payload, action };
  if (role && PUBLIC_ACTIONS.indexOf(action) < 0) {
    body.auth_token = getToken(role);
  }
  const res = await fetch(url, {
    method: "POST",
    cache: "no-store",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body)
  });
  const text = await res.text();
  let data;
  try { data = JSON.parse(text); } catch (_) {
    const e = new Error("Server returned non-JSON response.");
    e.notJson = true;
    throw e;
  }
  if (!res.ok || data.ok === false || data.status === "error") {
    const e = new Error(data.error || data.message || "Request rejected.");
    e.isApiError = true;
    if (/session expired|invalid session|unauthorized/i.test(e.message) && role) {
      window.dispatchEvent(new CustomEvent("cd-auth-lost", { detail: { role } }));
    }
    throw e;
  }
  return data;
}
