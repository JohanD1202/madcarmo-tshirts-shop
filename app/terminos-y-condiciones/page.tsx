import type { Metadata } from 'next'
import Link from 'next/link'
import { WARRANTY_WINDOW_CALENDAR_DAYS } from '@/lib/returns/return_policy'

export const metadata: Metadata = {
  title: 'Términos y Condiciones',
  description:
    'Términos y Condiciones de uso y compra en Madcarmo: productos, precios, promociones, cupones, pagos, envíos, cambios, devoluciones, garantía y legislación colombiana aplicable.',
}

// Misma capa visual que /politicas: ancho de lectura acotado (max-w-3xl),
// índice de contenido en una card con borde, y un helper <Section> local
// con título h2 y cuerpo en gris. Página de contenido estático, sin estado
// ni interacción: Server Component.
function Section({ id, title, children }: { id: string; title: string; children: React.ReactNode }) {
  return (
    <section id={id} className="scroll-mt-24">
      <h2 className="text-xl font-semibold mb-3">{title}</h2>
      <div className="flex flex-col gap-3 text-sm text-gray-700 dark:text-gray-300 leading-relaxed">{children}</div>
    </section>
  )
}

// Índice: cada entrada enlaza al id de su <Section>. Se mantiene sincronizado
// a mano con las secciones de abajo (mismo criterio que /politicas).
const TOC: { id: string; label: string }[] = [
  { id: 'identificacion', label: '1. Identificación y aceptación de los términos' },
  { id: 'definiciones', label: '2. Definiciones' },
  { id: 'capacidad', label: '3. Capacidad legal del usuario' },
  { id: 'cuenta', label: '4. Registro y cuenta de usuario' },
  { id: 'productos', label: '5. Productos: camisetas, gorras y combos' },
  { id: 'disponibilidad', label: '6. Disponibilidad, inventario y productos Bajo Pedido' },
  { id: 'precios', label: '7. Precios' },
  { id: 'promociones', label: '8. Promociones y descuentos' },
  { id: 'cupones', label: '9. Cupones de descuento' },
  { id: 'errores', label: '10. Errores de precio o de información' },
  { id: 'proceso-compra', label: '11. Proceso de compra y confirmación del pedido' },
  { id: 'pagos', label: '12. Métodos de pago' },
  { id: 'envios', label: '13. Envíos y cobertura' },
  { id: 'cancelaciones', label: '14. Cancelación de pedidos' },
  { id: 'cambios-devoluciones', label: '15. Cambios y devoluciones' },
  { id: 'retracto', label: '16. Derecho de retracto' },
  { id: 'garantia', label: '17. Garantía legal' },
  { id: 'pqrsf', label: '18. PQRSF y canales de atención' },
  { id: 'datos-personales', label: '19. Tratamiento de datos personales' },
  { id: 'propiedad-intelectual', label: '20. Propiedad intelectual y uso del sitio' },
  { id: 'responsabilidades-usuario', label: '21. Responsabilidades del usuario' },
  { id: 'responsabilidades-madcarmo', label: '22. Responsabilidades y límites de Madcarmo' },
  { id: 'modificaciones', label: '23. Modificaciones de los términos' },
  { id: 'legislacion', label: '24. Legislación aplicable y jurisdicción' },
]

