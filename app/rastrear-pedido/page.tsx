import type { Metadata } from 'next'
import RastrearPedidoForm from '@/components/storefront/RastrearPedidoForm'

export const metadata: Metadata = {
  title: 'Rastrear pedido',
  description: 'Consulta el estado de tu pedido en Madcarmo.',
}

const STEPS = [
  {
    title: 'Inicia sesión',
    text: 'Elige el método preferido para iniciar sesión.',
  },
  {
    title: 'Buscar pedido',
    text: 'Una vez hayas iniciado sesión, ve a la opción «Mi cuenta» y selecciona «Pedidos».',
  },
  {
    title: 'Número de pedido',
    text: 'En la sección «Pedidos» busca el pedido que deseas rastrear. Allí encontrarás un número con un formato similar a ORD-000001.',
  },
  {
    title: 'Consulta el pedido',
    text: 'Una vez encuentres el número de pedido, cópialo y pégalo junto con la cédula del comprador en los campos superiores de esta página. Luego haz clic en «Consultar pedido» para ver el estado de tu pedido.',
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
                <p className="text-sm text-gray-600 leading-relaxed">{step.text}</p>
              </div>
            </li>
          ))}
        </ol>
      </div>
    </div>
  )
}
