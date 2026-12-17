// Единственный источник цен: сайт показывает их, сервер берёт их же при создании оплаты.
// price — в центах (999 = 9,99 €). accessDays — срок доступа к каналу с момента оплаты
// (null — без ограничения). contact — вместо оплаты кнопка ведёт в личные сообщения;
// listPrice — цена только для показа (такой курс через сайт не продаётся).
// photo — фото для карточки на главной (pos — какую часть кадра показывать в узкой карточке);
// media — фото или видео на странице курса (sound: true — видео с голосом, запускается по нажатию).
// media — фото или видео из тренировки (горизонтальное, 16:9): { type: "video", src: "/media/back.mp4", poster: "/media/back.jpg" }
// или { type: "image", src: "/media/back.jpg" } (tall: true — вертикальное фото, квадратный кадр); файлы кладутся в public/media/. Тексты — в i18n.js.
// reviews — число скриншотов отзывов в public/media/reviews/<id>-1.jpg … <id>-N.jpg (лента под «Что входит»);
// reviewsNote: true — подпись «Результаты индивидуальны» под лентой (когда среди отзывов есть фото до/после).
// oldPrice — зачёркнутая цена для акции (только для показа; убрать поле — акция с карточки исчезнет).
export const CURRENCY = "eur";

export const PROGRAMS = [
  { id: "back",    price: 999,  oldPrice: 3999, accessDays: 30,   aura: ["#e9c9b8", "#a8705c", "#f4e6dc"],
    photo: { src: "/media/back.jpg", pos: "40% 50%" },
    media: { type: "video", src: "/media/back.mp4", poster: "/media/back-poster.jpg", sound: true },
    reviews: 9 },
  { id: "splits",  price: 999,  oldPrice: 3999, accessDays: 30,   aura: ["#e8c6cf", "#94505f", "#f5e4e8"],
    photo: { src: "/media/splits.jpg", pos: "46% 50%" },
    media: { type: "video", src: "/media/splits.mp4", poster: "/media/splits-poster.jpg", sound: true },
    reviews: 6 },
  { id: "pilates", price: 999,  oldPrice: 3999, accessDays: 30,   aura: ["#d6ddd2", "#6f8a72", "#ebefe7"],
    photo: { src: "/media/pilates.jpg", pos: "44% 50%" },
    media: { type: "video", src: "/media/pilates.mp4", poster: "/media/pilates-poster.jpg", sound: true },
    reviews: 4, reviewsNote: true },
  { id: "personal", price: null, listPrice: 5000, contact: "https://wa.me/4915560740296", aura: ["#e6c3b0", "#7a4a3c", "#f2e2d8"],
    photo: { src: "/media/personal.jpg", pos: "50% 50%" },
    media: { type: "image", src: "/media/personal.jpg", tall: true } }
];

// Наборы акции Holiday Special: одна оплата открывает доступ ко всем курсам из includes
// (по заказу на каждый курс, срок — accessDays каждого курса). personal: true — в набор входит
// индивидуальная тренировка: после оплаты покупатель пишет Лизе в WhatsApp (срок personalDays).
// Чтобы закончить акцию, оставьте BUNDLES пустым и уберите oldPrice у курсов.
export const BUNDLES = [
  { id: "basic", price: 1900, oldPrice: 12000, includes: ["back", "splits", "pilates"] },
  { id: "vip",   price: 4900, oldPrice: 17000, includes: ["back", "splits", "pilates"], personal: true, personalDays: 30 }
];

export const findProgram = (id) => PROGRAMS.find((p) => p.id === id);
export const findBundle = (id) => BUNDLES.find((b) => b.id === id);
// То, что продаётся через Stripe: курс или набор
export const findOffer = (id) => findProgram(id) || findBundle(id);
