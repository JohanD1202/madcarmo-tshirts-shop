import { Check } from 'lucide-react'
import type { CheckoutStepStatus } from '@/types/checkout'

export type CheckoutStepHeaderItem = {
  step: number
  label: string
  status: CheckoutStepStatus
  // Independiente de `status`: un paso futuro puede ya ser navegable (el
  // usuario validó todos los anteriores) sin por eso estar 'complete' ni
  // ser el 'active' — status sigue controlando el color (evidente cuál es
  // el actual/completados/faltan), clickable controla si responde al click.
  clickable: boolean
  onSelect: () => void
}

type CheckoutStepsHeaderProps = {
  steps: CheckoutStepHeaderItem[]
}

// Encabezado de progreso horizontal, independiente de los badges numerados
// que ya tiene cada CheckoutStepCard: ese número interno se pisa con un
// check en cuanto el paso queda 'complete' (correcto ahí, para no mostrar
// un "2" tachado dentro de su propia tarjeta), pero eso hacía que los
// pasos ya completos "desaparecieran" como número en la vista general.
// Este header sí necesita mostrar los 4 números/etiquetas siempre,
// distinguiendo completado (check) / actual (relleno) / futuro (apagado).
export default function CheckoutStepsHeader({ steps }: CheckoutStepsHeaderProps) {
  return (
    <ol className="flex flex-nowrap items-center justify-center gap-2 sm:gap-4 overflow-x-auto pb-2 mb-8 -mx-6 px-6 sm:mx-0 sm:px-0">
      {steps.map((item, index) => {
        const isComplete = item.status === 'complete'
        const isActive = item.status === 'active'

        return (
          <li key={item.step} className="flex items-center gap-2 sm:gap-4 shrink-0">
            <button
              type="button"
              onClick={item.onSelect}
              disabled={!item.clickable}
              aria-current={isActive ? 'step' : undefined}
              className={`flex items-center gap-2 rounded-full transition ${
                item.clickable ? 'cursor-pointer hover:opacity-70' : 'cursor-not-allowed'
              }`}
            >
              <span
                className={`w-6 h-6 shrink-0 rounded-full flex items-center justify-center text-xs font-medium transition ${
                  isActive
                    ? 'bg-black text-white'
                    : isComplete
                      ? 'bg-gray-200 text-gray-600 dark:bg-gray-700 dark:text-gray-400'
                      : 'bg-gray-100 text-gray-300 dark:bg-gray-800 dark:text-gray-600'
                }`}
              >
                {isComplete ? <Check size={12} /> : item.step}
              </span>
              <span
                className={`text-xs sm:text-sm font-medium whitespace-nowrap transition ${
                  isActive ? 'text-black dark:text-gray-100' : isComplete ? 'text-gray-500 dark:text-gray-400' : 'text-gray-300 dark:text-gray-600'
                }`}
              >
                {item.label}
              </span>
            </button>

            {index < steps.length - 1 && <span className="w-4 sm:w-10 h-px bg-gray-200 dark:bg-gray-700" aria-hidden="true" />}
          </li>
        )
      })}
    </ol>
  )
}
