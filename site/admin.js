import { h, $, toast, toCsv, downloadFile, today } from "./ui.js";
import { api, getToken, setToken, getClientProfile, setClientProfile, APP } from "./config.js";

const app = $("#app");
const LOCAL_ROWS_KEY = "cd_cf_client_records_v1";

function loadLocalRows(clientId) {
  try {
    const all = JSON.parse(localStorage.getItem(LOCAL_ROWS_KEY) || "{}");
    return Array.isArray(all[clientId]) ? all[clientId] : [];
  } catch (_) { return []; }
}

function saveLocalRows(clientId, rows) {
  try {
    const all = JSON.parse(localStorage.getItem(LOCAL_ROWS_KEY) || "{}");
    all[clientId] = rows;
    localStorage.setItem(LOCAL_ROWS_KEY, JSON.stringify(all));
  } catch (_) {}
}

function showClientLogin(errText = "") {
  const saved = getClientProfile();
  const uIn = h("input", {
    placeholder: "Client Username",
    value: saved?.username || "",
    autocomplete: "username",
    "aria-label": "Client Username"
  });
  const pIn = h("input", {
    type: "password",
    placeholder: "Password",
    autocomplete: "current-password",
    "aria-label": "Password"
  });
  const err = h("div", { class: "err" }, errText);

  const doLogin = async () => {
    try {
      err.textContent = "";
      const r = await api("client_login", { username: uIn.value.trim(), password: pIn.value });
      setToken("admin", r.auth_token);
      setClientProfile(r.client);
      renderClientDashboard();
    } catch (e) {
      err.textContent = e.message;
    }
  };

  pIn.addEventListener("keydown", (e) => { if (e.key === "Enter") doLogin(); });

  app.replaceChildren(
    h("div", { class: "auth" },
      h("div", { class: "card" },
        h("img", { src: "./icons/icon-192.png", alt: "JoinKit Logo", style: "width:72px;height:72px;border-radius:16px;display:block;margin:0 auto .6rem;object-fit:cover" }), h("h1", {}, "Client Sign-In"), h("p", { class: "muted", style: "text-align:center;font-size:.74rem;font-weight:700;letter-spacing:.04em;margin-top:-.2rem" }, "JOINKIT BY SHIVTRIX ENTERPRISES"),
        h("p", { class: "muted", style: "text-align:center" }, "Authenticate via Cloudflare D1"),
        uIn,
        h("div", { style: "height:.5rem" }),
        pIn,
        h("div", { class: "row", style: "margin-top:.7rem" },
          h("button", { class: "btn primary", onclick: doLogin }, "Sign in"),
          h("a", { class: "btn ghost", href: "./superadmin.html" }, "Super Admin")
        ),
        err
      )
    )
  );
}

async function renderClientDashboard() {
  const token = getToken("admin");
  let client = getClientProfile();
  if (!token) return showClientLogin();

  try {
    const v = await api("client_verify", {}, "admin");
    if (v.client) {
      client = v.client;
      setClientProfile(client);
    }
  } catch (e) {
    setToken("admin", "");
    setClientProfile(null);
    return showClientLogin(e.message);
  }

  let rows = loadLocalRows(client.client_id);
  const titleIn = h("input", { placeholder: "Entry / Item / Crew note" });
  const qtyIn = h("input", { type: "number", value: "1", style: "max-width:110px" });
  const scriptIn = h("input", {
    placeholder: "Google Apps Script Web App URL (https://script.google.com/.../exec)",
    value: client.apps_script_url || "",
    style: "min-width:260px"
  });

  const listBox = h("div", {});
  const redrawList = () => {
    listBox.replaceChildren(
      rows.length
        ? h("table", { class: "tbl" },
            h("thead", {}, h("tr", {}, h("th", {}, "Date"), h("th", {}, "Entry"), h("th", {}, "Qty"), h("th", {}, ""))),
            h("tbody", {}, rows.map((r, idx) => h("tr", {},
              h("td", {}, r.date),
              h("td", {}, r.title),
              h("td", {}, String(r.qty)),
              h("td", {}, h("button", {
                class: "btn sm danger",
                onclick: () => { rows.splice(idx, 1); saveLocalRows(client.client_id, rows); redrawList(); }
              }, "Remove"))
            )))
          )
        : h("div", { class: "empty" }, "No entries yet. Add an entry and back up to Excel via Google Apps Script.")
    );
  };
  redrawList();

  const columns = ["Date", "Client_ID", "Username", "Company_Name", "Entry", "Qty"];
  const buildCsv = () => toCsv(columns, rows.map((r) => [r.date, client.client_id, client.username, client.company_name, r.title, r.qty]));

  app.replaceChildren(
    h("div", { class: "main", style: "max-width:980px;margin:0 auto" },
      h("div", { class: "top" },
        h("div", { style: "display:flex;align-items:center;gap:.65rem" },
          h("img", { src: "./icons/logo-64.png", alt: "JoinKit", style: "width:40px;height:40px;border-radius:10px;object-fit:cover" }),
          h("div", {},
            h("h1", {}, client.company_name),
          h("small", {}, `User: ${client.username} · JoinKit by ShivTrix Enterprises`)
          )
        ),
        h("span", { class: "spacer" }),
        h("button", {
          class: "btn sm",
          onclick: () => downloadFile(`${client.client_id}-${today()}.csv`, buildCsv())
        }, "Download Excel (CSV)"),
        h("button", {
          class: "btn sm primary",
          onclick: async () => {
            try {
              const r = await api("backup_to_apps_script", {
                apps_script_url: scriptIn.value.trim(),
                file_name: `${client.client_id}-${today()}.csv`,
                csv_content: buildCsv(),
                rows
              }, "admin");
              toast(r.message || "Backed up to Excel via Apps Script", "ok");
            } catch (e) {
              toast(e.message, "error");
            }
          }
        }, "Backup Excel (Apps Script)"),
        h("button", {
          class: "btn sm danger",
          onclick: async () => {
            try { await api("logout", {}, "admin"); } catch (_) {}
            setToken("admin", "");
            setClientProfile(null);
            showClientLogin();
          }
        }, "Sign out")
      ),
      h("div", { class: "card", style: "margin-bottom:1rem" },
        h("h3", {}, "Google Apps Script Excel Backup Endpoint"),
        h("div", { class: "row" }, scriptIn),
        h("small", { class: "muted" }, "Paste your deployed Google Apps Script /exec URL to push Excel/CSV backups directly into your Google Sheet/Excel workflow.")
      ),
      h("div", { class: "card" },
        h("h3", {}, "Add Record"),
        h("div", { class: "row" },
          titleIn,
          qtyIn,
          h("button", {
            class: "btn primary",
            onclick: () => {
              if (!titleIn.value.trim()) return toast("Enter a title", "error");
              rows.unshift({ date: today(), title: titleIn.value.trim(), qty: Number(qtyIn.value) || 1 });
              saveLocalRows(client.client_id, rows);
              titleIn.value = "";
              qtyIn.value = "1";
              redrawList();
              toast("Saved", "ok");
            }
          }, "+ Add")
        )
      ),
      h("div", { style: "margin-top:1rem" }, listBox)
    )
  );
}

renderClientDashboard();
if ("serviceWorker" in navigator) navigator.serviceWorker.register("./sw.js").catch(() => {});
