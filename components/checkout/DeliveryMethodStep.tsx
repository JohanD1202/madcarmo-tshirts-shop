'use client'

import type { CheckoutAddress, CheckoutDeliveryMethod, CheckoutRecipient } from '@/types/checkout'
import type { CheckoutBuyerInfoErrors, CheckoutBuyerInfoField } from '@/lib/checkout/checkout_validation'

type DeliveryOption = {
  value: CheckoutDeliveryMethod
  label: string
  description: string
}

// Hoy solo existe envío a domicilio. Agregar un método nuevo en el futuro
// (ej. recoger en tienda) es sumar una entrada aquí y a CheckoutDeliveryMethod;
// el resto del flujo (radio list + bloqueo de pasos) ya está preparado para eso.
const DELIVERY_OPTIONS: DeliveryOption[] = [
  {
    value: 'standard',
    label: 'Enviar a la dirección indicada',
    description: 'Recibe tu pedido en la dirección que indiques a continuación.',
  },
]

type FieldProps = {
  label: string
  value: string
  error?: string
  showError: boolean
  onChange: (value: string) => void
  onBlur?: () => void
  placeholder?: string
  required?: boolean
}

function Field({ label, value, error, showError, onChange, onBlur, placeholder, required = true }: FieldProps) {
  const hasError = showError && !!error

  return (
    <div>
      <label className="block text-sm font-medium mb-2">
        {label} {required && <span className="text-red-600">*</span>}
      </label>
      <input
        type="text"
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

type DeliveryMethodStepProps = {
  value: CheckoutDeliveryMethod | null
  onChange: (value: CheckoutDeliveryMethod) => void
  address: CheckoutAddress
  setAddressField: (field: keyof CheckoutAddress, value: string) => void
  recipient: CheckoutRecipient
  setRecipientName: (value: string) => void
  notes: string
  setNotes: (value: string) => void
  errors: CheckoutBuyerInfoErrors
  touched: Partial<Record<CheckoutBuyerInfoField, boolean>>
  submitted: boolean
  handleBlur: (field: CheckoutBuyerInfoField) => void
  onContinue: () => void
}

export default function DeliveryMethodStep({
  value,
  onChange,
  address,
  setAddressField,
  recipient,
  setRecipientName,
  notes,
  setNotes,
  errors,
  touched,
  submitted,
  handleBlur,
  onContinue,
}: DeliveryMethodStepProps) {
  function shouldShow(field: CheckoutBuyerInfoField) {
    return submitted || !!touched[field]
  }

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-3">
        {DELIVERY_OPTIONS.map((option) => (
          <label
            key={option.value}
            className={`flex items-start gap-3 border rounded-xl px-4 py-4 cursor-pointer transition ${
              value === option.value ? 'border-black' : 'border-gray-200 hover:border-gray-300'
            }`}
          >
            <input
              type="radio"
              name="delivery-method"
              checked={value === option.value}
              onChange={() => onChange(option.value)}
              className="mt-1 accent-black"
            />
            <div>
              <p className="text-sm font-medium">{option.label}</p>
              <p className="text-xs text-gray-500 mt-0.5">{option.description}</p>
            </div>
          </label>
        ))}
      </div>

      {value === 'standard' && (
        <div className="flex flex-col gap-5 pt-2">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
            <Field
              label="Departamento"
              value={address.department}
              error={errors.department}
              showError={shouldShow('department')}
              onChange={(v) => setAddressField('department', v)}
              onBlur={() => handleBlur('department')}
              placeholder="Ej: Antioquia"
            />
            <Field
              label="Ciudad"
              value={address.city}
              error={errors.city}
              showError={shouldShow('city')}
              onChange={(v) => setAddressField('city', v)}
              onBlur={() => handleBlur('city')}
              placeholder="Ej: Medellín"
            />
          </div>

          <Field
            label="Dirección"
            value={address.address}
            error={errors.address}
            showError={shouldShow('address')}
            onChange={(v) => setAddressField('address', v)}
            onBlur={() => handleBlur('address')}
            placeholder="Ej: Calle 10 # 20-30"
          />

          <Field
            label="Complemento"
            value={address.complement}
            showError={false}
            onChange={(v) => setAddressField('complement', v)}
            placeholder="Apto, torre, interior (opcional)"
            required={false}
          />

          <div>
            <label className="block text-sm font-medium mb-2">Observaciones del pedido</label>
            <textarea
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Indicaciones adicionales para la entrega (opcional)"
              rows={3}
              className="w-full border rounded-lg px-4 py-3 outline-none focus:ring-2 focus:ring-black text-sm resize-none"
            />
          </div>

          <div>
            <Field
              label="Destinatario"
              value={recipient.name}
              error={errors.recipientName}
              showError={shouldShow('recipientName')}
              onChange={setRecipientName}
              onBlur={() => handleBlur('recipientName')}
              placeholder="Nombre de quien recibe el pedido"
            />
            <p className="text-xs text-gray-500 mt-1">
              Se completa automáticamente con tu nombre; puedes editarlo si el pedido lo recibirá otra persona.
            </p>
          </div>

          <button
            type="button"
            onClick={onContinue}
            className="self-start bg-black text-white px-8 py-3 rounded-full text-sm font-medium tracking-wide hover:bg-gray-800 transition"
          >
            Continuar
          </button>
        </div>
      )}
    </div>
  )
}
