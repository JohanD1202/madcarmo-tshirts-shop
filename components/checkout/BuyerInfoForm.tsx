'use client'

import type { CheckoutBuyerInfo } from '@/types/checkout'
import type { CheckoutBuyerInfoErrors, CheckoutBuyerInfoField } from '@/lib/checkout/checkout_validation'

type BuyerInfoFormProps = {
  data: CheckoutBuyerInfo
  errors: CheckoutBuyerInfoErrors
  touched: Partial<Record<CheckoutBuyerInfoField, boolean>>
  submitted: boolean
  setCustomerField: (field: keyof CheckoutBuyerInfo['customer'], value: string) => void
  setAddressField: (field: keyof CheckoutBuyerInfo['shippingAddress'], value: string) => void
  setNotes: (value: string) => void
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
        {label} {required && <span className="text-red-600">*</span>}
      </label>
      <input
        type={type}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onBlur={onBlur}
        placeholder={placeholder}
        className={`w-full border rounded-lg px-4 py-3 outline-none focus:ring-2 text-sm ${
          hasError ? 'border-red-400 focus:ring-red-400' : 'border-gray-300 focus:ring-black'
        }`}
      />
      {hasError && <p className="text-xs text-red-600 mt-1">{error}</p>}
    </div>
  )
}

export default function BuyerInfoForm({
  data,
  errors,
  touched,
  submitted,
  setCustomerField,
  setAddressField,
  setNotes,
  handleBlur,
  onContinue,
}: BuyerInfoFormProps) {
  function shouldShow(field: CheckoutBuyerInfoField) {
    return submitted || !!touched[field]
  }

  return (
    <div className="flex flex-col gap-5">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
        <Field
          label="Nombre"
          value={data.customer.firstName}
          error={errors.firstName}
          showError={shouldShow('firstName')}
          onChange={(v) => setCustomerField('firstName', v)}
          onBlur={() => handleBlur('firstName')}
          placeholder="Ej: Juan"
        />
        <Field
          label="Apellido"
          value={data.customer.lastName}
          error={errors.lastName}
          showError={shouldShow('lastName')}
          onChange={(v) => setCustomerField('lastName', v)}
          onBlur={() => handleBlur('lastName')}
          placeholder="Ej: López"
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
        <Field
          label="Departamento"
          value={data.shippingAddress.department}
          error={errors.department}
          showError={shouldShow('department')}
          onChange={(v) => setAddressField('department', v)}
          onBlur={() => handleBlur('department')}
          placeholder="Ej: Antioquia"
        />
        <Field
          label="Ciudad"
          value={data.shippingAddress.city}
          error={errors.city}
          showError={shouldShow('city')}
          onChange={(v) => setAddressField('city', v)}
          onBlur={() => handleBlur('city')}
          placeholder="Ej: Medellín"
        />
      </div>

      <Field
        label="Dirección"
        value={data.shippingAddress.address}
        error={errors.address}
        showError={shouldShow('address')}
        onChange={(v) => setAddressField('address', v)}
        onBlur={() => handleBlur('address')}
        placeholder="Ej: Calle 10 # 20-30"
      />

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
        <Field
          label="Complemento"
          value={data.shippingAddress.complement}
          showError={false}
          onChange={(v) => setAddressField('complement', v)}
          placeholder="Apto, torre, interior (opcional)"
          required={false}
        />
        <Field
          label="Código postal"
          value={data.shippingAddress.postalCode}
          error={errors.postalCode}
          showError={shouldShow('postalCode')}
          onChange={(v) => setAddressField('postalCode', v)}
          onBlur={() => handleBlur('postalCode')}
          placeholder="Opcional"
          required={false}
        />
      </div>

      <div>
        <label className="block text-sm font-medium mb-2">Observaciones del pedido</label>
        <textarea
          value={data.notes}
          onChange={(e) => setNotes(e.target.value)}
          placeholder="Indicaciones adicionales para la entrega (opcional)"
          rows={3}
          className="w-full border rounded-lg px-4 py-3 outline-none focus:ring-2 focus:ring-black text-sm resize-none"
        />
      </div>

      <button
        type="button"
        onClick={onContinue}
        className="self-start bg-black text-white px-8 py-3 rounded-full text-sm font-medium tracking-wide hover:bg-gray-800 transition"
      >
        Continuar
      </button>
    </div>
  )
}
