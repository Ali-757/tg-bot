const { Telegraf, Markup, session } = require("telegraf");
const { BOT_TOKEN, OFFICE_RADIUS_METERS, ADMIN_IDS, REQUIRE_LIVE_LOCATION } = require("./config");
const db = require("./database");
const {
  checkLocation,
  calcHours,
  calcHoursFloat,
  calcMinutes,
  formatMinutes,
  getReportRange,
  todayStr,
  nowTimeStr,
  isBoss,
  isBossOrAdmin,
  getAllNotifyIds
} = require("./utils");
const { TEXTS, t } = require("./texts");

const STATES = {
  REGISTER: "REGISTER",
  CHECKIN_LOC: "CHECKIN_LOC",
  CHECKOUT_LOC: "CHECKOUT_LOC",
  SET_SHIFT: "SET_SHIFT",
  ADD_ADMIN: "ADD_ADMIN",
  DELETE_EMPLOYEE: "DELETE_EMPLOYEE"
};

if (!BOT_TOKEN) {
  console.error("BOT_TOKEN не задан. Создайте .env и вставьте токен.");
  process.exit(1);
}

db.initDb();
const bot = new Telegraf(BOT_TOKEN);
bot.use(session({ defaultSession: () => ({ state: null }) }));

function lang(userId) {
  const emp = db.getEmployee(userId);
  return emp ? emp.language : "ru";
}

function mainKeyboard(userId) {
  const l = lang(userId);
  const rows = [
    [t(l, "btn_checkin"), t(l, "btn_checkout")],
    [t(l, "btn_my_report"), t(l, "btn_language")]
  ];

  if (isBossOrAdmin(userId)) {
    rows.push([t(l, "btn_employees"), t(l, "btn_report_all")]);
    rows.push([t(l, "btn_set_shift")]);
  }

  if (isBoss(userId)) {
    rows.push([t(l, "btn_add_admin"), t(l, "btn_delete_employee")]);
  }

  return Markup.keyboard(rows).resize();
}

function locationKeyboard(l) {
  if (REQUIRE_LIVE_LOCATION) {
    return Markup.keyboard([[t(l, "btn_cancel")]]).resize();
  }
  return Markup.keyboard([[Markup.button.locationRequest(t(l, "location_btn"))]]).resize().oneTime();
}

function cancelKeyboard(l) {
  return Markup.keyboard([[t(l, "btn_cancel")]]).resize();
}

function hasBadAccuracy(location) {
  return Number.isFinite(location?.horizontal_accuracy) && location.horizontal_accuracy > 1000;
}

function isLiveLocation(location) {
  return Number.isFinite(location?.live_period) && location.live_period > 0;
}

async function rejectBadAccuracy(ctx, l) {
  await ctx.reply(t(l, "location_accuracy_bad"), locationKeyboard(l));
}

async function rejectStaticLocation(ctx, l) {
  await ctx.reply(t(l, "location_live_required"), locationKeyboard(l));
}

async function notifyAll(message) {
  await Promise.all(
    getAllNotifyIds().map((uid) =>
      bot.telegram.sendMessage(uid, message, { parse_mode: "Markdown" }).catch(() => undefined)
    )
  );
}

function notifyAllInBackground(message) {
  setImmediate(() => {
    notifyAll(message).catch(() => undefined);
  });
}

async function sendLongMessage(ctx, text) {
  const chunks = [];
  let current = "";
  for (const part of text.split("\n\n")) {
    if ((current + "\n\n" + part).length > 3500) {
      chunks.push(current);
      current = part;
    } else {
      current = current ? `${current}\n\n${part}` : part;
    }
  }
  if (current) chunks.push(current);
  for (const chunk of chunks) {
    await ctx.reply(chunk, { parse_mode: "Markdown" });
  }
}

async function start(ctx) {
  const userId = ctx.from.id;
  const emp = db.getEmployee(userId);
  ctx.session.state = null;

  if (emp) {
    return ctx.reply(t(emp.language, "already_registered", {
      name: emp.name,
      employeeNo: emp.employee_no
    }), {
      parse_mode: "Markdown",
      ...mainKeyboard(userId)
    });
  }

  ctx.session.state = STATES.REGISTER;
  return ctx.reply(`${t("ru", "welcome")}\n\n${t("uz", "welcome")}`, Markup.removeKeyboard());
}

async function cancelAction(ctx) {
  const userId = ctx.from.id;
  const l = lang(userId);
  ctx.session.state = null;
  return ctx.reply(t(l, "canceled"), mainKeyboard(userId));
}

