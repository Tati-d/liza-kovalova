import { PROGRAMS, BUNDLES, CURRENCY, findProgram, findBundle } from "./programs.js";
import { I18N } from "./i18n.js";

const app = document.getElementById("app");
const store = {
  get(k) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch {} }
};

function detectLang() {
  const saved = store.get("lang");
  if (saved === "ru" || saved === "uk") return saved;
  return "ru"; // основной язык сайта
}
let lang = detectLang();
const T = () => I18N[lang];

// Метки из ссылок в соцсетях (utm_*) — сохраняем до оплаты, чтобы видеть в Stripe, откуда покупки
const UTM_KEYS = ["utm_source", "utm_medium", "utm_campaign"];
(() => {
  const q = new URLSearchParams(location.search);
  if (UTM_KEYS.some((k) => q.has(k))) {
    try { sessionStorage.setItem("utm", JSON.stringify(Object.fromEntries(UTM_KEYS.map((k) => [k, q.get(k)])))); } catch {}
  }
})();
const utm = () => { try { return JSON.parse(sessionStorage.getItem("utm") || "{}"); } catch { return {}; } };

const inAppBrowser = /Instagram|FBAN|FBAV|FB_IAB|TikTok|musical_ly|BytedanceWebview/i.test(navigator.userAgent);

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
// Всегда «29 €»: uk-UA в Intl пишет «29 EUR»
const SYMBOL = { eur: "€", usd: "$", gbp: "£" };
const money = (cents) =>
  `${new Intl.NumberFormat(T().locale, { minimumFractionDigits: cents % 100 ? 2 : 0 }).format(cents / 100)}\u00a0${SYMBOL[CURRENCY] || CURRENCY.toUpperCase()}`;
const ARROW = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14M13 6l6 6-6 6"/></svg>`;
const BACK = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M19 12H5M11 18l-6-6 6-6"/></svg>`;
const PLAY = `<svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor"><path d="M8 5.5v13a1 1 0 0 0 1.5 .86l10.5 -6.5a1 1 0 0 0 0 -1.72l-10.5 -6.5A1 1 0 0 0 8 5.5z"/></svg>`;
const TG = `<svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor"><path d="M21.4 3.6 2.9 10.8c-1.1.4-1.1 1.9 0 2.2l4.6 1.4 1.8 5.5c.3.9 1.4 1.1 2 .5l2.6-2.5 4.8 3.5c.8.6 2 .2 2.2-.8l3.1-15.6c.2-1-.8-1.8-1.6-1.4ZM9.8 14.6l-.4 3.6-1.3-4 9.4-6.9-7.7 7.3Z"/></svg>`;
// Пункт результата: строка или [акцентная фраза, продолжение] — акцент выделяется жирным
const goal = (g) => (Array.isArray(g) ? `<b>${esc(g[0])}</b> — ${esc(g[1])}` : esc(g));
// Шаги «Як це працює»; в шаг «Оплата» — значки способов оплаты
function stepsHtml(how, withPay) {
  const t = T();
  const pay = `<span class="pay-info"><small>🔒 ${esc(t.secure)}</small><span class="pay"><span>Visa</span><span>Mastercard</span><span>Apple Pay</span><span>Google Pay</span></span></span>`;
  return `<ol class="steps">${how.map(([b, s], k) => `<li data-reveal data-d="${k}"><b>${esc(b)}</b><span>${esc(s)}</span>${withPay && k === 0 ? pay : ""}</li>`).join("")}</ol>`;
}

// Поддержка — WhatsApp Лизы с готовым текстом; юридические документы — страница Лизы в Canva (текст не меняем)
const WHATSAPP = "https://wa.me/4915560740296";
const LEGAL_URL = "https://dvb.my.canva.site/sl-imp-dat-social-liza";
const supportUrl = () => `${WHATSAPP}?text=${encodeURIComponent(T().supportText)}`;

// Ссылка «записаться»: для WhatsApp сразу подставляем текст сообщения на языке сайта
const contactUrl = (p, P) => (/wa\.me/.test(p.contact) && P.waText ? `${p.contact}?text=${encodeURIComponent(P.waText)}` : p.contact);

