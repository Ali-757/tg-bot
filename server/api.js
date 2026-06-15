const express = require("express");
const cors = require("cors");
const db = require("./database");
const { calcHours, calcHoursFloat, getReportRange } = require("./utils");

function registerApiRoutes(app) {
  app.use(cors());
  app.use(express.json());

  app.get("/api/summary", (req, res) => {
    const { fromDate, toDate } = getReportRange();
    const employees = db.getAllEmployees();
    const rows = db.getAllReport(fromDate, toDate);
    const grouped = new Map();

    rows.forEach((row) => {
      const current = grouped.get(row.employee_no) || { days: 0, total: 0 };
      current.days += 1;
      current.total += calcHoursFloat(row.checkin, row.checkout);
      grouped.set(row.employee_no, current);
    });

    res.json({
      fromDate,
      toDate,
      employeesCount: employees.length,
      rowsCount: rows.length,
      workStart: db.getSetting("work_start"),
      workEnd: db.getSetting("work_end"),
      employees: employees.map((emp) => ({
        ...emp,
        stats: grouped.get(emp.employee_no) || { days: 0, total: 0 }
      }))
    });
  });

  app.get("/api/report", (req, res) => {
    const { fromDate, toDate } = getReportRange();
    const rows = db.getAllReport(fromDate, toDate).map((row) => ({
      ...row,
      hours: calcHours(row.checkin, row.checkout) || "в процессе",
      total: calcHoursFloat(row.checkin, row.checkout)
    }));
    res.json({ fromDate, toDate, rows });
  });

  app.post("/api/settings/shift", (req, res) => {
    const { start, end } = req.body;
    const valid = [start, end].every((value) => /^([01]\d|2[0-3]):[0-5]\d$/.test(String(value || "")));
    if (!valid) return res.status(400).json({ error: "Неверный формат времени" });
    db.setSetting("work_start", start);
    db.setSetting("work_end", end);
    res.json({ start, end });
  });
}

function createApiApp() {
  db.initDb();
  const app = express();
  registerApiRoutes(app);
  return app;
}

module.exports = { registerApiRoutes, createApiApp };

if (require.main === module) {
  const { API_PORT } = require("./config");
  const app = createApiApp();
  app.listen(API_PORT, "127.0.0.1", () => {
    console.log(`✅ API dashboard: http://127.0.0.1:${API_PORT}`);
  });
}
