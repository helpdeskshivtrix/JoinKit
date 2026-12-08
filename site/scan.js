import { h, $, spinner } from "./ui.js";
import { api, getApiUrl } from "./config.js";

const app = $("#app");
const p = new URLSearchParams(location.search);
const c = p.get("c") || "", a = p.get("a") || "", e = p.get("e") || "", k = p.get("k") || "";
const qs = location.search;

async function main() {
  app.replaceChildren(h("div", { class: "auth" }, spinner("Reading label...")));
  if (!getApiUrl()) return app.replaceChildren(h("div", { class: "auth" }, h("div", { class: "card" }, h("h2", {}, "JoinKit"), h("p", {}, "Open the JoinKit home page on this device once to connect it to your server, then scan again."), h("a", { class: "btn primary", href: "./index.html" }, "Open home"))));
  const links = h("div", { class: "grid", style: "margin-top:1rem" },
    h("a", { class: "btn primary", href: "./staff.html" + qs }, "I am an employee - open my portal"),
    h("a", { class: "btn", href: "./admin.html" + qs }, "I am an administrator - open console"));
  if (e && !a) return app.replaceChildren(h("div", { class: "auth" }, h("div", { class: "card" }, h("h2", {}, "JoinKit employee badge"), h("p", { class: "muted" }, "This code identifies an employee for asset hand-over. Details are only visible to authorised administrators."), links)));
  try {
    const r = await api("asset_public_info", { company_id: c, asset_id: a, token: k });
    const contact = [r.contact_phone ? h("a", { class: "btn", href: "tel:" + r.contact_phone.replace(/[^+\d]/g, "") }, "Call " + r.contact_phone) : null, r.contact_email ? h("a", { class: "btn", href: "mailto:" + r.contact_email + "?subject=" + encodeURIComponent("Found asset " + r.asset_id) }, "E-mail " + r.contact_email) : null];
    app.replaceChildren(h("div", { class: "auth" }, h("div", { class: "card" },
      h("p", { class: "muted", style: "margin:0" }, "Property of"), h("h1", { style: "text-align:left" }, r.company_name),
      h("h3", {}, r.name), h("p", { class: "muted" }, r.category + " - tag " + r.asset_id),
      r.lost ? h("p", { class: "err" }, "This item was reported lost. Please contact the company below - thank you for helping.") : h("p", {}, "If you found this item, please contact the company."),
      h("div", { class: "row" }, contact), links)));
  } catch (err) { app.replaceChildren(h("div", { class: "auth" }, h("div", { class: "card" }, h("h2", {}, "Label not recognised"), h("p", { class: "err" }, err.message)))); }
}
main();
