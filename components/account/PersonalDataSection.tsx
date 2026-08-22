'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import type { Profile } from '@/types/database'
import { DOCUMENT_TYPE_OPTIONS } from '@/lib/checkout/checkout_constants'
import { updatePersonalDataAction } from '@/lib/actions/account_actions'
import FormAlert from '@/components/admin/FormAlert'
import NewsletterAccountSection from '@/components/account/NewsletterAccountSection'
import type { NewsletterSubscriptionStatus } from '@/types/database'

type PersonalDataSectionProps = {
  profile: Profile
  email: string
  newsletterStatus: NewsletterSubscriptionStatus | null
}

export default function PersonalDataSection({ profile, email, newsletterStatus }: PersonalDataSectionProps) {
  const router = useRouter()
  const [firstName, setFirstName] = useState(profile.first_name ?? '')
  const [secondName, setSecondName] = useState(profile.second_name ?? '')
  const [lastName, setLastName] = useState(profile.last_name ?? '')
  const [secondLastName, setSecondLastName] = useState(profile.second_last_name ?? '')
  const [documentType, setDocumentType] = useState(profile.document_type ?? '')
  const [documentNumber, setDocumentNumber] = useState(profile.document_number ?? '')
  const [phone, setPhone] = useState(profile.phone ?? '')

  const [state, setState] = useState<{ error?: string; success?: string }>({})
  const [isPending, startTransition] = useTransition()

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setState({})

    const formData = new FormData()
    formData.set('firstName', firstName)
    formData.set('secondName', secondName)
    formData.set('lastName', lastName)
    formData.set('secondLastName', secondLastName)
    formData.set('documentType', documentType)
    formData.set('documentNumber', documentNumber)
    formData.set('phone', phone)

    startTransition(async () => {
      const result = await updatePersonalDataAction({}, formData)
      setState(result)
      if (!result.error) router.refresh()
    })
  }

  return (
    <div className="bg-white rounded-2xl shadow-sm border border-gray-100 dark:bg-gray-900 dark:border-gray-800 p-6 sm:p-8">
      <h2 className="text-lg font-semibold mb-6">Datos personales</h2>

      <form onSubmit={handleSubmit} className="flex flex-col gap-5 max-w-2xl">
        <FormAlert error={state.error} success={state.success} />

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
          <div>
            <label className="block text-sm font-medium mb-2">Primer nombre</label>
            <input
              type="text"
              value={firstName}
              onChange={(e) => setFirstName(e.target.value)}
              placeholder="Ej: Juan"
              className="w-full border border-gray-300 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-100 rounded-lg px-4 py-3 outline-none focus:ring-2 focus:ring-black dark:focus:ring-gray-500 text-sm"
            />
          </div>
          <div>
            <label className="block text-sm font-medium mb-2">Segundo nombre</label>
            <input
              type="text"
              value={secondName}
              onChange={(e) => setSecondName(e.target.value)}
              placeholder="Ej: David (opcional)"
              className="w-full border border-gray-300 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-100 rounded-lg px-4 py-3 outline-none focus:ring-2 focus:ring-black dark:focus:ring-gray-500 text-sm"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
          <div>
            <label className="block text-sm font-medium mb-2">Primer apellido</label>
            <input
              type="text"
              value={lastName}
              onChange={(e) => setLastName(e.target.value)}
              placeholder="Ej: Pérez"
              className="w-full border border-gray-300 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-100 rounded-lg px-4 py-3 outline-none focus:ring-2 focus:ring-black dark:focus:ring-gray-500 text-sm"
            />
          </div>
          <div>
            <label className="block text-sm font-medium mb-2">Segundo apellido</label>
            <input
              type="text"
              value={secondLastName}
              onChange={(e) => setSecondLastName(e.target.value)}
              placeholder="Ej: Gómez (opcional)"
              className="w-full border border-gray-300 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-100 rounded-lg px-4 py-3 outline-none focus:ring-2 focus:ring-black dark:focus:ring-gray-500 text-sm"
            />
          </div>
        </div>

        <div>
          <label className="block text-sm font-medium mb-2">Correo electrónico</label>
          <input
            type="email"
            value={email}
            disabled
            className="w-full border border-gray-200 dark:border-gray-800 rounded-lg px-4 py-3 outline-none text-sm bg-gray-100 text-gray-500 dark:bg-gray-800 dark:text-gray-400 cursor-not-allowed"
          />
          <p className="text-sm text-gray-700 dark:text-gray-200 mt-1">Es tu usuario de acceso, no se puede editar desde aquí.</p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
          <div>
            <label className="block text-sm font-medium mb-2">Tipo de documento</label>
            <select
              value={documentType}
              onChange={(e) => setDocumentType(e.target.value)}
              className="w-full border border-gray-300 dark:border-gray-700 rounded-lg px-4 py-3 outline-none focus:ring-2 focus:ring-black dark:focus:ring-gray-500 text-sm bg-white dark:bg-gray-900 dark:text-gray-100"
            >
              <option value="">Selecciona un tipo</option>
              {DOCUMENT_TYPE_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-sm font-medium mb-2">Número de documento</label>
            <input
              type="text"
              value={documentNumber}
              onChange={(e) => setDocumentNumber(e.target.value)}
              placeholder="Ej: 1020304050"
              className="w-full border border-gray-300 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-100 rounded-lg px-4 py-3 outline-none focus:ring-2 focus:ring-black dark:focus:ring-gray-500 text-sm"
            />
          </div>
        </div>

        <div>
          <label className="block text-sm font-medium mb-2">Teléfono</label>
          <input
            type="tel"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            placeholder="Ej: 3001234567"
            className="w-full border border-gray-300 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-100 rounded-lg px-4 py-3 outline-none focus:ring-2 focus:ring-black dark:focus:ring-gray-500 text-sm"
          />
        </div>

        {/* Bug fix: este botón vivía fuera del <form> (después de
            NewsletterAccountSection, sin atributo `form`), así que
            "Guardar cambios" nunca disparaba handleSubmit — el click no
            tenía ningún <form> que lo escuchara. Movido adentro para que
            el submit funcione; NewsletterAccountSection sigue fuera (ver
            comentario debajo), sin cambios en su propio flujo. */}
        <button
          type="submit"
          disabled={isPending}
          className="self-start px-8 py-3 rounded-full text-sm font-medium tracking-wide bg-black text-white hover:bg-gray-800 transition disabled:opacity-50"
        >
          {isPending ? 'Guardando...' : 'Guardar cambios'}
        </button>
      </form>

      {/* Fuera del <form> de arriba a propósito — ver comentario en
          NewsletterAccountSection.tsx: tiene su propio input+botón, y
          marcar/desmarcar actúa de inmediato (no espera a "Guardar
          cambios"). */}
      <div className="max-w-2xl mt-2 mb-5">
        <NewsletterAccountSection email={email} initialStatus={newsletterStatus} />
      </div>
    </div>
  )
}
