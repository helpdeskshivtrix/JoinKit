CREATE TABLE IF NOT EXISTS clients (
  client_id TEXT PRIMARY KEY,
  username TEXT UNIQUE NOT NULL,
  password_hash TEXT NOT NULL,
  company_name TEXT NOT NULL,
  contact_name TEXT DEFAULT '',
  email TEXT DEFAULT '',
  phone TEXT DEFAULT '',
  apps_script_url TEXT DEFAULT '',
  sheet_id TEXT DEFAULT '',
  plan_notes TEXT DEFAULT 'HRStop-Style Commercial Suite',
  status TEXT DEFAULT 'ACTIVE',
  created_at TEXT DEFAULT '',
  updated_at TEXT DEFAULT ''
);

CREATE TABLE IF NOT EXISTS sessions (
  token TEXT PRIMARY KEY,
  role TEXT NOT NULL,
  client_id TEXT NOT NULL,
  username TEXT NOT NULL,
  expires_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS client_records (
  record_id TEXT PRIMARY KEY,
  client_id TEXT NOT NULL,
  date TEXT NOT NULL,
  title TEXT NOT NULL,
  qty INTEGER DEFAULT 1,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS hr_employees (
  emp_id TEXT NOT NULL,
  client_id TEXT NOT NULL,
  full_name TEXT NOT NULL,
  email TEXT DEFAULT '',
  phone TEXT DEFAULT '',
  department TEXT DEFAULT 'General',
  designation TEXT DEFAULT 'Staff',
  shift_name TEXT DEFAULT 'General (09:30-18:30)',
  manager_name TEXT DEFAULT '',
  join_date TEXT DEFAULT '',
  exit_date TEXT DEFAULT '',
  status TEXT DEFAULT 'ACTIVE',
  basic_salary REAL DEFAULT 0,
  allowances REAL DEFAULT 0,
  deductions REAL DEFAULT 0,
  pf_enabled INTEGER DEFAULT 1,
  esi_enabled INTEGER DEFAULT 0,
  pt_amount REAL DEFAULT 200,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (client_id, emp_id)
);

CREATE TABLE IF NOT EXISTS hr_attendance (
  att_id TEXT PRIMARY KEY,
  client_id TEXT NOT NULL,
  emp_id TEXT NOT NULL,
  emp_name TEXT NOT NULL,
  work_date TEXT NOT NULL,
  check_in TEXT DEFAULT '',
  check_out TEXT DEFAULT '',
  mode TEXT DEFAULT 'WEB',
  geo_tag TEXT DEFAULT '',
  status TEXT DEFAULT 'PRESENT',
  notes TEXT DEFAULT '',
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS hr_regularizations (
  reg_id TEXT PRIMARY KEY,
  client_id TEXT NOT NULL,
  emp_id TEXT NOT NULL,
  emp_name TEXT NOT NULL,
  work_date TEXT NOT NULL,
  requested_in TEXT DEFAULT '09:30',
  requested_out TEXT DEFAULT '18:30',
  reason TEXT DEFAULT '',
  status TEXT DEFAULT 'PENDING',
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS hr_timesheets (
  ts_id TEXT PRIMARY KEY,
  client_id TEXT NOT NULL,
  emp_id TEXT NOT NULL,
  emp_name TEXT NOT NULL,
  project_name TEXT NOT NULL,
  task_summary TEXT NOT NULL,
  work_date TEXT NOT NULL,
  hours REAL DEFAULT 8,
  billable INTEGER DEFAULT 1,
  status TEXT DEFAULT 'SUBMITTED',
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS hr_leaves (
  leave_id TEXT PRIMARY KEY,
  client_id TEXT NOT NULL,
  emp_id TEXT NOT NULL,
  emp_name TEXT NOT NULL,
  leave_type TEXT DEFAULT 'CASUAL',
  from_date TEXT NOT NULL,
  to_date TEXT NOT NULL,
  days REAL DEFAULT 1,
  reason TEXT DEFAULT '',
  status TEXT DEFAULT 'PENDING',
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS hr_expenses (
  expense_id TEXT PRIMARY KEY,
  client_id TEXT NOT NULL,
  emp_id TEXT NOT NULL,
  emp_name TEXT NOT NULL,
  category TEXT DEFAULT 'TRAVEL',
  amount REAL DEFAULT 0,
  expense_date TEXT NOT NULL,
  notes TEXT DEFAULT '',
  status TEXT DEFAULT 'PENDING',
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS hr_loans (
  loan_id TEXT PRIMARY KEY,
  client_id TEXT NOT NULL,
  emp_id TEXT NOT NULL,
  emp_name TEXT NOT NULL,
  loan_type TEXT DEFAULT 'ADVANCE',
  principal REAL DEFAULT 0,
  monthly_emi REAL DEFAULT 0,
  balance REAL DEFAULT 0,
  status TEXT DEFAULT 'ACTIVE',
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS hr_payroll (
  payroll_id TEXT PRIMARY KEY,
  client_id TEXT NOT NULL,
  pay_period TEXT NOT NULL,
  emp_id TEXT NOT NULL,
  emp_name TEXT NOT NULL,
  gross_pay REAL DEFAULT 0,
  lop_days REAL DEFAULT 0,
  lop_deduction REAL DEFAULT 0,
  pf_deduction REAL DEFAULT 0,
  esi_deduction REAL DEFAULT 0,
  pt_deduction REAL DEFAULT 0,
  loan_deduction REAL DEFAULT 0,
  other_deductions REAL DEFAULT 0,
  net_pay REAL DEFAULT 0,
  status TEXT DEFAULT 'GENERATED',
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS hr_assets (
  asset_id TEXT NOT NULL,
  client_id TEXT NOT NULL,
  name TEXT NOT NULL,
  category TEXT DEFAULT 'Hardware',
  serial_no TEXT DEFAULT '',
  assigned_to TEXT DEFAULT '',
  status TEXT DEFAULT 'IN_STOCK',
  notes TEXT DEFAULT '',
  updated_at TEXT NOT NULL,
  PRIMARY KEY (client_id, asset_id)
);

CREATE TABLE IF NOT EXISTS hr_workflows (
  flow_id TEXT PRIMARY KEY,
  client_id TEXT NOT NULL,
  emp_id TEXT NOT NULL,
  emp_name TEXT NOT NULL,
  flow_type TEXT DEFAULT 'ONBOARD',
  checklist_item TEXT NOT NULL,
  due_date TEXT DEFAULT '',
  status TEXT DEFAULT 'OPEN',
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_clients_username ON clients(username);
CREATE INDEX IF NOT EXISTS idx_sessions_expires ON sessions(expires_at);
CREATE INDEX IF NOT EXISTS idx_client_records_client ON client_records(client_id);
CREATE INDEX IF NOT EXISTS idx_hr_emp_client ON hr_employees(client_id);
CREATE INDEX IF NOT EXISTS idx_hr_att_client ON hr_attendance(client_id);
CREATE INDEX IF NOT EXISTS idx_hr_reg_client ON hr_regularizations(client_id);
CREATE INDEX IF NOT EXISTS idx_hr_ts_client ON hr_timesheets(client_id);
CREATE INDEX IF NOT EXISTS idx_hr_leaves_client ON hr_leaves(client_id);
CREATE INDEX IF NOT EXISTS idx_hr_expenses_client ON hr_expenses(client_id);
CREATE INDEX IF NOT EXISTS idx_hr_loans_client ON hr_loans(client_id);
CREATE INDEX IF NOT EXISTS idx_hr_payroll_client ON hr_payroll(client_id);
CREATE INDEX IF NOT EXISTS idx_hr_assets_client ON hr_assets(client_id);
CREATE INDEX IF NOT EXISTS idx_hr_workflows_client ON hr_workflows(client_id);
