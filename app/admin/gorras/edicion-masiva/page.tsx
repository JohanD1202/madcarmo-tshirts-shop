import Link from 'next/link'
import { notFound } from 'next/navigation'
import { ArrowLeft } from 'lucide-react'
import { getCap } from '@/lib/services/caps_service'
import { getGenders } from '@/lib/services/genders_service'
import { sanitizeReturnTo } from '@/lib/utils/return_to'
import BulkEditCapForm from '@/components/admin/BulkEditCapForm'
import type { Cap } from '@/types/database'

// "Edición Masiva" de gorras — mismo rol que EdicionMasivaCamisetasPage.
export default async function EdicionMasivaGorrasPage({
  searchParams,
}: {
  searchParams: Promise<{ ids?: string; from?: string }>
}) {
  const sp = await searchParams
  const returnTo = sanitizeReturnTo(sp.from, '/admin/gorras')
  const ids = Array.from(new Set((sp.ids ?? '').split(',').map((id) => id.trim()).filter(Boolean)))

  if (ids.length === 0) notFound()

  const [capResults, genders] = await Promise.all([
    Promise.all(ids.map((id) => getCap(id))),
    getGenders(),
  ])

  const caps = capResults.filter((cap): cap is Cap => cap !== null)
  if (caps.length === 0) notFound()

  return (
    <div className="max-w-4xl">
      <Link
        href={returnTo}
        className="inline-flex items-center gap-1 text-sm text-gray-500 dark:text-gray-400 hover:text-black dark:hover:text-gray-100 transition mb-4"
      >
        <ArrowLeft size={14} />
        Volver a la lista
      </Link>
      <h1 className="text-2xl font-semibold mb-2">Edición masiva de gorras</h1>
      <p className="text-sm text-gray-500 dark:text-gray-400 mb-8">
        Editando {caps.length} gorra{caps.length === 1 ? '' : 's'}. Nombre, descripción, precio, género e imágenes se
        editan por gorra, o todas a la vez desde &quot;Aplicar a todas&quot;.
      </p>
      <BulkEditCapForm caps={caps} genders={genders} returnTo={returnTo} />
    </div>
  )
}
