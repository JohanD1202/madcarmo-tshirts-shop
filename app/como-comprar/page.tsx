import type { Metadata } from 'next'
import Tutorial, { type TutorialStep } from '@/components/help/Tutorial'

export const metadata: Metadata = {
  title: '¿Cómo comprar en Madcarmo?',
  description:
    'Guía paso a paso para comprar en www.madcarmo.com: elegir productos, revisar el carrito, ingresar tus datos, método de entrega y pago.',
}

// Métodos de pago que Madcarmo planea ofrecer a través de Wompi. Es
// contenido informativo del instructivo: NO altera la integración real del
// checkout ni habilita métodos nuevos (ver checkout / Wompi).
const PAYMENT_METHODS = [
  'MasterCard',
  'Visa',
  'American Express',
  'Nequi',
  'DaviPlata',
  'Bancolombia',
  'PSE',
  'Su+Pay',
  'QR Interoperable',
  'Corresponsales Bancolombia — paga en punto físico',
]

const STEPS: TutorialStep[] = [
  {
    title: 'Paso 1.',
    body: (
      <p>
        Selecciona los artículos que quieres comprar. Elige la talla, color y cantidad que deseas y
        haz clic en <strong>“Agregar al carrito”</strong>. Así, podrás añadirlo a tu carrito de
        compras y seguir explorando otros productos antes de finalizar tu pedido.
      </p>
    ),
  },
  {
    title: 'Paso 2.',
    body: (
      <p>
        Cuando termines de elegir tus productos recuerda verificar tu carrito de compras y asegurarte
        que todo este correcto. Luego presiona el botón <strong>“Finalizar compra”.</strong>
      </p>
    ),
  },
  {
    title: 'Paso 3.',
    body: (
      <p>
        Si ya tienes una cuenta, el sistema cargará automáticamente tus datos personales. Si es tu
        primera compra, deberás ingresar tus datos personales:{' '}
        <strong>
          nombre, apellido, número de cédula, correo electrónico y teléfono de contacto.
        </strong>
      </p>
    ),
  },
  {
    title: 'Paso 4.',
    body: (
      <p>
        Luego, haz clic en el botón <strong>&quot;Método de entrega&quot;</strong>. Verifica o agrega
        tu dirección de entrega, asegúrate de que los datos estén correctos y continúa haciendo clic
        en <strong>“Pago”.</strong>
      </p>
    ),
  },
  {
    title: 'Paso 5.',
    body: (
      <p>
        Haz click en <strong>“Redirigir a Wompi”</strong>
      </p>
    ),
  },
  {
    title: 'Paso 6.',
    body: (
      <>
        <p>Allí elige tu método de pago preferido:</p>
        <ul className="list-disc space-y-1 pl-5">
          {PAYMENT_METHODS.map((method) => (
            <li key={method}>{method}</li>
          ))}
        </ul>
        <p>
          Una vez selecciones el método de pago, haz clic en{' '}
          <strong>“Continuar con el pago”</strong> ¡y listo!
        </p>
      </>
    ),
  },
]

export default function ComoComprarPage() {
  return (
    <Tutorial
      title={
        <>
          ¿Cómo comprar en{' '}
          <a
            href="https://www.madcarmo.com"
            className="underline underline-offset-4 hover:text-gray-600 dark:hover:text-gray-400"
          >
            www.madcarmo.com
          </a>
          ?
        </>
      }
      subtitle="Comprar en Madcarmo es muy fácil. Solo sigue estos pasos:"
      steps={STEPS}
      note={
        <>
          <strong>Nota:</strong> recibirás una confirmación de tu pedido en el correo registrado
          junto con los detalles del envío. Recuerda que este correo puede tardar hasta un día hábil
          en llegar. Tu pedido será preparado y enviado a la dirección que registraste, y podrás
          hacerle seguimiento a través de tu cuenta de Madcarmo o con el número de guía que te
          compartiremos una vez la orden sea enviada.
        </>
      }
    />
  )
}