// Акция: старая цена зачёркнута, рядом новая и скидка в процентах
const priceRow = (p) =>
  `<div class="price-row"><s>${money(p.oldPrice)}</s><b>${money(p.price)}</b><span class="pill">−${Math.round((1 - p.price / p.oldPrice) * 100)}%</span></div>`;

// Названия курсов набора одной строкой: «Эффект модели, Шпагат — это легко, Базовый пилатес»
const bundleNames = (b) => b.includes.map((id) => T().programs[id].title.replace(/\s*\(.*\)$/, "").replace(/!$/, "")).join(", ");

// Блок акции над курсами: наборы — такие же карточки в линию, как курсы; слева — фото всего, что входит.
// Кнопка сразу ведёт в оплату, нажатие на карточку — на страницу набора (/basic, /vip)
function holidayHtml() {
  const t = T();
  return `<section class="section holiday" id="holiday">
    <div class="holiday-head" data-reveal><h2>${esc(t.saleTitle)}</h2><span class="holiday-until">${esc(t.saleUntil)}</span></div>
    <div class="minis">
      ${BUNDLES.map((b, i) => {
        const B = t.bundles[b.id];
        const photos = [...b.includes, ...(b.personal ? ["personal"] : [])].map((id) => findProgram(id).photo);
        return `<article class="mini bundle" data-href="/${b.id}" data-reveal data-d="${i}">
          <a class="mini-art bundle-art${photos.length > 3 ? " grid" : ""}" href="/${b.id}" data-link aria-label="${esc(B.title)}">
            ${photos.map((p) => `<span><img src="${esc(p.src)}" alt="" decoding="async" data-pos="${esc(p.pos)}"></span>`).join("")}
          </a>
          <div class="mini-body">
            <a class="mini-title" href="/${b.id}" data-link><span class="sale-badge">SALE</span><h3>${esc(B.title)}</h3></a>
            <small><b>${esc(B.sub)}</b><br>${esc(bundleNames(b))} · ${esc(B.meta)}</small>
            ${priceRow(b)}
            <div class="mini-row"><button class="btn sm" data-buy="${b.id}">${esc(t.saleCta)}</button></div>
          </div>
        </article>`;
      }).join("")}
    </div>
  </section>`;
}

const aura = (id) => `<div class="aura" data-aura="${id || ""}"><i></i><i></i><i></i></div>`;

// ---------- Страницы ----------

function homeView() {
  const t = T();
  return `
  <section class="hero has-photo">
    <figure class="hero-photo"><img src="/media/hero.jpg" alt="Liza Kovalova" width="1024" height="1280" fetchpriority="high" decoding="async"></figure>
    <div class="hero-text">
      <h1 data-reveal data-d="1">${t.heroTitle}</h1>
      <p class="push" data-reveal data-d="2">${esc(t.heroPush)}</p>
      <p class="text" data-reveal data-d="3">${esc(t.heroText)}</p>
    </div>
  </section>

  ${BUNDLES.length ? holidayHtml() : ""}

  <section class="section" id="programs">
    <div class="minis">
      ${PROGRAMS.map((p, i) => {
        const P = t.programs[p.id];
        return `<article class="mini" data-href="/p/${p.id}" data-reveal data-d="${i}">
          <a class="mini-art" href="/p/${p.id}" data-link data-vt="cover-${p.id}" aria-label="${esc(P.title)}">
            ${p.photo ? `<img src="${esc(p.photo.src)}" alt="" loading="lazy" decoding="async" data-pos="${esc(p.photo.pos)}">` : aura(p.id)}
          </a>
          <div class="mini-body">
            <a class="mini-title" href="/p/${p.id}" data-link>${p.oldPrice ? '<span class="sale-badge">SALE</span>' : ""}<h3 data-vt="title-${p.id}">${esc(P.title)}</h3></a>
            <small>${esc(P.meta)}</small>
            ${p.oldPrice ? priceRow(p) : ""}
            <div class="mini-row">
              ${p.contact
                ? `<a class="btn sm" href="${esc(contactUrl(p, P))}" target="_blank" rel="noopener">${esc(t.bookWa)}</a>`
                : `<button class="btn sm" data-buy="${p.id}">${esc(p.oldPrice ? t.saleCta : t.getAccess.replace("{price}", money(p.price)))}</button>`}
            </div>
          </div>
        </article>`;
      }).join("")}
    </div>
  </section>

  <section class="section two">
    <div>
      <h2 data-reveal>${esc(t.howTitle)}</h2>
    </div>
    ${stepsHtml(t.how, true)}
  </section>

  <section class="section faq">
    <h2 data-reveal>${esc(t.faqTitle)}</h2>
    <div data-reveal data-d="1">
      ${t.faq.map(([q, a]) => `<details><summary>${esc(q)}</summary><p>${esc(a)}</p></details>`).join("")}
    </div>
  </section>
  ${footer()}`;
}

