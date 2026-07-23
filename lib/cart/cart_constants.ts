export const CART_STORAGE_KEY = 'madcarmo:cart'

// El esquema actual de variantes solo registra disponibilidad (`available: boolean`),
// no una cantidad de inventario. Mientras no exista stock real por variante, se usa
// este tope como límite de cantidad por línea del carrito.
export const DEFAULT_VARIANT_STOCK = 10
