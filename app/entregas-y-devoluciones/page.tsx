import type { Metadata } from 'next'
import Link from 'next/link'
import { WARRANTY_WINDOW_CALENDAR_DAYS } from '@/lib/returns/return_policy'

export const metadata: Metadata = {
  title: 'Política de Entregas y Devoluciones',
  description:
    'Cómo preparamos, enviamos y entregamos tu pedido en Madcarmo, y cómo tramitar cambios, devoluciones, garantías, el derecho de retracto y los reembolsos.',
}

// Misma capa visual que /politicas y /terminos-y-condiciones: ancho de
// lectura acotado (max-w-3xl), índice en card con borde y helper <Section>
// local. Contenido estático: Server Component.
function Section({ id, title, children }: { id: string; title: string; children: React.ReactNode }) {
  return (
    <section id={id} className="scroll-mt-24">
      <h2 className="text-xl font-semibold mb-3">{title}</h2>
      <div className="flex flex-col gap-3 text-sm text-gray-700 dark:text-gray-300 leading-relaxed">{children}</div>
    </section>
  )
}

const TOC: { id: string; label: string }[] = [
  { id: 'preparacion', label: '1. Preparación del pedido' },
  { id: 'tiempos', label: '2. Tiempos estimados de entrega' },
  { id: 'cobertura', label: '3. Cobertura de envíos' },
  { id: 'costo', label: '4. Costo de envío y envío gratis' },
  { id: 'bajo-pedido', label: '5. Pedidos con productos Bajo Pedido' },
  { id: 'seguimiento', label: '6. Seguimiento del pedido' },
  { id: 'no-recibido', label: '7. Si no recibes tu pedido' },
  { id: 'direccion-incorrecta', label: '8. Pedidos con dirección incorrecta o incompleta' },
  { id: 'novedades', label: '9. Productos faltantes, equivocados o averiados' },
  { id: 'cambios', label: '10. Cambios de talla o color' },
  { id: 'devoluciones', label: '11. Devoluciones' },
  { id: 'retracto', label: '12. Derecho de retracto' },
  { id: 'garantia', label: '13. Garantía por defectos de calidad' },
  { id: 'no-aplica', label: '14. Casos en que no proceden cambios ni devoluciones' },
  { id: 'estado-producto', label: '15. Estado en que deben devolverse los productos' },
  { id: 'como-solicitar', label: '16. Cómo solicitar un cambio, devolución o garantía' },
  { id: 'tiempos-respuesta', label: '17. Tiempos de respuesta' },
  { id: 'costos-transporte', label: '18. Costos de transporte en cambios y devoluciones' },
  { id: 'reembolsos', label: '19. Reembolsos y medios de devolución del dinero' },
  { id: 'promocion', label: '20. Productos en promoción o Sale' },
  { id: 'personalizados', label: '21. Productos personalizados' },
  { id: 'contacto', label: '22. Canales de atención' },
]

