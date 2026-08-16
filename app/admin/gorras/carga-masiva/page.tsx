import Link from 'next/link'
import { ArrowLeft } from 'lucide-react'
import { getGenders } from '@/lib/services/genders_service'
import { sanitizeReturnTo } from '@/lib/utils/return_to'
import BulkCapForm from '@/components/admin/BulkCapForm'

// "Carga Masiva" de gorras — mismo rol que CargaMasivaCamisetasPage.
export default async function CargaMasivaGorrasPage({
  searchParams,
}: {
  searchParams: Promise<{ from?: string }>
}) {
  const sp = await searchParams
  const returnTo = sanitizeReturnTo(sp.from, '/admin/gorras')

  const genders = await getGenders()

  return (
    <div className="max-w-4xl">
      <Link
        href={returnTo}
        className="inline-flex items-center gap-1 text-sm text-gray-500 dark:text-gray-400 hover:text-black dark:hover:text-gray-100 transition mb-4"
      >
        <ArrowLeft size={14} />
        Volver a la lista
      </Link>
      <h1 className="text-2xl font-semibold mb-2">Carga masiva de gorras</h1>
      <p className="text-sm text-gray-500 dark:text-gray-400 mb-8">
        Crea hasta 30 gorras a la vez a partir de sus imágenes principales. Nombre, descripción, precio, género e
        imágenes se editan por gorra — usa &quot;Aplicar a todas&quot; para copiar un mismo precio/género a varias de
        una vez.
      </p>
      <BulkCapForm genders={genders} returnTo={returnTo} />
    </div>
  )
}
