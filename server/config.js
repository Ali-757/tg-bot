require("dotenv").config();

function listFromEnv(value) {
  if (!value) return [];
  return value
    .split(",")
    .map((item) => Number(item.trim()))
    .filter(Number.isFinite);
}

module.exports = {
  BOT_TOKEN: process.env.BOT_TOKEN || "",
  BOSS_ID: Number(process.env.BOSS_ID || 123456789),
  ADMIN_IDS: listFromEnv(process.env.ADMIN_IDS || "111111111,222222222"),
  OFFICE_LATITUDE: Number(process.env.OFFICE_LATITUDE || 41.299496),
  OFFICE_LONGITUDE: Number(process.env.OFFICE_LONGITUDE || 69.240073),
  OFFICE_RADIUS_METERS: Number(process.env.OFFICE_RADIUS_METERS || 150),
  REQUIRE_LIVE_LOCATION: String(process.env.REQUIRE_LIVE_LOCATION || "true").toLowerCase() === "true",
  WORK_START: process.env.WORK_START || "09:00",
  WORK_END: process.env.WORK_END || "18:00",
  DEFAULT_LANGUAGE: process.env.DEFAULT_LANGUAGE || "ru",
  DB_FILE: process.env.DB_FILE || "attendance.db",
  API_PORT: Number(process.env.API_PORT || 3001),
  PORT: Number(process.env.PORT || process.env.API_PORT || 3001)
};
