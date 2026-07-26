'use client'

import type { CheckoutDeliveryMethod } from '@/types/checkout'

type DeliveryOption = {
  value: CheckoutDeliveryMethod
  label: string
  description: string
}

const DELIVERY_OPTIONS: DeliveryOption[] = [
  { value: 'standard', label: 'Envío estándar', description: 'Recibe tu pedido en la dirección indicada.' },
  { value: 'pickup', label: 'Recoger en tienda', description: 'Retira tu pedido en nuestro punto físico.' },
]

type DeliveryMethodStepProps = {
  value: CheckoutDeliveryMethod | null
  onChange: (value: CheckoutDeliveryMethod) => void
}

export default function DeliveryMethodStep({ value, onChange }: DeliveryMethodStepProps) {
  return (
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
  )
}
