import { h, $, toast, formModal, table, badge, spinner, confirmBox } from "./ui.js";
import { api, getToken, setToken } from "./config.js";

const app = $("#app");
const call = (a, p) => api(a, p, "super");
window.addEventListener("cd-auth-lost", (e) => {
  if (e.detail.role === "super") { setToken("super", ""); login(); }
});

function login() {
  const key = h("input", { type: "password", placeholder: "Super Admin Secret Key", autocomplete: "off" });
  const err = h("div", { class: "err" });
  const go = async () => {
    try {
      err.textContent = "";
      const r = await api("super_login", { secret: key.value.trim() });
      setToken("super", r.auth_token);
      main();
    } catch (e) {
      err.textContent = e.message;
    }
  };
  key.addEventListener("keydown", (e) => { if (e.key === "Enter") go(); });
  app.replaceChildren(
    h("div", { class: "auth" },
      h("div", { class: "card" },
        h("img", { src: "./icons/icon-192.png", alt: "JoinKit Logo", style: "width:72px;height:72px;border-radius:16px;display:block;margin:0 auto .6rem;object-fit:cover" }), h("h1", {}, "Super Admin"), h("p", { class: "muted", style: "text-align:center;font-size:.74rem;font-weight:700;letter-spacing:.04em;margin-top:-.2rem" }, "JOINKIT BY SHIVTRIX ENTERPRISES"),
        h("p", { class: "muted" }, "Single Super Admin console: create and manage client accounts in Cloudflare D1."),
        key,
        h("div", { class: "row", style: "margin-top:.6rem" },
          h("button", { class: "btn primary", onclick: go }, "Sign in"),
          h("a", { class: "btn ghost", href: "./index.html" }, "Client Login")
        ),
        err
      )
    )
  );
}

async function main() {
  if (!getToken("super")) return login();
  const box = h("div", {}, spinner());
  app.replaceChildren(
    h("div", { class: "main", style: "max-width:1120px;margin:0 auto" },
      h("div", { class: "top" },
        h("div", { style: "display:flex;align-items:center;gap:.65rem" }, h("img", { src: "./icons/logo-64.png", alt: "JoinKit", style: "width:38px;height:38px;border-radius:9px;object-fit:cover" }), h("div", {}, h("h1", {}, "Client Accounts"), h("small", {}, "JoinKit by ShivTrix Enterprises · Cloudflare D1"))),
        h("span", { class: "spacer" }),
        h("button", { class: "btn primary", onclick: () => editClient(null) }, "+ Create client"),
        h("button", { class: "btn", onclick: () => { setToken("super", ""); login(); } }, "Sign out")
      ),
      box
    )
  );
  try {
    const { clients } = await call("super_list_clients");
    box.replaceChildren(
      table([
        { h: "Username", f: (c) => c.username },
        { h: "Company Name", f: (c) => c.company_name },
        { h: "Contact", f: (c) => [c.contact_name, c.phone || c.email].filter(Boolean).join(" · ") },
        { h: "Apps Script Excel", f: (c) => c.apps_script_url ? "Configured" : "Not set" },
        { h: "Status", f: (c) => badge(c.status === "ACTIVE" ? "ACTIVE" : "INACTIVE") },
        { h: "", f: (c) => h("span", { class: "row" },
          h("button", { class: "btn sm", onclick: () => editClient(c) }, "Edit"),
          h("button", { class: "btn sm", onclick: () => toggleClient(c) }, c.status === "ACTIVE" ? "Suspend" : "Activate")
        ) }
      ], clients || [], { empty: "No client accounts yet. Click '+ Create client' to add one." })
    );
  } catch (e) {
    box.replaceChildren(h("div", { class: "empty" }, e.message));
  }
}

async function toggleClient(c) {
  const to = c.status === "ACTIVE" ? "SUSPENDED" : "ACTIVE";
  if (!(await confirmBox(to === "SUSPENDED" ? "Suspend client?" : "Activate client?", `${c.company_name} (${c.username})`, to === "SUSPENDED" ? "Suspend" : "Activate", to === "SUSPENDED" ? "danger" : "primary"))) return;
  try {
    await call("super_toggle_client", { client_id: c.client_id, status: to });
    toast("Updated", "ok");
    main();
  } catch (e) {
    toast(e.message, "error");
  }
}

function editClient(c) {
  const isNew = !c;
  c = c || {};
  formModal(
    isNew ? "Create Client Account" : "Edit " + c.company_name,
    [
      { k: "username", label: "Client Username", value: c.username || "", required: true, readonly: !isNew, hint: "Client enters this username to sign in" },
      { k: "password", label: isNew ? "Client Password (6+ chars)" : "New Password (optional)", type: "password", required: isNew },
      { k: "company_name", label: "Client Company Name", value: c.company_name || "", required: true, full: true },
      { k: "contact_name", label: "Contact Name", value: c.contact_name || "" },
      { k: "phone", label: "Phone", value: c.phone || "" },
      { k: "email", label: "Email", type: "email", value: c.email || "" },
      { k: "sheet_id", label: "Google Sheet / Excel ID (optional)", value: c.sheet_id || "" },
      { k: "apps_script_url", label: "Google Apps Script Web App URL (/exec)", value: c.apps_script_url || "", full: true, hint: "Used for Excel/CSV backup via Google Apps Script" },
      { k: "plan_notes", label: "Notes", value: c.plan_notes || "Standard", full: true }
    ],
    async (v) => {
      const r = await call("super_upsert_client", v);
      toast(r.message, "ok");
      main();
    },
    { submitLabel: isNew ? "Create client" : "Save changes" }
  );
}

main();
