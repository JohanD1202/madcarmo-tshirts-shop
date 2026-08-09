import Link from 'next/link'

type PaginationProps = {
  totalPages: number
  currentPage: number
  buildHref: (page: number) => string
}

// Paginación server-rendered vía links numerados con searchParams — mismo
// patrón que ya usa app/admin/camisetas/page.tsx. Cada página solo trae
// `pageSize` filas (ver .range() en tshirts_datasource_impl.ts), nunca el
// catálogo completo.
export default function Pagination({ totalPages, currentPage, buildHref }: PaginationProps) {
  if (totalPages <= 1) return null

  return (
    <div className="flex items-center justify-center gap-2 mt-10">
      {Array.from({ length: totalPages }, (_, i) => i + 1).map((pageNumber) => (
        <Link
          key={pageNumber}
          href={buildHref(pageNumber)}
          className={`w-9 h-9 flex items-center justify-center rounded-lg text-sm transition ${
            pageNumber === currentPage ? 'bg-black text-white' : 'border dark:border-gray-700 hover:bg-gray-50 dark:hover:bg-gray-800'
          }`}
        >
          {pageNumber}
        </Link>
      ))}
    </div>
  )
}
