'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Search } from 'lucide-react'
import ChipMultiSelect from '@/components/ui/ChipMultiSelect'
import type { Gender } from '@/types/database'
import type { CapMadeToOrderFilter } from '@/lib/infrastructure/datasources/caps_datasource'

type AdminCapsFilterFormProps = {
  genders: Gender[]
  initialQuery: string
  initialGenderIds: string[]
  initialMadeToOrder: CapMadeToOrderFilter
}

// Mismo componente que AdminTshirtsFilterForm, reducido: los filtros de
// Gorras son género y "Bajo pedido" — sin colección/etiquetas/visibilidad/Sale.
export default function AdminCapsFilterForm({ genders, initialQuery, initialGenderIds, initialMadeToOrder }: AdminCapsFilterFormProps) {
  const router = useRouter()
  const [q, setQ] = useState(initialQuery)
  const [genderIds, setGenderIds] = useState<string[]>(initialGenderIds)
  const [madeToOrder, setMadeToOrder] = useState<CapMadeToOrderFilter>(initialMadeToOrder)

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault()

    const params = new URLSearchParams()
    if (q) params.set('q', q)
    genderIds.forEach((id) => params.append('gender', id))
    if (madeToOrder !== 'all') params.set('made_to_order', madeToOrder)

    router.push(`/admin/gorras?${params.toString()}`)
  }

  return (
    <form onSubmit={handleSubmit} className="bg-white dark:bg-gray-900 rounded-2xl border dark:border-gray-800 p-4 mb-6 flex flex-col gap-4">
      <input
        type="text"
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder="Buscar por nombre o referencia (MDCG-0001)..."
        className="border dark:border-gray-700 dark:bg-gray-900 dark:text-gray-100 dark:placeholder-gray-500 rounded-lg px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-black"
      />

      <div>
        <p className="text-sm font-medium mb-2">Género</p>
        <ChipMultiSelect
          options={genders.map((gender) => ({ id: gender.id, label: gender.name }))}
          selectedIds={genderIds}
          onChange={setGenderIds}
          singleSelect
        />
      </div>

      <div>
        <p className="text-sm font-medium mb-2">Bajo pedido</p>
        <select
          value={madeToOrder}
          onChange={(e) => setMadeToOrder(e.target.value as CapMadeToOrderFilter)}
          className="border dark:border-gray-700 rounded-lg px-3 py-2 text-sm bg-white dark:bg-gray-900 dark:text-gray-100"
        >
          <option value="all">Todos</option>
          <option value="yes">Solo bajo pedido</option>
          <option value="no">Solo no bajo pedido</option>
        </select>
      </div>

      <div className="flex items-center justify-end">
        <button
          type="submit"
          className="flex items-center gap-2 bg-black text-white rounded-lg px-4 py-2 text-sm hover:bg-gray-800 transition"
        >
          <Search size={16} className="text-white" />
          Filtrar
        </button>
      </div>
    </form>
  )
}