export default function TerminosYCondicionesPage() {
  return (
    <div className="max-w-3xl mx-auto px-6 py-16">
      <h1 className="text-3xl font-semibold mb-2">Términos y Condiciones de Madcarmo</h1>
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
        <Section id="identificacion" title="1. Identificación y aceptación de los términos">
          <p>
            Fundada en 2024, Madcarmo es una tienda en línea
            colombiana dedicada a la comercialización de camisetas, gorras y combos a través del sitio
            web <span className="font-medium">madcarmo.com</span> y de los canales de atención que en él
            se publican.
          </p>
          <p>
            El presente documento regula el acceso y el uso del sitio, así como la compra de productos
            a través de él. Al navegar en el sitio, crear una cuenta o realizar un pedido, el usuario
            declara haber leído, entendido y aceptado íntegramente estos Términos y Condiciones, junto
            con la{' '}
            <Link href="/politicas#tratamiento-datos" className="underline hover:text-black dark:hover:text-gray-200">
              Política de Tratamiento de Datos Personales
            </Link>{' '}
            y la{' '}
            <Link href="/entregas-y-devoluciones" className="underline hover:text-black dark:hover:text-gray-200">
              Política de Entregas y Devoluciones
            </Link>
            . Si el usuario no está de acuerdo con alguno de sus puntos, debe abstenerse de utilizar el
            sitio y de realizar compras.
          </p>
        </Section>

        <Section id="definiciones" title="2. Definiciones">
          <ul className="list-disc list-inside flex flex-col gap-1">
            <li><span className="font-medium">Usuario:</span> toda persona que accede al sitio, con o sin cuenta registrada.</li>
            <li><span className="font-medium">Cliente o comprador:</span> usuario que realiza uno o más pedidos.</li>
            <li><span className="font-medium">Pedido:</span> solicitud de compra de uno o más productos realizada a través del checkout del sitio.</li>
            <li><span className="font-medium">Producto Bajo Pedido:</span> producto que se produce o alista específicamente después de confirmado el pago, sin partir de un inventario físico previo.</li>
            <li><span className="font-medium">Cupón:</span> código alfanumérico que otorga un descuento sobre el valor de un pedido, sujeto a condiciones.</li>
            <li><span className="font-medium">Pasarela de pagos:</span> proveedor externo que procesa los pagos electrónicos del sitio (Wompi).</li>
          </ul>
        </Section>

        <Section id="capacidad" title="3. Capacidad legal del usuario">
          <p>
            Para comprar en Madcarmo, el usuario debe ser mayor de edad y contar con capacidad legal
            para contratar conforme a la legislación colombiana. Al confirmar un pedido, el comprador
            declara ser mayor de edad y que la información suministrada es veraz, exacta y actual.
          </p>
          <p>
            Los menores de edad solo pueden utilizar el sitio bajo la supervisión y responsabilidad de
            sus padres o representantes legales.
          </p>
        </Section>

        <Section id="cuenta" title="4. Registro y cuenta de usuario">
          <p>
            Crear una cuenta es opcional: el usuario puede completar su compra como invitado ingresando
            sus datos al momento de pagar. Registrarse permite guardar datos personales y direcciones,
            consultar el estado y el historial de pedidos y agilizar futuras compras.
          </p>
          <p>
            El usuario es responsable de mantener la confidencialidad de sus credenciales y de toda
            actividad realizada desde su cuenta. Debe informar a Madcarmo cualquier uso no autorizado
            del que tenga conocimiento. Madcarmo podrá suspender o cancelar cuentas que registren
            información falsa, se utilicen de forma fraudulenta o incumplan estos Términos.
          </p>
        </Section>

        <Section id="productos" title="5. Productos: camisetas, gorras y combos">
          <p>
            Madcarmo ofrece camisetas, gorras y combos (conjuntos de dos o más productos vendidos como
            una sola referencia). Cada ficha de producto describe sus características, tallas, colores y
            precio. Las fotografías y descripciones son ilustrativas; pueden existir variaciones
            menores de tono, textura o presentación derivadas de la pantalla del usuario, la
            iluminación o los procesos de producción, sin que ello constituya un defecto.
          </p>
          <p>
            Las tallas se orientan por la guía de tallas publicada en el sitio. Es responsabilidad del
            comprador revisarla antes de comprar y seleccionar la talla que corresponda.
          </p>
        </Section>

        <Section id="disponibilidad" title="6. Disponibilidad, inventario y productos Bajo Pedido">
          <p>
            La oferta de productos está sujeta a disponibilidad. Algunas referencias se manejan con
            inventario y muestran la marca «En Stock» cuando hay unidades disponibles para la talla y
            el color seleccionados; otras se identifican como «Bajo Pedido».
          </p>
          <p>
            Los productos <span className="font-medium">Bajo Pedido</span> se producen o alistan
            después de confirmado el pago y no provienen de un inventario físico preexistente. Por esta
            razón, sus tiempos de entrega incluyen un tiempo de preparación adicional al tiempo de
            transporte, según se informa en la{' '}
            <Link href="/entregas-y-devoluciones" className="underline hover:text-black dark:hover:text-gray-200">
              Política de Entregas y Devoluciones
            </Link>
            .
          </p>
          <p>
            La disponibilidad se valida en el carrito y nuevamente al momento del pago. Si una unidad
            se agota entre que se agrega al carrito y se confirma el pago, el sistema lo informa y no
            permite completar la compra de esa unidad; en tal caso no se genera cobro por el producto
            no disponible.
          </p>
        </Section>

        <Section id="precios" title="7. Precios">
          <p>
            Todos los precios se expresan en pesos colombianos (COP) e incluyen el IVA cuando resulte
            aplicable. El costo de envío se calcula y se muestra por separado durante el checkout,
            antes de confirmar el pago.
          </p>
          <p>
            Madcarmo puede modificar los precios en cualquier momento. El precio aplicable a un pedido
            es el vigente y publicado en el sitio al momento de confirmarse el pago; los cambios de
            precio posteriores no afectan pedidos ya pagados.
          </p>
        </Section>

        <Section id="promociones" title="8. Promociones y descuentos">
          <p>
            Madcarmo puede ofrecer promociones, descuentos por temporada, precios especiales o la
            sección «Sale». Cada promoción puede tener condiciones propias: vigencia, productos
            incluidos, cantidades máximas o requisitos de compra. Salvo que se indique expresamente,
            las promociones no son acumulables entre sí ni con cupones de descuento.
          </p>
          <p>
            Los descuentos aplican únicamente durante la vigencia de la promoción y no se reconocen de
            forma retroactiva sobre pedidos anteriores. Madcarmo puede finalizar o modificar una
            promoción en cualquier momento, sin afectar los pedidos ya confirmados.
          </p>
        </Section>

        <Section id="cupones" title="9. Cupones de descuento">
          <p>
            Los cupones son códigos que otorgan un descuento sobre el valor del pedido y se ingresan en
            el campo «Usar cupón de descuento» del resumen de compra, antes de pagar. Su uso está
            sujeto a las siguientes condiciones:
          </p>
          <ul className="list-disc list-inside flex flex-col gap-1">
            <li>Cada cupón tiene una vigencia y puede ser activado o desactivado por Madcarmo.</li>
            <li>Salvo indicación expresa, cada cupón puede redimirse una sola vez por persona, asociada al correo electrónico con el que se realiza la compra.</li>
            <li>El descuento puede expresarse como un porcentaje o como un valor fijo sobre el subtotal del pedido.</li>
            <li>Los cupones no son acumulables entre sí ni, salvo que se indique, con otras promociones.</li>
            <li>Los cupones no son transferibles, no tienen valor en efectivo y no son canjeables por dinero.</li>
            <li>El sistema valida el cupón al aplicarlo y lo verifica nuevamente al momento del pago; si no cumple las condiciones, el descuento no se aplica.</li>
          </ul>
          <p>
            Los cupones asociados a promociones vigentes aplican de acuerdo con las condiciones
            establecidas para cada promoción. El registro en el newsletter y la redención de un cupón
            son procesos independientes. Encuentra el paso a paso en la guía{' '}
            <Link href="/como-redimir-un-cupon" className="underline hover:text-black dark:hover:text-gray-200">
              Cómo redimir un cupón
            </Link>
            .
          </p>
        </Section>

        <Section id="errores" title="10. Errores de precio o de información">
          <p>
            A pesar de nuestros controles, el sitio puede contener errores tipográficos, de precio, de
            imágenes o de descripción. Cuando el precio publicado de un producto sea manifiestamente
            erróneo (por ejemplo, un valor irrisorio frente al precio real de mercado), Madcarmo podrá
            cancelar el pedido afectado aun cuando el pago se haya realizado, informando al comprador y
            reintegrando la totalidad del dinero pagado por ese producto.
          </p>
          <p>
            Madcarmo procurará corregir los errores detectados en el menor tiempo posible.
          </p>
        </Section>

        <Section id="proceso-compra" title="11. Proceso de compra y confirmación del pedido">
          <p>El proceso de compra consta de las siguientes etapas dentro del checkout:</p>
          <ul className="list-disc list-inside flex flex-col gap-1">
            <li><span className="font-medium">Pedido:</span> revisión de productos, cantidades y aplicación de cupón, si aplica.</li>
            <li><span className="font-medium">Información del cliente:</span> datos de identificación y de contacto, y aceptación de las declaraciones legales.</li>
            <li><span className="font-medium">Método de entrega:</span> confirmación de la dirección de envío y visualización del costo de envío.</li>
            <li><span className="font-medium">Pago:</span> redirección a la pasarela para completar el pago.</li>
          </ul>
          <p>
            El pedido se considera confirmado únicamente cuando la pasarela de pagos aprueba la
            transacción. Llegar a la pantalla de pago o iniciar un intento de pago no crea un pedido ni
            reserva definitivamente el inventario. Una vez aprobado el pago, el comprador recibe una
            confirmación en el correo registrado con el número de pedido y el detalle de la compra;
            este correo puede tardar hasta un (1) día hábil en llegar.
          </p>
          <p>
            Madcarmo podrá comunicarse con el comprador por correo o teléfono para confirmar o aclarar
            información del pedido, y podrá rechazar o cancelar pedidos ante indicios de fraude, datos
            inconsistentes o imposibilidad de cumplimiento, reintegrando en tal caso el dinero pagado.
          </p>
        </Section>

        <Section id="pagos" title="12. Métodos de pago">
          <p>
            Los pagos se procesan a través de la pasarela <span className="font-medium">Wompi</span>.
            Al finalizar el checkout, el comprador es redirigido al entorno seguro de Wompi para
            completar el pago con los medios que esta pasarela tenga habilitados para Madcarmo, entre
            ellos tarjetas de crédito y débito (Visa, Mastercard, American Express), Nequi, DaviPlata,
            Bancolombia, PSE, Su+Pay, QR interoperable y pago en corresponsales.
          </p>
          <p>
            Madcarmo no solicita ni almacena números de tarjetas ni credenciales bancarias: esa
            información es capturada y tratada directamente por la pasarela de pagos, bajo sus propias
            políticas de seguridad. La disponibilidad de cada medio de pago depende de la pasarela y
            puede variar sin previo aviso.
          </p>
        </Section>

        <Section id="envios" title="13. Envíos y cobertura">
          <p>
            Madcarmo realiza envíos a todo el territorio nacional colombiano a través de empresas
            transportadoras. Durante el checkout el comprador selecciona su departamento y municipio, y
            el pedido se despacha a la dirección registrada.
          </p>
          <p>
            El costo de envío se calcula según la ciudad de destino y se muestra en el paso «Método de
            entrega» antes de pagar. Los pedidos cuyo subtotal alcance el umbral de envío gratis
            publicado en el sitio, así como algunas ciudades definidas por Madcarmo, tienen envío sin
            costo. Los tiempos, condiciones de entrega y seguimiento se detallan en la{' '}
            <Link href="/entregas-y-devoluciones" className="underline hover:text-black dark:hover:text-gray-200">
              Política de Entregas y Devoluciones
            </Link>
            .
          </p>
        </Section>

        <Section id="cancelaciones" title="14. Cancelación de pedidos">
          <p>
            El comprador puede solicitar la cancelación de un pedido a través de los canales de
            atención mientras este no haya sido despachado. Si el pedido ya fue enviado, la solicitud
            se tramitará como derecho de retracto o como devolución, según corresponda.
          </p>
          <p>
            En pedidos con productos Bajo Pedido cuya producción ya haya iniciado, la cancelación puede
            no ser posible o estar sujeta a descuentos por los costos de alistamiento ya asumidos, lo
            cual se informará al comprador antes de proceder.
          </p>
          <p>
            Cuando la cancelación proceda con reintegro, el dinero se devuelve por el mismo medio de
            pago utilizado, en los tiempos que definan la pasarela y la entidad financiera.
          </p>
        </Section>

        <Section id="cambios-devoluciones" title="15. Cambios y devoluciones">
          <p>
            Los cambios de talla o color, las devoluciones, los casos de productos faltantes,
            equivocados o averiados, los estados en que deben devolverse los productos, los tiempos de
            respuesta, los costos de transporte asociados y los reembolsos se rigen por la{' '}
            <Link href="/entregas-y-devoluciones" className="underline hover:text-black dark:hover:text-gray-200">
              Política de Entregas y Devoluciones
            </Link>
            , que hace parte integral de estos Términos.
          </p>
        </Section>

        <Section id="retracto" title="16. Derecho de retracto">
          <p>
            De conformidad con el artículo 47 de la Ley 1480 de 2011 (Estatuto del Consumidor), en las
            ventas realizadas por métodos no tradicionales o a distancia, el consumidor tiene derecho a
            retractarse de la compra dentro de los cinco (5) días hábiles siguientes a la entrega del
            producto.
          </p>
          <p>
            Para ejercer el retracto, el producto debe devolverse en las mismas condiciones en que fue
            recibido, sin uso, con sus etiquetas y empaque original. El comprador asume los costos de
            transporte de la devolución. Recibido y verificado el producto, Madcarmo reintegrará el
            dinero pagado dentro de los treinta (30) días calendario siguientes al ejercicio del
            retracto.
          </p>
          <p>
            El derecho de retracto no aplica sobre bienes confeccionados conforme a las
            especificaciones del consumidor o claramente personalizados, según el mismo artículo 47.
          </p>
        </Section>

        <Section id="garantia" title="17. Garantía legal">
          <p>
            Todos los productos cuentan con la garantía legal prevista en el Estatuto del Consumidor
            frente a defectos de calidad, idoneidad o fabricación. Si un producto presenta un defecto
            de fábrica, el comprador puede solicitar su cambio, reparación o la devolución del dinero,
            en los términos de ley, a través de los canales de atención de Madcarmo, dentro de los{' '}
            {WARRANTY_WINDOW_CALENDAR_DAYS} días calendario siguientes a la entrega. Este plazo de
            garantía es independiente del derecho de retracto.
          </p>
          <p>
            La garantía no cubre el desgaste normal por el uso, ni los daños ocasionados por mal uso,
            lavado inadecuado, intervención de terceros o incumplimiento de las instrucciones de
            cuidado de la prenda.
          </p>
        </Section>

        <Section id="pqrsf" title="18. PQRSF y canales de atención">
          <p>
            Las peticiones, quejas, reclamos, sugerencias y felicitaciones (PQRSF) pueden radicarse y
            consultarse desde el{' '}
            <Link href="/contacto" className="underline hover:text-black dark:hover:text-gray-200">
              formulario de contacto
            </Link>{' '}
            del sitio, así como por los canales de{' '}
            <Link href="/preguntas-frecuentes" className="underline hover:text-black dark:hover:text-gray-200">
              atención publicados
            </Link>{' '}
            (WhatsApp y correo electrónico). Cada radicado recibe un número de seguimiento y una
            respuesta dentro de los términos legales aplicables.
          </p>
        </Section>

        <Section id="datos-personales" title="19. Tratamiento de datos personales">
          <p>
            El tratamiento de los datos personales de usuarios y clientes se rige por la{' '}
            <Link href="/politicas#tratamiento-datos" className="underline hover:text-black dark:hover:text-gray-200">
              Política de Tratamiento de Datos Personales (Habeas Data)
            </Link>{' '}
            de Madcarmo, elaborada conforme a la Ley 1581 de 2012 y el Decreto 1377 de 2013. Al
            realizar una compra o crear una cuenta, el usuario autoriza dicho tratamiento para las
            finalidades allí descritas.
          </p>
        </Section>

        <Section id="propiedad-intelectual" title="20. Propiedad intelectual y uso del sitio">
          <p>
            La marca «Madcarmo», el logotipo, los diseños de las prendas, los textos, las fotografías,
            los gráficos, la selección y disposición de contenidos y el software del sitio son de
            titularidad de Madcarmo o de sus licenciantes y están protegidos por las normas de
            propiedad industrial y derechos de autor.
          </p>
          <p>
            Se prohíbe reproducir, distribuir, modificar, comercializar o explotar el contenido del
            sitio sin autorización previa y escrita de Madcarmo. El usuario se obliga a utilizar el
            sitio conforme a la ley y a estos Términos, y a abstenerse de realizar conductas que
            afecten su funcionamiento, seguridad o disponibilidad.
          </p>
        </Section>

        <Section id="responsabilidades-usuario" title="21. Responsabilidades del usuario">
          <ul className="list-disc list-inside flex flex-col gap-1">
            <li>Suministrar información veraz, completa y actualizada en el registro y en cada pedido.</li>
            <li>Verificar que la dirección de entrega y los datos de contacto sean correctos antes de pagar.</li>
            <li>Custodiar sus credenciales de acceso y no compartirlas con terceros.</li>
            <li>Revisar la guía de tallas y la descripción del producto antes de comprar.</li>
            <li>Usar los cupones y promociones conforme a sus condiciones, sin fraude ni abuso.</li>
            <li>Hacer seguimiento a su pedido y estar disponible para recibirlo en la dirección registrada.</li>
          </ul>
        </Section>

        <Section id="responsabilidades-madcarmo" title="22. Responsabilidades y límites de Madcarmo">
          <p>
            Madcarmo se compromete a describir sus productos de forma fiel, a procesar los pedidos
            pagados, a despachar en los tiempos informados y a atender las solicitudes de PQRSF,
            cambios, garantías y retracto conforme a la ley y a sus políticas.
          </p>
          <p>
            Madcarmo no será responsable por retrasos o incumplimientos derivados de causas ajenas a su
            control, tales como fallas de las transportadoras, de la pasarela de pagos o de los
            proveedores de conectividad, eventos de fuerza mayor o caso fortuito, ni por datos
            incorrectos o incompletos suministrados por el comprador. La responsabilidad de Madcarmo
            frente a un pedido se limita, como máximo, al valor efectivamente pagado por ese pedido,
            sin perjuicio de los derechos irrenunciables del consumidor.
          </p>
        </Section>

        <Section id="modificaciones" title="23. Modificaciones de los términos">
          <p>
            Madcarmo puede actualizar estos Términos y Condiciones en cualquier momento para reflejar
            cambios legales, operativos o del servicio. La versión vigente será siempre la publicada en
            esta página, junto con la fecha de última actualización. Al pedido ya confirmado y pagado
            se le aplican los términos vigentes al momento de la compra.
          </p>
        </Section>

        <Section id="legislacion" title="24. Legislación aplicable y jurisdicción">
          <p>
            Estos Términos y Condiciones se rigen por las leyes de la República de Colombia, en
            especial por la Ley 1480 de 2011 (Estatuto del Consumidor), la Ley 1581 de 2012 y la Ley
            527 de 1999. Cualquier controversia se someterá a la jurisdicción de los jueces y
            autoridades competentes de Colombia, incluida la Superintendencia de Industria y Comercio
            en lo de su competencia.
          </p>
        </Section>
      </div>
    </div>
  )
}
