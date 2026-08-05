// Formato real de orders.reference (ver set_orders_reference en
// 20260802000000_orders_payment_structure_improvement.sql): prefijo
// ORD- + secuencia numérica, NUNCA MDC- (ese prefijo ya lo usa
// tshirt.reference — ver comentario en esa misma migración). Compartido
// entre RastrearPedidoForm (validación en cliente) y el server component
// de /rastrear-pedido (validación defensiva si alguien edita el query
// param `ref` a mano) para no duplicar el patrón.
export const ORDER_REFERENCE_PATTERN = /^ORD-\d+$/i

export const ORDER_REFERENCE_EMPTY_ERROR = 'Debes ingresar un número de pedido.'
export const ORDER_REFERENCE_INVALID_FORMAT_ERROR = 'El número de pedido no tiene un formato válido.'
