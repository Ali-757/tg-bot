import React, { useEffect, useMemo, useState } from "react";
import { Clock, RefreshCcw, Save, UserRound, UsersRound } from "lucide-react";
import { createRoot } from "react-dom/client";
import "./styles.css";

function App() {
  const [summary, setSummary] = useState(null);
  const [report, setReport] = useState([]);
  const [shift, setShift] = useState({ start: "09:00", end: "18:00" });
  const [status, setStatus] = useState("");

  async function load() {
    const [summaryRes, reportRes] = await Promise.all([fetch("/api/summary"), fetch("/api/report")]);
    const summaryJson = await summaryRes.json();
    const reportJson = await reportRes.json();
    setSummary(summaryJson);
    setReport(reportJson.rows);
    setShift({ start: summaryJson.workStart || "09:00", end: summaryJson.workEnd || "18:00" });
  }

  useEffect(() => {
    load().catch(() => setStatus("API не запущен"));
  }, []);

  const totalHours = useMemo(() => report.reduce((sum, row) => sum + row.total, 0).toFixed(1), [report]);

  async function saveShift() {
    setStatus("Сохраняю...");
    const res = await fetch("/api/settings/shift", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(shift)
    });
    setStatus(res.ok ? "Смена сохранена" : "Проверьте формат времени");
    if (res.ok) await load();
  }

  return (
    <main className="shell">
      <header className="topbar">
        <div>
          <h1>Attendance Bot</h1>
          <p>{summary ? `Месячный отчёт: ${summary.fromDate} - ${summary.toDate}` : "Загрузка данных"}</p>
        </div>
        <button className="iconButton" onClick={load} title="Обновить">
          <RefreshCcw size={18} />
        </button>
      </header>

      <section className="metrics">
        <div className="metric">
          <UsersRound size={20} />
          <span>Сотрудники</span>
          <strong>{summary?.employeesCount ?? 0}</strong>
        </div>
        <div className="metric">
          <Clock size={20} />
          <span>Записи за месяц</span>
          <strong>{summary?.rowsCount ?? 0}</strong>
        </div>
        <div className="metric">
          <Clock size={20} />
          <span>Всего часов</span>
          <strong>{totalHours}</strong>
        </div>
      </section>

      <section className="toolbar">
        <label>
          Начало
          <input value={shift.start} onChange={(event) => setShift({ ...shift, start: event.target.value })} />
        </label>
        <label>
          Конец
          <input value={shift.end} onChange={(event) => setShift({ ...shift, end: event.target.value })} />
        </label>
        <button onClick={saveShift}>
          <Save size={17} />
          Сохранить смену
        </button>
        <span>{status}</span>
      </section>

      <section className="grid">
        <div>
          <h2>Сотрудники</h2>
          <div className="list">
            {(summary?.employees || []).map((emp) => (
              <article className="employee" key={emp.user_id}>
                <UserRound size={18} />
                <div>
                  <strong>ID {emp.employee_no} — {emp.name}</strong>
                  <span>Telegram {emp.user_id} · {emp.language.toUpperCase()}</span>
                </div>
                <b>{emp.stats.total.toFixed(1)} ч</b>
              </article>
            ))}
          </div>
        </div>

        <div>
          <h2>Отметки за месяц</h2>
          <table>
            <thead>
              <tr>
                <th>ID</th>
                <th>Дата</th>
                <th>Имя</th>
                <th>Приход</th>
                <th>Уход</th>
                <th>Итого</th>
              </tr>
            </thead>
            <tbody>
              {report.map((row, index) => (
                <tr key={`${row.employee_no}-${row.date}-${index}`}>
                  <td>{row.employee_no}</td>
                  <td>{row.date}</td>
                  <td>{row.name}</td>
                  <td>{row.checkin}</td>
                  <td>{row.checkout || "..."}</td>
                  <td>{row.hours}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </main>
  );
}

createRoot(document.getElementById("root")).render(<App />);
