import { api, getToken, setToken, APP } from "./config.js";
import { toast } from "./ui.js";
export const A = { boot: null, view: "dashboard", badges: {} };
export const hooks = {};            // views register cross-view openers here (openAsset, openEmployee, openWorkflow...)
export const call = (a, p) => api(a, p, "admin");
export const cats = () => (A.boot ? A.boot.categories : []);
export const currency = () => (A.boot ? A.boot.settings.currency_symbol || "Rs " : "Rs ");
export const siteBase = () => (A.boot ? A.boot.site_url : "");
export const companyId = () => (A.boot ? A.boot.tenant.company_id : "");
export async function safe(fn, okMsg) { try { const r = await fn(); if (okMsg) toast(okMsg, "ok"); return r; } catch (e) { toast(e.message, "error"); return null; } }
export { getToken, setToken, APP };
