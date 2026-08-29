import type { Metadata } from 'next'
import Link from 'next/link'
import FaqSection, { type FaqItem } from '@/components/help/FaqSection'

export const metadata: Metadata = {
  title: 'Preguntas frecuentes',
  description:
    'Resuelve tus dudas sobre cómo comprar en Madcarmo, el despacho y la entrega de tu pedido, y conoce nuestros canales de atención.',
}

// Enlace de WhatsApp de atención (número de Madcarmo: 3107312102) con el
// mensaje de Madcarmo precargado. Se deja literal — no se arma con
// getWhatsAppLink() — porque el requisito fija esta URL exacta (formato
// api.whatsapp.com y este texto), distinta del enlace de asesoría de venta
// del botón flotante.
const WHATSAPP_SUPPORT_LINK =
  'https://api.whatsapp.com/send?phone=573107312102&text=Tengo%20preguntas%20sobre%20mi%20pedido%20Madcarmo'

const SUPPORT_EMAIL = 'madcarmo.col@gmail.com'

// Categorías de la FAQ. Para añadir una nueva (Pagos, Cambios y
// devoluciones, Promociones, Mi cuenta, …) basta con agregar otro objeto a
// este array: la página ya lo renderiza en orden.
const FAQ_SECTIONS: { title: string; items: FaqItem[] }[] = [
  {
    title: 'Compras online',
    items: [
      {
        question: '¿Cómo comprar en Madcarmo?',
        answer: (
          <p>
            Elige los productos que quieras, selecciona talla, color y cantidad y haz clic en
            «Agregar al carrito». Cuando termines, abre tu carrito, revisa que todo esté correcto y
            presiona «Finalizar compra». Luego ingresas tus datos, eliges el método de entrega y
            realizas el pago con Wompi. Tienes el paso a paso completo en nuestra guía{' '}
            <Link
              href="/como-comprar"
              className="underline underline-offset-4 hover:text-black dark:hover:text-white"
            >
              ¿Cómo comprar en www.madcarmo.com?
            </Link>
            .
          </p>
        ),
      },
      {
        question: '¿Necesito crear una cuenta para comprar?',
        answer: (
          <p>
            No es obligatorio. Puedes completar tu compra como invitado ingresando tus datos al
            momento de pagar. Crear una cuenta es opcional y te permite guardar tus datos y
            direcciones, y consultar el estado y el historial de tus pedidos desde «Mi Cuenta».
          </p>
        ),
      },
      {
        question: '¿Cómo agrego productos al carrito?',
        answer: (
          <p>
            Dentro de la página de un producto, selecciona la talla, el color y la cantidad que
            quieres y haz clic en «Agregar al carrito». El producto queda guardado en tu carrito y
            puedes seguir explorando la tienda antes de finalizar tu pedido.
          </p>
        ),
      },
      {
        question: '¿Puedo comprar más de un producto?',
        answer: (
          <p>
            Sí. Puedes añadir varios productos y varias unidades a tu carrito. Antes de pagar podrás
            ajustar las cantidades o quitar lo que no quieras. La disponibilidad de cada talla y
            color se valida en el carrito y de nuevo al momento del pago.
          </p>
        ),
      },
      {
        question: '¿Cómo verifico mi pedido antes de pagar?',
        answer: (
          <p>
            Al «Finalizar compra» pasas por los pasos de Pedido, Información del cliente, Método de
            entrega y Pago. En cada uno puedes revisar los productos, las cantidades, la dirección de
            entrega, el costo de envío, el descuento aplicado (si usaste un código) y el total antes
            de confirmar el pago.
          </p>
        ),
      },
      {
        question: '¿Cómo sé que mi compra fue realizada correctamente?',
        answer: (
          <p>
            Tu pedido queda confirmado únicamente cuando Wompi aprueba el pago. Al aprobarse verás
            una pantalla de confirmación con el número de referencia de tu pedido (con formato
            similar a ORD-000123) y recibirás un correo con los detalles en la dirección que
            registraste. Si cierras la ventana de pago, no te preocupes: la confirmación se procesa
            igual apenas Wompi notifica el resultado.
          </p>
        ),
      },
    ],
  },
  {
    title: 'Despacho y entrega',
    items: [
      {
        question: '¿Dónde realizan envíos?',
        answer: (
          <p>
            Realizamos envíos a todo el territorio nacional. Durante la compra eliges tu
            departamento y municipio de una lista, y el pedido se envía a la dirección que
            registres.
          </p>
        ),
      },
      {
        question: '¿Cuánto cuesta el envío?',
        answer: (
          <p>
            El costo del envío se calcula según la ciudad de destino que indiques en la compra. Los
            pedidos iguales o superiores a $250.000 tienen envío gratis, y en algunas ciudades el
            envío es siempre gratis. El valor exacto se muestra en el paso de «Método de entrega»,
            antes de pagar.
          </p>
        ),
      },
      {
        question: '¿Cuándo recibiré mi pedido?',
        answer: (
          <p>
            El tiempo estimado incluye la preparación del pedido y el tiempo de transporte, y se te
            informa durante el proceso de compra. Cuando tu pedido sale, pasa al estado «Enviado» y
            te compartimos el número de guía para que hagas seguimiento con la transportadora.
          </p>
        ),
      },
      {
        question: '¿Cómo puedo rastrear mi pedido?',
        answer: (
          <p>
            Puedes rastrearlo en{' '}
            <Link
              href="/rastrear-pedido"
              className="underline underline-offset-4 hover:text-black dark:hover:text-white"
            >
              Rastrea tu pedido
            </Link>{' '}
            ingresando tu número de pedido (formato ORD-000123) y el número de documento con el que
            compraste. Si tienes cuenta, también puedes verlo desde «Mi Cuenta». Cuando tu pedido es
            enviado, recibes por correo el número de guía y la transportadora para consultar el
            estado del envío.
          </p>
        ),
      },
      {
        question: '¿Dónde puedo consultar el estado de mi pedido?',
        answer: (
          <div className="space-y-3">
            <p>
              Desde la página{' '}
              <Link
                href="/rastrear-pedido"
                className="underline underline-offset-4 hover:text-black dark:hover:text-white"
              >
                Rastrea tu pedido
              </Link>
              , o desde «Mi Cuenta → Pedidos» si compraste con una cuenta. Tu pedido pasa por estos
              estados:
            </p>
            <ul className="list-disc space-y-1 pl-5">
              <li>
                <strong>Confirmado:</strong> el pago fue aprobado y registramos tu pedido.
              </li>
              <li>
                <strong>Empacado:</strong> tu pedido está preparado y listo para despacho.
              </li>
              <li>
                <strong>Enviado:</strong> tu pedido salió; ya cuentas con número de guía.
              </li>
              <li>
                <strong>Entregado:</strong> el pedido llegó a la dirección registrada.
              </li>
            </ul>
          </div>
        ),
      },
      {
        question: '¿Qué ocurre después de realizar la compra?',
        answer: (
          <p>
            Una vez Wompi aprueba el pago, tu pedido queda «Confirmado» y recibes un correo de
            confirmación (puede tardar hasta un día hábil en llegar). Luego preparamos tu pedido, lo
            despachamos a la dirección que registraste y te compartimos el número de guía cuando sea
            enviado, para que le hagas seguimiento desde tu cuenta o en «Rastrea tu pedido».
          </p>
        ),
      },
    ],
  },
]

