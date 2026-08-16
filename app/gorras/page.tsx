import type { Metadata } from 'next'
import { getPublicCapsPage } from '@/lib/services/caps_service'

export const revalidate = 60

export const metadata: Metadata = {
  title: 'Gorras',
  description: 'Gorras Madcarmo: muy pronto en la tienda.',
}

// Placeholder a propósito: la arquitectura de Gorras (base de datos, tipos,
// datasource/repositorio/servicio, ver lib/services/caps_service.ts) ya
// existe y esta página ya la consume de verdad — pero el catálogo público
// (grid, filtros, paginación) todavía no se implementa, igual que el CRUD de
// Admin (ver tarea). `total` hoy siempre es 0 (tabla `cap` vacía); una vez
// exista el CRUD de Admin, este placeholder se reemplaza por ProductGrid +
// Pagination (mismo patrón que app/hombre/page.tsx) sin tener que rehacer la
// ruta desde cero.
export default async function GorrasPage() {
  const { total } = await getPublicCapsPage({}, { page: 1, pageSize: 1 })

  return (
    <div className="max-w-7xl mx-auto px-6 sm:px-10 py-10">
      <h1 className="text-4xl">Gorras</h1>
      <p className="text-gray-700 dark:text-gray-300 mt-2 max-w-2xl">
        Estamos preparando esta colección. Muy pronto encontrarás acá nuestras gorras.
      </p>

      <div className="text-gray-400 dark:text-gray-500 py-16 text-center">
        {total > 0 ? 'Catálogo en preparación.' : 'Todavía no hay gorras publicadas.'}
      </div>
    </div>
  )
}
