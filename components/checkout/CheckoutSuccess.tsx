import Link from 'next/link'
import { CheckCircle2 } from 'lucide-react'

type CheckoutSuccessProps = {
  reference: string
}

// Pantalla final del checkout mientras no exista integración de pago: el
// pedido ya se creó (orders + order_items) con status 'pending'; no hay
// registro de payment todavía (lo crea la futura integración con la
// pasarela). Mismo patrón visual que EmptyCart, para consistencia con el
// resto del flujo de carrito.
export default function CheckoutSuccess({ reference }: CheckoutSuccessProps) {
  return (
    <div className="flex flex-col items-center justify-center text-center py-24 px-6">
      <div className="w-20 h-20 rounded-full bg-gray-100 dark:bg-gray-800 flex items-center justify-center mb-6">
        <CheckCircle2 size={32} className="text-black dark:text-gray-100" />
      </div>

      <h2 className="text-xl font-semibold mb-2">¡Tu pedido fue creado correctamente!</h2>
      <p className="text-gray-500 dark:text-gray-400 mb-1 max-w-sm">
        Referencia <span className="font-medium text-black dark:text-gray-100">{reference}</span>
      </p>
      <p className="text-gray-500 dark:text-gray-400 mb-8 max-w-sm">
        Tu pedido quedó registrado y pendiente de pago. El siguiente paso será completar el pago — nos pondremos en contacto para coordinarlo (todavía no hay pago en línea disponible).
      </p>

      <Link
        href="/"
        className="bg-black text-white px-8 py-3 rounded-full text-sm font-medium tracking-wide hover:bg-gray-800 transition"
      >
        Volver a la tienda
      </Link>
    </div>
  )
}