async function showTelegramId(ctx) {
  return ctx.reply(`Ваш Telegram ID: \`${ctx.from.id}\``, { parse_mode: "Markdown" });
}

async function registerName(ctx) {
  const userId = ctx.from.id;
  const name = ctx.message.text.trim();
  if (name.length < 2) {
    return ctx.reply("Введите имя (минимум 2 символа):");
  }

  const emp = db.addEmployee(userId, name);
  const l = lang(userId);
  ctx.session.state = null;
  await ctx.reply(t(l, "registered", { name, employeeNo: emp.employee_no }), {
    parse_mode: "Markdown",
    ...mainKeyboard(userId)
  });
  notifyAllInBackground(t("ru", "new_employee_notify", { name, employeeNo: emp.employee_no, uid: userId }));
}

async function checkinStart(ctx) {
  const userId = ctx.from.id;
  const l = lang(userId);
  const record = db.getTodayRecord(userId, todayStr());
  if (record?.checkin) return ctx.reply(t(l, "already_checkedin"));
  ctx.session.state = STATES.CHECKIN_LOC;
  return ctx.reply(t(l, "send_location"), locationKeyboard(l));
}

async function checkoutStart(ctx) {
  const userId = ctx.from.id;
  const l = lang(userId);
  const record = db.getTodayRecord(userId, todayStr());
  if (!record?.checkin) return ctx.reply(t(l, "not_checkedin"));
  ctx.session.state = STATES.CHECKOUT_LOC;
  return ctx.reply(t(l, "send_location"), locationKeyboard(l));
}

async function checkinLocation(ctx) {
  const userId = ctx.from.id;
  const l = lang(userId);
  const emp = db.getEmployee(userId);
  const loc = ctx.message.location;
  if (REQUIRE_LIVE_LOCATION && !isLiveLocation(loc)) return rejectStaticLocation(ctx, l);
  if (hasBadAccuracy(loc)) return rejectBadAccuracy(ctx, l);
  const { latitude, longitude } = loc;
  const { ok, dist } = checkLocation(latitude, longitude);
  ctx.session.state = null;
  if (!ok) {
    return ctx.reply(t(l, "location_far", { dist, radius: OFFICE_RADIUS_METERS }), mainKeyboard(userId));
  }
  const time = nowTimeStr();
  db.setCheckin(userId, todayStr(), time);
  await ctx.reply(t(l, "location_ok", { time }), { parse_mode: "Markdown", ...mainKeyboard(userId) });
  notifyAllInBackground(t("ru", "notify_checkin", { name: emp.name, time }));
}

async function checkoutLocation(ctx) {
  const userId = ctx.from.id;
  const l = lang(userId);
  const emp = db.getEmployee(userId);
  const loc = ctx.message.location;
  if (REQUIRE_LIVE_LOCATION && !isLiveLocation(loc)) return rejectStaticLocation(ctx, l);
  if (hasBadAccuracy(loc)) return rejectBadAccuracy(ctx, l);
  const { latitude, longitude } = loc;
  const { ok, dist } = checkLocation(latitude, longitude);
  ctx.session.state = null;
  if (!ok) {
    return ctx.reply(t(l, "location_far", { dist, radius: OFFICE_RADIUS_METERS }), mainKeyboard(userId));
  }
  const date = todayStr();
  const time = nowTimeStr();
  const record = db.getTodayRecord(userId, date);
  db.setCheckout(userId, date, time);
  const hours = calcHours(record.checkin, time) || "—";
  await ctx.reply(t(l, "checkout_done", { time, hours }), { parse_mode: "Markdown", ...mainKeyboard(userId) });
  notifyAllInBackground(t("ru", "notify_checkout", { name: emp.name, time, hours }));
}

async function myReport(ctx) {
  const userId = ctx.from.id;
  const l = lang(userId);
  const emp = db.getEmployee(userId);
  const { fromDate, toDate } = getReportRange();
  const rows = db.getReport(userId, fromDate, toDate);
  if (!rows.length) return ctx.reply(t(l, "report_empty"));

  let text = t(l, "report_header", { name: emp.name, fromDate, toDate });
  let totalMinutes = 0;
  for (const row of rows) {
    const hours = calcHours(row.checkin, row.checkout);
    totalMinutes += calcMinutes(row.checkin, row.checkout);
    text += t(l, "report_row", {
      date: row.date,
      checkin: row.checkin,
      checkout: row.checkout || "...",
      hours: hours || (l === "ru" ? "в процессе" : "jarayonda")
    });
  }
  text += t(l, "report_total", { total: formatMinutes(totalMinutes) });
  return ctx.reply(text, { parse_mode: "Markdown" });
}

