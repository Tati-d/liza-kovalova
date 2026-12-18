import { CURRENCY, findProgram, findBundle, findOffer } from "../public/programs.js";
import { I18N } from "../public/i18n.js";
import { now, hmac, toHex, safeEqual, json } from "./util.js";
import { inviteFor, revokeAccess, notifyAdmins } from "./telegram.js";

const SIGNATURE_TOLERANCE = 300; // секунд

// Stripe API принимает form-urlencoded с вложенными ключами: a[b][0][c]=...
function form(obj, prefix = "", out = new URLSearchParams()) {
  for (const [k, v] of Object.entries(obj)) {
    if (v === undefined || v === null) continue;
    const key = prefix ? `${prefix}[${k}]` : k;
    if (typeof v === "object") form(v, key, out);
    else out.append(key, String(v));
  }
  return out;
}

async function stripe(env, method, path, body) {
  const res = await fetch(`${env.STRIPE_API || "https://api.stripe.com"}/v1/${path}`, {
    method,
    headers: {
      authorization: `Bearer ${env.STRIPE_SECRET_KEY}`,
      "content-type": "application/x-www-form-urlencoded"
    },
    body: body ? form(body) : undefined
  });
  const data = await res.json();
  if (!res.ok) throw new Error(`Stripe ${path}: ${data.error?.message || res.status}`);
  return data;
}

// POST /api/checkout { program, lang, utm } → { url } на страницу оплаты Stripe
export async function createCheckout(request, env) {
  if (!env.STRIPE_SECRET_KEY) return json({ demo: true });

  const body = await request.json().catch(() => ({}));
  // Курс или набор акции. Курсы без цены (персональные тренировки) не продаются через сайт
  const program = findOffer(body.program);
  if (!program || !program.price) return json({ error: "unknown_program" }, 400);
  const bundle = findBundle(program.id);
  const lang = body.lang === "uk" ? "uk" : "ru";
  const T = I18N[lang];
  const P = bundle ? T.bundles[program.id] : T.programs[program.id];
  const utm = typeof body.utm === "object" && body.utm ? body.utm : {};
  const clip = (v) => (typeof v === "string" ? v.slice(0, 100) : undefined);
  const metadata = {
    program: program.id,
    lang,
    utm_source: clip(utm.utm_source),
    utm_medium: clip(utm.utm_medium),
    utm_campaign: clip(utm.utm_campaign)
  };

  // Цена и продукт задаются только здесь, на сервере — клиент передаёт лишь id программы.
  const session = await stripe(env, "POST", "checkout/sessions", {
    mode: "payment",
    locale: "auto",
    line_items: [{
      quantity: 1,
      price_data: {
        currency: CURRENCY,
        unit_amount: program.price,
        product_data: bundle
          ? { name: `${T.saleTitle} ${P.title}`, description: P.stripeDescription }
          : { name: [P.title, P.tag].filter(Boolean).join(" — "), description: T.stripeDescription }
      }
    }],
    billing_address_collection: "auto",
    success_url: `${env.APP_URL}/success?session_id={CHECKOUT_SESSION_ID}`,
    cancel_url: bundle ? `${env.APP_URL}/${program.id}` : `${env.APP_URL}/p/${program.id}`,
    metadata,
    payment_intent_data: { metadata }
  });
  return json({ url: session.url });
}

// Заказы одной оплаты: у курса — один заказ с id сессии, у набора — по заказу на курс ("<id>:<курс>")
async function ordersOfSession(env, sessionId) {
  const { results } = await env.DB.prepare("SELECT * FROM orders WHERE id = ? OR (id > ? AND id < ?)")
    .bind(sessionId, `${sessionId}:`, `${sessionId};`).all();
  const order = (o) => findBundle(o.bundle)?.includes.indexOf(o.program) ?? 0;
  return results.sort((a, b) => order(a) - order(b));
}

