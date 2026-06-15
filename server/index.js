const fs = require("fs");
const path = require("path");
const express = require("express");
const { BOT_TOKEN, PORT } = require("./config");

if (!BOT_TOKEN) {
  console.error("BOT_TOKEN не задан. Добавьте переменную окружения BOT_TOKEN на Render.");
  process.exit(1);
}

const db = require("./database");
const { registerApiRoutes } = require("./api");
const { startBot, stopBot } = require("./bot");

db.initDb();

const app = express();
const distPath = path.join(process.cwd(), "dist");
const hasFrontend = fs.existsSync(path.join(distPath, "index.html"));

app.get("/health", (_req, res) => {
  res.json({ ok: true, service: "attendance-bot", bot: Boolean(BOT_TOKEN) });
});

app.get("/", (_req, res) => {
  if (hasFrontend) {
    return res.sendFile(path.join(distPath, "index.html"));
  }
  res.type("text/plain").send("Attendance Bot is running. Telegram bot is active.");
});

registerApiRoutes(app);

if (hasFrontend) {
  app.use(express.static(distPath));
  app.get("*", (req, res, next) => {
    if (req.path.startsWith("/api")) return next();
    res.sendFile(path.join(distPath, "index.html"));
  });
}

const server = app.listen(PORT, "0.0.0.0", () => {
  console.log(`✅ HTTP server: http://0.0.0.0:${PORT}`);
  if (hasFrontend) console.log("✅ React dashboard served from /dist");
});

startBot().catch((err) => {
  console.error("Не удалось запустить Telegram bot:", err);
  process.exit(1);
});

function shutdown(signal) {
  console.log(`Получен ${signal}, останавливаем сервис...`);
  Promise.all([
    stopBot(signal),
    new Promise((resolve) => server.close(resolve))
  ])
    .then(() => process.exit(0))
    .catch(() => process.exit(1));
}

process.once("SIGINT", () => shutdown("SIGINT"));
process.once("SIGTERM", () => shutdown("SIGTERM"));

process.on("unhandledRejection", (reason) => {
  console.error("Unhandled rejection:", reason);
});

process.on("uncaughtException", (err) => {
  console.error("Uncaught exception:", err);
});
