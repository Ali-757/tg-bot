const { OFFICE_LATITUDE, OFFICE_LONGITUDE, OFFICE_RADIUS_METERS, BOSS_ID, ADMIN_IDS } = require("./config");
const { getDynamicAdmins } = require("./database");

function haversine(lat1, lon1, lat2, lon2) {
  const r = 6371000;
  const p = Math.PI / 180;
  const a =
    Math.sin(((lat2 - lat1) * p) / 2) ** 2 +
    Math.cos(lat1 * p) * Math.cos(lat2 * p) * Math.sin(((lon2 - lon1) * p) / 2) ** 2;
  return 2 * r * Math.asin(Math.sqrt(a));
}

function checkLocation(userLat, userLon) {
  const dist = Math.trunc(haversine(userLat, userLon, OFFICE_LATITUDE, OFFICE_LONGITUDE));
  return { ok: dist <= OFFICE_RADIUS_METERS, dist };
}

function minutesFromTime(value) {
  if (!value) return null;
  const match = /^(\d{2}):(\d{2})$/.exec(value);
  if (!match) return null;
  return Number(match[1]) * 60 + Number(match[2]);
}

function calcHours(checkin, checkout) {
  const ci = minutesFromTime(checkin);
  const co = minutesFromTime(checkout);
  if (ci === null || co === null || co < ci) return null;
  const diff = co - ci;
  return `${Math.floor(diff / 60)}ч ${diff % 60}м`;
}

function calcHoursFloat(checkin, checkout) {
  const ci = minutesFromTime(checkin);
  const co = minutesFromTime(checkout);
  if (ci === null || co === null || co < ci) return 0;
  return (co - ci) / 60;
}

function calcMinutes(checkin, checkout) {
  const ci = minutesFromTime(checkin);
  const co = minutesFromTime(checkout);
  if (ci === null || co === null || co < ci) return 0;
  return co - ci;
}

function formatMinutes(totalMinutes) {
  const safeMinutes = Math.max(0, Math.round(totalMinutes));
  return `${Math.floor(safeMinutes / 60)}ч ${safeMinutes % 60}м`;
}

function pad(value) {
  return String(value).padStart(2, "0");
}

function todayStr(date = new Date()) {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function nowTimeStr(date = new Date()) {
  return `${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function getReportRange() {
  const today = new Date();
  const from = new Date(today.getFullYear(), today.getMonth(), 1);
  return { fromDate: todayStr(from), toDate: todayStr(today) };
}

const isBoss = (userId) => Number(userId) === BOSS_ID;
const isAdmin = (userId) => ADMIN_IDS.includes(Number(userId)) || getDynamicAdmins().includes(Number(userId));
const isBossOrAdmin = (userId) => isBoss(userId) || isAdmin(userId);
const getAllNotifyIds = () => Array.from(new Set([...ADMIN_IDS, ...getDynamicAdmins(), BOSS_ID]));

module.exports = {
  checkLocation,
  calcHours,
  calcHoursFloat,
  calcMinutes,
  formatMinutes,
  getReportRange,
  todayStr,
  nowTimeStr,
  isBoss,
  isAdmin,
  isBossOrAdmin,
  getAllNotifyIds
};
