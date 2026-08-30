import type { Metadata } from 'next'
import Link from 'next/link'

export const metadata: Metadata = {
  title: 'Políticas',
  description: 'Política de Tratamiento de Datos Personales y Términos y Condiciones de Compra de Madcarmo.',
}

function Section({ id, title, children }: { id: string; title: string; children: React.ReactNode }) {
  return (
    <section id={id} className="scroll-mt-24">
      <h2 className="text-xl font-semibold mb-3">{title}</h2>
      <div className="flex flex-col gap-3 text-sm text-gray-700 dark:text-gray-300 leading-relaxed">{children}</div>
    </section>
  )
}

export default function PoliticasPage() {
  return (
    <div className="max-w-3xl mx-auto px-6 py-16">
      <h1 className="text-3xl font-semibold mb-2">Políticas de Madcarmo</h1>
      <p className="text-sm text-gray-500 dark:text-gray-400 mb-10">Última actualización: 26 de julio de 2026</p>

      <nav className="mb-12 border border-gray-200 dark:border-gray-800 rounded-2xl p-6">
        <p className="text-sm font-medium mb-3">Contenido</p>
        <ul className="text-sm text-gray-600 dark:text-gray-400 flex flex-col gap-2 list-disc list-inside">
          <li><Link href="#tratamiento-datos" className="hover:text-black dark:hover:text-gray-200 underline">Política de Tratamiento de Datos Personales (Habeas Data)</Link></li>
          <li><Link href="#terminos-compra" className="hover:text-black dark:hover:text-gray-200 underline">Términos y condiciones de compra</Link></li>
        </ul>
      </nav>

      <div className="flex flex-col gap-12">
        <Section id="tratamiento-datos" title="1. Política de Tratamiento de Datos Personales (Habeas Data)">
          <p>
            MADCARMO respeta el derecho de todas las personas a conocer, actualizar y
            rectificar la información que se haya recogido sobre ellas, así como los demás derechos, libertades y
            garantías constitucionales referidas en el artículo 15 de la Constitución Política de Colombia y
            desarrolladas por la Ley 1581 de 2012 y su decreto reglamentario, el Decreto 1377 de 2013. Esta política
            describe cómo recolectamos, usamos, almacenamos y protegemos los datos personales de nuestros clientes y
            visitantes, y cómo pueden ejercer sus derechos sobre esa información.
          </p>

          <h3 className="font-medium mt-2">1.1 Responsable del tratamiento</h3>
          <p>
            Madcarmo, a través del sitio web y los canales de venta que administra, actúa como responsable del
            tratamiento de los datos personales recolectados en el marco del proceso de compra, la creación de
            cuentas de usuario y el contacto con clientes.
          </p>

          <h3 className="font-medium mt-2">1.2 Datos que recolectamos</h3>
          <p>Durante el proceso de registro y compra podemos recolectar, entre otros, los siguientes datos:</p>
          <ul className="list-disc list-inside flex flex-col gap-1">
            <li>Datos de identificación: nombres, apellidos, tipo y número de documento de identidad.</li>
            <li>Datos de contacto: correo electrónico y número de teléfono.</li>
            <li>Datos de entrega: departamento, ciudad, dirección, complemento y datos del destinatario del pedido.</li>
            <li>Información de la transacción: productos adquiridos, valor de la compra y estado del pedido.</li>
          </ul>
          <p>
            Madcarmo no solicita ni almacena datos de tarjetas de crédito, débito o cuentas bancarias: esa
            información es procesada directamente por la pasarela de pagos correspondiente, bajo sus propias
            políticas de seguridad y tratamiento de datos.
          </p>

          <h3 className="font-medium mt-2">1.3 Finalidades del tratamiento</h3>
          <p>Los datos personales recolectados se utilizan para las siguientes finalidades:</p>
          <ul className="list-disc list-inside flex flex-col gap-1">
            <li>Procesar, confirmar y hacer seguimiento a los pedidos realizados.</li>
            <li>Coordinar el envío y la entrega de los productos comprados.</li>
            <li>Emitir los soportes de la transacción y cumplir obligaciones legales y tributarias.</li>
            <li>Atender solicitudes, peticiones, quejas y reclamos (PQR).</li>
            <li>Gestionar la cuenta de usuario, cuando el cliente decide crear una.</li>
            <li>Enviar comunicaciones relacionadas con el estado del pedido.</li>
          </ul>

          <h3 className="font-medium mt-2">1.4 Derechos del titular de los datos</h3>
          <p>De acuerdo con el artículo 8 de la Ley 1581 de 2012, como titular de los datos personales tienes derecho a:</p>
          <ul className="list-disc list-inside flex flex-col gap-1">
            <li>Conocer, actualizar y rectificar tus datos personales.</li>
            <li>Solicitar prueba de la autorización otorgada para el tratamiento de tus datos.</li>
            <li>Ser informado sobre el uso que se ha dado a tus datos personales.</li>
            <li>Presentar quejas ante la Superintendencia de Industria y Comercio por infracciones a la ley.</li>
            <li>Revocar la autorización y/o solicitar la supresión de tus datos, cuando no exista un deber legal o
              contractual que impida su eliminación.</li>
            <li>Acceder de forma gratuita a tus datos personales que hayan sido objeto de tratamiento.</li>
          </ul>

          <h3 className="font-medium mt-2">1.5 Cómo ejercer tus derechos</h3>
          <p>
            Para conocer, actualizar, rectificar o suprimir tus datos personales, o para revocar la autorización
            otorgada, puedes escribir al correo electrónico de contacto de Madcarmo indicando tu solicitud y los
            datos que permitan identificarte como titular. Madcarmo dará respuesta dentro de los términos
            establecidos por la ley.
          </p>

          <h3 className="font-medium mt-2">1.6 Vigencia y seguridad de la información</h3>
          <p>
            Los datos personales se conservarán durante el tiempo necesario para cumplir las finalidades descritas
            en esta política y las obligaciones legales, contables y tributarias aplicables. Madcarmo adopta medidas
            técnicas, humanas y administrativas razonables para proteger los datos personales contra pérdida, uso
            indebido, acceso no autorizado o alteración.
          </p>
        </Section>

        <Section id="terminos-compra" title="2. Términos y condiciones de compra">
          <p>
            Este es un resumen de las condiciones de compra. El detalle completo —cupones,
            promociones, envíos, cambios, devoluciones, garantía y más— está en los{' '}
            <Link href="/terminos-y-condiciones" className="underline hover:text-black dark:hover:text-gray-200">
              Términos y Condiciones de Madcarmo
            </Link>{' '}
            y en la{' '}
            <Link href="/entregas-y-devoluciones" className="underline hover:text-black dark:hover:text-gray-200">
              Política de Entregas y Devoluciones
            </Link>
            .
          </p>

          <h3 className="font-medium mt-2">2.1 Aceptación de los términos</h3>
          <p>
            El uso del sitio web de Madcarmo y la realización de compras a través de él implican la aceptación plena
            de los presentes términos y condiciones. Si no estás de acuerdo con alguno de los puntos aquí descritos,
            te recomendamos no continuar con el proceso de compra.
          </p>

          <h3 className="font-medium mt-2">2.2 Capacidad para contratar</h3>
          <p>
            Los productos ofrecidos por Madcarmo están dirigidos a personas mayores de edad, con capacidad legal
            para celebrar contratos de compraventa conforme a la legislación colombiana. Al confirmar una compra, el
            comprador declara ser mayor de edad y contar con dicha capacidad.
          </p>

          <h3 className="font-medium mt-2">2.3 Productos fabricados bajo pedido</h3>
          <p>
            Las camisetas de Madcarmo se producen bajo pedido y no provienen de un inventario físico preexistente.
            Por esta razón, la disponibilidad de una combinación de color y talla puede variar, y los tiempos de
            entrega incluyen tanto el tiempo de producción como el tiempo de envío, los cuales serán informados
            durante el proceso de compra.
          </p>

          <h3 className="font-medium mt-2">2.4 Precios y medios de pago</h3>
          <p>
            Todos los precios publicados en el sitio están expresados en pesos colombianos (COP) e incluyen los
            impuestos aplicables, salvo que se indique lo contrario. Madcarmo se reserva el derecho de modificar los
            precios en cualquier momento, sin que ello afecte los pedidos ya confirmados y pagados.
          </p>

          <h3 className="font-medium mt-2">2.5 Proceso de pedido</h3>
          <p>
            Un pedido se considera confirmado únicamente cuando el pago ha sido aprobado por la pasarela de pagos
            correspondiente. Madcarmo podrá comunicarse con el comprador a través del correo electrónico o teléfono
            suministrados para confirmar o aclarar información relacionada con el pedido.
          </p>

          <h3 className="font-medium mt-2">2.6 Envíos y entrega</h3>
          <p>
            El costo y tiempo estimado de envío se calculan según el departamento y la ciudad de destino indicados
            en el proceso de compra. Madcarmo entregará los productos en la dirección proporcionada por el
            comprador, quien es responsable de asegurarse de que dicha información sea correcta y completa.
          </p>

          <h3 className="font-medium mt-2">2.7 Derecho de retracto</h3>
          <p>
            De conformidad con el artículo 47 de la Ley 1480 de 2011 (Estatuto del Consumidor), en las ventas que
            utilizan métodos no tradicionales o a distancia, el consumidor tiene derecho a retractarse de la compra
            dentro de los cinco (5) días hábiles siguientes a la entrega del producto, siempre que el producto no
            haya sido usado y conserve las condiciones en que fue entregado. Para ejercer este derecho, el
            comprador debe informar a Madcarmo a través de los canales de contacto dispuestos para tal fin.
          </p>

          <h3 className="font-medium mt-2">2.8 Cambios y garantía legal</h3>
          <p>
            Los productos cuentan con garantía legal frente a defectos de fabricación, en los términos previstos
            por el Estatuto del Consumidor. Si un producto presenta un defecto de fábrica, el comprador puede
            solicitar su cambio o reparación a través de los canales de contacto de Madcarmo, describiendo el
            inconveniente presentado.
          </p>

          <h3 className="font-medium mt-2">2.9 Modificaciones</h3>
          <p>
            Madcarmo podrá actualizar estos términos y condiciones en cualquier momento para reflejar cambios
            legales, operativos o del servicio. La versión vigente será siempre la publicada en esta página, junto
            con la fecha de la última actualización.
          </p>

          <h3 className="font-medium mt-2">2.10 Contacto</h3>
          <p>
            Para preguntas relacionadas con estas políticas, el tratamiento de datos personales o el estado de un
            pedido, puedes comunicarte a través de los canales de contacto publicados en el sitio de Madcarmo.
          </p>
        </Section>
      </div>
    </div>
  )
}
