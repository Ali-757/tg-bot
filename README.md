# Attendance Bot на JavaScript + React

Это перенос Python Telegram-бота на JavaScript. Логика бота работает через Node.js и Telegraf, данные хранятся в SQLite, а React-панель показывает сотрудников, отчёт за последние 30 дней и позволяет менять смену.

## Установка

```bash
npm.cmd install
```

На Windows лучше запускать именно `npm.cmd`, если PowerShell запрещает `npm.ps1`.

## Настройка

Скопируйте `.env.example` в `.env` и заполните:

```env
BOT_TOKEN=ваш_токен_от_BotFather
BOSS_ID=ваш_telegram_id
ADMIN_IDS=111111111,222222222
OFFICE_LATITUDE=41.299496
OFFICE_LONGITUDE=69.240073
OFFICE_RADIUS_METERS=150
```

## Запуск Telegram-бота

```bash
npm.cmd run bot
```

## Запуск React-панели

В одном терминале:

```bash
npm.cmd run api
```

Во втором терминале:

```bash
npm.cmd run dev
```

Откройте `http://127.0.0.1:5173`.

Можно запустить API и React вместе:

```bash
npm.cmd run app
```

## Что перенесено

- регистрация сотрудника через `/start`;
- приход и уход через Telegram-геолокацию;
- проверка радиуса офиса;
- отчёт сотрудника за последние 30 дней;
- общий отчёт для босса и админов;
- переключение языка RU/UZ;
- изменение смены;
- добавление динамических админов;
- уведомления боссу и админам.
