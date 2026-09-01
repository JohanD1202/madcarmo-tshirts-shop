'use client'

import Link from 'next/link'
import type { CheckoutBuyerInfo, CheckoutDocumentType } from '@/types/checkout'
import type { CheckoutBuyerInfoErrors, CheckoutBuyerInfoField } from '@/lib/checkout/checkout_validation'
import { DOCUMENT_TYPE_OPTIONS } from '@/lib/checkout/checkout_constants'

type BuyerInfoFormProps = {
  data: CheckoutBuyerInfo
  errors: CheckoutBuyerInfoErrors
  touched: Partial<Record<CheckoutBuyerInfoField, boolean>>
  submitted: boolean
  setCustomerField: (field: keyof Omit<CheckoutBuyerInfo['customer'], 'documentType'>, value: string) => void
  setDocumentType: (value: CheckoutDocumentType) => void
  setAgeConfirmed: (value: boolean) => void
  setHabeasDataAccepted: (value: boolean) => void
  setNewsletterOptIn: (value: boolean) => void
  handleBlur: (field: CheckoutBuyerInfoField) => void
  onContinue: () => void
}

type FieldProps = {
  label: string
  value: string
  error?: string
  showError: boolean
  onChange: (value: string) => void
  onBlur?: () => void
  placeholder?: string
  type?: string
  required?: boolean
}

function Field({ label, value, error, showError, onChange, onBlur, placeholder, type = 'text', required = true }: FieldProps) {
  const hasError = showError && !!error

  return (
    <div>
      <label className="block text-sm font-medium mb-2">
        {label} {required && <span className="text-red-600 dark:text-red-400">*</span>}
      </label>
      <input
        type={type}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onBlur={onBlur}
        placeholder={placeholder}
        className={`w-full border rounded-lg px-4 py-3 outline-none focus:ring-2 text-sm dark:bg-gray-900 dark:text-gray-100 ${
          hasError ? 'border-red-400 focus:ring-red-400 dark:border-red-500' : 'border-gray-300 dark:border-gray-700 focus:ring-black dark:focus:ring-gray-500'
        }`}
      />
      {hasError && <p className="text-xs text-red-600 dark:text-red-400 mt-1">{error}</p>}
    </div>
  )
}

type CheckboxFieldProps = {
  checked: boolean
  onChange: (checked: boolean) => void
  onBlur?: () => void
  error?: string
  showError: boolean
  children: React.ReactNode
}

function CheckboxField({ checked, onChange, onBlur, error, showError, children }: CheckboxFieldProps) {
  const hasError = showError && !!error

  return (
    <div>
      <label className="flex items-start gap-3 text-sm cursor-pointer">
        <input
          type="checkbox"
          checked={checked}
          onChange={(e) => onChange(e.target.checked)}
          onBlur={onBlur}
          className="mt-0.5 accent-black"
        />
        <span>{children}</span>
      </label>
      {hasError && <p className="text-xs text-red-600 dark:text-red-400 mt-1 ml-7">{error}</p>}
    </div>
  )
}

