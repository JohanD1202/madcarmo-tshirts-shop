'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { toggleTshirtVisibilityAction } from '@/lib/actions/admin_tshirts_actions'
import { useToast } from '@/contexts/ToastContext'

type TshirtVisibilityToggleProps = {
  tshirtId: string
  isVisible: boolean
}

// Badge "Visible"/"Invisible" de la columna Estado (/admin/camisetas, ver
// TshirtList), convertido en toggle de un solo click: sin modal de
// confirmación (a diferencia de eliminar), cambia is_visible de inmediato.
//
// Optimistic update con rollback: el badge cambia al instante al hacer
// click, antes de que la Server Function responda; si falla, vuelve al
// valor anterior y muestra el error en un toast. `prevIsVisible` sincroniza
// el override optimista con la prop una vez que el servidor confirma (mismo
// patrón "ajustar estado durante el render" que ya usa TshirtList con
// prevTshirts) — así el botón no queda "pegado" a un valor optimista si la
// fila se vuelve a renderizar con datos frescos.
export default function TshirtVisibilityToggle({ tshirtId, isVisible }: TshirtVisibilityToggleProps) {
  const router = useRouter()
  const { showToast } = useToast()
  const [optimistic, setOptimistic] = useState<boolean | null>(null)
  const [prevIsVisible, setPrevIsVisible] = useState(isVisible)
  const [isPending, startTransition] = useTransition()

  if (isVisible !== prevIsVisible) {
    setPrevIsVisible(isVisible)
    setOptimistic(null)
  }

  const current = optimistic ?? isVisible

  function handleClick() {
    const next = !current
    setOptimistic(next)

    startTransition(async () => {
      const result = await toggleTshirtVisibilityAction(tshirtId, next)
      if (result.error) {
        setOptimistic(null)
        showToast(result.error, 'error')
        return
      }
      router.refresh()
    })
  }

  return (
    <button
      type="button"
      onClick={handleClick}
      disabled={isPending}
      aria-pressed={current}
      aria-label={current ? 'Marcar camiseta como inactiva' : 'Marcar camiseta como activa'}
      className={`
        text-xs px-2 py-1 rounded-full transition disabled:opacity-60 disabled:cursor-wait
        ${current
          ? 'bg-green-50 dark:bg-green-950/40 text-green-700 dark:text-green-400 hover:bg-green-100 dark:hover:bg-green-950/60'
          : 'bg-gray-100 dark:bg-gray-800 text-gray-500 dark:text-gray-400 hover:bg-gray-200 dark:hover:bg-gray-700'}
      `}
    >
      {current ? 'Visible' : 'Invisible'}
    </button>
  )
}