// Фото или видео из тренировки: media в programs.js. Пока файла нет — красивая заглушка
function mediaBlock(p) {
  const t = T();
  const m = p.media;
  if (m?.type === "video") {
    // Видео с голосом — по нажатию, со звуком и кнопками; без голоса — само, беззвучно и по кругу
    const play = m.sound ? `controls preload="metadata"` : `autoplay muted loop preload="metadata"`;
    return `<figure class="media"><video src="${esc(m.src)}" ${m.poster ? `poster="${esc(m.poster)}"` : ""} ${play} playsinline></video></figure>`;
  }
  if (m?.type === "image") return `<figure class="media${m.tall ? " tall" : ""}"><img src="${esc(m.src)}" alt="" decoding="async"></figure>`;
  return `<figure class="media" data-reveal>${aura(p.id)}<span class="play">${PLAY}</span><figcaption>${esc(t.mediaSoon)}</figcaption></figure>`;
}

function programView(p) {
  const t = T();
  const P = t.programs[p.id];
  const i = PROGRAMS.indexOf(p);
  const cta = p.contact
    ? `<a class="btn" href="${esc(contactUrl(p, P))}" target="_blank" rel="noopener">${esc(P.cta)}<span class="ic">${ARROW}</span></a>`
    : `<button class="btn" data-buy="${p.id}">${esc(P.cta || t.buy)}<span class="ic">${ARROW}</span></button>`;
  const price = money(p.price || p.listPrice);
  // Пришли со страницы набора (/p/back?from=basic) — кнопка «Назад» ведёт обратно на набор, а не на главную
  const from = findBundle(new URLSearchParams(location.search).get("from"));
  return `
  <section class="p-hero" data-vt="cover-${p.id}">
    ${aura(p.id)}
    <a class="back" href="${from ? `/${from.id}` : "/"}" data-link>${BACK}${esc(from ? t.backToBundle : t.back)}</a>
    <div class="p-hero-in">
      <span class="kicker">0${i + 1}${P.tag ? ` · ${esc(P.tag)}` : ""}</span>
      <h1 data-vt="title-${p.id}">${esc(P.title)}</h1>
      <p class="short" data-reveal data-d="2">${esc(P.short)}${P.lead ? ` ${esc(P.lead)}` : ""}</p>
    </div>
  </section>
  <div class="p-body">
    ${p.contact
      ? `<div class="buy-inline with-note" data-reveal><div><small>${esc(P.priceNote)}</small><span class="price">${price}</span></div>${cta}</div>`
      : `<div class="buy-inline" data-reveal><div><small>${esc(t.access)}</small><span class="price">${price}</span></div>${cta}</div>`}
    ${mediaBlock(p)}
    ${p.contact ? "" : `<section>
      <h3 data-reveal>${esc(t.includedTitle)}</h3>
      <div class="panel" data-reveal data-d="1"><ul class="checks">${(P.features || t.features).map((f) => `<li>${esc(f)}</li>`).join("")}</ul></div>
    </section>`}
    ${p.reviews ? `<section>
      <h3 data-reveal>${esc(t.reviewsTitle)}</h3>
      <div class="reviews-box" data-reveal data-d="1">
        <div class="reviews">${[p.reviews, ...Array.from({ length: p.reviews }, (_, k) => k + 1), 1].map((n, k) => `<div class="rv"${k === 0 || k > p.reviews ? ' data-clone=""' : ""}><img src="/media/reviews/${p.id}-${n}.jpg" alt="" loading="${k < 3 || k > p.reviews ? "eager" : "lazy"}" decoding="async"></div>`).join("")}</div>
        <button type="button" class="rv-btn prev" data-rv="-1" aria-label="${esc(t.prev)}">${BACK}</button>
        <button type="button" class="rv-btn next" data-rv="1" aria-label="${esc(t.next)}">${ARROW}</button>
        <span class="rv-count">1 / ${p.reviews}</span>
        ${p.reviewsNote ? `<small class="rv-note">${esc(t.reviewsNote)}</small>` : ""}
      </div>
    </section>` : ""}
    ${P.aims ? `<section>
      <h3 data-reveal>${esc(P.aimsTitle)}</h3>
      <div class="aims">${P.aims.map(([emoji, title, text], k) => `<article class="aim" data-reveal data-d="${k % 2}">
        <span class="aim-ic" aria-hidden="true">${esc(emoji)}</span><h4>${esc(title)}</h4><p>${esc(text)}</p></article>`).join("")}</div>
    </section>` : ""}
    ${P.desc ? `<section class="intro">${P.desc.map((d, k) => `<p data-reveal data-d="${k}">${esc(d)}</p>`).join("")}</section>` : ""}
    ${P.goals ? `<section>
      <h3 data-reveal>${esc(P.goalsTitle || t.goalsTitle)}</h3>
      <ol class="goals">${P.goals.map((g, k) => `<li data-reveal data-d="${k}"><span>${goal(g)}</span></li>`).join("")}</ol>
    </section>` : ""}
    <section>
      <h3 data-reveal>${esc(P.howTitle || t.howTitle)}</h3>
      ${stepsHtml(P.how || t.how, !p.contact)}
    </section>
    ${!p.contact && inAppBrowser ? `<div class="hint" data-reveal>${esc(t.inApp)}</div>` : ""}
  </div>
  <div class="p-sticky away">
    <div class="ps-text"><small>0${i + 1}${P.tag ? ` · ${esc(P.tag)}` : ""}</small><b>${esc(P.title)}</b></div>
    ${p.contact
      ? `<a class="btn sm" href="${esc(contactUrl(p, P))}" target="_blank" rel="noopener">${esc(t.book)}</a>`
      : `<button class="btn sm" data-buy="${p.id}" aria-label="${esc(t.buyShort)} ${price}">${price}</button>`}
  </div>
  ${footer()}`;
}

