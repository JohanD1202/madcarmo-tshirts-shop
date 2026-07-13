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
  name: string
  price: number
  description: string
  category_id?: string | null
}

export type TshirtUpdate = Partial<{
  name: string
  price: number
  description: string
  category_id: string | null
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
