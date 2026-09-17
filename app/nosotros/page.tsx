import type { Metadata } from 'next'
import Link from 'next/link'
import TutorialImagePlaceholder from '@/components/help/TutorialImagePlaceholder'

// Página de contenido estático, sin estado ni interacción: Server Component.
// Reutiliza la capa visual de las páginas informativas del sitio (contenedor
// centrado, h1 con la tipografía Fredoka, cuerpo en gris) y, para las
// secciones texto + imagen, el MISMO patrón que los instructivos del Centro
// de Ayuda (components/help/Tutorial.tsx): grid de 2 columnas que alterna la
// posición de la imagen en desktop (sección 1 = texto | imagen, sección 2 =
// imagen | texto, y así sucesivamente) y colapsa a 1 columna en móvil con la
// imagen primero, para que la lectura sea natural sin importar qué lado ocupa
// en desktop. Las imágenes son de prueba: se usa TutorialImagePlaceholder
// (el marcador de imagen que ya existe en el proyecto), sin tocar los
// instructivos ni añadir dependencias.

export const metadata: Metadata = {
  title: 'Nosotros',
  description:
    'Acerca de nuestra organización: Madcarmo es una marca de ropa y streetwear fundada en 2024 con una idea simple: arte, estilo y exclusividad en cada prenda. Identidad, estilo y expresión personal.',
}

// Sección texto + imagen alternada. Mismo mecanismo que los pasos de
// Tutorial.tsx (grid de 2 columnas + `md:order-*` para intercambiar lados en
// desktop, 1 columna con la imagen primero en móvil); aquí la primera
// sección arranca con el texto a la izquierda (texto | imagen) y se alterna
// desde ahí. Mismas clases de grid, gap y order que ese componente.
function AboutSection({
  id,
  title,
  imageOnRight,
  imageLabel,
  children,
}: {
  id: string
  title: string
  imageOnRight: boolean
  imageLabel: string
  children: React.ReactNode
}) {
  return (
    <section
      id={id}
      className="grid scroll-mt-24 items-center gap-6 md:grid-cols-2 md:gap-12"
    >
      <div className={imageOnRight ? 'md:order-2' : 'md:order-1'}>
        <TutorialImagePlaceholder label={imageLabel} />
      </div>
      <div className={imageOnRight ? 'md:order-1' : 'md:order-2'}>
        <h2 className="mb-3 text-xl font-semibold">{title}</h2>
        <div className="flex flex-col gap-3 text-sm leading-relaxed text-gray-700 dark:text-gray-300">
          {children}
        </div>
      </div>
    </section>
  )
}