// Страница набора (/basic, /vip): описание набора, оплата и карточки курсов, которые в него входят —
// каждая ведёт на страницу своего курса. В VIP ещё карточка индивидуальной тренировки (без ссылки:
// время выбирают в WhatsApp после оплаты)
function bundleView(b) {
  const t = T();
  const B = t.bundles[b.id];
  const price = money(b.price);
  const off = `−${Math.round((1 - b.price / b.oldPrice) * 100)}%`;
  const photo = (p) => `<img src="${esc(p.photo.src)}" alt="" loading="lazy" decoding="async" data-pos="${esc(p.photo.pos)}">`;
  const courses = b.includes.map(findProgram).map((p, i) => {
    const P = t.programs[p.id];
    return `<article class="mini" data-href="/p/${p.id}?from=${b.id}" data-reveal data-d="${i}">
      <a class="mini-art" href="/p/${p.id}?from=${b.id}" data-link aria-label="${esc(P.title)}">${photo(p)}</a>
      <div class="mini-body">
        <a class="mini-title" href="/p/${p.id}?from=${b.id}" data-link><h3>${esc(P.title)}</h3></a>
        <small>${esc(P.meta)}</small>
        <div class="mini-row"><a class="btn sm" href="/p/${p.id}?from=${b.id}" data-link>${esc(t.more)}</a></div>
      </div>
    </article>`;
  });
  if (b.personal) courses.push(`<article class="mini b-personal" data-reveal data-d="${courses.length}">
      <span class="mini-art">${photo(findProgram("personal"))}</span>
      <div class="mini-body"><h3>${esc(t.personalTitle)}</h3><small>${esc(t.bundlePersonalNote)}</small></div>
    </article>`);
  return `
  <section class="p-hero">
    ${aura(b.includes[0])}
    <a class="back" href="/" data-link>${BACK}${esc(t.back)}</a>
    <div class="p-hero-in">
      <span class="kicker">${esc(t.saleTitle)} · ${esc(t.saleUntil)}</span>
      <h1>${esc(B.title)}</h1>
      <p class="short" data-reveal data-d="2"><b>${esc(B.sub)}</b><br>${esc(B.desc)}</p>
    </div>
  </section>
  <div class="p-body">
    <div class="buy-inline sale" data-reveal><div><small><s>${money(b.oldPrice)}</s><span class="pill">${off}</span></small><span class="price">${price}</span></div>
      <button class="btn" data-buy="${b.id}">${esc(t.saleCta)}<span class="ic">${ARROW}</span></button></div>
    <section>
      <h3 data-reveal>${esc(t.bundleIncluded)}</h3>
      <div class="minis">${courses.join("")}</div>
    </section>
    <section>
      <h3 data-reveal>${esc(t.howTitle)}</h3>
      ${stepsHtml(b.personal ? [...t.bundleHow, t.bundleHowPersonal] : t.bundleHow, true)}
    </section>
    ${inAppBrowser ? `<div class="hint" data-reveal>${esc(t.inApp)}</div>` : ""}
  </div>
  <div class="p-sticky away">
    <div class="ps-text"><small>${esc(t.saleTitle)} · ${off}</small><b>${esc(B.title)}</b></div>
    <button class="btn sm" data-buy="${b.id}" aria-label="${esc(t.buyShort)} ${price}">${price}</button>
  </div>
  ${footer()}`;
}

