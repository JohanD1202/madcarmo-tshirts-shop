'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { Plus, Trash2, MapPin, Star } from 'lucide-react'
import type { Address } from '@/types/database'
import { getDepartments, getMunicipalitiesByDepartment } from '@/lib/data/colombia_locations'
import { addAddressAction, deleteAddressAction, setDefaultAddressAction } from '@/lib/actions/account_actions'
import FormAlert from '@/components/admin/FormAlert'

const DEPARTMENTS = getDepartments()

const EMPTY_FORM = {
  label: '',
  recipientName: '',
  department: '',
  city: '',
  address: '',
  neighborhood: '',
  complement: '',
  isDefault: false,
}

function Field({ label, value, children }: { label: string; value: string; children?: React.ReactNode }) {
  return (
    <div>
      <p className="text-xs text-gray-400 dark:text-gray-500">{label}</p>
      <p className="text-sm mt-0.5">{children ?? value}</p>
    </div>
  )
}

function AddressCard({
  address,
  onDelete,
  onSetDefault,
  isPending,
}: {
  address: Address
  onDelete: (id: string) => void
  onSetDefault: (id: string) => void
  isPending: boolean
}) {
  return (
    <div className="border border-gray-200 dark:border-gray-800 rounded-xl p-5">
      <div className="flex items-start justify-between gap-3 mb-4">
        <div className="flex items-center gap-2">
          <MapPin size={18} className="text-gray-400 dark:text-gray-500 shrink-0" />
          <h3 className="text-sm font-semibold">{address.label}</h3>
          {address.is_default && (
            <span className="flex items-center gap-1 text-xs px-2 py-0.5 rounded-full bg-black text-white">
              <Star size={11} className="fill-white" />
              Predeterminada
            </span>
          )}
        </div>
        <button
          type="button"
          onClick={() => onDelete(address.id)}
          disabled={isPending}
          className="text-gray-400 dark:text-gray-500 hover:text-red-600 dark:hover:text-red-500 transition p-1 disabled:opacity-50 shrink-0"
          aria-label="Eliminar dirección"
        >
          <Trash2 size={16} />
        </button>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-3 gap-4 mb-4">
        <Field label="Destinatario" value={address.recipient_name} />
        <Field label="Dirección" value={address.address} />
        <Field label="Barrio" value={address.neighborhood} />
        <Field label="Departamento" value={address.department} />
        <Field label="Municipio" value={address.city} />
        {address.complement && <Field label="Complemento" value={address.complement} />}
      </div>

      <label className="flex items-center gap-2 text-sm cursor-pointer w-fit">
        <input
          type="checkbox"
          checked={address.is_default}
          onChange={() => !address.is_default && onSetDefault(address.id)}
          disabled={isPending}
          className="accent-black"
        />
        <span className={address.is_default ? 'text-gray-500 dark:text-gray-400' : ''}>Dirección predeterminada</span>
      </label>
    </div>
  )
}