async function reportAll(ctx) {
  const userId = ctx.from.id;
  const l = lang(userId);
  if (!isBossOrAdmin(userId)) return ctx.reply(t(l, "no_permission"));

  const { fromDate, toDate } = getReportRange();
  const rows = db.getAllReport(fromDate, toDate);
  if (!rows.length) return ctx.reply(t(l, "report_empty"));

  const grouped = new Map();
  for (const row of rows) {
    const key = row.employee_no;
    const current = grouped.get(key) || { employeeNo: row.employee_no, name: row.name, days: 0, totalMinutes: 0 };
    current.days += 1;
    current.totalMinutes += calcMinutes(row.checkin, row.checkout);
    grouped.set(key, current);
  }

  let text = t(l, "report_all_header", { fromDate, toDate });
  [...grouped.values()].sort((a, b) => a.employeeNo - b.employeeNo).forEach((data) => {
    text += t(l, "report_all_row", {
      employeeNo: data.employeeNo,
      name: data.name,
      days: data.days,
      total: formatMinutes(data.totalMinutes)
    });
  });
  return ctx.reply(text, { parse_mode: "Markdown" });
}

async function employeesList(ctx) {
  const userId = ctx.from.id;
  const l = lang(userId);
  if (!isBossOrAdmin(userId)) return ctx.reply(t(l, "no_permission"));

  const employees = db.getAllEmployees();
  if (!employees.length) return ctx.reply(t(l, "employees_empty"));

  let text = t(l, "employees_header");
  for (const emp of employees) {
    text += t(l, "employee_row", {
      employeeNo: emp.employee_no,
      name: emp.name,
      uid: emp.user_id,
      language: emp.language
    });
  }
  return sendLongMessage(ctx, text);
}

async function setShiftStart(ctx) {
  const userId = ctx.from.id;
  const l = lang(userId);
  if (!isBossOrAdmin(userId)) return ctx.reply(t(l, "no_permission"));
  ctx.session.state = STATES.SET_SHIFT;
  return ctx.reply(t(l, "shift_current", {
    start: db.getSetting("work_start") || "09:00",
    end: db.getSetting("work_end") || "18:00"
  }), { parse_mode: "Markdown", ...cancelKeyboard(l) });
}

async function setShiftValue(ctx) {
  const userId = ctx.from.id;
  const l = lang(userId);
  const parts = ctx.message.text.trim().split(/\s+/);
  if (parts.length !== 2 || !parts.every((part) => /^([01]\d|2[0-3]):[0-5]\d$/.test(part))) {
    return ctx.reply(t(l, "shift_invalid"), { parse_mode: "Markdown", ...cancelKeyboard(l) });
  }
  db.setSetting("work_start", parts[0]);
  db.setSetting("work_end", parts[1]);
  ctx.session.state = null;
  return ctx.reply(t(l, "shift_updated", { start: parts[0], end: parts[1] }), {
    parse_mode: "Markdown",
    ...mainKeyboard(userId)
  });
}

async function addAdminStart(ctx) {
  const userId = ctx.from.id;
  const l = lang(userId);
  if (!isBoss(userId)) return ctx.reply(t(l, "boss_only"));
  ctx.session.state = STATES.ADD_ADMIN;
  return ctx.reply(t(l, "add_admin_prompt"), cancelKeyboard(l));
}

async function addAdminValue(ctx) {
  const userId = ctx.from.id;
  const l = lang(userId);
  if (!isBoss(userId)) {
    ctx.session.state = null;
    return ctx.reply(t(l, "boss_only"));
  }

  const newAdminId = Number(ctx.message.text.trim());
  if (!Number.isInteger(newAdminId)) return ctx.reply("❌ Введите числовой Telegram ID", cancelKeyboard(l));
  if (db.getDynamicAdmins().includes(newAdminId) || ADMIN_IDS.includes(newAdminId)) {
    ctx.session.state = null;
    return ctx.reply(t(l, "admin_exists"), mainKeyboard(userId));
  }
  db.addDynamicAdmin(newAdminId, userId);
  ctx.session.state = null;
  return ctx.reply(t(l, "admin_added", { uid: newAdminId }), { parse_mode: "Markdown", ...mainKeyboard(userId) });
}