function footer() {
  const t = T();
  return `<footer class="foot">
    <p class="big">Liza<br><em>Kovalova</em></p>
    <nav>
      <a href="https://www.instagram.com/liza_kovalova_/" target="_blank" rel="noopener">Instagram</a>
      <a href="${esc(supportUrl())}" target="_blank" rel="noopener">${esc(t.support)}</a>
    </nav>
    <a class="legal" href="${LEGAL_URL}" target="_blank" rel="noopener">Impressum · Datenschutz · AGB</a>
    <small>© ${new Date().getFullYear()} · ${esc(t.footer)}</small>
  </footer>`;
}

function doneCard(inner) {
  return `<section class="done">${aura()}<div class="done-card">${inner}<a class="link" href="/" data-link>${esc(T().back)}</a></div></section>`;
}
const CHECK = `<svg class="check" viewBox="0 0 84 84"><circle cx="42" cy="42" r="38"/><path d="M27 43l10 10 20-22"/></svg>`;

function successView(state) {
  const t = T();
  if (state.kind === "loading") return doneCard(`<div class="ring"></div><h1>${esc(t.checking)}</h1>`);
  if (state.kind === "pending") return doneCard(`<div class="ring"></div><h1>${esc(t.checking)}</h1><p>${esc(t.pendingText)}</p>`);
  if (state.kind === "demo") return doneCard(`${CHECK}<h1>${esc(t.demoTitle)}</h1><p>${esc(t.demoText)}</p>`);
  if (state.kind === "error") return doneCard(`<h1>${esc(t.errorTitle)}</h1><p>${esc(t.errorText)}</p>
    <a class="btn wide" href="${esc(supportUrl())}" target="_blank" rel="noopener">${esc(t.support)}<span class="ic">${ARROW}</span></a>`);
  if (state.kind === "bundle") return bundleDone(state);
  const P = t.programs[state.program];
  if (state.kind === "expired") return doneCard(`<h1>${esc(t.expiredTitle)}</h1><p>${esc(t.expiredText)}</p>
    ${P ? `<a class="btn wide" href="/p/${state.program}" data-link>${esc(P.cta || t.buy)}<span class="ic">${ARROW}</span></a>` : ""}`);
  const joined = state.kind === "joined";
  return doneCard(`${CHECK}
    ${P ? `<span class="tag">${esc(P.title)}</span>` : ""}
    <h1>${esc(joined ? t.boundTitle : t.readyTitle)}</h1>
    <p>${esc(joined ? t.boundText : t.readyText)}</p>
    ${joined ? "" : `<a class="btn wide" href="${esc(state.link)}" rel="noopener noreferrer">${esc(t.openTg)}<span class="ic">${TG}</span></a>`}`);
}