export default function EntregasYDevolucionesPage() {
  return (
    <div className="max-w-3xl mx-auto px-6 py-16">
      <h1 className="text-3xl font-semibold mb-2">Política de Entregas y Devoluciones de Madcarmo</h1>
      <p className="text-sm text-gray-500 dark:text-gray-400 mb-10">Última actualización: 30 de agosto de 2026</p>

      <nav className="mb-12 border border-gray-200 dark:border-gray-800 rounded-2xl p-6">
        <p className="text-sm font-medium mb-3">Contenido</p>
        <ul className="text-sm text-gray-600 dark:text-gray-400 flex flex-col gap-2 list-disc list-inside">
          {TOC.map((item) => (
            <li key={item.id}>
              <Link href={`#${item.id}`} className="hover:text-black dark:hover:text-gray-200 underline">
                {item.label}
              </Link>
            </li>
          ))}
        </ul>
      </nav>

      <div className="flex flex-col gap-12">
        <Section id="preparacion" title="1. Preparación del pedido">
          <p>
            Una vez la pasarela de pagos aprueba tu pago, tu pedido queda en estado{' '}
            <span className="font-medium">Confirmado</span> y recibes un correo de confirmación en la
            dirección registrada (puede tardar hasta un día hábil en llegar). A partir de ese momento
            preparamos tu pedido: verificamos las referencias, tallas y colores, alistamos los
            productos y los empacamos. Cuando queda listo para despacho, el pedido pasa a{' '}
            <span className="font-medium">Empacado</span> y luego a <span className="font-medium">Enviado</span>{' '}
            cuando la transportadora lo recoge.
          </p>
        </Section>

        <Section id="tiempos" title="2. Tiempos estimados de entrega">
          <p>
            El tiempo total de entrega se compone de dos partes: el tiempo de preparación del pedido y
            el tiempo de transporte de la transportadora. El tiempo estimado se informa durante el
            proceso de compra y depende de la ciudad de destino y del tipo de producto.
          </p>
          <p>
            Los tiempos son estimados y hábiles, y pueden verse afectados por temporadas de alta
            demanda, novedades logísticas de la transportadora, zonas de difícil acceso o eventos de
            fuerza mayor. Los pedidos que incluyen productos <span className="font-medium">Bajo Pedido</span>{' '}
            tienen un tiempo de preparación adicional (ver punto 5).
          </p>
        </Section>

        <Section id="cobertura" title="3. Cobertura de envíos">
          <p>
            Realizamos envíos a todo el territorio nacional colombiano. Durante el checkout eliges tu
            departamento y municipio de una lista, y el pedido se despacha a la dirección que
            registres. No realizamos envíos internacionales.
          </p>
        </Section>

        <Section id="costo" title="4. Costo de envío y envío gratis">
          <p>
            El costo de envío se calcula según la ciudad de destino y se muestra en el paso «Método de
            entrega» del checkout, antes de que confirmes el pago. Tienes <span className="font-medium">envío gratis</span> cuando:
          </p>
          <ul className="list-disc list-inside flex flex-col gap-1">
            <li>El subtotal de tu pedido alcanza o supera el umbral de envío gratis publicado en el sitio.</li>
            <li>Tu ciudad de destino está dentro de las zonas con envío gratis permanente definidas por Madcarmo.</li>
            <li>Alguno de los productos de tu carrito tiene una promoción de envío gratis vigente.</li>
          </ul>
          <p>
            En los demás casos se aplica la tarifa de envío estándar que se muestra en el checkout.
          </p>
        </Section>

        <Section id="bajo-pedido" title="5. Pedidos con productos Bajo Pedido">
          <p>
            Los productos identificados como <span className="font-medium">Bajo Pedido</span> se
            producen o alistan específicamente después de confirmado el pago y no parten de un
            inventario físico previo. Por eso su tiempo de preparación es mayor y se suma al tiempo de
            transporte.
          </p>
          <p>
            Si tu pedido combina productos en stock y productos Bajo Pedido, puede despacharse
            completo cuando todo esté listo, o en entregas separadas, según lo informemos. Sobre
            productos Bajo Pedido cuya producción ya haya iniciado, las cancelaciones pueden no ser
            posibles o estar sujetas a descuentos por los costos de alistamiento ya asumidos, lo cual
            te informaremos antes de proceder.
          </p>
        </Section>

        <Section id="seguimiento" title="6. Seguimiento del pedido">
          <p>Puedes hacer seguimiento a tu pedido de dos formas:</p>
          <ul className="list-disc list-inside flex flex-col gap-1">
            <li>
              Desde{' '}
              <Link href="/rastrear-pedido" className="underline hover:text-black dark:hover:text-gray-200">
                Rastrea tu pedido
              </Link>
              , ingresando tu número de pedido (formato ORD-000123) y el número de documento con el
              que compraste.
            </li>
            <li>Si compraste con una cuenta, desde «Mi Cuenta → Pedidos».</li>
          </ul>
          <p>
            Cuando tu pedido es enviado, te compartimos por correo el número de guía y la
            transportadora para que consultes el estado del envío. Tu pedido pasa por los estados
            Confirmado, Empacado, Enviado y Entregado.
          </p>
        </Section>

        <Section id="no-recibido" title="7. Si no recibes tu pedido">
          <p>
            Si el tiempo estimado de entrega se cumplió y no has recibido tu pedido, o si la
            transportadora reporta una novedad (destinatario ausente, dirección no encontrada, zona
            restringida, entre otras), escríbenos por los canales de atención con tu número de pedido.
            Verificaremos el estado con la transportadora y coordinaremos una nueva visita, la
            corrección de la novedad o, si el pedido se declara extraviado, su reposición o el
            reembolso correspondiente.
          </p>
        </Section>

        <Section id="direccion-incorrecta" title="8. Pedidos con dirección incorrecta o incompleta">
          <p>
            Es responsabilidad del comprador ingresar una dirección de entrega correcta y completa.
            Si detectas un error, avísanos lo antes posible: si el pedido aún no ha sido despachado,
            intentaremos corregir la dirección sin costo.
          </p>
          <p>
            Si el pedido ya fue despachado con una dirección incorrecta y es devuelto a origen por esa
            causa, el segundo envío a la dirección corregida tendrá un nuevo costo de envío a cargo del
            comprador.
          </p>
        </Section>

        <Section id="novedades" title="9. Productos faltantes, equivocados o averiados">
          <p>
            Al recibir tu pedido, revísalo. Si un producto llega faltante, equivocado (referencia,
            talla o color distintos a los comprados) o averiado por causa atribuible a Madcarmo o al
            transporte, repórtalo dentro de los cinco (5) días hábiles siguientes a la entrega,
            adjuntando fotos del producto y del empaque y tu número de pedido.
          </p>
          <p>
            Una vez verificado el caso, Madcarmo asume la solución: envío del producto faltante,
            cambio por el producto correcto o reposición del producto averiado, sin costo de
            transporte para el comprador. Si no es posible reponerlo, se reintegra el valor pagado por
            ese producto.
          </p>
        </Section>

        <Section id="cambios" title="10. Cambios de talla o color">
          <p>
            Puedes solicitar el cambio de talla o color de un producto dentro de los cinco (5) días
            hábiles siguientes a la entrega, siempre que el producto no haya sido usado y conserve sus
            etiquetas y empaque original (ver punto 15). El cambio está sujeto a la disponibilidad de
            la talla o el color solicitados al momento de tramitarlo.
          </p>
          <p>
            Cuando el cambio obedece a una preferencia del comprador (y no a un error de Madcarmo), los
            costos de transporte de recogida y reenvío corren por cuenta del comprador (ver punto 18).
            Si la nueva referencia tiene un precio distinto, se cobra o se reintegra la diferencia.
          </p>
        </Section>

        <Section id="devoluciones" title="11. Devoluciones">
          <p>
            Además del derecho de retracto (punto 12) y de la garantía legal (punto 13), puedes
            solicitar la devolución de un producto que no cumpla lo ofrecido en su ficha. La solicitud
            debe hacerse dentro de los cinco (5) días hábiles siguientes a la entrega, con el producto
            sin uso y en las condiciones del punto 15.
          </p>
          <p>
            Verificado el producto devuelto, Madcarmo procede con el reembolso conforme al punto 19 o,
            si el comprador lo prefiere y hay disponibilidad, con el cambio por otro producto.
          </p>
        </Section>

        <Section id="retracto" title="12. Derecho de retracto">
          <p>
            De conformidad con el artículo 47 de la Ley 1480 de 2011 (Estatuto del Consumidor), al
            tratarse de una venta a distancia, tienes derecho a retractarte de tu compra dentro de los
            cinco (5) días hábiles siguientes a la entrega del producto, sin necesidad de justificar tu
            decisión.
          </p>
          <p>
            Para ejercerlo, informa tu decisión por los canales de atención y devuelve el producto sin
            uso, con etiquetas y empaque original. Los costos de transporte de la devolución por
            retracto corren por cuenta del comprador. Recibido y verificado el producto, Madcarmo
            reintegra la totalidad del dinero pagado (incluido el envío inicial) dentro de los treinta
            (30) días calendario siguientes. El retracto no aplica sobre productos personalizados o
            confeccionados según especificaciones del comprador (ver punto 21).
          </p>
        </Section>

        <Section id="garantia" title="13. Garantía por defectos de calidad">
          <p>
            Todos los productos cuentan con garantía legal frente a defectos de calidad, idoneidad o
            fabricación, en los términos del Estatuto del Consumidor. Si tu producto presenta un
            defecto de fábrica (costuras abiertas, estampado defectuoso, materiales en mal estado,
            entre otros), repórtalo con fotos y tu número de pedido dentro de los{' '}
            {WARRANTY_WINDOW_CALENDAR_DAYS} días calendario siguientes a la entrega. Esta ventana de
            garantía es independiente del plazo de retracto del punto 12.
          </p>
          <p>
            Cuando la garantía procede, Madcarmo asume los costos de transporte y ofrece, según el
            caso, la reparación, el cambio por un producto igual o la devolución del dinero. La
            garantía no cubre el desgaste normal por el uso ni los daños por mal uso, lavado
            inadecuado o intervención de terceros.
          </p>
        </Section>

        <Section id="no-aplica" title="14. Casos en que no proceden cambios ni devoluciones">
          <ul className="list-disc list-inside flex flex-col gap-1">
            <li>Productos usados, lavados, alterados o sin sus etiquetas y empaque original.</li>
            <li>Solicitudes presentadas después de los cinco (5) días hábiles siguientes a la entrega, salvo garantía legal.</li>
            <li>Daños ocasionados por mal uso, lavado inadecuado o manipulación indebida del producto.</li>
            <li>Productos personalizados o confeccionados según especificaciones del comprador, salvo defecto de fábrica (ver punto 21).</li>
            <li>Diferencias menores de tono, textura o presentación propias del proceso de producción o de la visualización en pantalla, que no constituyen defecto.</li>
          </ul>
        </Section>

        <Section id="estado-producto" title="15. Estado en que deben devolverse los productos">
          <p>Para que un cambio, devolución o retracto sea aceptado, el producto debe entregarse:</p>
          <ul className="list-disc list-inside flex flex-col gap-1">
            <li>Sin señales de uso, lavado o alteración.</li>
            <li>Con todas sus etiquetas y accesorios originales adheridos.</li>
            <li>En su empaque original o en uno que garantice una protección equivalente durante el transporte.</li>
            <li>Acompañado del número de pedido y del soporte de compra.</li>
          </ul>
        </Section>

        <Section id="como-solicitar" title="16. Cómo solicitar un cambio, devolución o garantía">
          <ol className="list-decimal list-inside flex flex-col gap-1">
            <li>
              Radica tu solicitud desde el{' '}
              <Link href="/contacto" className="underline hover:text-black dark:hover:text-gray-200">
                formulario de contacto
              </Link>{' '}
              o escríbenos por WhatsApp o correo electrónico (ver punto 22).
            </li>
            <li>Indica tu número de pedido, el producto y el motivo (cambio de talla o color, devolución, retracto o garantía).</li>
            <li>Adjunta fotos cuando el caso sea por producto averiado, equivocado o con defecto de fábrica.</li>
            <li>Nuestro equipo revisa la solicitud, confirma si procede y te indica cómo y a dónde enviar el producto.</li>
            <li>Recibimos y verificamos el producto, y procedemos con el cambio o el reembolso según corresponda.</li>
          </ol>
        </Section>

        <Section id="tiempos-respuesta" title="17. Tiempos de respuesta">
          <p>
            Damos una primera respuesta a tu solicitud dentro de los tres (3) días hábiles siguientes
            a su radicación. Una vez recibimos el producto en devolución, la verificación toma hasta
            cinco (5) días hábiles. Los tiempos de reembolso dependen adicionalmente de la pasarela de
            pagos y de la entidad financiera (ver punto 19).
          </p>
        </Section>

        <Section id="costos-transporte" title="18. Costos de transporte en cambios y devoluciones">
          <ul className="list-disc list-inside flex flex-col gap-1">
            <li>
              <span className="font-medium">Por causa de Madcarmo o del transporte</span> (producto
              equivocado, averiado, faltante o con defecto de fábrica): Madcarmo asume los costos de
              recogida y reenvío.
            </li>
            <li>
              <span className="font-medium">Por preferencia del comprador</span> (cambio de talla o
              color, devolución por decisión propia o derecho de retracto): los costos de transporte
              de la devolución y del nuevo envío corren por cuenta del comprador.
            </li>
          </ul>
        </Section>

        <Section id="reembolsos" title="19. Reembolsos y medios de devolución del dinero">
          <p>
            Cuando un reembolso procede, el dinero se devuelve por el mismo medio de pago con el que se
            realizó la compra, a través de la pasarela de pagos. Los tiempos de reflejo dependen del
            medio de pago y de la entidad financiera del comprador y suelen tomar entre cinco (5) y
            veinte (20) días hábiles luego de aprobado el reembolso por Madcarmo.
          </p>
          <p>
            En cambios por otro producto no hay devolución de dinero; si hay diferencia de precio, se
            cobra o se reintegra según el caso. Si el pedido tenía envío con costo y la causa de la
            devolución es atribuible a Madcarmo, el valor del envío también se reintegra.
          </p>
        </Section>

        <Section id="promocion" title="20. Productos en promoción o Sale">
          <p>
            Los productos comprados en promoción o en la sección «Sale» conservan el derecho de
            retracto y la garantía legal en las mismas condiciones que cualquier otro producto. En
            caso de cambio o reembolso, el valor de referencia es el efectivamente pagado por el
            comprador en la promoción, no el precio regular.
          </p>
          <p>
            Los cambios de productos en promoción están sujetos a que la referencia siga disponible;
            si la promoción ya finalizó y no hay stock de la talla o color solicitados, se ofrece el
            reembolso del valor pagado.
          </p>
        </Section>

        <Section id="personalizados" title="21. Productos personalizados">
          <p>
            Si Madcarmo ofrece productos personalizados o confeccionados según especificaciones del
            comprador (por ejemplo, estampados o textos a solicitud), estos no admiten cambio,
            devolución ni derecho de retracto, salvo que presenten un defecto de fábrica o no
            correspondan a las especificaciones aprobadas por el comprador. En esos casos aplica la
            garantía legal descrita en el punto 13.
          </p>
        </Section>

        <Section id="contacto" title="22. Canales de atención">
          <p>Para cualquier solicitud relacionada con tu entrega, cambios o devoluciones:</p>
          <ul className="list-disc list-inside flex flex-col gap-1">
            <li>
              Formulario de contacto y PQRSF:{' '}
              <Link href="/contacto" className="underline hover:text-black dark:hover:text-gray-200">
                madcarmo.com/contacto
              </Link>
            </li>
            <li>WhatsApp y correo electrónico publicados en nuestras{' '}
              <Link href="/preguntas-frecuentes" className="underline hover:text-black dark:hover:text-gray-200">
                preguntas frecuentes
              </Link>
              .
            </li>
          </ul>
          <p>
            Esta Política de Entregas y Devoluciones hace parte integral de los{' '}
            <Link href="/terminos-y-condiciones" className="underline hover:text-black dark:hover:text-gray-200">
              Términos y Condiciones
            </Link>{' '}
            de Madcarmo y se rige por la legislación colombiana, en especial la Ley 1480 de 2011.
          </p>
        </Section>
      </div>
    </div>
  )
}
