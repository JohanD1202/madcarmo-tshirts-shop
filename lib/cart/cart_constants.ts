// El carrito se guarda en una clave por identidad (ver lib/auth/client_identity.ts:
// `identity` es el user.id autenticado, o GUEST_IDENTITY sin sesión) para
// que dos cuentas distintas en el mismo navegador nunca compartan carrito.
export function cartStorageKey(identity: string): string {
  return `madcarmo:cart:${identity}`
}

// El esquema actual de variantes solo registra disponibilidad (`available: boolean`),
// no una cantidad de inventario. Mientras no exista stock real por variante, se usa
// este tope como límite de cantidad por línea del carrito.
export const DEFAULT_VARIANT_STOCK = 10

// Envío gratis automático por valor de carrito (ver computeCartTotals en
// cart_utils.ts). Única fuente de verdad de este monto — reutilizado tanto
// por el cálculo real de envío como por el texto de la barra promocional
// (AnnouncementBar) para que nunca queden desincronizados.
export const FREE_SHIPPING_THRESHOLD = 250000