// После оплаты набора: ссылка в канал на каждый курс и запись на индивидуальную тренировку
function bundleDone(state) {
  const t = T();
  const B = t.bundles[state.bundle];
  const status = { joined: t.joinedShort, expired: t.expiredTitle, revoked: t.revokedShort };
  const rows = state.items.map((it) => `<li><b>${esc(t.programs[it.program]?.title || it.program)}</b>${it.status === "ready"
    ? `<a class="btn sm" href="${esc(it.link)}" rel="noopener noreferrer">${esc(t.openTg)}<span class="ic">${TG}</span></a>`
    : `<small>${esc(status[it.status] || "")}</small>`}</li>`).join("");
  // Та же ссылка, что у кнопки на карточке «Персональные тренировки»: WhatsApp Лизы с её готовым текстом
  const personal = PROGRAMS.find((p) => p.contact);
  const wa = personal ? contactUrl(personal, t.programs[personal.id]) : WHATSAPP;
  return doneCard(`${CHECK}
    ${B ? `<span class="tag">${esc(t.saleTitle)} ${esc(B.title)}</span>` : ""}
    <h1>${esc(t.readyTitle)}</h1>
    <p>${esc(t.bundleReadyText)}</p>
    <ul class="done-list">${rows}</ul>
    ${state.personal ? `<div class="done-personal"><b>${esc(t.personalTitle)}</b><p>${esc(t.personalText)}</p>
      <a class="btn wide" href="${esc(wa)}" target="_blank" rel="noopener">${esc(t.personalWa)}<span class="ic">${ARROW}</span></a></div>` : ""}`);
}

// ---------- Оплата и доступ ----------

let successState = { kind: "loading" };

async function loadAccess() {
  const q = new URLSearchParams(location.search);
  if (q.get("demo")) { successState = { kind: "demo" }; return draw(); }
  let sessionId = q.get("session_id");
  // Убираем id сессии из адресной строки, но помним его на случай обновления страницы
  if (sessionId) {
    try { sessionStorage.setItem("session_id", sessionId); } catch {}
    history.replaceState(null, "", "/success");
  } else {
    try { sessionId = sessionStorage.getItem("session_id"); } catch {}
  }
  if (!sessionId) { successState = { kind: "error" }; return draw(); }

  for (let attempt = 0; attempt < 20; attempt++) {
    try {
      const res = await fetch(`/api/access?session_id=${encodeURIComponent(sessionId)}`, { cache: "no-store" });
      const data = await res.json();
      if (res.status === 202) {
        if (successState.kind !== "pending") { successState = { kind: "pending" }; draw(); }
        await new Promise((r) => setTimeout(r, 2000));
        continue;
      }
      successState = !res.ok ? { kind: "error" }
        : data.items ? { kind: "bundle", bundle: data.bundle, personal: data.personal, items: data.items }
        : { kind: data.status, program: data.program, link: data.link };
    } catch {
      successState = { kind: "error" };
    }
    return draw();
  }
  successState = { kind: "error" };
  draw();
}

async function buy(btn) {
  btn.classList.add("loading");
  try {
    const res = await fetch("/api/checkout", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ program: btn.dataset.buy, lang, utm: utm() })
    });
    const data = await res.json();
    if (data.url) { location.href = data.url; return; }
    if (data.demo) { navigate(`/success?demo=1`); return; }
    throw new Error(data.error);
  } catch {
    toast(T().payError);
  }
  btn.classList.remove("loading");
}

