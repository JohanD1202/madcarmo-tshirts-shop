import { Tshirt, TshirtInsert } from "@/types/database"

export interface TshirtsDatasource {
  getAllTshirts(): Promise<Tshirt[]>
  getTshirtById(id: string): Promise<Tshirt | null>
  createTshirt(product: TshirtInsert): Promise<Tshirt>
  updateTshirt(id: string, updates: Partial<Tshirt>): Promise<Tshirt>
  deleteTshirt(id: string): Promise<void>
}