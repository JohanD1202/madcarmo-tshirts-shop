// ============================================================
// "Carrito abandonado" — ventana de expiración (única fuente de verdad)
// ============================================================
// El carrito de Madcarmo es 100% client-side (localStorage, ver
// lib/cart/cart_storage.ts) — no hay tabla ni sesión server-side de
// "carrito". El PRIMER (y único) rastro server-side de que alguien intentó
// comprar es `payment_attempts`: se crea al pulsar "Pagar"
// (prepare_wompi_payment) con un snapshot ya preciado del checkout
// (checkout_payload, incluye customer_email/name/phone). El pedido real
// (`orders`) solo nace cuando Wompi aprueba (finalize_wompi_payment_attempt)
// y entonces payment_attempts.order_id queda poblado.
//
// DEFINICIÓN TÉCNICA DE "CARRITO ABANDONADO":
//   Una identidad (profile_id, o email normalizado del checkout_payload si
//   no hay cuenta) que tiene AL MENOS un payment_attempts con
//   order_id IS NULL y status <> 'approved', cuyo `updated_at` es más
//   antiguo que ABANDONED_CART_STALE_AFTER_HOURS, y que NO tiene ningún
//   pedido no cancelado ni ningún intento aprobado (si compró alguna vez,
//   deja de ser "carrito abandonado").
//
//   - carrito activo   -> payment_attempts reciente (< ventana), no aparece
//   - carrito abandonado -> payment_attempts viejo (>= ventana), sin compra
//   - carrito -> compra -> la identidad tiene order/approved, no aparece
//
// VENTANA (por qué 24 h):
//   La reserva de stock de un intento vive solo 15 min
//   (stock_reservation_settings.reservation_minutes) — pasado ese tiempo el
//   intento ya no puede convertirse "solo" en compra sin rehacer el
//   checkout. 24 h es cómodamente mayor que eso (la persona claramente ya
//   no está a mitad del pago) y suficientemente reciente para que un
//   recordatorio siga siendo relevante. Es un valor de negocio, no técnico:
//   se cambia acá y en ningún otro sitio (la RPC admin_list_customers lo
//   recibe como parámetro p_abandoned_after_hours; su DEFAULT 24 es solo un
//   respaldo — el valor efectivo siempre sale de esta constante).
//
// updated_at COMO SEÑAL DE INACTIVIDAD (auditado contra el esquema real):
//   payment_attempts.updated_at lo pone NOW() al INSERT (prepare_wompi_payment)
//   y el trigger set_payment_attempts_updated_at en CADA UPDATE. Los ÚNICOS
//   writers de la tabla son prepare_wompi_payment (INSERT) y
//   finalize_wompi_payment_attempt (UPDATE por cada evento de Wompi, incluido
//   PENDING). release_expired_stock_reservations y cualquier otro job de
//   fondo operan sobre stock_reservations, NUNCA sobre payment_attempts.
//   -> updated_at = último evento REAL del embudo de pago de ese intento.
//   "updated_at < NOW() - ventana" NO puede dar un falso positivo por una
//   actualización interna del sistema. El único matiz: un evento PENDING
//   tardío de Wompi reinicia la ventana (falso NEGATIVO leve: la persona
//   tarda un poco más en contar como abandonada), nunca al revés.
//
// CARRITOS ANÓNIMOS SIN EMAIL:
//   No existen en esta capa. prepare_wompi_payment exige customer_email, así
//   que TODO payment_attempts tiene email. Un carrito que nunca llegó al
//   paso "Pagar" solo vive en localStorage del navegador y no deja rastro
//   server-side: es, por diseño, invisible para este filtro.
// ============================================================

export const ABANDONED_CART_STALE_AFTER_HOURS = 24

// ============================================================
// Ventanas de los pipelines de recuperación -> MailerLite
// ============================================================
// SEPARADAS de ABANDONED_CART_STALE_AFTER_HOURS a propósito: esa constante
// alimenta Admin -> Clientes (admin_list_customers / admin_customer_detail)
// y NO debe cambiar. Estas dos solo las consume el barrido de
// /api/cron/abandoned-carts. En ambos casos MailerLite añade además su
// propia espera configurada en la automatización (hoy: 1 h) antes de enviar
// el correo — la ventana de acá es "cuándo Madcarmo considera el embudo
// frío y se lo pasa a MailerLite", no "cuándo llega el correo".

// "Pago Abandonado" (trigger abandoned_checkout): antigüedad mínima de un
// payment_attempts no convertido antes de mandarlo a MailerLite.
export const ABANDONED_PAYMENT_MAILERLITE_AFTER_HOURS = 1

// "Carrito Abandonado" (trigger abandoned_cart): inactividad mínima de un
// public.carts `active` de usuario autenticado (sobre last_activity_at)
// antes de mandarlo a MailerLite.
export const ABANDONED_CART_MAILERLITE_AFTER_MINUTES = 60
