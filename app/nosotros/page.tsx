import type { Metadata } from 'next'
import Link from 'next/link'

// Página de contenido estático, sin estado ni interacción: Server Component.
// Reutiliza la misma capa visual que el resto de páginas informativas del
// sitio (/politicas, /terminos-y-condiciones): contenedor de lectura
// acotado (max-w-3xl mx-auto px-6 py-16), h1 con la tipografía Fredoka,
// helper <Section> local con h2 y cuerpo en gris, y dividers/cards con los
// mismos tokens de color claro/oscuro ya usados en toda la tienda.

export const metadata: Metadata = {
  title: 'Nosotros',
  description:
    'Acerca de nuestra organización: Madcarmo es una marca de ropa y streetwear fundada en 2024 con una idea simple, nacidos para destacar. Identidad, estilo y expresión personal.',
}

function Section({ id, title, children }: { id: string; title: string; children: React.ReactNode }) {
  return (
    <section id={id} className="scroll-mt-24">
      <h2 className="text-xl font-semibold mb-3">{title}</h2>
      <div className="flex flex-col gap-3 text-sm text-gray-700 dark:text-gray-300 leading-relaxed">
        {children}
      </div>
    </section>
  )
}

export default function NosotrosPage() {
  return (
    <div className="max-w-3xl mx-auto px-6 py-16">
      <p className="text-xs uppercase tracking-[0.35em] text-gray-500 dark:text-gray-400 mb-3">
        Nosotros
      </p>
      <h1 className="text-3xl font-semibold sm:text-4xl mb-4" style={{ fontFamily: 'Fredoka' }}>
        Acerca de nuestra organización
      </h1>
      <p className="text-sm text-gray-500 dark:text-gray-400 mb-10">
        Madcarmo · Marca de ropa y streetwear · Fundada en 2024
      </p>

      {/* Slogan destacado — bloque tipo cita, con borde lateral y tipografía
          grande, para que sea lo primero que se lee al entrar a la página. */}
      <blockquote className="border-l-2 border-gray-900 dark:border-white pl-5 mb-12">
        <p
          className="text-2xl sm:text-3xl font-semibold leading-tight"
          style={{ fontFamily: 'Fredoka' }}
        >
          Nacidos para destacar.
        </p>
      </blockquote>

      <div className="flex flex-col gap-12">
        <Section id="quienes-somos" title="Quiénes somos">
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
        </Section>

        <Section id="lo-que-creemos" title="Lo que creemos">
          <p>
            Creemos que destacar no es llamar la atención por llamarla, sino tener claro
            quién eres y no pedir permiso para mostrarlo. El estilo es una de las formas más
            directas de hacerlo.
          </p>
          <ul className="list-disc list-inside flex flex-col gap-1">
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
        </Section>

        <Section id="nacidos-para-destacar" title="«Nacidos para destacar»">
          <p>
            Es nuestro eslogan y también la forma en que entendemos la marca. «Nacidos para
            destacar» no habla de competir con nadie: habla de ocupar tu propio espacio con
            seguridad, de que tu estilo se note porque es coherente contigo.
          </p>
          <p>
            Cada colección se piensa desde ahí. Buscamos prendas con las que salgas a la
            calle sintiéndote tú, sin disfraz y sin ruido de fondo.
          </p>
        </Section>

        <Section id="como-trabajamos" title="Cómo trabajamos">
          <p>
            Nuestro catálogo se organiza en camisetas, gorras y combos, con líneas para
            hombre, mujer, niños y unisex. Cuidamos las cosas que se notan al usar la ropa:
            los cortes, la caída, los detalles y que las tallas sean fáciles de acertar con
            la guía publicada en cada producto.
          </p>
          <p>
            Vendemos a través de{' '}
            <span className="font-medium">madcarmo.com</span> y de los canales de atención
            que allí publicamos, con envíos a todo el territorio nacional colombiano. Las
            condiciones de compra, envío, cambios y garantía están detalladas en nuestras{' '}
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
        </Section>

        <Section id="explora" title="Explora Madcarmo">
          <p>
            La mejor forma de conocernos es ver lo que hacemos. Date una vuelta por la
            tienda y encuentra la prenda con la que te toca destacar.
          </p>
          <div className="flex flex-wrap gap-4 pt-1">
            <Link
              href="/"
              className="underline underline-offset-4 hover:text-gray-600 dark:hover:text-gray-400 transition"
            >
              Ver la colección
            </Link>
            <Link
              href="/contacto"
              className="underline underline-offset-4 hover:text-gray-600 dark:hover:text-gray-400 transition"
            >
              Hablar con nosotros
            </Link>
          </div>
        </Section>
      </div>
    </div>
  )
}
