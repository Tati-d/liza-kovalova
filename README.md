# Liza Kovalova — онлайн-тренировки

Лендинг с продажей программ (RU / UA) и выдачей доступа в закрытые Telegram-каналы.
Прод: https://lizakovalova.com

## Как устроено
1. Покупатель открывает курс (`/p/back` — «Эффект модели», `/p/splits` — «Шпагат — это легко!», `/p/pilates` — «Пилатес без отговорок») и жмёт кнопку покупки.
   `/p/personal` — «Персональные тренировки»: без оплаты, кнопка «Хочу на консультацию» ведёт в WhatsApp +49 1556 0740296 с готовым текстом (`contact` в `public/programs.js`).
2. Сервер создаёт Stripe Checkout с ценой из `public/programs.js` (клиент цену не передаёт). Карты, Apple Pay, Google Pay, Link.
3. После оплаты Stripe возвращает на `/success`. Сервер сам проверяет оплату в Stripe и создаёт **персональную одноразовую ссылку** в канал (`member_limit: 1`, живёт 7 дней).
4. Telegram сообщает, кто вступил по ссылке. Возврат платежа или спор → ссылка гасится, участник удаляется из канала.
5. Срок доступа (`accessDays` в `public/programs.js`, считается от оплаты): раз в час cron убирает из канала тех, у кого он истёк. Сейчас у всех трёх курсов — 30 дней.

Покупатель с ботом не общается. Технический бот нужен только как админ канала: Telegram выдаёт персональные ссылки и удаляет участников только через Bot API.

## Безопасность
- Цена задаётся только на сервере, оплата проверяется через Stripe API и подписанный вебхук (HMAC, защита от повтора, идемпотентность).
- Ссылка в канал персональная: по ней вступит ровно один человек; пересылать бессмысленно.
- Пока покупатель в канале, новая ссылка не выдаётся; вышел — получит новую, старая гасится.
- Вебхук Telegram проверяется по секретному заголовку, админ-эндпоинты — по `ADMIN_KEY`.
- Строгий CSP и заголовки безопасности (`public/_headers`), `session_id` убирается из адресной строки.

## Подключение (один раз)
**Stripe**
1. Dashboard → Developers → API keys → секретный ключ: `npx wrangler secret put STRIPE_SECRET_KEY`.
2. Developers → Webhooks → endpoint `https://lizakovalova.com/api/stripe/webhook`, события:
   `checkout.session.completed`, `checkout.session.async_payment_succeeded`, `charge.refunded`, `charge.dispute.created`.
   Signing secret: `npx wrangler secret put STRIPE_WEBHOOK_SECRET`.
3. Settings → Payment methods: включить Apple Pay, Google Pay, Link (и при желании Revolut Pay, Klarna и др.).

**Telegram**
1. @BotFather → создать бота → токен: `npx wrangler secret put BOT_TOKEN`.
2. Создать закрытый канал на каждую программу (или один на несколько), добавить бота админом с правами «Приглашать по ссылке» и «Блокировать участников».
3. id каналов (`-100…`) вписать в `CHANNELS` в `wrangler.jsonc`, например `{"back":"-100123…","splits":"-100456…","pilates":"-100789…"}`.
4. `npx wrangler secret put TG_WEBHOOK_SECRET` (любая длинная случайная строка) и `npx wrangler secret put ADMIN_KEY`.
5. `npm run deploy`, затем:
   `curl -X POST -H "x-admin-key: …" https://lizakovalova.com/api/admin/setup` — подпишет вебхук и проверит права бота в каждом канале.

Пока `STRIPE_SECRET_KEY` не задан, кнопка оплаты работает в демо-режиме: деньги не списываются, доступ не выдаётся.

## Хостинг
Аккаунт Cloudflare клиента Elastica2024 (`account_id` в `wrangler.jsonc`), домены lizakovalova.com и www.lizakovalova.com — Custom Domains Worker'а.
Деплой — автоматически через Cloudflare Workers Builds: репозиторий `Tati-d/liza-kovalova` подключён к Worker'у
(Settings → Builds), каждый push в `main` запускает `npm run deploy` (миграции D1 и публикация). Ход сборки — вкладка Deployments в Cloudflare.
Превью-сборки для других веток выключены. Токены в GitHub не нужны; секреты сайта (Stripe, бот) хранятся только в Cloudflare.
Запасной путь — `npm run deploy` с компьютера участника аккаунта (dyachektana@gmail.com, роль Administrator).
Перед пушем в `main` — `npm test`.

## Ссылки для соцсетей
`https://lizakovalova.com/p/back?utm_source=instagram&utm_campaign=stories` — сразу на программу; utm-метки попадают в metadata платежа в Stripe.

## Поддержка
Покупатель потерял страницу после оплаты → по email из чека:
`curl -X POST -H "x-admin-key: …" -d '{"email":"…"}' https://lizakovalova.com/api/admin/resend`

## Перед запуском (ЕС)
- Шрифты пока грузятся с Google Fonts (решение клиента). Для DSGVO надёжнее хранить их на сайте — оба шрифта под OFL.
- Impressum, Datenschutz и AGB — страница Лизы в Canva (`LEGAL_URL` в `public/app.js`), ссылка в подвале. Текст документов не меняем.
- Для цифрового контента — согласие покупателя на немедленное исполнение и отказ от права отзыва (можно включить в Stripe Checkout через `consent_collection` / `custom_text`).
- Тексты и цены — от клиента: «Эффект модели» и «Шпагат» по 9,99 €, «Пилатес» 14,99 € (акция: зачёркнуто 39,99 €). Украинский перевод проверить.

## Акция Holiday Special (до 1 января)
Наборы в `BUNDLES` (`public/programs.js`): Basic — 3 курса за 19 € (вместо 120 €), VIP — 3 курса + индивидуальная тренировка за 49 € (вместо 170 €).
Одна оплата набора создаёт по заказу на каждый курс (`orders.bundle`, id `<сессия>:<курс>`): на странице успеха — ссылка в каждый канал,
возврат закрывает все курсы. Индивидуальную тренировку VIP покупатель записывает сам через WhatsApp, Лизе приходит уведомление.
Страницы наборов: `/basic` и `/vip` (`?lang=uk` — на украинском) — описание всех курсов набора и кнопка оплаты; карточки на главной ведут туда.
Новый набор — добавить его адрес в `run_worker_first` в `wrangler.jsonc`, иначе у ссылки не будет своего превью.
Закончить акцию: `BUNDLES = []` и убрать `oldPrice` у курсов.

## Разработка
`npm i`, `npm run db:local`, `npm run dev`. Тест всего пути с моками Stripe и Telegram: `npm test`.