// Сохраняет оплаченную сессию в заказы. Идемпотентно: повторный вызов ничего не меняет.
// Возвращает заказы этой оплаты (у набора — по одному на каждый курс).
export async function recordPaidSession(env, session) {
  if (session.payment_status !== "paid") return null;
  const offer = findOffer(session.metadata?.program);
  if (!offer) throw new Error(`session ${session.id} without known program`);
  const bundle = findBundle(offer.id);
  const courses = bundle ? bundle.includes.map(findProgram) : [offer];
  const created = session.created || now();
  const insert = `INSERT INTO orders (id, program, bundle, lang, amount, currency, email, payment_intent, status, access_until, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'paid', ?, ?) ON CONFLICT(id) DO NOTHING`;
  // Все заказы набора записываются одной транзакцией
  const results = await env.DB.batch(courses.map((p) => env.DB.prepare(insert).bind(
    bundle ? `${session.id}:${p.id}` : session.id, p.id, bundle?.id ?? null,
    session.metadata?.lang === "uk" ? "uk" : "ru",
    session.amount_total, session.currency, session.customer_details?.email || null,
    typeof session.payment_intent === "string" ? session.payment_intent : session.payment_intent?.id || null,
    p.accessDays ? created + p.accessDays * 86400 : null,
    now()
  )));
  const orders = await ordersOfSession(env, session.id);
  // Уведомляем один раз — когда заказы только что записаны (вебхук и страница успеха могут прийти оба)
  if (results.some((r) => r.meta.changes)) {
    const order = orders[0];
    const amount = `${(order.amount / 100).toFixed(2).replace(".", ",")} ${String(order.currency).toUpperCase()}`;
    const test = String(order.id).startsWith("cs_test_") ? " · ТЕСТ" : "";
    const what = bundle
      ? `Набор: ${I18N.ru.saleTitle} ${I18N.ru.bundles[bundle.id].title}\nКурсы: ${courses.map((p) => I18N.ru.programs[p.id].title).join(", ")}` +
        (bundle.personal ? `\n+ индивидуальная тренировка: покупатель напишет в WhatsApp, действует ${bundle.personalDays} дней` : "")
      : `Курс: ${I18N.ru.programs[order.program].title}`;
    await notifyAdmins(env, `💳 Новая оплата${test}\n${what}\nСумма: ${amount}\nEmail: ${order.email || "—"}`);
  }
  return orders;
}

// GET /api/access?session_id=cs_... → персональная ссылка в канал для оплатившего.
// session_id знает только покупатель: Stripe подставляет его в адрес страницы успеха.
// Проверяем оплату напрямую в Stripe, поэтому не зависим от того, дошёл ли уже webhook.
export async function getAccess(request, env) {
  const id = new URL(request.url).searchParams.get("session_id") || "";
  if (!/^cs_(test|live)_[A-Za-z0-9]{10,200}$/.test(id)) return json({ error: "bad_session" }, 400);
  if (!env.STRIPE_SECRET_KEY) return json({ error: "not_configured" }, 503);

  let orders = await ordersOfSession(env, id);
  if (!orders.length) {
    let session;
    try {
      session = await stripe(env, "GET", `checkout/sessions/${id}`);
    } catch {
      return json({ error: "not_found" }, 404);
    }
    if (session.payment_status !== "paid") return json({ status: "pending" }, 202);
    // Сессия из другой системы того же аккаунта Stripe (бронирование) — не наш заказ
    if (!findOffer(session.metadata?.program)) return json({ error: "not_found" }, 404);
    orders = await recordPaidSession(env, session);
  }
  if (orders.every((o) => o.status === "revoked")) return json({ status: "revoked" }, 403);

  // Набор: ссылка в канал на каждый курс
  const bundle = findBundle(orders[0].bundle);
  if (bundle) {
    const items = [];
    for (const o of orders) items.push({ program: o.program, ...(await inviteFor(env, o)) });
    return json({ bundle: bundle.id, personal: !!bundle.personal, items });
  }
  const order = orders[0];
  return json({ program: order.program, ...(await inviteFor(env, order)) });
}

