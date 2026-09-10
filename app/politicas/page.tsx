import type { Metadata } from 'next'
import Link from 'next/link'

export const metadata: Metadata = {
  title: 'Políticas',
  description:
    'Política de Tratamiento de Datos Personales (Habeas Data) y Política de Cookies de Madcarmo.',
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
      <p className="text-sm text-gray-500 dark:text-gray-400 mb-10">Última actualización: 10 de septiembre de 2026</p>

      <nav className="mb-12 border border-gray-200 dark:border-gray-800 rounded-2xl p-6">
        <p className="text-sm font-medium mb-3">Contenido</p>
        <ul className="text-sm text-gray-600 dark:text-gray-400 flex flex-col gap-2 list-disc list-inside">
          <li><Link href="#tratamiento-datos" className="hover:text-black dark:hover:text-gray-200 underline">Política de Tratamiento de Datos Personales (Habeas Data)</Link></li>
          <li><Link href="#cookies" className="hover:text-black dark:hover:text-gray-200 underline">Cookies y tecnologías similares</Link></li>
          <li><Link href="/terminos-y-condiciones" className="hover:text-black dark:hover:text-gray-200 underline">Términos y Condiciones</Link></li>
          <li><Link href="/entregas-y-devoluciones" className="hover:text-black dark:hover:text-gray-200 underline">Política de Entregas y Devoluciones</Link></li>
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

        <Section id="cookies" title="2. Cookies y tecnologías similares">
          <p>
            Cuando visitas el sitio de Madcarmo utilizamos cookies y tecnologías de almacenamiento equivalentes
            (por ejemplo <code>localStorage</code> y <code>sessionStorage</code> del navegador). Una cookie es un
            pequeño archivo que un sitio guarda en tu dispositivo para recordar información entre páginas o entre
            visitas. Usamos únicamente dos grupos: las <span className="font-medium">estrictamente necesarias</span>{' '}
            y las de <span className="font-medium">analítica</span>. No usamos cookies de publicidad, remarketing ni
            perfilado con fines comerciales.
          </p>

          <h3 className="font-medium mt-2">2.1 Cookies necesarias y funcionales</h3>
          <p>
            Son imprescindibles para prestar el servicio que pides (iniciar sesión, mantener el carrito, procesar el
            pago, recordar preferencias básicas). Se activan siempre y no requieren consentimiento porque sin ellas
            la tienda no funcionaría. Entre otras:
          </p>
          <ul className="list-disc list-inside flex flex-col gap-1">
            <li>
              <span className="font-medium">Sesión e inicio de sesión:</span> cookies que mantienen tu sesión
              iniciada de forma segura (proveídas por nuestro servicio de autenticación).
            </li>
            <li>
              <span className="font-medium">Carrito de compra:</span> un identificador técnico que permite conservar
              los productos que agregas, incluso sin haber iniciado sesión.
            </li>
            <li>
              <span className="font-medium">Preferencias de visualización:</span> por ejemplo, el modo claro u
              oscuro que elijas.
            </li>
            <li>
              <span className="font-medium">Datos temporales del checkout y de consultas:</span> el navegador guarda
              de forma transitoria lo que vas completando en el proceso de compra o en una consulta de PQRSF, para no
              pedírtelo de nuevo si recargas o vuelves atrás. Esta información se valida siempre en el servidor y no
              se comparte con terceros.
            </li>
            <li>
              <span className="font-medium">Preferencia de cookies:</span> una cookie propia
              (<code>madcarmo_consent</code>) que recuerda la decisión que tomes sobre las cookies de analítica, para
              no volver a mostrarte el aviso en cada visita.
            </li>
          </ul>

          <h3 className="font-medium mt-2">2.2 Cookies de analítica (Google Analytics 4)</h3>
          <p>
            Utilizamos <span className="font-medium">Google Analytics 4</span>, cargado a través de{' '}
            <span className="font-medium">Google Tag Manager</span>, para medir de forma agregada cómo se usa el
            sitio: páginas más visitadas, productos vistos, comportamiento en el proceso de compra y compras
            completadas. Esta información nos ayuda a mejorar el catálogo, la navegación y la experiencia de compra.
          </p>
          <ul className="list-disc list-inside flex flex-col gap-1">
            <li>
              Google Analytics 4 instala cookies propias del análisis (habitualmente <code>_ga</code> y{' '}
              <code>_ga_&lt;identificador&gt;</code>), con una duración de hasta 2 años, que asignan a tu navegador
              un <span className="font-medium">identificador de medición seudónimo</span> (un código aleatorio).
            </li>
            <li>
              Ese identificador <span className="font-medium">no incluye por sí mismo</span> tu nombre, correo,
              teléfono, documento ni dirección.
            </li>
            <li>
              Cuando se confirma una compra, enviamos a Google Analytics 4 un evento de compra desde nuestro
              servidor con datos económicos del pedido (productos, cantidades e importes) asociados a ese
              identificador de medición. <span className="font-medium">Nunca</span> se envían tu nombre, correo,
              teléfono, documento ni dirección.
            </li>
            <li>
              Estas cookies y este envío <span className="font-medium">solo se activan si aceptas</span> las cookies
              de analítica. Si no decides o las rechazas, Google Analytics se mantiene desactivado mediante el
              mecanismo de consentimiento de Google (Consent Mode) y no se crean esas cookies ni se envía el evento
              de compra.
            </li>
          </ul>

          <h3 className="font-medium mt-2">2.3 Terceros y transferencias internacionales</h3>
          <p>
            El proveedor de las cookies de analítica es <span className="font-medium">Google</span> (Google Tag
            Manager y Google Analytics 4), operado por Google LLC. El uso de estas herramientas implica una{' '}
            <span className="font-medium">transferencia internacional de datos</span> hacia servidores de Google,
            incluidos los ubicados en los Estados Unidos, sujeta a las condiciones y salvaguardas contractuales de
            Google. Puedes consultar cómo Google trata esta información en sus políticas de privacidad.
          </p>
          <p>
            Con independencia de las cookies, al pagar eres redirigido al sitio de nuestra pasarela de pagos
            (Wompi), y si eliges iniciar sesión con Google eres redirigido a Google: en ambos casos esos terceros
            pueden usar sus propias cookies en sus dominios, bajo sus propias políticas, para prestar ese servicio.
          </p>

          <h3 className="font-medium mt-2">2.4 Cómo aceptar, rechazar o cambiar tu decisión</h3>
          <p>
            La primera vez que visitas el sitio te mostramos un aviso para aceptar o rechazar las cookies de
            analítica. Puedes cambiar tu elección en cualquier momento desde el enlace{' '}
            <span className="font-medium">«Configurar cookies»</span> disponible en el pie de página, en la sección
            «Información legal». Rechazar las cookies de analítica no afecta tu capacidad de navegar ni de comprar.
          </p>
          <p>
            Adicionalmente, puedes bloquear o eliminar cookies desde la configuración de tu navegador. Ten en cuenta
            que bloquear las cookies necesarias puede impedir el funcionamiento correcto de la tienda.
          </p>
        </Section>
      </div>
    </div>
  )
}
