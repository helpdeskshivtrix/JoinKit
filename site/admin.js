import { h, $, toast, toCsv, downloadFile, today } from "./ui.js";
import { api, getToken, setToken, getClientProfile, setClientProfile } from "./config.js";

const app = $("#app");
const LOCAL_SUITE_KEY = "jk_shivtrix_hr_suite_v4";

function emptySuite() {
  return {
    employees: [], attendance: [], regularizations: [], timesheets: [],
    leaves: [], expenses: [], loans: [], payroll: [], assets: [], workflows: [], records: []
  };
}

function loadLocalSuite(clientId) {
  try {
    const all = JSON.parse(localStorage.getItem(LOCAL_SUITE_KEY) || "{}");
    return { ...emptySuite(), ...(all[clientId] || {}) };
  } catch (_) {
    return emptySuite();
  }
}

function saveLocalSuite(clientId, suite) {
  try {
    const all = JSON.parse(localStorage.getItem(LOCAL_SUITE_KEY) || "{}");
    all[clientId] = { ...emptySuite(), ...(suite || {}) };
    localStorage.setItem(LOCAL_SUITE_KEY, JSON.stringify(all));
  } catch (_) {}
}

function showClientLogin(errText = "") {
  const saved = getClientProfile();
  const uIn = h("input", { placeholder: "Client Username", value: saved?.username || "", autocomplete: "username", "aria-label": "Client Username" });
  const pIn = h("input", { type: "password", placeholder: "Password", autocomplete: "current-password", "aria-label": "Password" });
  const err = h("div", { class: "err" }, errText);

  const doLogin = async () => {
    try {
      err.textContent = "";
      const r = await api("client_login", { username: uIn.value.trim(), password: pIn.value });
      setToken("admin", r.auth_token);
      setClientProfile(r.client);
      if (r.suite && r.client?.client_id) saveLocalSuite(r.client.client_id, r.suite);
      renderSuite();
    } catch (e) {
      err.textContent = e.message;
    }
  };

  pIn.addEventListener("keydown", (e) => { if (e.key === "Enter") doLogin(); });

  app.replaceChildren(
    h("div", { class: "auth" },
      h("div", { class: "card" },
        h("img", { src: "./icons/icon-192.png", alt: "JoinKit Logo", style: "width:72px;height:72px;border-radius:16px;display:block;margin:0 auto .6rem;object-fit:cover" }),
        h("h1", {}, "Client HR & Ops Sign-In"),
        h("p", { class: "muted", style: "text-align:center;font-size:.74rem;font-weight:700;letter-spacing:.04em;margin-top:-.2rem" }, "JOINKIT BY SHIVTRIX ENTERPRISES"),
        h("p", { class: "muted", style: "text-align:center" }, "Cloudflare D1 Primary · HRStop Commercial Suite · Optional Google Sheet Sync"),
        uIn, h("div", { style: "height:.5rem" }), pIn,
        h("div", { class: "row", style: "margin-top:.7rem" },
          h("button", { class: "btn primary", onclick: doLogin }, "Sign in"),
          h("a", { class: "btn ghost", href: "./superadmin.html" }, "Super Admin")
        ),
        err
      )
    )
  );
}

