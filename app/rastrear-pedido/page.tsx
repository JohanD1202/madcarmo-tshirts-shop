import type { Metadata } from 'next'
import RastrearPedidoForm from '@/components/storefront/RastrearPedidoForm'

export const metadata: Metadata = {
  title: 'Rastrear pedido',
  description: 'Consulta el estado de tu pedido en Madcarmo.',
}

const STEPS = [
  {
    title: 'Revisa tu correo',
    text: 'Al finalizar tu compra te enviamos un correo de confirmación con los datos de tu pedido.',
  },
  {
    title: 'Número de pedido',
    text: 'Copia el número de pedido del correo; tiene un formato similar a ORD-000123.',
  },
  {
    title: 'Documento del comprador',
    text: 'Ten a la mano el número de documento que usaste al momento de comprar.',
  },
  {
    title: 'Consulta tu pedido',
    text: 'Ingresa ambos datos en los campos de arriba y haz clic en «Consultar pedido» para ver el estado de tu pedido.',
  },
]

// Búsqueda resuelta 100% en cliente vía Server Action (ver
// RastrearPedidoForm / trackOrderAction): a diferencia del resto del
// panel admin (que filtra por query params en la URL), acá el segundo
// dato requerido es la cédula del comprador — un dato personal que nunca
// debe terminar en una URL (historial, logs, header Referer). Esta página
// se queda simple: solo el título, el formulario y las instrucciones.
export default function RastrearPedidoPage() {
  return (
    <div className="max-w-3xl mx-auto px-6 py-16">
      <h1 className="text-3xl font-semibold mb-8 text-center">Ingresa tu número de pedido</h1>

      <RastrearPedidoForm />

      <div className="mt-16">
        <h2 className="text-xl font-semibold mb-6">¿Cómo encuentro mi número de pedido?</h2>

        <ol className="flex flex-col gap-6">
          {STEPS.map((step, index) => (
            <li key={step.title} className="flex gap-4">
              <div className="shrink-0 w-8 h-8 rounded-full bg-black text-white flex items-center justify-center text-sm font-medium">
                {index + 1}
              </div>
              <div>
                <p className="font-medium mb-1">{step.title}</p>
                <p className="text-sm text-gray-600 dark:text-gray-400 leading-relaxed">{step.text}</p>
              </div>
            </li>
          ))}
        </ol>
      </div>
    </div>
  )
}
