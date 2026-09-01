import { FREE_SHIPPING_THRESHOLD } from '@/lib/cart/cart_constants'

// ============================================================
// Configuración de envíos — fase actual: TARIFA MANUAL
// ============================================================
// Única fuente de verdad (lado cliente / vista previa del checkout) de los
// valores de la regla comercial de envíos. El "motor" (resolveShipping, ver
// shipping_engine.ts) recibe estos valores como DATOS: no hay ningún número
// de envío repartido por componentes ni por páginas.
//
// Estos valores DEBEN coincidir con los de la tabla `shipping_settings` /
// `shipping_free_cities` que usa prepare_wompi_payment de forma autoritativa
// al cobrar (ver 20261006000000_shipping_cost_rules.sql). El checkout solo
// los usa para MOSTRAR la tarifa antes de pagar — el servidor la vuelve a
// resolver desde cero, igual criterio que la vista previa del cupón.
//
// Migración futura (sin tocar Checkout / carrito / creación de órdenes /
// flujo de pago): basta con que `resolveShipping` deje de leer estas
// constantes y pase a leer una tarifa por ciudad, o a llamar a una API de
// transportadora. La UI ya consume solo el resultado abstracto (ShippingQuote).

// Re-exportado para que todo lo relacionado con envíos entre por este módulo,
// aunque el umbral siga viviendo en cart_constants (lo comparte con la barra
// promocional del header — nunca debe quedar desincronizado).
export { FREE_SHIPPING_THRESHOLD }

// Tarifa estándar para cualquier ciudad ofertada sin envío gratis.
export const STANDARD_SHIPPING_COST = 20000

// Ciudades / zonas con envío gratis SIEMPRE, sin importar el valor del
// pedido. `key` = nombre del municipio ya normalizado (ver normalizeCityName):
// el match nunca depende de mayúsculas/tildes ("Tuluá" / "Tulua" / "TULUA").
// `label` / `department` son solo para trazabilidad y administración futura.
export type FreeShippingCity = { key: string; label: string; department: string }

export const FREE_SHIPPING_CITIES: FreeShippingCity[] = [
  { key: 'tulua', label: 'Tuluá', department: 'Valle del Cauca' },
]