export default function BuyerInfoForm({
  data,
  errors,
  touched,
  submitted,
  setCustomerField,
  setDocumentType,
  setAgeConfirmed,
  setHabeasDataAccepted,
  setNewsletterOptIn,
  handleBlur,
  onContinue,
}: BuyerInfoFormProps) {
  function shouldShow(field: CheckoutBuyerInfoField) {
    return submitted || !!touched[field]
  }

  const isValid = Object.keys(errors).length === 0

  return (
    <div className="flex flex-col gap-5">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
        <Field
          label="Primer nombre"
          value={data.customer.firstName}
          error={errors.firstName}
          showError={shouldShow('firstName')}
          onChange={(v) => setCustomerField('firstName', v)}
          onBlur={() => handleBlur('firstName')}
          placeholder="Ej: Juan"
        />
        <Field
          label="Segundo nombre"
          value={data.customer.secondName}
          error={errors.secondName}
          showError={shouldShow('secondName')}
          onChange={(v) => setCustomerField('secondName', v)}
          onBlur={() => handleBlur('secondName')}
          placeholder="Ej: David (opcional)"
          required={false}
        />
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
        <Field
          label="Primer apellido"
          value={data.customer.lastName}
          error={errors.lastName}
          showError={shouldShow('lastName')}
          onChange={(v) => setCustomerField('lastName', v)}
          onBlur={() => handleBlur('lastName')}
          placeholder="Ej: Pérez"
        />
        <Field
          label="Segundo apellido"
          value={data.customer.secondLastName}
          error={errors.secondLastName}
          showError={shouldShow('secondLastName')}
          onChange={(v) => setCustomerField('secondLastName', v)}
          onBlur={() => handleBlur('secondLastName')}
          placeholder="Ej: Gómez (opcional)"
          required={false}
        />
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
        <Field
          label="Correo electrónico"
          type="email"
          value={data.customer.email}
          error={errors.email}
          showError={shouldShow('email')}
          onChange={(v) => setCustomerField('email', v)}
          onBlur={() => handleBlur('email')}
          placeholder="tucorreo@ejemplo.com"
        />
        <Field
          label="Teléfono"
          type="tel"
          value={data.customer.phone}
          error={errors.phone}
          showError={shouldShow('phone')}
          onChange={(v) => setCustomerField('phone', v)}
          onBlur={() => handleBlur('phone')}
          placeholder="Ej: 3001234567"
        />
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
        <div>
          <label className="block text-sm font-medium mb-2">
            Tipo de documento <span className="text-red-600 dark:text-red-400">*</span>
          </label>
          <select
            value={data.customer.documentType}
            onChange={(e) => setDocumentType(e.target.value as CheckoutDocumentType)}
            onBlur={() => handleBlur('documentType')}
            className={`w-full border rounded-lg px-4 py-3 outline-none focus:ring-2 text-sm bg-white dark:bg-gray-900 dark:text-gray-100 ${
              shouldShow('documentType') && errors.documentType ? 'border-red-400 focus:ring-red-400 dark:border-red-500' : 'border-gray-300 focus:ring-black dark:border-gray-700 dark:focus:ring-gray-500'
            }`}
          >
            <option value="" disabled>
              Selecciona un tipo
            </option>
            {DOCUMENT_TYPE_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
          {shouldShow('documentType') && errors.documentType && (
            <p className="text-xs text-red-600 dark:text-red-400 mt-1">{errors.documentType}</p>
          )}
        </div>
        <Field
          label="Número de documento"
          value={data.customer.documentNumber}
          error={errors.documentNumber}
          showError={shouldShow('documentNumber')}
          onChange={(v) => setCustomerField('documentNumber', v)}
          onBlur={() => handleBlur('documentNumber')}
          placeholder="Ej: 1020304050"
        />
      </div>

      <div className="flex flex-col gap-3 pt-2 border-t border-gray-100 dark:border-gray-800">
        {/* Primer checkbox del paso: suscripción al Newsletter. Al marcarlo y
            pulsar "Continuar", CarritoPage dispara exactamente la misma
            suscripción que el modal del Footer (MailerLite + grupo), como
            efecto secundario opcional que nunca bloquea la compra. No es
            obligatorio: no participa en la validación del paso. */}
        <label className="flex items-start gap-3 text-sm cursor-pointer">
          <input
            type="checkbox"
            checked={data.newsletterOptIn ?? false}
            onChange={(e) => setNewsletterOptIn(e.target.checked)}
            className="mt-0.5 accent-black"
          />
          <span>Quiero recibir el boletín informativo con promociones</span>
        </label>

        <CheckboxField
          checked={data.ageConfirmed}
          onChange={setAgeConfirmed}
          onBlur={() => handleBlur('ageConfirmed')}
          error={errors.ageConfirmed}
          showError={shouldShow('ageConfirmed')}
        >
          He leído y declaro ser mayor de edad.
        </CheckboxField>

        <CheckboxField
          checked={data.habeasDataAccepted}
          onChange={setHabeasDataAccepted}
          onBlur={() => handleBlur('habeasDataAccepted')}
          error={errors.habeasDataAccepted}
          showError={shouldShow('habeasDataAccepted')}
        >
          He leído y acepto la Política de Tratamiento de Datos Personales.{' '}
          <Link href="/politicas" target="_blank" rel="noopener noreferrer" className="underline hover:text-black dark:hover:text-gray-100">
            Ver más
          </Link>
        </CheckboxField>
      </div>

      {/* No se deshabilita cuando es inválido: a propósito, para que el
          click siga funcionando y dispare onContinue -> markSubmitted(),
          que revela los mensajes de error de todos los campos (incluidos
          los que el usuario nunca tocó) en vez de dejarlo sin ninguna
          pista de qué falta. onContinue decide si de verdad avanza. */}
      <button
        type="button"
        onClick={onContinue}
        className={`self-start px-8 py-3 rounded-full text-sm font-medium tracking-wide transition ${
          isValid ? 'bg-black text-white hover:bg-gray-800' : 'bg-black text-white opacity-40 hover:opacity-60'
        }`}
      >
        Continuar
      </button>
    </div>
  )
}