async function deleteEmployeeStart(ctx) {
  const userId = ctx.from.id;
  const l = lang(userId);
  if (!isBoss(userId)) return ctx.reply(t(l, "boss_only"));
  ctx.session.state = STATES.DELETE_EMPLOYEE;
  return ctx.reply(t(l, "delete_employee_prompt"), { parse_mode: "Markdown", ...cancelKeyboard(l) });
}

async function deleteEmployeeValue(ctx) {
  const userId = ctx.from.id;
  const l = lang(userId);
  if (!isBoss(userId)) {
    ctx.session.state = null;
    return ctx.reply(t(l, "boss_only"));
  }

  const employeeNo = Number(ctx.message.text.trim());
  if (!Number.isInteger(employeeNo)) return ctx.reply("❌ Введите числовой ID сотрудника", cancelKeyboard(l));

  const deleted = db.deleteEmployeeByNo(employeeNo);
  ctx.session.state = null;
  if (!deleted) return ctx.reply(t(l, "employee_not_found"), mainKeyboard(userId));
  return ctx.reply(t(l, "employee_deleted", { employeeNo: deleted.employee_no, name: deleted.name }), {
    parse_mode: "Markdown",
    ...mainKeyboard(userId)
  });
}

async function changeLanguage(ctx) {
  const userId = ctx.from.id;
  const newLang = lang(userId) === "ru" ? "uz" : "ru";
  db.setLanguage(userId, newLang);
  return ctx.reply(
    newLang === "ru" ? "🇷🇺 Язык изменён на русский" : "🇺🇿 Til o'zbek tiliga o'zgartirildi",
    mainKeyboard(userId)
  );
}

bot.start(start);
bot.command("id", showTelegramId);
bot.on("location", async (ctx) => {
  if (ctx.session.state === STATES.CHECKIN_LOC) return checkinLocation(ctx);
  if (ctx.session.state === STATES.CHECKOUT_LOC) return checkoutLocation(ctx);
  return ctx.reply(t(lang(ctx.from.id), "send_location"));
});

bot.on("text", async (ctx) => {
  const state = ctx.session.state;
  const text = ctx.message.text;
  if (state && [TEXTS.ru.btn_cancel, TEXTS.uz.btn_cancel].includes(text)) return cancelAction(ctx);
  if (state === STATES.REGISTER) return registerName(ctx);
  if (state === STATES.SET_SHIFT) return setShiftValue(ctx);
  if (state === STATES.ADD_ADMIN) return addAdminValue(ctx);
  if (state === STATES.DELETE_EMPLOYEE) return deleteEmployeeValue(ctx);

  if ([TEXTS.ru.btn_checkin, TEXTS.uz.btn_checkin].includes(text)) return checkinStart(ctx);
  if ([TEXTS.ru.btn_checkout, TEXTS.uz.btn_checkout].includes(text)) return checkoutStart(ctx);
  if ([TEXTS.ru.btn_my_report, TEXTS.uz.btn_my_report].includes(text)) return myReport(ctx);
  if ([TEXTS.ru.btn_language, TEXTS.uz.btn_language].includes(text)) return changeLanguage(ctx);
  if ([TEXTS.ru.btn_employees, TEXTS.uz.btn_employees].includes(text)) return employeesList(ctx);
  if ([TEXTS.ru.btn_report_all, TEXTS.uz.btn_report_all].includes(text)) return reportAll(ctx);
  if ([TEXTS.ru.btn_set_shift, TEXTS.uz.btn_set_shift].includes(text)) return setShiftStart(ctx);
  if ([TEXTS.ru.btn_add_admin, TEXTS.uz.btn_add_admin].includes(text)) return addAdminStart(ctx);
  if ([TEXTS.ru.btn_delete_employee, TEXTS.uz.btn_delete_employee].includes(text)) return deleteEmployeeStart(ctx);
});

bot.catch((err, ctx) => {
  console.error("Bot error:", err?.message || err);
  if (ctx) {
    ctx.reply("⚠️ Произошла ошибка. Попробуйте ещё раз.").catch(() => undefined);
  }
});

async function startBot() {
  await bot.launch();
  console.log("✅ JS Telegram bot запущен");
  return bot;
}

async function stopBot(reason) {
  await bot.stop(reason);
}

module.exports = { startBot, stopBot, bot };

if (require.main === module) {
  startBot().catch((err) => {
    console.error("Не удалось запустить бота:", err);
    process.exit(1);
  });
  process.once("SIGINT", () => stopBot("SIGINT"));
  process.once("SIGTERM", () => stopBot("SIGTERM"));
}