function toast(text) {
  const el = document.getElementById("toast");
  el.textContent = text;
  el.classList.add("show");
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => el.classList.remove("show"), 3500);
}

// ---------- Роутер ----------

function currentView() {
  const path = location.pathname.replace(/\/+$/, "") || "/";
  const m = path.match(/^\/p\/([a-z]+)$/);
  const p = m && findProgram(m[1]);
  if (p) return { html: programView(p), title: `${T().programs[p.id].title} — Liza Kovalova` };
  const b = findBundle(path.slice(1));
  if (b) return { html: bundleView(b), title: `${T().saleTitle} ${T().bundles[b.id].title} — Liza Kovalova` };
  if (path === "/success") return { html: successView(successState), title: "Liza Kovalova" };
  return { html: homeView(), title: "Liza Kovalova" };
}

// scrollTop: куда прокрутить новую страницу — до того, как решать, какие блоки видны сразу
function draw(scrollTop) {
  const { html, title } = currentView();
  document.documentElement.lang = lang;
  document.title = title;
  app.innerHTML = html;
  if (scrollTop !== undefined) window.scrollTo({ top: scrollTop, behavior: "instant" });
  document.querySelectorAll(".lang button").forEach((b) => b.classList.toggle("on", b.dataset.lang === lang));
  // Стили задаём через CSSOM: CSP запрещает inline-атрибуты style
  app.querySelectorAll("[data-aura]").forEach((el) => {
    const p = findProgram(el.dataset.aura);
    if (p) p.aura.forEach((c, k) => el.style.setProperty(`--a${k + 1}`, c));
  });
  app.querySelectorAll("[data-d]").forEach((el) => el.style.setProperty("--d", el.dataset.d));
  app.querySelectorAll("img[data-pos]").forEach((el) => (el.style.objectPosition = el.dataset.pos));
  // Блоки, которые человек уже видел на этой странице, при возврате показываем сразу, без повторной анимации
  if (seenPages.has(location.pathname)) app.querySelectorAll("[data-reveal]").forEach((el) => el.classList.add("in"));
  seenPages.add(location.pathname);
  currentPath = location.pathname;
  observeReveal();
  watchBuybar();
  initReviews();
}

let barIo;
function watchBuybar() {
  barIo?.disconnect();
  const inline = app.querySelector(".buy-inline"), bar = app.querySelector(".p-sticky");
  if (!inline || !bar) return;
  barIo = new IntersectionObserver(([e]) => bar.classList.toggle("away", e.isIntersecting || e.boundingClientRect.top > 0));
  barIo.observe(inline);
}

function transition(update) {
  if (!document.startViewTransition || matchMedia("(prefers-reduced-motion: reduce)").matches) return update();
  document.startViewTransition(update);
}

// Где человек был на каждой странице: при возврате на главную («← Все курсы» или «назад» в браузере)
// открываем её там же, где он нажал на курс, а не с самого верха
const seenPages = new Set();
const scrollPos = {};
if ("scrollRestoration" in history) history.scrollRestoration = "manual";

function goTo(path) {
  transition(() => draw(path === "/" ? scrollPos["/"] || 0 : 0));
}

function navigate(href) {
  const url = new URL(href, location.origin);
  const samePage = url.pathname === location.pathname;
  scrollPos[location.pathname] = scrollY;
  history.pushState(null, "", url.pathname + url.search + url.hash);
  if (url.pathname === "/success") { successState = { kind: "loading" }; loadAccess(); }
  if (samePage) return transition(draw);
  goTo(url.pathname);
}

let io;
function observeReveal() {
  io?.disconnect();
  io = new IntersectionObserver((entries) => {
    for (const e of entries) if (e.isIntersecting) { e.target.classList.add("in"); io.unobserve(e.target); }
  }, { rootMargin: "0px 0px -8% 0px" });
  // То, что видно сразу при открытии, показываем мгновенно — без проявления и рывка в первый момент.
  // На это мгновение отключаем переходы: иначе браузер успевает «запомнить» блок скрытым и анимирует его
  app.classList.add("no-anim");
  const fold = innerHeight;
  app.querySelectorAll("[data-reveal]").forEach((el) => {
    if (el.classList.contains("in")) return;
    if (el.getBoundingClientRect().top < fold) el.classList.add("in");
    else io.observe(el);
  });
  requestAnimationFrame(() => requestAnimationFrame(() => app.classList.remove("no-anim")));
}

