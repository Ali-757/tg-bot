const path = require("path");
const Database = require("better-sqlite3");
const { DB_FILE, WORK_START, WORK_END, DEFAULT_LANGUAGE } = require("./config");

const dbPath = path.isAbsolute(DB_FILE) ? DB_FILE : path.join(process.cwd(), DB_FILE);
const db = new Database(dbPath);
db.pragma("journal_mode = WAL");

function initDb() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS employees (
      user_id INTEGER PRIMARY KEY,
      employee_no INTEGER UNIQUE,
      name TEXT NOT NULL,
      language TEXT DEFAULT 'ru',
      created_at TEXT DEFAULT (datetime('now', 'localtime'))
    );
    CREATE TABLE IF NOT EXISTS attendance (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      date TEXT NOT NULL,
      checkin TEXT,
      checkout TEXT,
      UNIQUE(user_id, date)
    );
    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value TEXT
    );
    CREATE TABLE IF NOT EXISTS admins (
      user_id INTEGER PRIMARY KEY,
      added_by INTEGER,
      added_at TEXT DEFAULT (datetime('now', 'localtime'))
    );
  `);

  const employeeColumns = db.prepare("PRAGMA table_info(employees)").all().map((row) => row.name);
  if (!employeeColumns.includes("employee_no")) {
    db.prepare("ALTER TABLE employees ADD COLUMN employee_no INTEGER").run();
  }
  backfillEmployeeNumbers();

  db.prepare("INSERT OR IGNORE INTO settings (key, value) VALUES ('work_start', ?)").run(WORK_START);
  db.prepare("INSERT OR IGNORE INTO settings (key, value) VALUES ('work_end', ?)").run(WORK_END);
}

function nextEmployeeNo() {
  const row = db.prepare("SELECT COALESCE(MAX(employee_no), 0) + 1 AS next_no FROM employees").get();
  return row.next_no;
}

function backfillEmployeeNumbers() {
  const rows = db.prepare("SELECT user_id FROM employees WHERE employee_no IS NULL ORDER BY created_at, user_id").all();
  const update = db.prepare("UPDATE employees SET employee_no=? WHERE user_id=?");
  const tx = db.transaction((items) => {
    for (const row of items) {
      update.run(nextEmployeeNo(), row.user_id);
    }
  });
  tx(rows);
}

const getEmployee = (userId) => db.prepare("SELECT * FROM employees WHERE user_id=?").get(userId);
const getEmployeeByNo = (employeeNo) => db.prepare("SELECT * FROM employees WHERE employee_no=?").get(employeeNo);
const addEmployee = (userId, name, language = DEFAULT_LANGUAGE) => {
  db.prepare("INSERT OR IGNORE INTO employees (user_id, employee_no, name, language) VALUES (?, ?, ?, ?)")
    .run(userId, nextEmployeeNo(), name, language);
  backfillEmployeeNumbers();
  return getEmployee(userId);
};
const setLanguage = (userId, lang) => db.prepare("UPDATE employees SET language=? WHERE user_id=?").run(lang, userId);
const getAllEmployees = () => db.prepare("SELECT * FROM employees ORDER BY employee_no, name").all();
const deleteEmployeeByNo = (employeeNo) => {
  const employee = getEmployeeByNo(employeeNo);
  if (!employee) return null;
  const tx = db.transaction(() => {
    db.prepare("DELETE FROM attendance WHERE user_id=?").run(employee.user_id);
    db.prepare("DELETE FROM admins WHERE user_id=?").run(employee.user_id);
    db.prepare("DELETE FROM employees WHERE user_id=?").run(employee.user_id);
  });
  tx();
  return employee;
};
const getTodayRecord = (userId, date) =>
  db.prepare("SELECT * FROM attendance WHERE user_id=? AND date=?").get(userId, date);
const setCheckin = (userId, date, time) =>
  db.prepare(`
    INSERT INTO attendance (user_id, date, checkin)
    VALUES (?, ?, ?)
    ON CONFLICT(user_id, date) DO UPDATE SET checkin=excluded.checkin
  `).run(userId, date, time);
const setCheckout = (userId, date, time) =>
  db.prepare("UPDATE attendance SET checkout=? WHERE user_id=? AND date=?").run(time, userId, date);
const getReport = (userId, fromDate, toDate) =>
  db.prepare(`
    SELECT date, checkin, checkout FROM attendance
    WHERE user_id=? AND date>=? AND date<=? AND checkin IS NOT NULL
    ORDER BY date
  `).all(userId, fromDate, toDate);
const getAllReport = (fromDate, toDate) =>
  db.prepare(`
    SELECT e.employee_no, e.user_id, e.name, a.date, a.checkin, a.checkout
    FROM attendance a
    JOIN employees e ON e.user_id = a.user_id
    WHERE a.date>=? AND a.date<=? AND a.checkin IS NOT NULL
    ORDER BY e.name, a.date
  `).all(fromDate, toDate);
const getSetting = (key) => {
  const row = db.prepare("SELECT value FROM settings WHERE key=?").get(key);
  return row ? row.value : null;
};
const setSetting = (key, value) => db.prepare("INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)").run(key, value);
const getDynamicAdmins = () => db.prepare("SELECT user_id FROM admins").all().map((row) => row.user_id);
const addDynamicAdmin = (userId, addedBy) =>
  db.prepare("INSERT OR IGNORE INTO admins (user_id, added_by) VALUES (?, ?)").run(userId, addedBy);

module.exports = {
  initDb,
  getEmployee,
  getEmployeeByNo,
  addEmployee,
  setLanguage,
  getAllEmployees,
  deleteEmployeeByNo,
  getTodayRecord,
  setCheckin,
  setCheckout,
  getReport,
  getAllReport,
  getSetting,
  setSetting,
  getDynamicAdmins,
  addDynamicAdmin
};
