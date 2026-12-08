import { h, $, toast } from "./ui.js";
import { api, setToken, getToken, getClientProfile, setClientProfile, APP } from "./config.js";

const app = $("#app");

function renderPortal() {
  const prof = getClientProfile();
  const hasAdmin = !!getToken("admin");
  app.replaceChildren(
    h("div", { class: "auth" },
      h("div", { class: "card" },
        h("img", { src: "./icons/icon-192.png", alt: "JoinKit Logo", style: "width:76px;height:76px;border-radius:18px;display:block;margin:0 auto .6rem;object-fit:cover" }), h("h1", {}, prof ? prof.company_name : "JoinKit"), h("p", { class: "muted", style: "text-align:center;font-size:.76rem;font-weight:700;letter-spacing:.04em;margin-top:-.2rem" }, "BY SHIVTRIX ENTERPRISES"),
        h("p", { class: "muted", style: "text-align:center" },
          prof ? `Signed in as ${prof.username} (${prof.client_id})` : "Sign in with your client username and password."
        ),
        h("div", { class: "grid", style: "margin:1rem 0" },
          h("a", { class: "btn primary", href: "./admin.html" }, hasAdmin ? "Open Workspace" : "Client Sign-In"),
          h("a", { class: "btn ghost", href: "./superadmin.html" }, "Super Admin")
        ),
        prof ? h("div", { class: "row", style: "justify-content:center" },
          h("button", {
            class: "btn sm danger",
            onclick: async () => {
              try { await api("logout", {}, "admin"); } catch (_) {}
              setToken("admin", "");
              setClientProfile(null);
              renderPortal();
              toast("Signed out", "info");
            }
          }, "Sign out")
        ) : null,
        h("p", { class: "muted", style: "text-align:center;font-size:.8rem;margin-top:1rem" }, "v" + APP.version)
      )
    )
  );
}

renderPortal();
if ("serviceWorker" in navigator) navigator.serviceWorker.register("./sw.js").catch(() => {});
