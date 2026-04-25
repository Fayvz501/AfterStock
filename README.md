# After Stock — e-commerce + smart inventory

Готовое web-приложение для бренда After Stock: витрина для клиентов и админка склада в одном сервисе.

## Что внутри

- Клиентская витрина: каталог, карточки товаров, размеры, корзина, оформление заказа.
- Связь со складом: если SKU закончился, сайт показывает «Нет в наличии» и не даёт добавить размер в корзину.
- Админка: вход владельца, остатки по SKU, приёмка партии, QR-коды единиц товара, сканирование QR при отправке, заказы, прогнозирование закупки.
- Бэкенд: Node.js + Express.
- База данных: PostgreSQL.
- QR: `qrcode` на сервере, `html5-qrcode` на фронтенде.
- Деплой: Render Blueprint через `render.yaml`.

## Локальный запуск

Нужен Node.js 20+ и PostgreSQL.

```bash
npm install
cp .env.example .env
# укажи DATABASE_URL в .env
npm run build
npm start
```

В dev-режиме:

```bash
npm run dev
```

Адреса:

- Витрина: `http://localhost:10000`
- Админка: `http://localhost:10000/admin`

## Деплой на Render через GitHub

1. Залей папку проекта в GitHub.
2. Render → New → Blueprint.
3. Выбери репозиторий.
4. Render прочитает `render.yaml` и создаст web-сервис + PostgreSQL.
5. В Environment укажи:

```env
ADMIN_EMAIL=твой_email
ADMIN_PASSWORD=надёжный_пароль
PUBLIC_BASE_URL=https://after-stock-web.onrender.com
```

`DATABASE_URL` и `JWT_SECRET` задаются автоматически через Blueprint.

## Команды Render

```text
Build Command: npm install && npm run build
Start Command: npm start
```

## Как пользоваться складом

1. Войди в `/admin`.
2. В разделе «Склад» выбери SKU и количество новой партии.
3. Нажми «Принять партию» — система создаст индивидуальные QR-коды единиц товара.
4. Распечатай QR-коды.
5. При отправке заказа открой «Сканер», отсканируй QR единицы — товар спишется со склада.
6. В «Прогнозе» система покажет, какие SKU пора пополнять.

## Важные замечания

Это production-ready каркас: все ключевые функции уже работают, но перед реальными платежами нужно подключить платёжный шлюз, юридические страницы и доставку.