export default function AddressesSection({ addresses }: { addresses: Address[] }) {
  const router = useRouter()
  const [showForm, setShowForm] = useState(false)
  const [form, setForm] = useState(EMPTY_FORM)
  const [state, setState] = useState<{ error?: string; success?: string }>({})
  const [isPending, startTransition] = useTransition()

  const municipalityOptions = getMunicipalitiesByDepartment(form.department)

  function setField(field: keyof typeof EMPTY_FORM, value: string) {
    setForm((prev) => ({ ...prev, [field]: value }))
  }

  function setDepartment(value: string) {
    // Mismo patrón que DeliveryMethodStep: cambiar de departamento resetea
    // el municipio, porque la lista de opciones válidas cambia por completo.
    setForm((prev) => ({ ...prev, department: value, city: '' }))
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setState({})

    const formData = new FormData()
    formData.set('label', form.label)
    formData.set('recipientName', form.recipientName)
    formData.set('department', form.department)
    formData.set('city', form.city)
    formData.set('address', form.address)
    formData.set('neighborhood', form.neighborhood)
    formData.set('complement', form.complement)
    formData.set('isDefault', form.isDefault ? 'true' : 'false')

    startTransition(async () => {
      const result = await addAddressAction({}, formData)
      setState(result)
      if (!result.error) {
        setForm(EMPTY_FORM)
        setShowForm(false)
        router.refresh()
      }
    })
  }

  function handleDelete(addressId: string) {
    startTransition(async () => {
      await deleteAddressAction(addressId)
      router.refresh()
    })
  }

  function handleSetDefault(addressId: string) {
    startTransition(async () => {
      await setDefaultAddressAction(addressId)
      router.refresh()
    })
  }

  return (
    <div className="bg-white rounded-2xl shadow-sm border border-gray-100 dark:bg-gray-900 dark:border-gray-800 p-6 sm:p-8">
      <div className="flex items-center justify-between mb-6">
        <h2 className="text-lg font-semibold">Direcciones</h2>
        <button
          type="button"
          onClick={() => setShowForm((v) => !v)}
          className="flex items-center gap-2 px-4 py-2.5 rounded-full text-sm font-medium bg-black text-white hover:bg-gray-800 transition"
        >
          <Plus size={16} />
          Añadir Dirección
        </button>
      </div>

      {showForm && (
        <form onSubmit={handleSubmit} className="flex flex-col gap-5 max-w-2xl mb-8 pb-8 border-b border-gray-100 dark:border-gray-800">
          <FormAlert error={state.error} success={state.success} />

          <div>
            <label className="block text-sm font-medium mb-2">Nombre de la dirección</label>
            <input
              type="text"
              value={form.label}
              onChange={(e) => setField('label', e.target.value)}
              placeholder="Ej: Casa, Trabajo"
              className="w-full border border-gray-300 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-100 rounded-lg px-4 py-3 outline-none focus:ring-2 focus:ring-black dark:focus:ring-gray-500 text-sm"
            />
          </div>

          <div>
            <label className="block text-sm font-medium mb-2">Destinatario</label>
            <input
              type="text"
              value={form.recipientName}
              onChange={(e) => setField('recipientName', e.target.value)}
              placeholder="Nombre de quien recibe en esta dirección"
              className="w-full border border-gray-300 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-100 rounded-lg px-4 py-3 outline-none focus:ring-2 focus:ring-black dark:focus:ring-gray-500 text-sm"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
            <div>
              <label className="block text-sm font-medium mb-2">Departamento</label>
              <select
                value={form.department}
                onChange={(e) => setDepartment(e.target.value)}
                className="w-full border border-gray-300 dark:border-gray-700 rounded-lg px-4 py-3 outline-none focus:ring-2 focus:ring-black dark:focus:ring-gray-500 text-sm bg-white dark:bg-gray-900 dark:text-gray-100"
              >
                <option value="" disabled>
                  Seleccione departamento
                </option>
                {DEPARTMENTS.map((d) => (
                  <option key={d.name} value={d.name}>
                    {d.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={`block text-sm font-medium mb-2 ${!form.department ? 'text-gray-400 dark:text-gray-500' : ''}`}>Municipio</label>
              <select
                value={form.city}
                onChange={(e) => setField('city', e.target.value)}
                disabled={!form.department}
                className={`w-full border rounded-lg px-4 py-3 outline-none focus:ring-2 text-sm ${
                  !form.department
                    ? 'bg-gray-100 text-gray-400 border-gray-200 cursor-not-allowed dark:bg-gray-800 dark:text-gray-500 dark:border-gray-700'
                    : 'bg-white border-gray-300 focus:ring-black dark:bg-gray-900 dark:text-gray-100 dark:border-gray-700 dark:focus:ring-gray-500'
                }`}
              >
                <option value="" disabled>
                  Seleccione municipio
                </option>
                {municipalityOptions.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-sm font-medium mb-2">Dirección</label>
            <input
              type="text"
              value={form.address}
              onChange={(e) => setField('address', e.target.value)}
              placeholder="Ej: Calle 10 # 20-30"
              className="w-full border border-gray-300 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-100 rounded-lg px-4 py-3 outline-none focus:ring-2 focus:ring-black dark:focus:ring-gray-500 text-sm"
            />
          </div>

          <div>
            <label className="block text-sm font-medium mb-2">Barrio / Conjunto</label>
            <input
              type="text"
              value={form.neighborhood}
              onChange={(e) => setField('neighborhood', e.target.value)}
              placeholder="Ej: Barrio Laureles o Conjunto Los Almendros"
              className="w-full border border-gray-300 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-100 rounded-lg px-4 py-3 outline-none focus:ring-2 focus:ring-black dark:focus:ring-gray-500 text-sm"
            />
          </div>

          <div>
            <label className="block text-sm font-medium mb-2">Complemento</label>
            <input
              type="text"
              value={form.complement}
              onChange={(e) => setField('complement', e.target.value)}
              placeholder="Apto, torre, interior (opcional)"
              className="w-full border border-gray-300 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-100 rounded-lg px-4 py-3 outline-none focus:ring-2 focus:ring-black dark:focus:ring-gray-500 text-sm"
            />
          </div>

          <label className="flex items-center gap-2 text-sm cursor-pointer">
            <input
              type="checkbox"
              checked={form.isDefault}
              onChange={(e) => setForm((prev) => ({ ...prev, isDefault: e.target.checked }))}
              className="accent-black"
            />
            Marcar como predeterminada
          </label>

          <div className="flex gap-3">
            <button
              type="submit"
              disabled={isPending}
              className="px-8 py-3 rounded-full text-sm font-medium tracking-wide bg-black text-white hover:bg-gray-800 transition disabled:opacity-50"
            >
              {isPending ? 'Guardando...' : 'Guardar dirección'}
            </button>
            <button
              type="button"
              onClick={() => {
                setShowForm(false)
                setForm(EMPTY_FORM)
                setState({})
              }}
              disabled={isPending}
              className="px-8 py-3 rounded-full text-sm font-medium tracking-wide border border-gray-300 dark:border-gray-700 hover:bg-gray-50 dark:hover:bg-gray-800 transition disabled:opacity-50"
            >
              Cancelar
            </button>
          </div>
        </form>
      )}

      {addresses.length === 0 ? (
        <p className="text-sm text-gray-500 dark:text-gray-400">Aún no tienes direcciones guardadas.</p>
      ) : (
        <div className="flex flex-col gap-3">
          {addresses.map((address) => (
            <AddressCard
              key={address.id}
              address={address}
              onDelete={handleDelete}
              onSetDefault={handleSetDefault}
              isPending={isPending}
            />
          ))}
        </div>
      )}
    </div>
  )
}
