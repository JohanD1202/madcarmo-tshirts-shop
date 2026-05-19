export type Tshirt = {
  id: string
  name: string
  price: number
  description: string
  created_at: string
  image: TshirtImage[]
  tshirt_variants: TshirtVariant[]
}

export type TshirtImage = {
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
}

export type Size = 'S' | 'M' | 'L' | 'XL' | 'XXL'