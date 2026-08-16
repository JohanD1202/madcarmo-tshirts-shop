import Link from 'next/link'
import { ArrowLeft } from 'lucide-react'
import { getGenders } from '@/lib/services/genders_service'
import { sanitizeReturnTo } from '@/lib/utils/return_to'
import CapForm from '@/components/admin/CapForm'

export default async function NuevaGorraPage({
  searchParams,
}: {
  searchParams: Promise<{ from?: string }>
}) {
  const sp = await searchParams
  const returnTo = sanitizeReturnTo(sp.from, '/admin/gorras')

  const genders = await getGenders()

  return (
    <div className="max-w-2xl">
      <Link
        href={returnTo}
        className="inline-flex items-center gap-1 text-sm text-gray-500 dark:text-gray-400 hover:text-black dark:hover:text-gray-100 transition mb-4"
      >
        <ArrowLeft size={14} />
        Volver a la lista
      </Link>
      <h1 className="text-2xl font-semibold mb-8">Nueva gorra</h1>
      <CapForm mode="create" genders={genders} returnTo={returnTo} />
    </div>
  )
}
