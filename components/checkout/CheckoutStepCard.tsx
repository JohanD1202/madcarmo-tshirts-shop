import { Check, Lock } from 'lucide-react'
import type { CheckoutStepStatus } from '@/types/checkout'

type CheckoutStepCardProps = {
  step: number
  title: string
  status: CheckoutStepStatus
  lockedMessage?: string
  children: React.ReactNode
}

export default function CheckoutStepCard({ step, title, status, lockedMessage, children }: CheckoutStepCardProps) {
  const locked = status === 'locked'
  const complete = status === 'complete'

  return (
    <div className={`rounded-2xl border transition ${locked ? 'border-gray-100 bg-gray-50 dark:border-gray-800 dark:bg-gray-800' : 'border-gray-200 bg-white dark:border-gray-800 dark:bg-gray-800'}`}>
      <div className="flex items-center gap-3 px-6 py-5">
        <span
          className={`w-8 h-8 shrink-0 rounded-full flex items-center justify-center text-sm font-medium ${
            locked ? 'bg-gray-200 text-gray-400 dark:bg-gray-700 dark:text-gray-500' : 'bg-black text-white'
          }`}
        >
          {complete ? <Check size={16} /> : step}
        </span>
        <h2 className={`font-semibold ${locked ? 'text-gray-400 dark:text-gray-500' : ''}`}>{title}</h2>
        {locked && <Lock size={16} className="ml-auto text-gray-300 dark:text-gray-600" aria-hidden="true" />}
      </div>

      {locked ? (
        lockedMessage && <p className="px-6 pb-6 -mt-2 text-sm text-gray-400 dark:text-gray-500">{lockedMessage}</p>
      ) : (
        <div className="px-6 pb-6">{children}</div>
      )}
    </div>
  )
}
