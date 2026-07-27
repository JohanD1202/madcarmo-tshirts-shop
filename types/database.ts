export type Gender = 'hombre' | 'mujer' | 'niños' | 'unisex'

export type Tshirt = {
  id: string
  name: string
  slug: string
  price: number
  description: string
  created_at: string
  category_id: string | null
  gender: Gender
  is_visible: boolean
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
  // Si se omite, el servicio lo genera desde `name` (ver lib/utils/slugify.ts).
  slug?: string
  price: number
  description: string
  category_id: string
  gender: Gender
}

export type TshirtUpdate = Partial<{
  name: string
  slug: string
  price: number
  description: string
  category_id: string
  gender: Gender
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
  display_order: number
  created_at: string
  updated_at: string
  // Solo poblado por getCategoriesWithCounts(); no existe como columna.
  tshirt_count?: number
}

export type CategoryInsert = {
  name: string
  // Si se omite, el servicio lo genera desde `name`.
  slug?: string
  meta_title?: string | null
  meta_description?: string | null
  display_order?: number
}

export type CategoryUpdate = Partial<{
  name: string
  slug: string
  meta_title: string | null
  meta_description: string | null
  display_order: number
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
// dos presente (garantizado por el CHECK en la base de datos).
export type PromotionTarget = {
  id: string
  promotion_id: string
  tshirt_id: string | null
  category_id: string | null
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
