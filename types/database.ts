export type Tshirt = {
  id: string
  name: string
  price: number
  description: string
  created_at: string
  category_id: string | null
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
  price: number
  description: string
  category_id: string
}

export type TshirtUpdate = Partial<{
  name: string
  price: number
  description: string
  category_id: string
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