// Проверка подписи Stripe-Signature: t=...,v1=...
export async function verifyStripeSignature(env, payload, header) {
  if (!header || !env.STRIPE_WEBHOOK_SECRET) return false;
  const parts = Object.groupBy(header.split(",").map((p) => p.split("=")), ([k]) => k);
  const t = Number(parts.t?.[0]?.[1]);
  const signatures = (parts.v1 || []).map(([, v]) => v);
  if (!t || !signatures.length || Math.abs(now() - t) > SIGNATURE_TOLERANCE) return false;
  const expected = toHex(await hmac(env.STRIPE_WEBHOOK_SECRET, `${t}.${payload}`));
  return signatures.some((s) => safeEqual(s, expected));
}

// POST /api/stripe/webhook
export async function stripeWebhook(request, env) {
  const payload = await request.text();
  if (!(await verifyStripeSignature(env, payload, request.headers.get("stripe-signature")))) {
    return json({ error: "bad_signature" }, 400);
  }
  const event = JSON.parse(payload);
  const fresh = await env.DB.prepare("INSERT INTO stripe_events (id, at) VALUES (?, ?) ON CONFLICT(id) DO NOTHING")
    .bind(event.id, now()).run();
  if (!fresh.meta.changes) return json({ ok: true, duplicate: true });

  try {
    const obj = event.data.object;
    switch (event.type) {
      case "checkout.session.completed":
      case "checkout.session.async_payment_succeeded":
        // Аккаунт Stripe общий с бронированием тренировок в студии: Stripe шлёт на наш вебхук
        // все оплаты аккаунта. Чужие сессии (без metadata.program) не наши — пропускаем молча
        // и отвечаем 200, иначе Stripe повторяет событие три дня и отключает вебхук.
        if (!findOffer(obj.metadata?.program)) {
          console.log(`stripe: session ${obj.id} without program metadata (not from the site), ignored`);
          break;
        }
        await recordPaidSession(env, obj);
        break;
      case "charge.refunded":
        // Частичный возврат доступ не отзывает, полный — отзывает.
        if (obj.refunded) await revokeByPaymentIntent(env, obj.payment_intent);
        break;
      case "charge.dispute.created":
        await revokeByPaymentIntent(env, obj.payment_intent);
        break;
    }
  } catch (e) {
    // Даём Stripe повторить доставку позже
    await env.DB.prepare("DELETE FROM stripe_events WHERE id = ?").bind(event.id).run();
    throw e;
  }
  return json({ ok: true });
}

// Возврат или спор закрывает доступ ко всем курсам оплаты (у набора их несколько)
async function revokeByPaymentIntent(env, paymentIntent) {
  if (!paymentIntent) return;
  const { results: orders } = await env.DB.prepare("SELECT * FROM orders WHERE payment_intent = ? AND status != 'revoked'")
    .bind(paymentIntent).all();
  if (!orders.length) return;
  // Сначала помечаем все заказы, потом убираем из каналов: иначе соседний заказ набора
  // в том же канале считался бы ещё действующим доступом
  await env.DB.batch(orders.map((o) => env.DB.prepare("UPDATE orders SET status = 'revoked' WHERE id = ?").bind(o.id)));
  for (const o of orders) await revokeAccess(env, o);
  const order = orders[0];
  const test = String(order.id).startsWith("cs_test_") ? " · ТЕСТ" : "";
  const what = order.bundle
    ? `Набор: ${I18N.ru.saleTitle} ${I18N.ru.bundles[order.bundle]?.title || order.bundle}\nКурсы: ${orders.map((o) => I18N.ru.programs[o.program].title).join(", ")}`
    : `Курс: ${I18N.ru.programs[order.program].title}`;
  const tg = orders.find((o) => o.tg_user_id);
  await notifyAdmins(env, `↩️ Возврат или спор по оплате${test}\n${what}\nEmail: ${order.email || "—"}${tg?.tg_username ? `\n@${tg.tg_username}` : ""}\nДоступ закрыт${tg ? ", участник удалён из группы" : ""}`);
}
