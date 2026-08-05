// Formato real de orders.reference (ver set_orders_reference en
// 20260802000000_orders_payment_structure_improvement.sql): prefijo
// ORD- + secuencia numérica, NUNCA MDC- (ese prefijo ya lo usa
// tshirt.reference — ver comentario en esa misma migración). Compartido
// entre RastrearPedidoForm (validación instantánea en cliente) y
// trackOrderAction (validación defensiva del lado servidor, ya que la
// Server Action es invocable directamente) para no duplicar el patrón.
export const ORDER_REFERENCE_PATTERN = /^ORD-\d+$/i

export const ORDER_REFERENCE_EMPTY_ERROR = 'Debes ingresar un número de pedido.'
export const ORDER_REFERENCE_INVALID_FORMAT_ERROR = 'El número de pedido no tiene un formato válido.'
export const CUSTOMER_DOCUMENT_EMPTY_ERROR = 'Debes ingresar la cédula del comprador.'

// Referencia Y cédula deben coincidir (ver get_order_tracking en
// 20260805010000_public_order_tracking_require_document.sql). Un solo
// mensaje para "no existe" y "existe pero la cédula no coincide" — nunca
// se indica cuál de los dos datos fue el incorrecto.
export const ORDER_TRACKING_NOT_FOUND_ERROR = 'No encontramos un pedido con esos datos.'
export const ORDER_TRACKING_UNEXPECTED_ERROR = 'Ocurrió un error al consultar el pedido. Intenta nuevamente.'
