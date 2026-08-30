import type { Metadata } from 'next'
import ContactForm from '@/components/contact/ContactForm'
import PqrsfLookupForm from '@/components/contact/PqrsfLookupForm'

export const metadata: Metadata = {
  title: 'Contacto',
  description:
    'Centro de PQRSF de Madcarmo: crea una nueva solicitud (petición, queja, reclamo, sugerencia o felicitación) o consulta el estado de una PQRSF existente con tu número de identificación y radicado.',
}

function Card({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex flex-col items-center rounded-2xl border border-gray-200 bg-white p-6 text-center dark:border-gray-800 dark:bg-gray-900">
      {children}
    </div>
  )
}

export default function ContactoPage() {
  return (
    <div className="mx-auto max-w-3xl px-6 py-16">
      <h1 className="text-center text-3xl font-semibold" style={{ fontFamily: 'Fredoka' }}>
        Centro de PQRSF de Madcarmo
      </h1>
      <p className="mx-auto mt-3 max-w-md text-center text-gray-600 dark:text-gray-400">
        Cuéntanos tu caso y nuestro equipo te ayudará a resolverlo.
      </p>

      <div className="mt-10 grid gap-4 md:grid-cols-2">
        {/* CARD 1 — Crear PQRSF. Todo el contenido centrado. El botón CREAR
            lleva al formulario existente más abajo (scroll a #crear-pqrsf),
            sin duplicarlo ni cambiar su funcionalidad. */}
        <Card>
          <h2 className="text-lg font-semibold">Crear PQRSF</h2>
          <p className="mt-2 text-sm text-gray-600 dark:text-gray-400">
            Por favor, compártenos la mayor cantidad de detalles posibles.
          </p>
          <p className="mt-2 text-sm text-gray-600 dark:text-gray-400">
            Para abrir una nueva solicitud, haz clic en el botón crear.
          </p>
          <a
            href="#crear-pqrsf"
            className="mt-auto inline-flex items-center justify-center rounded-full bg-black px-8 py-2.5 pt-3 text-sm font-medium tracking-wide text-white transition hover:bg-gray-800 dark:bg-white dark:text-black dark:hover:bg-gray-200"
          >
            CREAR
          </a>
        </Card>

        {/* CARD 2 — Consulta pública del estado. Contenido centrado. No
            requiere iniciar sesión. La consulta exitosa navega a una página
            propia (ver PqrsfLookupForm). */}
        <Card>
          <h2 className="text-lg font-semibold">Consulta el estado de tu PQRSF</h2>
          <div className="mt-3 w-full">
            <PqrsfLookupForm />
          </div>
        </Card>
      </div>

      <section id="crear-pqrsf" className="mt-16 scroll-mt-24">
        <h2
          className="text-center text-2xl font-semibold"
          style={{ fontFamily: 'Fredoka' }}
        >
          Crear PQRSF
        </h2>
        <div className="mx-auto mt-8 max-w-xl">
          <ContactForm />
        </div>
      </section>
    </div>
  )
}