export default function NosotrosPage() {
  return (
    <div className="mx-auto max-w-5xl px-6 py-16">
      {/* Bloque de encabezado — medida de lectura acotada (max-w-3xl) dentro
          del contenedor ancho que necesitan las secciones a 2 columnas. */}
      <div className="max-w-3xl">
        <h1 className="mb-3 text-xs uppercase tracking-[0.35em] text-gray-500 dark:text-gray-400">
          Nosotros
        </h1>
        <p className="mb-10 text-sm text-gray-500 dark:text-gray-400">
          Madcarmo · Marca de ropa y streetwear · Fundada en 2024
        </p>

        {/* Slogan destacado — bloque tipo cita, con borde lateral y tipografía
            grande, para que sea lo primero que se lee al entrar a la página. */}
        <blockquote className="mb-4 border-l-2 border-gray-900 pl-5 dark:border-white">
          <p
            className="text-2xl font-semibold leading-tight sm:text-3xl"
            style={{ fontFamily: 'Fredoka' }}
          >
            Arte, estilo y exclusividad en cada prenda.
          </p>
        </blockquote>
      </div>

      {/* Secciones texto + imagen — mismo espaciado vertical que los pasos de
          los instructivos (gap-16 / md:gap-24). */}
      <div className="mt-16 flex flex-col gap-16 md:gap-24">
        <AboutSection
          id="quienes-somos"
          title="Quiénes somos"
          imageOnRight={true}
          imageLabel="Prendas urbanas de Madcarmo"
        >
          <p>
            Madcarmo es una marca de ropa y streetwear fundada en 2024. Nació de una idea
            simple: la ropa que usas dice algo antes de que abras la boca, y ese mensaje
            merece ser tuyo.
          </p>
          <p>
            Trabajamos alrededor de prendas urbanas y de corte moderno pensadas para el día
            a día: cómodas de llevar, fáciles de combinar y con una actitud propia. No
            seguimos cada microtendencia; preferimos piezas que sigan sintiéndose bien
            varias temporadas después.
          </p>
        </AboutSection>

        <AboutSection
          id="lo-que-creemos"
          title="Lo que creemos"
          imageOnRight={false}
          imageLabel="Identidad y estilo personal"
        >
          <p>
            Creemos que destacar no es llamar la atención por llamarla, sino tener claro
            quién eres y no pedir permiso para mostrarlo. El estilo es una de las formas más
            directas de hacerlo.
          </p>
          <ul className="flex list-inside list-disc flex-col gap-1">
            <li>
              <span className="font-medium">Identidad primero:</span> cada prenda es una
              base para construir tu propia versión, no un molde al que adaptarte.
            </li>
            <li>
              <span className="font-medium">Expresión personal:</span> lo que te pones es
              un lenguaje. Nos gusta cuando se entiende sin explicaciones.
            </li>
            <li>
              <span className="font-medium">Autenticidad:</span> preferimos lo real a lo
              perfecto. Menos poses, más carácter.
            </li>
            <li>
              <span className="font-medium">Cercanía:</span> hablamos claro, sin humo. Si
              algo no está a la altura, lo decimos y lo resolvemos.
            </li>
          </ul>
        </AboutSection>

        <AboutSection
          id="arte-estilo-y-exclusividad-en-cada-prenda"
          title="«Arte, estilo y exclusividad en cada prenda»"
          imageOnRight={true}
          imageLabel="Actitud Madcarmo en la calle"
        >
          <p>
            Es nuestro eslogan y también la forma en que entendemos la marca. «Arte, estilo y
            exclusividad en cada prenda» habla de cómo diseñamos: cada pieza nace de una idea
            con intención, se trabaja con una identidad visual propia y se piensa para que no
            sea una prenda más entre miles.
          </p>
          <p>
            Cada colección se piensa desde ahí. Buscamos prendas que se sientan cuidadas, con
            carácter propio y que valga la pena tener puestas.
          </p>
        </AboutSection>

        <AboutSection
          id="como-trabajamos"
          title="Cómo trabajamos"
          imageOnRight={false}
          imageLabel="Camisetas, gorras y combos de Madcarmo"
        >
          <p>
            Nuestro catálogo se organiza en camisetas, gorras y combos, con líneas para
            hombre, mujer, niños y unisex. Cuidamos las cosas que se notan al usar la ropa:
            los cortes, la caída, los detalles y que las tallas sean fáciles de acertar con
            la guía publicada en cada producto.
          </p>
          <p>
            Vendemos a través de <span className="font-medium">madcarmo.com</span> y de los
            canales de atención que allí publicamos, con envíos a todo el territorio
            nacional colombiano. Las condiciones de compra, envío, cambios y garantía están
            detalladas en nuestras{' '}
            <Link
              href="/terminos-y-condiciones"
              className="underline hover:text-black dark:hover:text-gray-200"
            >
              Términos y Condiciones
            </Link>{' '}
            y en la{' '}
            <Link
              href="/entregas-y-devoluciones"
              className="underline hover:text-black dark:hover:text-gray-200"
            >
              Política de Entregas y Devoluciones
            </Link>
            .
          </p>
        </AboutSection>
      </div>

      {/* Cierre — llamado a la acción, sin imagen (no es una sección de
          contenido). Bloque centrado con la misma medida que la nota final de
          los instructivos. */}
      <div className="mx-auto mt-16 max-w-2xl md:mt-24">
        <h2 className="mb-3 text-xl font-semibold">Explora Madcarmo</h2>
        <p className="text-sm leading-relaxed text-gray-700 dark:text-gray-300">
          La mejor forma de conocernos es ver lo que hacemos. Date una vuelta por la tienda
          y encuentra la prenda con la que te toca destacar.
        </p>
        <div className="flex flex-wrap gap-4 pt-4">
          <Link
            href="/"
            className="underline underline-offset-4 transition hover:text-gray-600 dark:hover:text-gray-400"
          >
            Ver la colección
          </Link>
          <Link
            href="/contacto"
            className="underline underline-offset-4 transition hover:text-gray-600 dark:hover:text-gray-400"
          >
            Hablar con nosotros
          </Link>
        </div>
      </div>
    </div>
  )
}
