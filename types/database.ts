export type Gender = {
  id: string
  slug: string
  name: string
  display_order: number
}

export type Tag = {
  id: string
  name: string
  slug: string
  // Controla el orden de aparición en el dropdown del header y en los
  // filtros de tienda (ver tags_service.ts). UNIQUE en base de datos.
  display_order: number
  created_at: string
  // Solo poblado por getTagsWithCounts(); no existe como columna.
  tshirt_count?: number
}

export type TagInsert = {
  name: string
  // Siempre generado por el servicio al crear (ver tags_service.ts).
  slug?: string
  // Obligatorio (a diferencia de category_ids en TshirtInsert): una
  // etiqueta debe pertenecer a >= 1 categoría, para evitar combinaciones
  // sin sentido (ej. categoría "Weed Urbano" + tag "Rock") al asignarla a
  // una camiseta. Ver category_tags en
  // 20260729000003_category_tags.sql.
  category_ids: string[]
  // Nota: display_order NO es parte del input — se asigna automáticamente
  // al final del listado (ver getNextDisplayOrder) y solo se modifica desde
  // el drag & drop de /admin/etiquetas (reorderTags), nunca a mano.
}

export type TagUpdate = Partial<{
  name: string
  slug: string
  category_ids: string[]
}>

export type Tshirt = {
  id: string
  name: string
  slug: string
  // Identificador corto autogenerado por el sistema (MDC-0001...).
  // Protegido a nivel de base de datos (ver
  // supabase/migrations/20260730000000_tshirt_reference_auto_generation.sql):
  // nunca forma parte de TshirtInsert/TshirtUpdate a propósito, para que no
  // haya forma de compilar código que intente asignarlo o modificarlo.
  reference: string
  price: number
  description: string
  created_at: string
  categories: Category[]
  genders: Gender[]
  // A diferencia de categories/genders (obligatorias, >= 1), tags es
  // opcional: una camiseta puede tener cero etiquetas.
  tags: Tag[]
  is_visible: boolean
  meta_title: string | null
  meta_description: string | null
  // Si es true, slug/meta_title/meta_description se regeneran automáticamente
  // desde `name` (ver lib/services/tshirts_service.ts). Se apaga solo al
  // editar SEO manualmente desde el panel "Modificar SEO".
  seo_auto: boolean
  // Orden manual del catálogo en /admin/camisetas (drag & drop). No editable
  // directamente — solo vía reorderTshirtsSubset/moveTshirtToPosition (ver
  // lib/services/tshirts_service.ts).
  display_order: number
  image: TshirtImage[]
  tshirt_variants: TshirtVariant[]
}

export type TshirtImage = {
  id: string
  tshirt_id: string
  url: string
  sequence: number
}

export type TshirtVariant = {
  id: string
  tshirt_id: string
  color: string
  size: Size
  available: boolean
}

export type TshirtInsert = {
  // Generado en el cliente antes de subir la imagen a Storage, para poder
  // usar la ruta definitiva `tshirts/{id}/...` sin depender del default de la DB.
  id?: string
  name: string
  // Siempre generados por el servicio al crear (ver tshirts_service.ts);
  // opcionales solo a nivel de tipo porque el repositorio no los exige.
  slug?: string
  meta_title?: string | null
  meta_description?: string | null
  seo_auto?: boolean
  price: number
  description: string
  category_ids: string[]
  gender_ids: string[]
  // Opcional (a diferencia de category_ids/gender_ids): una camiseta puede
  // crearse sin etiquetas.
  tag_ids?: string[]
  // Siempre generado por el servicio al crear (getNextDisplayOrder, ver
  // tshirts_service.ts) — nunca a mano, igual que en CategoryInsert/TagInsert.
  display_order?: number
}

export type TshirtUpdate = Partial<{
  name: string
  slug: string
  meta_title: string | null
  meta_description: string | null
  seo_auto: boolean
  price: number
  description: string
  category_ids: string[]
  gender_ids: string[]
  tag_ids: string[]
  is_visible: boolean
}>

export type TshirtVariantInsert = {
  tshirt_id: string
  color: string
  size: Size
  available: boolean
}

export type Category = {
  id: string
  name: string
  slug: string
  active: boolean
  meta_title: string | null
  meta_description: string | null
  // Mismo contrato que Tshirt.seo_auto (ver categories_service.ts).
  seo_auto: boolean
  display_order: number
  created_at: string
  updated_at: string
  // Solo poblado por getCategoriesWithCounts(); no existe como columna.
  tshirt_count?: number
}

