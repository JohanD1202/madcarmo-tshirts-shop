import type { Metadata } from 'next'
import Link from 'next/link'
import { getCurrentUser } from '@/lib/auth/get_current_user'
import Tutorial, { type TutorialStep } from '@/components/help/Tutorial'
import { returnsRecipientLines } from '@/lib/config/business'
import {
  RETRACTO_WINDOW_BUSINESS_DAYS,
  WARRANTY_WINDOW_CALENDAR_DAYS,
} from '@/lib/returns/return_policy'
import { RETURN_EVIDENCE_MAX_FILES } from '@/lib/returns/return_constants'

export const metadata: Metadata = {
  title: 'Cómo hacer las devoluciones en Madcarmo',
  description:
    'Guía paso a paso para solicitar una devolución en Madcarmo: elige el pedido, selecciona productos y motivo, adjunta evidencias, completa la recogida y rotula el paquete.',
}

export default async function ComoHacerUnaDevolucionPage() {
  // Mismo mecanismo que las cards de /mi-cuenta/* del Centro de Ayuda: con
  // sesión navega directo; sin sesión pasa por /login llevando el destino en
  // ?next=, para volver a "Mi Cuenta → Pedidos" tras autenticarse.
  const user = await getCurrentUser()
  const pedidosHref = user
    ? '/mi-cuenta/pedidos'
    : `/login?next=${encodeURIComponent('/mi-cuenta/pedidos')}`

  const recipientLines = returnsRecipientLines()

  const STEPS: TutorialStep[] = [
    {
      title: 'Paso 1.',
      body: (
        <>
          <p>
            Ingresa a <strong>«Mi Cuenta»</strong> y dirígete al apartado <strong>«Pedidos»</strong>.
            Allí encontrarás los pedidos que has realizado en Madcarmo.
          </p>
          <p>
            Ubica el pedido correspondiente y haz clic en <strong>«Solicitar devolución»</strong>. El
            botón aparece solo cuando el pedido lo permite: dentro del plazo de retracto
            ({RETRACTO_WINDOW_BUSINESS_DAYS} días hábiles desde la entrega) o de garantía
            ({WARRANTY_WINDOW_CALENDAR_DAYS} días calendario desde la entrega), con el pedido en un
            estado que admite devolución y con productos elegibles. Los productos{' '}
            <strong>Bajo Pedido</strong> no admiten devolución por este medio.
          </p>
        </>
      ),
      imageLabel: 'Mi Cuenta → Pedidos → Solicitar devolución',
    },
    {
      title: 'Paso 2.',
      body: (
        <>
          <p>
            <strong>Selecciona los productos que deseas devolver</strong>, la cantidad y el motivo
            correspondiente. <strong>Hay dos casos de devolución</strong> y el motivo que elijas
            define automáticamente cuál aplica y qué plazo tienes:
          </p>
          <ul className="list-disc space-y-1 pl-5">
            <li>
              <strong>Retracto o devolución comercial</strong>: tienes{' '}
              <strong>{RETRACTO_WINDOW_BUSINESS_DAYS} días hábiles</strong> desde que el pedido cambió
              a «Entregado». Aplica cuando cambiaste de opinión, la talla no era la correcta o el color
              no era el que querías.
            </li>
            <li>
              <strong>Garantía</strong>: tienes <strong>{WARRANTY_WINDOW_CALENDAR_DAYS} días
              calendario</strong> desde que el pedido cambió a «Entregado». Aplica únicamente a{' '}
              <strong>defecto de fábrica</strong>, <strong>producto averiado o dañado</strong>,{' '}
              <strong>producto equivocado</strong> y <strong>producto que no cumple lo descrito en la
              página</strong>. Estos motivos siguen disponibles durante los{' '}
              {WARRANTY_WINDOW_CALENDAR_DAYS} días aunque ya hayan pasado los{' '}
              {RETRACTO_WINDOW_BUSINESS_DAYS} días hábiles del retracto.
            </li>
          </ul>
          <p>
            En ambos casos el plazo se cuenta <strong>desde el momento en que el pedido cambió a
            «Entregado»</strong>, no desde la fecha de compra. Al elegir el motivo, el asistente te
            muestra qué régimen aplica, el plazo y hasta qué día puedes solicitarlo.
          </p>
          <p>
            Completa el campo <strong>«Cuéntanos más sobre el motivo de tu devolución»</strong>. Es
            obligatorio: describe tu caso de la manera más detallada y explícita posible para que
            podamos revisarlo adecuadamente.
          </p>
        </>
      ),
      imageLabel: 'Selección de productos, cantidad y motivo (retracto o garantía)',
    },
    {
      title: 'Paso 3.',
      body: (
        <>
          <p>
            <strong>Adjunta las evidencias de tu caso.</strong> Puedes subir fotografías o videos del
            producto. Si lo consideras necesario, puedes grabar un video mostrando el producto y
            explicando con mayor detalle lo ocurrido. Esto nos ayudará a comprender mejor tu caso
            durante la revisión.
          </p>
          <p>
            Adjunta al menos <strong>1 archivo</strong> y hasta un máximo de{' '}
            <strong>{RETURN_EVIDENCE_MAX_FILES} archivos en total</strong>, en cualquier combinación
            de fotos y videos.
          </p>
        </>
      ),
      imageLabel: 'Adjuntar fotos y videos como evidencia',
    },
    {
      title: 'Paso 4.',
      body: (
        <>
          <p>
            <strong>Completa los datos de recogida y envío de tu devolución.</strong> El selector de
            Departamento y Municipio funciona igual que en el checkout. Cuando es posible, cargamos
            automáticamente la dirección de envío de tu pedido; puedes modificarla si necesitas
            recoger en una dirección específica.
          </p>
          <p>
            Antes de entregar el paquete a la transportadora,{' '}
            <strong>
              es muy importante que esté correctamente rotulado
            </strong>
            . El paquete debe indicar como <strong>remitente</strong> tu nombre completo, número de
            cédula, teléfono y dirección; y como <strong>destinatario</strong>:
          </p>
          <ul className="list-disc space-y-1 pl-5">
            {recipientLines.map((line) => (
              <li key={line.label}>
                <span className="text-gray-500 dark:text-gray-400">{line.label}: </span>
                {line.value}
              </li>
            ))}
          </ul>
          <p>
            Revisa el <strong>resumen final</strong> —productos, motivo, tu explicación, evidencias y
            dirección de recogida— y confirma que todo esté correcto antes de enviar la solicitud.
          </p>
        </>
      ),
      imageLabel: 'Datos de recogida y rotulado del paquete',
    },
  ]

  return (
    <Tutorial
      title="Cómo hacer las devoluciones en Madcarmo"
      subtitle={
        <>
          Realizar una devolución en Madcarmo es fácil y sencillo. Para comenzar, ingresa a nuestra
          plataforma e inicia sesión con la cuenta asociada a tu compra. Luego dirígete a{' '}
          <strong>Mi Cuenta → Pedidos</strong> y sigue estos pasos.
          <span className="mt-6 block">
            <Link
              href={pedidosHref}
              className="inline-flex items-center rounded-full bg-black px-5 py-2.5 text-sm font-medium text-white transition hover:bg-gray-800 dark:bg-white dark:text-black"
            >
              Ir a Mis Pedidos
            </Link>
          </span>
        </>
      }
      steps={STEPS}
      note={
        <>
          <strong>Recuerda:</strong> el paquete debe entregarse a la transportadora correctamente
          rotulado con los datos del remitente y del destinatario indicados arriba. Los datos del
          destinatario también aparecen en tu solicitud de devolución y en el PDF que puedes
          descargar desde <strong>Mi Cuenta → Devoluciones</strong>.
        </>
      }
      noteAlign="left"
    />
  )
}
