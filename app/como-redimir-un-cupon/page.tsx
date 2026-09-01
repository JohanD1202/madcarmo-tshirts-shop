import type { Metadata } from 'next'
import Link from 'next/link'
import Tutorial, { type TutorialStep } from '@/components/help/Tutorial'

export const metadata: Metadata = {
  title: 'Cómo redimir un cupón',
  description:
    'Guía paso a paso para redimir un cupón de descuento en www.madcarmo.com: agregar productos, revisar el carrito, ingresar tus datos, aplicar el código en el resumen del pedido y pagar.',
}

// Métodos de pago que Madcarmo ofrece a través de Wompi. Es contenido
// informativo del instructivo — el mismo listado y criterio que
// app/como-comprar/page.tsx: NO altera la integración real del checkout ni
// habilita métodos nuevos (los medios efectivos los define Wompi en su
// entorno de pago).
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
        Ingresa a{' '}
        <a
          href="https://www.madcarmo.com"
          className="underline underline-offset-4 hover:text-gray-600 dark:hover:text-gray-400"
        >
          madcarmo.com
        </a>{' '}
        desde tu computador o celular.
      </p>
    ),
  },
  {
    title: 'Paso 2.',
    body: (
      <p>
        Selecciona los artículos que quieres comprar. Elige la talla y la cantidad que deseas y haz
        clic en <strong>“Agregar al carrito”</strong>. Así podrás añadirlos a tu carrito de compras y
        seguir explorando otros productos antes de finalizar tu pedido.
      </p>
    ),
  },
  {
    title: 'Paso 3.',
    body: (
      <p>
        Cuando termines de elegir tus productos, recuerda verificar tu carrito de compras y
        asegurarte de que todo esté correcto. Luego presiona el botón{' '}
        <strong>“Finalizar compra”.</strong>
      </p>
    ),
  },
  {
    title: 'Paso 4.',
    body: (
      <>
        <p>
          En el paso <strong>“Pedido”</strong> revisa los productos y las cantidades y haz clic en{' '}
          <strong>“Continuar”</strong>.
        </p>
        <p>
          En el paso <strong>“Información del cliente”</strong>, si ya tienes una cuenta el sistema
          cargará automáticamente tus datos personales. Si es tu primera compra, deberás ingresarlos:{' '}
          <strong>
            nombre, apellido, número de cédula, correo electrónico y teléfono de contacto
          </strong>
          . Acepta las casillas de mayoría de edad y de tratamiento de datos, y haz clic en{' '}
          <strong>“Continuar”</strong>.
        </p>
      </>
    ),
  },
  {
    title: 'Paso 5.',
    body: (
      <p>
        En el paso <strong>“Método de entrega”</strong>, selecciona{' '}
        <strong>“Enviar a la dirección indicada”</strong>. Verifica o completa tu dirección de
        entrega, asegúrate de que los datos estén correctos y haz clic en <strong>“Continuar”</strong>{' '}
        para avanzar al paso <strong>“Pago”</strong>.
      </p>
    ),
  },
  {
    title: 'Paso 6.',
    body: (
      <>
        <p>
          En el <strong>resumen del pedido</strong> —visible en la columna derecha en el computador, o
          al desplegar <strong>“Ver resumen del pedido”</strong> en el celular— encontrarás el campo{' '}
          <strong>“Usar cupón de descuento”</strong>. También está disponible en el paso{' '}
          <strong>“Pedido”</strong>.
        </p>
        <p>
          Escribe allí el código de cupón asignado por Madcarmo y haz clic en{' '}
          <strong>“APLICAR”</strong>. Si el cupón es válido, verás el descuento reflejado en el
          resumen antes de pagar.
        </p>
        <p>
          Recuerda que los cupones correspondientes a promociones vigentes aplican de acuerdo con las
          condiciones establecidas en los respectivos{' '}
          <Link
            href="/terminos-y-condiciones#cupones"
            className="underline underline-offset-4 hover:text-gray-600 dark:hover:text-gray-400"
          >
            Términos y Condiciones
          </Link>
          .
        </p>
      </>
    ),
  },
  {
    title: 'Paso 7.',
    body: (
      <>
        <p>
          En el paso <strong>“Pago”</strong>, haz clic en <strong>“Pagar con Wompi”</strong>. Serás
          redirigido al entorno seguro de Wompi, donde eliges tu método de pago preferido:
        </p>
        <ul className="list-disc space-y-1 pl-5">
          {PAYMENT_METHODS.map((method) => (
            <li key={method}>{method}</li>
          ))}
        </ul>
        <p>
          Una vez selecciones el método de pago, haz clic en <strong>“Finalizar compra”</strong>. ¡Y
          listo!
        </p>
      </>
    ),
  },
]

export default function ComoRedimirUnCuponPage() {
  return (
    <Tutorial
      title={
        <>
          ¿Cómo redimir un cupón en{' '}
          <a
            href="https://www.madcarmo.com"
            className="underline underline-offset-4 hover:text-gray-600 dark:hover:text-gray-400"
          >
            www.madcarmo.com
          </a>
          ?
        </>
      }
      subtitle="Aplicar tu cupón de descuento es muy fácil. Solo sigue estos pasos:"
      steps={STEPS}
      noteAlign="left"
      note={
        <>
          <strong>Nota:</strong> recibirás una confirmación de tu pedido en el correo registrado
          junto con los detalles del envío. Tu pedido será preparado y enviado a la dirección que
          registraste, y podrás hacerle seguimiento a través de tu cuenta de Madcarmo o con el número
          de guía que te compartiremos una vez la orden sea facturada.
        </>
      }
    />
  )
}
