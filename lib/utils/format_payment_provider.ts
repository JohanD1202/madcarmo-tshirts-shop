// "wompi" -> "Wompi". No traduce ni mapea proveedores conocidos (no hay
// ninguno hardcodeado): cualquier valor futuro (transferencia, contraentrega,
// mercado_pago...) se capitaliza igual, sin tocar este archivo. Compartido
// por la columna "Método de pago" del listado (OrdersTable) y el campo
// "Proveedor" del detalle (/admin/pedidos/[id]).
export function formatPaymentProvider(provider: string | null): string {
  if (!provider) return '—'
  return provider.charAt(0).toUpperCase() + provider.slice(1)
}