async function renderSuite(activeTab = "overview") {
  const token = getToken("admin");
  let client = getClientProfile();
  if (!token) return showClientLogin();

  let suite = loadLocalSuite(client?.client_id || "default");
  try {
    const v = await api("client_verify", {}, "admin");
    if (v.client) { client = v.client; setClientProfile(client); }
    if (v.suite) { suite = { ...emptySuite(), ...v.suite }; saveLocalSuite(client.client_id, suite); }
  } catch (e) {
    setToken("admin", ""); setClientProfile(null); return showClientLogin(e.message);
  }

  let tab = activeTab;
  const contentBox = h("div", {});

  const refreshSuite = async () => {
    try {
      const r = await api("hr_suite_load", {}, "admin");
      if (r.suite) { suite = { ...emptySuite(), ...r.suite }; saveLocalSuite(client.client_id, suite); }
      renderTab();
    } catch (e) { toast(e.message, "error"); }
  };

  const scriptIn = h("input", { placeholder: "Optional Google Apps Script /exec URL", value: client.apps_script_url || "", style: "min-width:240px" });
  const sheetIdIn = h("input", { placeholder: "Optional Dedicated Google Sheet ID", value: client.sheet_id || "", style: "min-width:220px" });

  const renderTab = () => {
    const pendingLeaves = suite.leaves.filter((x) => x.status === "PENDING").length;
    const pendingExpenses = suite.expenses.filter((x) => x.status === "PENDING").length;
    const pendingRegs = suite.regularizations.filter((x) => x.status === "PENDING").length;
    const totalHours = suite.timesheets.reduce((s, x) => s + (Number(x.hours) || 0), 0);
    const totalNetPayroll = suite.payroll.reduce((s, x) => s + (Number(x.net_pay) || 0), 0);

    if (tab === "overview") {
      contentBox.replaceChildren(
        h("div", { class: "grid g4", style: "margin-bottom:1rem" },
          h("div", { class: "card kpi" }, h("b", {}, String(suite.employees.length)), h("span", {}, "Core HR & Shifts")),
          h("div", { class: "card kpi" }, h("b", {}, `${suite.attendance.length} (${pendingRegs} reg)`), h("span", {}, "Attendance & Regularizations")),
          h("div", { class: "card kpi" }, h("b", {}, `${totalHours}h`), h("span", {}, "Logged Timesheets")),
          h("div", { class: "card kpi" }, h("b", {}, `₹${totalNetPayroll.toLocaleString("en-IN")}`), h("span", {}, `Net Payroll (${pendingLeaves}L / ${pendingExpenses}E)`))
        ),
        h("div", { class: "card", style: "margin-bottom:1rem" },
          h("h3", {}, "Optional Per-Company Google Apps Script & Dedicated Sheet Sync"),
          h("div", { class: "row" },
            scriptIn, sheetIdIn,
            h("button", {
              class: "btn primary",
              onclick: async () => {
                try {
                  const csv = toCsv(
                    ["Record_ID", "Date", "Entry", "Qty"],
                    (suite.records || []).map((r, i) => [r.id || i + 1, r.date, r.title, r.qty])
                  );
                  const r = await api("backup_to_apps_script", {
                    apps_script_url: scriptIn.value.trim(),
                    sheet_id: sheetIdIn.value.trim(),
                    file_name: `${client.client_id}-hrstop-suite-${today()}.csv`,
                    csv_content: csv,
                    rows: suite.records || []
                  }, "admin");
                  client = { ...client, apps_script_url: scriptIn.value.trim(), sheet_id: sheetIdIn.value.trim() };
                  setClientProfile(client);
                  toast(r.message || "Synced to company Google Sheet", "ok");
                } catch (e) { toast(e.message, "error"); }
              }
            }, "Sync Company Sheet")
          ),
          h("small", { class: "muted" }, "Cloudflare D1 is the primary store. Optional Google Apps Script sync updates only this company's dedicated Google Sheet without duplicate rows.")
        ),
        h("div", { class: "card" },
          h("h3", {}, "Quick Daily Operations Log (Cloudflare D1)"),
          h("div", { class: "row", style: "margin-bottom:.7rem" },
            (() => {
              const tIn = h("input", { placeholder: "Daily / Shift / Operations entry" });
              const qIn = h("input", { type: "number", value: "1", style: "max-width:110px" });
              return [
                tIn, qIn,
                h("button", {
                  class: "btn primary",
                  onclick: async () => {
                    if (!tIn.value.trim()) return toast("Enter a note", "error");
                    const nextRows = [{ id: "REC-" + Date.now().toString(36).toUpperCase(), date: today(), title: tIn.value.trim(), qty: Math.max(1, Number(qIn.value) || 1) }, ...(suite.records || [])];
                    const r = await api("client_sync_records", { rows: nextRows }, "admin");
                    suite.records = r.records || nextRows; saveLocalSuite(client.client_id, suite);
                    tIn.value = ""; qIn.value = "1"; toast("Saved to Cloudflare D1", "ok"); renderTab();
                  }
                }, "+ Add")
              ];
            })()
          ),
          suite.records.length
            ? h("table", { class: "tbl" }, h("thead", {}, h("tr", {}, h("th", {}, "Date"), h("th", {}, "Entry"), h("th", {}, "Qty"))), h("tbody", {}, suite.records.map((r) => h("tr", {}, h("td", {}, r.date), h("td", {}, r.title), h("td", {}, String(r.qty))))))
            : h("div", { class: "empty" }, "No quick records yet.")
        )
      );
    } else if (tab === "employees") {
      const nameIn = h("input", { placeholder: "Employee Full Name *" });
      const deptIn = h("input", { placeholder: "Department (e.g. Sales, IT)" });
      const desigIn = h("input", { placeholder: "Designation" });
      const shiftSel = h("select", {},
        h("option", { value: "General (09:30-18:30)" }, "General (09:30-18:30)"),
        h("option", { value: "Morning (07:00-15:30)" }, "Morning (07:00-15:30)"),
        h("option", { value: "Night (21:00-06:00)" }, "Night (21:00-06:00)")
      );
      const salIn = h("input", { type: "number", placeholder: "Basic Salary (₹)" });
      const allowIn = h("input", { type: "number", placeholder: "Allowances (₹)" });
      const pfChk = h("label", { class: "row" }, h("input", { type: "checkbox", checked: true }), "PF (12%)");
      const esiChk = h("label", { class: "row" }, h("input", { type: "checkbox" }), "ESI (0.75%)");
      contentBox.replaceChildren(
        h("div", { class: "card", style: "margin-bottom:1rem" },
          h("h3", {}, "Core HR Directory, Shift Roster & Statutory Flags"),
          h("div", { class: "row", style: "margin-bottom:.5rem" }, nameIn, deptIn, desigIn, shiftSel),
          h("div", { class: "row" }, salIn, allowIn, pfChk, esiChk,
            h("button", {
              class: "btn primary",
              onclick: async () => {
                if (!nameIn.value.trim()) return toast("Enter employee name", "error");
                const r = await api("hr_emp_upsert", {
                  full_name: nameIn.value.trim(),
                  department: deptIn.value.trim() || "General",
                  designation: desigIn.value.trim() || "Staff",
                  shift_name: shiftSel.value,
                  basic_salary: Number(salIn.value) || 0,
                  allowances: Number(allowIn.value) || 0,
                  pf_enabled: pfChk.querySelector("input").checked ? 1 : 0,
                  esi_enabled: esiChk.querySelector("input").checked ? 1 : 0
                }, "admin");
                suite = { ...emptySuite(), ...r.suite }; saveLocalSuite(client.client_id, suite);
                toast("Employee saved to D1", "ok"); renderTab();
              }
            }, "+ Save Employee")
          )
        ),
        h("div", { class: "card" },
          suite.employees.length
            ? h("table", { class: "tbl" },
                h("thead", {}, h("tr", {}, h("th", {}, "ID"), h("th", {}, "Name"), h("th", {}, "Shift"), h("th", {}, "Gross"), h("th", {}, "PF/ESI"))),
                h("tbody", {}, suite.employees.map((e) => h("tr", {},
                  h("td", {}, e.emp_id), h("td", {}, `${e.full_name} (${e.department})`), h("td", {}, e.shift_name || "General"),
                  h("td", {}, `₹${((Number(e.basic_salary) || 0) + (Number(e.allowances) || 0)).toLocaleString("en-IN")}`),
                  h("td", {}, `${e.pf_enabled ? "PF" : "-"} / ${e.esi_enabled ? "ESI" : "-"}`)
                )))
              )
            : h("div", { class: "empty" }, "No employees added yet.")
        )
      );
    } else if (tab === "attendance") {
      const empIdIn = h("input", { placeholder: "Employee ID (e.g. EMP-101)" });
      const empNameIn = h("input", { placeholder: "Employee Name" });
      const geoIn = h("input", { placeholder: "Geo-tag / IP / Location (optional)" });
      const modeSel = h("select", {},
        h("option", { value: "WEB" }, "Web Check-In"),
        h("option", { value: "MOBILE_GPS" }, "Mobile GPS / Geo-Fence"),
        h("option", { value: "SELFIE" }, "Selfie Attendance"),
        h("option", { value: "BIOMETRIC" }, "Biometric")
      );
      const statusSel = h("select", {},
        h("option", { value: "PRESENT" }, "PRESENT"),
        h("option", { value: "HALF_DAY" }, "HALF_DAY"),
        h("option", { value: "WFH" }, "WFH"),
        h("option", { value: "LOP" }, "LOP")
      );
      const regEmpIn = h("input", { placeholder: "Emp ID for Regularization" });
      const regReasonIn = h("input", { placeholder: "Missed punch / regularization reason" });
      contentBox.replaceChildren(
        h("div", { class: "card", style: "margin-bottom:1rem" },
          h("h3", {}, "Attendance Punch (Web / GPS / Selfie / Biometric)"),
          h("div", { class: "row" }, empIdIn, empNameIn, geoIn, modeSel, statusSel,
            h("button", {
              class: "btn primary",
              onclick: async () => {
                const r = await api("hr_attendance_punch", {
                  emp_id: empIdIn.value.trim() || "EMP-001",
                  emp_name: empNameIn.value.trim() || empIdIn.value.trim() || "Staff",
                  geo_tag: geoIn.value.trim(),
                  work_date: today(),
                  mode: modeSel.value,
                  status: statusSel.value
                }, "admin");
                suite = { ...emptySuite(), ...r.suite }; saveLocalSuite(client.client_id, suite);
                toast("Attendance punch saved", "ok"); renderTab();
              }
            }, "Record Punch")
          )
        ),
        h("div", { class: "card", style: "margin-bottom:1rem" },
          h("h3", {}, "Attendance Regularization Requests"),
          h("div", { class: "row", style: "margin-bottom:.6rem" }, regEmpIn, regReasonIn,
            h("button", {
              class: "btn",
              onclick: async () => {
                const r = await api("hr_regularization_request", {
                  emp_id: regEmpIn.value.trim() || "EMP-001",
                  emp_name: regEmpIn.value.trim() || "Staff",
                  work_date: today(),
                  reason: regReasonIn.value.trim() || "Missed punch"
                }, "admin");
                suite = { ...emptySuite(), ...r.suite }; saveLocalSuite(client.client_id, suite);
                toast("Regularization submitted", "ok"); renderTab();
              }
            }, "Request Regularization")
          ),
          suite.regularizations.length
            ? h("table", { class: "tbl" },
                h("thead", {}, h("tr", {}, h("th", {}, "Date"), h("th", {}, "Employee"), h("th", {}, "Reason"), h("th", {}, "Status"), h("th", {}, ""))),
                h("tbody", {}, suite.regularizations.map((rg) => h("tr", {},
                  h("td", {}, rg.work_date), h("td", {}, `${rg.emp_name} (${rg.emp_id})`), h("td", {}, rg.reason), h("td", {}, rg.status),
                  h("td", {}, rg.status === "PENDING" ? h("button", {
                    class: "btn sm primary",
                    onclick: async () => {
                      const r = await api("hr_regularization_decide", { reg_id: rg.reg_id, status: "APPROVED" }, "admin");
                      suite = { ...emptySuite(), ...r.suite }; saveLocalSuite(client.client_id, suite); renderTab();
                    }
                  }, "Approve") : "")
                )))
              )
            : null
        ),
        h("div", { class: "card" },
          h("h3", {}, "Attendance Log"),
          suite.attendance.length
            ? h("table", { class: "tbl" },
                h("thead", {}, h("tr", {}, h("th", {}, "Date"), h("th", {}, "Employee"), h("th", {}, "Mode"), h("th", {}, "Geo/Notes"), h("th", {}, "Status"))),
                h("tbody", {}, suite.attendance.map((a) => h("tr", {},
                  h("td", {}, a.work_date), h("td", {}, `${a.emp_name} (${a.emp_id})`), h("td", {}, a.mode),
                  h("td", {}, a.geo_tag || a.check_in || "-"), h("td", {}, a.status)
                )))
              )
            : h("div", { class: "empty" }, "No attendance punches logged yet.")
        )
      );
    } else if (tab === "timesheets") {
      const projIn = h("input", { placeholder: "Project / Client Name *" });
      const taskIn = h("input", { placeholder: "Task / Deliverable summary *" });
      const hrsIn = h("input", { type: "number", value: "8", step: "0.5", style: "max-width:100px" });
      const billChk = h("label", { class: "row" }, h("input", { type: "checkbox", checked: true }), "Billable (T&M)");
      contentBox.replaceChildren(
        h("div", { class: "card", style: "margin-bottom:1rem" },
          h("h3", {}, "Timesheets & Time-and-Material (T&M) Tracking"),
          h("div", { class: "row" }, projIn, taskIn, hrsIn, billChk,
            h("button", {
              class: "btn primary",
              onclick: async () => {
                if (!projIn.value.trim() || !taskIn.value.trim()) return toast("Enter project and task", "error");
                const r = await api("hr_timesheet_submit", {
                  emp_id: client.username, emp_name: client.company_name,
                  project_name: projIn.value.trim(), task_summary: taskIn.value.trim(),
                  work_date: today(), hours: Number(hrsIn.value) || 8,
                  billable: billChk.querySelector("input").checked ? 1 : 0
                }, "admin");
                suite = { ...emptySuite(), ...r.suite }; saveLocalSuite(client.client_id, suite);
                toast("Timesheet submitted", "ok"); renderTab();
              }
            }, "+ Log Hours")
          )
        ),
        h("div", { class: "card" },
          suite.timesheets.length
            ? h("table", { class: "tbl" },
                h("thead", {}, h("tr", {}, h("th", {}, "Date"), h("th", {}, "Project"), h("th", {}, "Task"), h("th", {}, "Hours"), h("th", {}, "Status"), h("th", {}, ""))),
                h("tbody", {}, suite.timesheets.map((ts) => h("tr", {},
                  h("td", {}, ts.work_date), h("td", {}, ts.project_name), h("td", {}, ts.task_summary),
                  h("td", {}, `${ts.hours}h (${ts.billable ? "Billable" : "Non-Billable"})`), h("td", {}, ts.status),
                  h("td", {}, ts.status === "SUBMITTED" ? h("button", {
                    class: "btn sm primary",
                    onclick: async () => {
                      const r = await api("hr_timesheet_decide", { ts_id: ts.ts_id, status: "APPROVED" }, "admin");
                      suite = { ...emptySuite(), ...r.suite }; saveLocalSuite(client.client_id, suite); renderTab();
                    }
                  }, "Approve") : "")
                )))
              )
            : h("div", { class: "empty" }, "No timesheet entries yet.")
        )
      );
    } else if (tab === "leaves") {
      const empNameIn = h("input", { placeholder: "Employee Name *" });
      const typeSel = h("select", {}, h("option", { value: "CASUAL" }, "Casual Leave"), h("option", { value: "SICK" }, "Sick Leave"), h("option", { value: "EARNED" }, "Earned Leave"), h("option", { value: "COMP_OFF" }, "Comp-Off"));
      const daysIn = h("input", { type: "number", value: "1", style: "max-width:110px" });
      const reasonIn = h("input", { placeholder: "Reason" });
      contentBox.replaceChildren(
        h("div", { class: "card", style: "margin-bottom:1rem" },
          h("h3", {}, "Leave Requests & Approvals"),
          h("div", { class: "row" }, empNameIn, typeSel, daysIn, reasonIn,
            h("button", {
              class: "btn primary",
              onclick: async () => {
                if (!empNameIn.value.trim()) return toast("Enter employee name", "error");
                const r = await api("hr_leave_request", { emp_name: empNameIn.value.trim(), leave_type: typeSel.value, from_date: today(), to_date: today(), days: Number(daysIn.value) || 1, reason: reasonIn.value.trim() }, "admin");
                suite = { ...emptySuite(), ...r.suite }; saveLocalSuite(client.client_id, suite); toast("Leave submitted", "ok"); renderTab();
              }
            }, "+ Apply Leave")
          )
        ),
        h("div", { class: "card" },
          suite.leaves.length
            ? h("table", { class: "tbl" },
                h("thead", {}, h("tr", {}, h("th", {}, "Employee"), h("th", {}, "Type"), h("th", {}, "Days"), h("th", {}, "Status"), h("th", {}, ""))),
                h("tbody", {}, suite.leaves.map((lv) => h("tr", {},
                  h("td", {}, lv.emp_name), h("td", {}, lv.leave_type), h("td", {}, String(lv.days)), h("td", {}, lv.status),
                  h("td", {}, lv.status === "PENDING" ? h("span", { class: "row" },
                    h("button", { class: "btn sm primary", onclick: async () => { const r = await api("hr_leave_decide", { leave_id: lv.leave_id, status: "APPROVED" }, "admin"); suite = { ...emptySuite(), ...r.suite }; saveLocalSuite(client.client_id, suite); renderTab(); } }, "Approve"),
                    h("button", { class: "btn sm danger", onclick: async () => { const r = await api("hr_leave_decide", { leave_id: lv.leave_id, status: "REJECTED" }, "admin"); suite = { ...emptySuite(), ...r.suite }; saveLocalSuite(client.client_id, suite); renderTab(); } }, "Reject")
                  ) : "")
                )))
              )
            : h("div", { class: "empty" }, "No leave requests yet.")
        )
      );
    } else if (tab === "expenses") {
      const empNameIn = h("input", { placeholder: "Employee Name *" });
      const catSel = h("select", {}, h("option", { value: "TRAVEL" }, "Travel & Itinerary"), h("option", { value: "MEALS" }, "Meals"), h("option", { value: "OFFICE" }, "Office Supplies"));
      const amtIn = h("input", { type: "number", placeholder: "Amount (₹)" });
      contentBox.replaceChildren(
        h("div", { class: "card", style: "margin-bottom:1rem" },
          h("h3", {}, "Travel & Expense Claims"),
          h("div", { class: "row" }, empNameIn, catSel, amtIn,
            h("button", {
              class: "btn primary",
              onclick: async () => {
                if (!empNameIn.value.trim()) return toast("Enter employee name", "error");
                const r = await api("hr_expense_submit", { emp_name: empNameIn.value.trim(), category: catSel.value, amount: Number(amtIn.value) || 0, expense_date: today() }, "admin");
                suite = { ...emptySuite(), ...r.suite }; saveLocalSuite(client.client_id, suite); toast("Expense submitted", "ok"); renderTab();
              }
            }, "+ Submit Claim")
          )
        ),
        h("div", { class: "card" },
          suite.expenses.length
            ? h("table", { class: "tbl" },
                h("thead", {}, h("tr", {}, h("th", {}, "Employee"), h("th", {}, "Category"), h("th", {}, "Amount"), h("th", {}, "Status"), h("th", {}, ""))),
                h("tbody", {}, suite.expenses.map((ex) => h("tr", {},
                  h("td", {}, ex.emp_name), h("td", {}, ex.category), h("td", {}, `₹${(Number(ex.amount) || 0).toLocaleString("en-IN")}`), h("td", {}, ex.status),
                  h("td", {}, ex.status === "PENDING" ? h("button", { class: "btn sm primary", onclick: async () => { const r = await api("hr_expense_decide", { expense_id: ex.expense_id, status: "APPROVED" }, "admin"); suite = { ...emptySuite(), ...r.suite }; saveLocalSuite(client.client_id, suite); renderTab(); } }, "Approve") : "")
                )))
              )
            : h("div", { class: "empty" }, "No expense claims yet.")
        )
      );
    } else if (tab === "payroll") {
      const periodIn = h("input", { value: today().slice(0, 7), placeholder: "YYYY-MM" });
      const loanEmpIn = h("input", { placeholder: "Emp ID (e.g. EMP-001)" });
      const loanAmtIn = h("input", { type: "number", placeholder: "Loan / Advance Amount (₹)" });
      const loanEmiIn = h("input", { type: "number", placeholder: "Monthly EMI (₹)" });
      contentBox.replaceChildren(
        h("div", { class: "card", style: "margin-bottom:1rem" },
          h("h3", {}, "Payroll Run (LOP + PF + ESI + PT + Loan EMI)"),
          h("div", { class: "row", style: "margin-bottom:.75rem" }, periodIn,
            h("button", {
              class: "btn primary",
              onclick: async () => {
                const r = await api("hr_payroll_generate", { pay_period: periodIn.value.trim() || today().slice(0, 7) }, "admin");
                suite = { ...emptySuite(), ...r.suite }; saveLocalSuite(client.client_id, suite);
                toast(`Payroll generated for ${r.count} employee(s)`, "ok"); renderTab();
              }
            }, "Run Payroll")
          ),
          h("div", { class: "row" }, loanEmpIn, loanAmtIn, loanEmiIn,
            h("button", {
              class: "btn",
              onclick: async () => {
                const p = Number(loanAmtIn.value) || 0;
                const emi = Number(loanEmiIn.value) || Math.round(p / 6) || 0;
                if (!p) return toast("Enter loan amount", "error");
                const r = await api("hr_loan_upsert", { emp_id: loanEmpIn.value.trim() || "EMP-001", emp_name: loanEmpIn.value.trim() || "Staff", principal: p, monthly_emi: emi, balance: p }, "admin");
                suite = { ...emptySuite(), ...r.suite }; saveLocalSuite(client.client_id, suite); toast("Loan / advance recorded", "ok"); renderTab();
              }
            }, "+ Add Loan / Advance")
          )
        ),
        h("div", { class: "card" },
          suite.payroll.length
            ? h("table", { class: "tbl" },
                h("thead", {}, h("tr", {}, h("th", {}, "Period"), h("th", {}, "Employee"), h("th", {}, "Gross"), h("th", {}, "LOP/PF/ESI/PT/Loan"), h("th", {}, "Net Pay"))),
                h("tbody", {}, suite.payroll.map((p) => h("tr", {},
                  h("td", {}, p.pay_period), h("td", {}, `${p.emp_name} (${p.emp_id})`),
                  h("td", {}, `₹${(Number(p.gross_pay) || 0).toLocaleString("en-IN")}`),
                  h("td", {}, `LOP:${p.lop_days || 0}d · PF:₹${p.pf_deduction || 0} · ESI:₹${p.esi_deduction || 0} · PT:₹${p.pt_deduction || 0} · Loan:₹${p.loan_deduction || 0}`),
                  h("td", {}, h("b", {}, `₹${(Number(p.net_pay) || 0).toLocaleString("en-IN")}`))
                )))
              )
            : h("div", { class: "empty" }, "Add employees and click Run Payroll to compute salary & deductions.")
        )
      );
    } else if (tab === "assets_flows") {
      const assetNameIn = h("input", { placeholder: "Asset Name (e.g. Laptop, Scanner)" });
      const assetHolderIn = h("input", { placeholder: "Assigned To (Employee)" });
      const wfEmpIn = h("input", { placeholder: "Employee Name *" });
      const wfTypeSel = h("select", {}, h("option", { value: "ONBOARD" }, "Onboarding"), h("option", { value: "OFFBOARD" }, "Offboarding"));
      const wfStepIn = h("input", { placeholder: "Checklist Step (e.g. NDA Sign-Off, Issue Laptop, Exit Clearance)" });
      contentBox.replaceChildren(
        h("div", { class: "card", style: "margin-bottom:1rem" },
          h("h3", {}, "Assets & Onboarding / Offboarding Checklists"),
          h("div", { class: "row", style: "margin-bottom:.75rem" }, assetNameIn, assetHolderIn,
            h("button", {
              class: "btn primary",
              onclick: async () => {
                if (!assetNameIn.value.trim()) return toast("Enter asset name", "error");
                const r = await api("hr_asset_upsert", { name: assetNameIn.value.trim(), assigned_to: assetHolderIn.value.trim(), status: assetHolderIn.value.trim() ? "ASSIGNED" : "IN_STOCK" }, "admin");
                suite = { ...emptySuite(), ...r.suite }; saveLocalSuite(client.client_id, suite); toast("Asset saved", "ok"); renderTab();
              }
            }, "+ Save Asset")
          ),
          h("div", { class: "row" }, wfEmpIn, wfTypeSel, wfStepIn,
            h("button", {
              class: "btn",
              onclick: async () => {
                if (!wfEmpIn.value.trim() || !wfStepIn.value.trim()) return toast("Enter employee and checklist step", "error");
                const r = await api("hr_workflow_upsert", { emp_name: wfEmpIn.value.trim(), flow_type: wfTypeSel.value, checklist_item: wfStepIn.value.trim(), due_date: today() }, "admin");
                suite = { ...emptySuite(), ...r.suite }; saveLocalSuite(client.client_id, suite); toast("Checklist step added", "ok"); renderTab();
              }
            }, "+ Add Checklist Step")
          )
        ),
        h("div", { class: "grid g2" },
          h("div", { class: "card" },
            h("h3", {}, "Assets"),
            suite.assets.length
              ? h("table", { class: "tbl" }, h("thead", {}, h("tr", {}, h("th", {}, "Tag"), h("th", {}, "Asset"), h("th", {}, "Holder"), h("th", {}, "Status"))), h("tbody", {}, suite.assets.map((a) => h("tr", {}, h("td", {}, a.asset_id), h("td", {}, a.name), h("td", {}, a.assigned_to || "-"), h("td", {}, a.status)))))
              : h("div", { class: "empty" }, "No assets registered yet.")
          ),
          h("div", { class: "card" },
            h("h3", {}, "Onboarding / Offboarding"),
            suite.workflows.length
              ? h("table", { class: "tbl" },
                  h("thead", {}, h("tr", {}, h("th", {}, "Employee"), h("th", {}, "Type"), h("th", {}, "Step"), h("th", {}, "Status"))),
                  h("tbody", {}, suite.workflows.map((w) => h("tr", {},
                    h("td", {}, w.emp_name), h("td", {}, w.flow_type), h("td", {}, w.checklist_item),
                    h("td", {}, h("button", { class: "btn sm", onclick: async () => { const r = await api("hr_workflow_upsert", { flow_id: w.flow_id, emp_id: w.emp_id, emp_name: w.emp_name, flow_type: w.flow_type, checklist_item: w.checklist_item, due_date: w.due_date, status: w.status === "DONE" ? "OPEN" : "DONE" }, "admin"); suite = { ...emptySuite(), ...r.suite }; saveLocalSuite(client.client_id, suite); renderTab(); } }, w.status))
                  )))
                )
              : h("div", { class: "empty" }, "No onboarding or offboarding steps yet.")
          )
        )
      );
    }
  };

  const tabDefs = [
    ["overview", "Overview"],
    ["employees", "Employees & Shifts"],
    ["attendance", "Attendance & Reg"],
    ["timesheets", "Timesheets (T&M)"],
    ["leaves", "Leave"],
    ["expenses", "Expenses"],
    ["payroll", "Payroll & Loans"],
    ["assets_flows", "Assets & Onboarding"]
  ];

  const navBar = h("div", { class: "tabs" }, tabDefs.map(([k, label]) =>
    h("button", {
      class: tab === k ? "on" : "",
      onclick: () => {
        tab = k;
        navBar.querySelectorAll("button").forEach((b, idx) => b.classList.toggle("on", tabDefs[idx][0] === k));
        renderTab();
      }
    }, label)
  ));

  app.replaceChildren(
    h("div", { class: "main", style: "max-width:1120px;margin:0 auto" },
      h("div", { class: "top" },
        h("div", { style: "display:flex;align-items:center;gap:.65rem" },
          h("img", { src: "./icons/logo-64.png", alt: "JoinKit", style: "width:40px;height:40px;border-radius:10px;object-fit:cover" }),
          h("div", {},
            h("h1", {}, client.company_name),
            h("small", {}, `User: ${client.username} · JoinKit by ShivTrix Enterprises (HRStop-Style Commercial Suite)`)
          )
        ),
        h("span", { class: "spacer" }),
        h("button", { class: "btn sm", onclick: refreshSuite }, "Refresh D1"),
        h("button", {
          class: "btn sm danger",
          onclick: async () => {
            try { await api("logout", {}, "admin"); } catch (_) {}
            setToken("admin", ""); setClientProfile(null); showClientLogin();
          }
        }, "Sign out")
      ),
      navBar,
      contentBox
    )
  );

  renderTab();
}

renderSuite("overview");
if ("serviceWorker" in navigator) navigator.serviceWorker.register("./sw.js").catch(() => {});
