// Tipos e input compartidos entre BulkTshirtForm (cliente) y
// createTshirtsBulkAction (servidor). En un archivo aparte y SIN 'use
// server': un módulo con esa directiva solo puede exportar funciones async
// (server actions) — una constante como MAX_BULK_TSHIRTS o tipos con forma
// de objeto no encajan ahí.

// Mismo tope que enuncia el negocio para Carga Masiva: hasta 30 camisetas
// por operación. BulkTshirtForm corta la selección de imágenes principales
// en este mismo número antes de que el usuario llegue a "Guardar", y
// createTshirtsBulkAction lo vuelve a validar server-side.
export const MAX_BULK_TSHIRTS = 30

// stock viaja como string crudo (mismo criterio que el resto del borrador
// del cliente) — createTshirtsBulkAction lo valida/parsea con
// parseVariantStockInput antes de crear nada, igual que createTshirtAction.
export type BulkVariantInput = { color: string; size: string; stock: string }

export type BulkTshirtItemInput = {
  // Generado en el cliente (crypto.randomUUID()) al subir la imagen
  // principal — misma técnica que TshirtForm en modo creación: se usa como
  // ruta en Storage (tshirts/{id}/...) y luego como id definitivo de la fila.
  tshirtId: string
  name: string
  description: string
  // Urls ya subidas a Storage, en orden: la primera es la imagen principal
  // (sequence 0), el resto son adicionales.
  images: string[]
  // Ya resueltos en el cliente (BulkTshirtForm): si la tarjeta tiene un
  // override individual (ver DraftTshirtOverrides en BulkTshirtCard.tsx) se
  // usa ese valor, si no, el de "Configuración para todas las camisetas" —
  // la Server Function ya no necesita conocer esa distinción, solo valida y
  // aplica lo que llega por camiseta (igual de riguroso que antes, ver
  // createTshirtsBulkAction).
  price: number
  categoryIds: string[]
  genderIds: string[]
  tagIds: string[]
  variants: BulkVariantInput[]
  promotionId: string | null
  // Compartidos por todas las camisetas del lote (config global, ver
  // BulkGlobalConfigForm). Independientes entre sí. Opcionales a nivel de
  // tipo para no romper llamadas legadas sin el campo — createTshirtsBulkAction
  // asume isVisible=true / madeToOrder=false cuando faltan.
  isVisible?: boolean
  madeToOrder?: boolean
}

export type BulkCreateInput = {
  items: BulkTshirtItemInput[]
}
