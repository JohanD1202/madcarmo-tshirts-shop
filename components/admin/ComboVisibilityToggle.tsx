'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { toggleComboVisibilityAction } from '@/lib/actions/admin_combos_actions'
import { useToast } from '@/contexts/ToastContext'

type ComboVisibilityToggleProps = {
  comboId: string
  isVisible: boolean
}

// Mismo componente que TshirtVisibilityToggle/CapVisibilityToggle (badge
// "Visible"/"Invisible" de la columna Estado, toggle de un solo click con
// optimistic update + rollback), apuntando a toggleComboVisibilityAction —
// ver CapVisibilityToggle.tsx para el razonamiento completo del patrón.
export default function ComboVisibilityToggle({ comboId, isVisible }: ComboVisibilityToggleProps) {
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
      const result = await toggleComboVisibilityAction(comboId, next)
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
      aria-label={current ? 'Marcar combo como inactivo' : 'Marcar combo como activo'}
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