function SupportChannels() {
  return (
    <section className="mt-16 border-t border-gray-200 pt-12 dark:border-gray-800">
      <p className="text-gray-700 dark:text-gray-300">
        Puedes comunicarte a través de nuestros canales de atención:
      </p>

      <div className="mt-6 flex flex-col gap-6">
        <div>
          <h3 className="font-semibold">WhatsApp</h3>
          <p className="mt-1 text-gray-700 dark:text-gray-300">
            A través de nuestro canal de WhatsApp, dando clic{' '}
            <a
              href={WHATSAPP_SUPPORT_LINK}
              target="_blank"
              rel="noopener noreferrer"
              className="font-medium underline underline-offset-4 hover:text-black dark:hover:text-white"
            >
              aquí
            </a>
            .
          </p>
        </div>

        <div>
          <h3 className="font-semibold">Correo electrónico</h3>
          <p className="mt-1 text-gray-700 dark:text-gray-300">
            A través de nuestro correo{' '}
            <a
              href={`mailto:${SUPPORT_EMAIL}`}
              className="font-medium underline underline-offset-4 hover:text-black dark:hover:text-white"
            >
              {SUPPORT_EMAIL}
            </a>
          </p>
        </div>

        <div>
          <h3 className="font-semibold">Página web</h3>
          <p className="mt-1 text-gray-700 dark:text-gray-300">
            A través de nuestra página web madcarmo.com en el formulario de{' '}
            {/* El formulario de Contáctanos todavía no existe: se muestra
                destacado pero sin enlace, hasta que esa funcionalidad se
                implemente. */}
            <span className="font-semibold text-black dark:text-white">Contáctanos</span>.
          </p>
        </div>
      </div>

      <p className="mt-12 text-center text-gray-700 dark:text-gray-300">
        Nuestro equipo estará atento y te ayudará a resolver el inconveniente.
      </p>
    </section>
  )
}

export default function PreguntasFrecuentesPage() {
  return (
    // Mismo gutter lateral (px-6) que el Centro de Ayuda; ancho de lectura
    // acotado (max-w-3xl) como el resto de páginas de contenido.
    <div className="mx-auto max-w-3xl px-6 py-16">
      <h1 className="text-3xl font-semibold" style={{ fontFamily: 'Fredoka' }}>
        PREGUNTAS FRECUENTES
      </h1>
      <p className="mt-3 text-gray-600 dark:text-gray-400">
        Resuelve las dudas más comunes sobre tu compra y la entrega de tu pedido en Madcarmo.
      </p>

      <hr className="my-12 border-gray-200 dark:border-gray-800" />

      <div className="flex flex-col gap-14">
        {FAQ_SECTIONS.map((section) => (
          <FaqSection key={section.title} title={section.title} items={section.items} />
        ))}
      </div>

      <SupportChannels />
    </div>
  )
}