// Отзывы: лента со снапом, активная карточка по центру, высота — по самому длинному отзыву.
// Лента бесконечная: по краям — дубли последней и первой карточки (data-clone). Докрутив до дубля,
// незаметно перепрыгиваем на настоящую карточку, так что после 9-й вправо идёт 1-я.
function rvIndex(strip) {
  const mid = strip.scrollLeft + strip.clientWidth / 2;
  let i = 0, best = Infinity;
  [...strip.children].forEach((el, k) => {
    const d = Math.abs(el.offsetLeft + el.offsetWidth / 2 - mid);
    if (d < best) { best = d; i = k; }
  });
  return i;
}
function rvScrollTo(strip, i, behavior) {
  const el = strip.children[i];
  strip.scrollTo({ left: el.offsetLeft + el.offsetWidth / 2 - strip.clientWidth / 2, behavior });
}
function reviewsSync(strip) {
  const n = strip.children.length - 2;
  const i = rvIndex(strip);
  strip.parentElement.querySelector(".rv-count").textContent = `${((i - 1 + n) % n) + 1} / ${n}`;
  clearTimeout(strip.rvTimer);
  // Прокрутка остановилась на дубле — прыгаем на настоящую карточку
  strip.rvTimer = setTimeout(() => {
    const j = rvIndex(strip);
    if (j === 0) rvScrollTo(strip, n, "instant");
    else if (j === n + 1) rvScrollTo(strip, 1, "instant");
  }, 150);
}
function initReviews() {
  // Сразу после innerHTML прокрутка внутри view transition не применяется — ставим её следующей задачей
  const strips = [...app.querySelectorAll(".reviews")];
  if (strips.length) setTimeout(() => strips.forEach((strip) => rvScrollTo(strip, 1, "instant")), 0);
}
document.addEventListener("scroll", (e) => { if (e.target.classList?.contains("reviews")) reviewsSync(e.target); }, { capture: true, passive: true });
document.addEventListener("click", (e) => {
  const buyBtn = e.target.closest("[data-buy]");
  if (buyBtn) return buy(buyBtn);
  const rv = e.target.closest("[data-rv]");
  if (rv) {
    const strip = rv.parentElement.querySelector(".reviews");
    return rvScrollTo(strip, rvIndex(strip) + Number(rv.dataset.rv), "smooth");
  }
  const langBtn = e.target.closest(".lang button");
  if (langBtn) {
    lang = langBtn.dataset.lang;
    store.set("lang", lang);
    return transition(draw);
  }
  const link = e.target.closest("a[data-link]");
  if (link && !e.metaKey && !e.ctrlKey) {
    e.preventDefault();
    navigate(link.getAttribute("href"));
  }
  // Вся карточка курса или набора кликабельна. Клик по кнопке или ссылке внутри неё обрабатывает только сама кнопка
  // (покупка, WhatsApp) — переход на страницу курса не вызывается.
  const card = e.target.closest(".mini[data-href]");
  if (card && !e.target.closest("a, button") && !getSelection().toString()) navigate(card.dataset.href);
});
let currentPath = location.pathname;
window.addEventListener("popstate", () => {
  scrollPos[currentPath] = scrollY;
  goTo(location.pathname);
});

const bar = document.getElementById("bar");
const onScroll = () => bar.classList.toggle("solid", scrollY > 24);
addEventListener("scroll", onScroll, { passive: true });
onScroll();

// Ссылки для соцсетей: /basic и /vip открывают страницу набора, ?lang=uk или ?lang=ru задаёт язык
const langParam = new URLSearchParams(location.search).get("lang");
if (langParam === "uk" || langParam === "ru") { lang = langParam; store.set("lang", lang); }
draw();
if (location.pathname.startsWith("/success")) loadAccess();
