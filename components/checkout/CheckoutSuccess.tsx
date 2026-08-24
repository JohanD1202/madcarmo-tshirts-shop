import Link from 'next/link'
import { CheckCircle2, Clock, XCircle, HelpCircle } from 'lucide-react'
import CopyReferenceButton from '@/components/ui/CopyReferenceButton'

export type CheckoutResultStatus = 'approved' | 'pending' | 'declined' | 'unknown'

type CheckoutSuccessProps = {
  status: CheckoutResultStatus
  orderReference: string | null
}

// Página de retorno del pago con Wompi (ver app/carrito/retorno/page.tsx).
// El resultado que muestra viene siempre de una verificación real hecha en
// servidor (getWompiReturnStatusAction) — nunca de los query params por sí
// solos. Mismo patrón visual que antes de la integración de pago (icono +
// tarjeta + botón), ahora parametrizado por resultado en vez de un único
// mensaje de éxito.
const CONTENT: Record<CheckoutResultStatus, { icon: typeof CheckCircle2; iconClass: string; title: string; description: (ref: string | null) => string }> = {
  approved: {
    icon: CheckCircle2,
    iconClass: 'text-black dark:text-gray-100',
    title: '¡Tu pedido fue confirmado!',
    description: (ref) =>
      ref
        ? `Tu pago fue aprobado y tu pedido quedó confirmado. Te enviamos un correo con los detalles.`
        : 'Tu pago fue aprobado. Te enviamos un correo con los detalles de tu pedido.',
  },
  pending: {
    icon: Clock,
    iconClass: 'text-yellow-600 dark:text-yellow-400',
    title: 'Tu pago está pendiente',
    description: () => 'Wompi todavía está confirmando tu pago. Te avisaremos por correo apenas se confirme — no es necesario que intentes pagar de nuevo.',
  },
  declined: {
    icon: XCircle,
    iconClass: 'text-red-600 dark:text-red-400',
    title: 'Tu pago fue rechazado',
    description: () => 'El pago no pudo completarse y tu pedido no fue confirmado. Puedes volver a intentarlo desde el carrito.',
  },
  unknown: {
    icon: HelpCircle,
    iconClass: 'text-gray-500 dark:text-gray-400',
    title: 'No pudimos verificar tu pago',
    description: () => 'Si alcanzaste a pagar, te contactaremos por correo apenas confirmemos el resultado con Wompi.',
  },
}

export default function CheckoutSuccess({ status, orderReference }: CheckoutSuccessProps) {
  const { icon: Icon, iconClass, title, description } = CONTENT[status]

  return (
    <div className="flex flex-col items-center justify-center text-center py-24 px-6">
      <div className="w-20 h-20 rounded-full bg-gray-100 dark:bg-gray-800 flex items-center justify-center mb-6">
        <Icon size={32} className={iconClass} />
      </div>

      <h2 className="text-xl font-semibold mb-2">{title}</h2>
      {orderReference && (
        <div className="flex items-center justify-center gap-1.5 mb-1 max-w-sm">
          <p className="font-bold text-black dark:text-gray-100">
            Referencia: {orderReference}
          </p>
          <CopyReferenceButton reference={orderReference} />
        </div>
      )}
      <p className="text-gray-500 dark:text-gray-400 mb-8 max-w-sm">{description(orderReference)}</p>

      <Link
        href="/"
        className="bg-black text-white px-8 py-3 rounded-full text-sm font-medium tracking-wide hover:bg-gray-800 transition"
      >
        Volver a la tienda
      </Link>
    </div>
  )
}
