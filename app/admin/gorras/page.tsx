import Link from 'next/link'
import { Layers, Plus } from 'lucide-react'
import { getAdminCapsPage, getCapOrderRanks } from '@/lib/services/caps_service'
import { getGenders } from '@/lib/services/genders_service'
import AdminCapsFilterForm from '@/components/admin/AdminCapsFilterForm'
import AdminMobileActionsFab from '@/components/admin/AdminMobileActionsFab'
import CapList from '@/components/admin/CapList'

const PAGE_SIZE = 20

function toArray(value: string | string[] | undefined): string[] {
  if (Array.isArray(value)) return value
  return value ? [value] : []
}

function buildPageHref(current: Record<string, string | string[] | undefined>, page: number): string {
  const params = new URLSearchParams()

  for (const [key, value] of Object.entries(current)) {
    if (Array.isArray(value)) {
      value.forEach((v) => params.append(key, v))
    } else if (value) {
      params.set(key, value)
    }
  }
  params.set('page', String(page))

  return `/admin/gorras?${params.toString()}`
}

// Mismo layout que AdminCamisetasPage — ver ese componente para el
// razonamiento completo. Sin filtro de colección/etiquetas/Sale (Gorras no
// los tiene): por ahora género es el único filtro, además del buscador.
export default async function AdminGorrasPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>
}) {
  const sp = await searchParams
  const q = typeof sp.q === 'string' ? sp.q : ''
  const genderIds = toArray(sp.gender)
  const madeToOrder = sp.made_to_order === '1'
  const page = Math.max(1, Number(sp.page) || 1)

  const [{ items: gorras, total }, genders, ranks] = await Promise.all([
    getAdminCapsPage(
      {
        search: q || undefined,
        genderIds: genderIds.length ? genderIds : undefined,
        madeToOrder: madeToOrder || undefined,
      },
      { page, pageSize: PAGE_SIZE }
    ),
    getGenders(),
    getCapOrderRanks(),
  ])

  const ranksById = Object.fromEntries(ranks)
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE))
  const currentParams = {
    q,
    gender: genderIds,
    made_to_order: madeToOrder ? '1' : '',
  }
  const listHref = buildPageHref(currentParams, page)
  const fromParam = encodeURIComponent(listHref)

  return (
    <div>
      <div className="flex items-center justify-between mb-8">
        <h1 className="text-2xl font-semibold">Gorras</h1>
        <div className="hidden md:flex items-center gap-3">
          <Link
            href={`/admin/gorras/carga-masiva?from=${fromParam}`}
            className="flex items-center gap-2 border dark:border-gray-700 px-4 py-2 rounded-lg text-sm hover:border-black dark:hover:border-gray-300 transition"
          >
            <Layers size={16} />
            Carga masiva
          </Link>
          <Link
            href={`/admin/gorras/nueva?from=${fromParam}`}
            className="flex items-center gap-2 bg-black text-white px-4 py-2 rounded-lg text-sm hover:bg-gray-800 transition"
          >
            <Plus size={16} />
            Nueva gorra
          </Link>
        </div>
      </div>

      <AdminMobileActionsFab
        actions={[
          { href: `/admin/gorras/carga-masiva?from=${fromParam}`, label: 'Carga masiva', icon: 'layers' },
          { href: `/admin/gorras/nueva?from=${fromParam}`, label: 'Nueva gorra', icon: 'plus' },
        ]}
      />

      <AdminCapsFilterForm
        genders={genders}
        initialQuery={q}
        initialGenderIds={genderIds}
        initialMadeToOrder={madeToOrder}
      />

      {gorras.length === 0 ? (
        <div className="bg-white dark:bg-gray-900 rounded-2xl border dark:border-gray-800 px-6 py-12 text-center text-gray-400 dark:text-gray-500">
          No hay gorras que coincidan con estos filtros
        </div>
      ) : (
        <>
          <CapList
            caps={gorras}
            ranksById={ranksById}
            totalCount={ranks.size}
            fromParam={fromParam}
          />

          {totalPages > 1 && (
            <div className="flex items-center justify-center gap-2 mt-6">
              {Array.from({ length: totalPages }, (_, i) => i + 1).map((pageNumber) => (
                <Link
                  key={pageNumber}
                  href={buildPageHref(currentParams, pageNumber)}
                  className={`w-9 h-9 flex items-center justify-center rounded-lg text-sm transition ${
                    pageNumber === page ? 'bg-black text-white' : 'border dark:border-gray-700 hover:bg-gray-50 dark:hover:bg-gray-800'
                  }`}
                >
                  {pageNumber}
                </Link>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  )
}
