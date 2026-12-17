-- Набор курсов (Holiday Special): одна оплата → по заказу на каждый курс набора.
-- id такого заказа — "<checkout session id>:<курс>", amount — сумма всей оплаты набора.
ALTER TABLE orders ADD COLUMN bundle TEXT;
