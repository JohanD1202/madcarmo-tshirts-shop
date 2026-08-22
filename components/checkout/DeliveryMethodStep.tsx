'use client'

import Link from 'next/link'
import type { CheckoutAddress, CheckoutDeliveryMethod, CheckoutDocumentType, CheckoutRecipient } from '@/types/checkout'
import type { CheckoutBuyerInfoErrors, CheckoutBuyerInfoField } from '@/lib/checkout/checkout_validation'
import type { Address } from '@/types/database'
import { DOCUMENT_TYPE_OPTIONS } from '@/lib/checkout/checkout_constants'
import { getDepartments, getMunicipalitiesByDepartment } from '@/lib/data/colombia_locations'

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

const DEPARTMENTS = getDepartments()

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
        className={`w-full border rounded-lg px-4 py-3 outline-none focus:ring-2 text-sm dark:bg-gray-900 dark:text-gray-100 dark:placeholder-gray-500 ${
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
  children: React.ReactNode
}

// Calcado de CheckboxField en BuyerInfoForm.tsx (mismo componente, sin
// error/showError porque este checkbox no tiene validación propia) — se
// duplica acá siguiendo el mismo criterio ya usado en este archivo para
// Field/Select (cada paso del checkout define sus propios controles
// presentacionales chicos, ninguno se comparte entre pasos).
function CheckboxField({ checked, onChange, children }: CheckboxFieldProps) {
  return (
    <label className="flex items-start gap-3 text-sm cursor-pointer">
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="mt-0.5 accent-black"
      />
      <span>{children}</span>
    </label>
  )
}

type SelectOption = { value: string; label: string }

type SelectProps = {
  label: string
  value: string
  options: SelectOption[]
  placeholder: string
  disabled?: boolean
  error?: string
  showError: boolean
  onChange: (value: string) => void
  onBlur?: () => void
  required?: boolean
}

function Select({ label, value, options, placeholder, disabled = false, error, showError, onChange, onBlur, required = true }: SelectProps) {
  const hasError = showError && !!error

  return (
    <div>
      <label className={`block text-sm font-medium mb-2 ${disabled ? 'text-gray-400 dark:text-gray-500' : ''}`}>
        {label} {required && <span className="text-red-600 dark:text-red-400">*</span>}
      </label>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onBlur={onBlur}
        disabled={disabled}
        className={`w-full border rounded-lg px-4 py-3 outline-none focus:ring-2 text-sm ${
          disabled
            ? 'bg-gray-100 text-gray-400 border-gray-200 cursor-not-allowed dark:bg-gray-800 dark:text-gray-500 dark:border-gray-700'
            : `bg-white dark:bg-gray-900 dark:text-gray-100 ${hasError ? 'border-red-400 focus:ring-red-400 dark:border-red-500' : 'border-gray-300 dark:border-gray-700 focus:ring-black dark:focus:ring-gray-500'}`
        }`}
      >
        {/* Solo deshabilitada cuando el campo es obligatorio (Departamento/
            Municipio): así el usuario no puede "quedarse" en un placeholder
            inválido. Si es opcional (ej. tipo de documento del
            destinatario), el placeholder debe seguir siendo una opción
            elegible en todo momento — de lo contrario, una vez elegido un
            valor real, ya no habría forma de volver a "sin selección". */}
        <option value="" disabled={required}>
          {placeholder}
        </option>
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
      {hasError && <p className="text-xs text-red-600 dark:text-red-400 mt-1">{error}</p>}
    </div>
  )
}

type DeliveryMethodStepProps = {
  value: CheckoutDeliveryMethod | null
  onChange: (value: CheckoutDeliveryMethod) => void
  address: CheckoutAddress
  setAddressField: (field: keyof CheckoutAddress, value: string) => void
  setDepartment: (value: string) => void
  recipient: CheckoutRecipient
  setRecipientName: (value: string) => void
  setRecipientDocumentType: (value: CheckoutDocumentType) => void
  setRecipientDocumentNumber: (value: string) => void
  notes: string
  setNotes: (value: string) => void
  errors: CheckoutBuyerInfoErrors
  touched: Partial<Record<CheckoutBuyerInfoField, boolean>>
  submitted: boolean
  handleBlur: (field: CheckoutBuyerInfoField) => void
  onContinue: () => void
  // Direcciones guardadas del comprador (ver useSavedAddresses). El
  // selector "Usar otra dirección" solo aparece con 2 o más — con 0 el
  // checkout se comporta igual que hoy, y con exactamente 1 ya se
  // autocompletó sola (ver CarritoPage), sin necesidad de elegir entre
  // opciones.
  savedAddresses: Address[]
  onSelectSavedAddress: (address: Address) => void
  // Id de la dirección guardada actualmente reflejada en el selector (o
  // null si ninguna) — controlado por CarritoPage, no estado local de este
  // componente: CarritoPage es quien decide autocompletar sola una
  // predeterminada (ver requisito "predeterminada primero"), así que
  // también es quien sabe qué debe verse ya elegido en el <select>.
  selectedSavedAddressId: string | null
  // Vuelve a elegir el placeholder ("Selecciona una dirección guardada
  // (opcional)") — desvincula la dirección seleccionada y limpia los
  // campos que ella había autocompletado (ver clearSavedAddress en
  // useCheckoutBuyerInfo.ts), sin tocar la dirección guardada en Mi Cuenta.
  onClearSavedAddress: () => void
  // true solo cuando ya se confirmó (vía useSavedAddresses/getUser) que no
  // hay sesión — nunca se infiere de navegador/IP/localStorage.
  showLoginPrompt: boolean
  // Checkbox "Guarda esta dirección para futuras compras" — visible para
  // invitados (para poder ofrecerles iniciar sesión y guardarla) y para
  // autenticados sin ninguna dirección guardada todavía (ver requisito
  // "usuario autenticado sin direcciones guardadas"). Un autenticado que ya
  // tiene direcciones las gestiona desde Mi Cuenta → Direcciones, así que
  // acá no se le vuelve a ofrecer (evita pisar sin querer su predeterminada
  // actual con "Dirección Guardada").
  showSaveAddressOption: boolean
  saveAddressForFuture: boolean
  setSaveAddressForFuture: (value: boolean) => void
}

export default function DeliveryMethodStep({
  value,
  onChange,
  address,
  setAddressField,
  setDepartment,
  recipient,
  setRecipientName,
  setRecipientDocumentType,
  setRecipientDocumentNumber,
  notes,
  setNotes,
  errors,
  touched,
  submitted,
  handleBlur,
  onContinue,
  savedAddresses,
  onSelectSavedAddress,
  selectedSavedAddressId,
  onClearSavedAddress,
  showLoginPrompt,
  showSaveAddressOption,
  saveAddressForFuture,
  setSaveAddressForFuture,
}: DeliveryMethodStepProps) {
  function shouldShow(field: CheckoutBuyerInfoField) {
    return submitted || !!touched[field]
  }

  const departmentOptions: SelectOption[] = DEPARTMENTS.map((d) => ({ value: d.name, label: d.name }))
  const municipalityOptions: SelectOption[] = getMunicipalitiesByDepartment(address.department).map((m) => ({
    value: m,
    label: m,
  }))
  const isValid = Object.keys(errors).length === 0

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-3">
        {DELIVERY_OPTIONS.map((option) => (
          <label
            key={option.value}
            className={`flex items-start gap-3 border rounded-xl px-4 py-4 cursor-pointer transition ${
              value === option.value ? 'border-black dark:border-gray-100' : 'border-gray-200 hover:border-gray-300 dark:border-gray-800 dark:hover:border-gray-700'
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
              <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">{option.description}</p>
            </div>
          </label>
        ))}
      </div>

      {value === 'standard' && (
        <div className="flex flex-col gap-5 pt-2">
          <h3 className="text-sm font-semibold text-gray-900 dark:text-gray-100 -mb-1">Datos de envío</h3>

          {savedAddresses.length >= 2 && (
            <div>
              <label className="block text-sm font-medium mb-2">Usar otra dirección</label>
              <select
                value={selectedSavedAddressId ?? ''}
                onChange={(e) => {
                  if (!e.target.value) {
                    onClearSavedAddress()
                    return
                  }
                  const selected = savedAddresses.find((a) => a.id === e.target.value)
                  if (selected) onSelectSavedAddress(selected)
                }}
                className="w-full border border-gray-300 dark:border-gray-700 rounded-lg px-4 py-3 outline-none focus:ring-2 focus:ring-black dark:focus:ring-gray-500 text-sm bg-white dark:bg-gray-900 dark:text-gray-100"
              >
                {/* Sin `disabled`: a diferencia del Select genérico de más
                    abajo, este placeholder SÍ debe poder volver a elegirse
                    una vez ya se escogió una dirección real — es lo que
                    dispara onClearSavedAddress (ver onChange arriba). Y
                    `value` ya no queda fijo en "" (ver arriba): el <select>
                    ahora refleja de verdad cuál dirección está aplicada. */}
                <option value="">Selecciona una dirección guardada (opcional)</option>
                {savedAddresses.map((saved) => (
                  <option key={saved.id} value={saved.id}>
                    {saved.label}
                  </option>
                ))}
              </select>
            </div>
          )}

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
            <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">
              Se completa automáticamente con tu nombre; puedes editarlo si el pedido lo recibirá otra persona.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
            <Select
              label="Tipo de documento del destinatario"
              value={recipient.documentType}
              options={DOCUMENT_TYPE_OPTIONS}
              placeholder="Selecciona un tipo (opcional)"
              required={false}
              showError={false}
              onChange={(v) => setRecipientDocumentType(v as CheckoutDocumentType)}
            />
            <Field
              label="Documento del destinatario"
              value={recipient.documentNumber}
              error={errors.recipientDocumentNumber}
              showError={shouldShow('recipientDocumentNumber')}
              onChange={setRecipientDocumentNumber}
              onBlur={() => handleBlur('recipientDocumentNumber')}
              placeholder="Ej: 1020304050 (opcional)"
              required={false}
            />
          </div>

          <div>
            <Field
              label="Teléfono de envío"
              type="tel"
              value={address.phone}
              error={errors.shippingPhone}
              showError={shouldShow('shippingPhone')}
              onChange={(v) => setAddressField('phone', v)}
              onBlur={() => handleBlur('shippingPhone')}
              placeholder="Ej: 3001234567"
            />
            <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">
              Se completa automáticamente con tu teléfono; puedes editarlo si el pedido lo recibirá otra persona
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
            <Select
              label="Departamento"
              value={address.department}
              options={departmentOptions}
              placeholder="Seleccione departamento"
              error={errors.department}
              showError={shouldShow('department')}
              onChange={setDepartment}
              onBlur={() => handleBlur('department')}
            />
            <Select
              label="Municipio"
              value={address.city}
              options={municipalityOptions}
              placeholder="Seleccione municipio"
              disabled={!address.department}
              error={errors.city}
              showError={shouldShow('city')}
              onChange={(v) => setAddressField('city', v)}
              onBlur={() => handleBlur('city')}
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
            label="Barrio / Conjunto"
            value={address.neighborhood}
            error={errors.neighborhood}
            showError={shouldShow('neighborhood')}
            onChange={(v) => setAddressField('neighborhood', v)}
            onBlur={() => handleBlur('neighborhood')}
            placeholder="Ej: Barrio Laureles o Conjunto Los Almendros"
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
            <label className="block text-sm font-medium mb-2">Notas de envío</label>
            <textarea
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Indicaciones adicionales para la entrega (opcional)"
              rows={3}
              className="w-full border rounded-lg px-4 py-3 outline-none focus:ring-2 focus:ring-black dark:focus:ring-gray-500 text-sm resize-none dark:bg-gray-900 dark:border-gray-700 dark:text-gray-100 dark:placeholder-gray-500"
            />
          </div>

          {/* Solo se ofrece a invitados (para poder autenticarlos y
              guardarla) y a autenticados sin ninguna dirección guardada
              todavía — ver showSaveAddressOption en CarritoPage. Un
              invitado que la marca y continúa se envía a /login (nunca se
              guarda nada antes de autenticarse, ver handleContinueDelivery)
              conservando exactamente el estado del checkout (carrito,
              paso, formulario) gracias a que CheckoutBuyerInfo ya persiste
              en localStorage y el paso en sessionStorage. */}
          {showSaveAddressOption && (
            <CheckboxField checked={saveAddressForFuture} onChange={setSaveAddressForFuture}>
              Guarda esta dirección para futuras compras
            </CheckboxField>
          )}

          {showLoginPrompt && (
            <p className="text-sm text-gray-600 bg-gray-50 border border-gray-200 rounded-lg px-4 py-3 dark:text-gray-400 dark:bg-gray-800 dark:border-gray-800">
              Guarda esta información para no repetirla en tu próxima compra.{' '}
              <Link
                href={`/registro?next=${encodeURIComponent('/carrito')}`}
                className="font-semibold underline hover:text-black dark:hover:text-gray-100"
              >
                Regístrate
              </Link>{' '}
              si no tienes una cuenta o{' '}
              <Link
                href={`/login?next=${encodeURIComponent('/carrito')}`}
                className="font-semibold underline hover:text-black dark:hover:text-gray-100"
              >
                Inicia Sesión
              </Link>{' '}
              si ya tienes una.
            </p>
          )}

          {/* No se deshabilita cuando es inválido: el click debe seguir
              disparando onContinue -> markShippingSubmitted(), que revela
              los errores de todos los campos (ver mismo criterio en
              BuyerInfoForm). onContinue decide si de verdad avanza. */}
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
      )}
    </div>
  )
}