export type CategoryInsert = {
  name: string
  // Siempre generados por el servicio al crear (ver categories_service.ts).
  slug?: string
  meta_title?: string | null
  meta_description?: string | null
  seo_auto?: boolean
  // Nota: display_order NO es parte del input — se asigna automáticamente
  // al final del listado (ver getNextDisplayOrder) y solo se modifica desde
  // el drag & drop de /admin/categorias (reorderCategories), nunca a mano.
}

export type CategoryUpdate = Partial<{
  name: string
  slug: string
  meta_title: string | null
  meta_description: string | null
  seo_auto: boolean
  active: boolean
}>

export type PromotionDiscountType = 'percentage' | 'fixed_amount' | 'free_shipping'

export type Promotion = {
  id: string
  name: string
  description: string | null
  discount_type: PromotionDiscountType
  discount_value: number
  starts_at: string | null
  ends_at: string | null
  active: boolean
  created_at: string
}

export type PromotionInsert = {
  name: string
  description?: string | null
  discount_type: PromotionDiscountType
  discount_value: number
  starts_at?: string | null
  ends_at?: string | null
}

export type PromotionUpdate = Partial<{
  name: string
  description: string | null
  discount_type: PromotionDiscountType
  discount_value: number
  starts_at: string | null
  ends_at: string | null
  active: boolean
}>

// Fila de promotion_products: objetivo polimórfico, exactamente uno de los
// tres presente (garantizado por el CHECK en la base de datos).
export type PromotionTarget = {
  id: string
  promotion_id: string
  tshirt_id: string | null
  category_id: string | null
  tag_id: string | null
}

export type Size = 'S' | 'M' | 'L' | 'XL' | 'XXL'

// Mismos valores que el CHECK de profiles.document_type / orders.recipient_document_type.
export type DocumentType = 'CC' | 'CE' | 'NIT' | 'PPT' | 'PA'

export type Profile = {
  id: string
  role: 'customer' | 'admin'
  address: string | null
  phone: string | null
  first_name: string | null
  second_name: string | null
  last_name: string | null
  second_last_name: string | null
  document_type: DocumentType | null
  document_number: string | null
}

export type ProfileUpdate = Partial<{
  first_name: string
  second_name: string | null
  last_name: string
  second_last_name: string | null
  document_type: DocumentType | null
  document_number: string | null
}>

// Mismos valores que el CHECK de order_status_history.status (ver
// 20260726150000_checkout_database_refactor.sql). 'pending' es el status
// inicial de todo pedido nuevo, antes de que exista pago confirmado.
export type OrderStatus = 'pending' | 'confirmed' | 'shipped' | 'delivered' | 'cancelled'

// Payload de inserción para orders. `reference` NO es parte de este tipo a
// propósito (igual que Tshirt.reference): la genera exclusivamente el
// trigger orders_set_reference (ver
// 20260802000000_orders_payment_structure_improvement.sql), nunca el
// cliente. `shipping_cost`/`currency` tampoco se envían: shipping_cost
// queda NULL (sin lógica de tarifas todavía) y currency usa el DEFAULT
// 'COP' de la base de datos.
export type OrderInsert = {
  profile_id: string
  recipient_name: string
  recipient_document_type: DocumentType | null
  recipient_document_number: string | null
  shipping_department: string
  shipping_city: string
  shipping_address: string
  shipping_complement: string | null
  shipping_notes: string | null
  shipping_phone: string
  customer_name: string
  customer_document: string
  customer_phone: string
  subtotal: number
  discount: number
  shipping_cost: null
  total: number
  status: OrderStatus
}

export type Order = OrderInsert & {
  id: string
  reference: string
}

// Snapshot del producto comprado al momento de la compra (ver
// 20260726150000_checkout_database_refactor.sql /
// 20260802000000_orders_payment_structure_improvement.sql). variant_id
// identifica la variante real comprada (color + talla); product_id es el
// vínculo vivo al producto (tshirt), nulo si se elimina después — el
// historial de la compra sigue viviendo en las columnas congeladas
// (product_name/color/size/image_url/unit_price), no en estos vínculos.
export type OrderItemInsert = {
  order_id: string
  variant_id: string
  product_id: string
  quantity: number
  unit_price: number
  product_name: string
  color: string
  size: Size
  image_url: string
}
