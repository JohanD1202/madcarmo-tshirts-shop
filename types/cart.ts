import type { Size } from './database'

export type CartItem = {
  tshirtId: string
  variantId: string
  name: string
  color: string
  size: Size
  price: number
  image: string
  quantity: number
  stock: number
}

export type CartTotals = {
  itemCount: number
  subtotal: number
  total: number
}
