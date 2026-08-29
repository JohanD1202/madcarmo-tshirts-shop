import type { Metadata } from 'next'
import ContactForm from '@/components/contact/ContactForm'

export const metadata: Metadata = {
  title: 'Contacto',
  description:
    'Comunícate con Madcarmo: radica tu PQRSDF (peticiones, quejas, reclamos, sugerencias, denuncias y felicitaciones) a través de este formulario.',
}

export default function ContactoPage() {
  return (
    <div className="mx-auto max-w-xl px-6 py-16">
      <h1 className="text-center text-3xl font-semibold" style={{ fontFamily: 'Fredoka' }}>
        CONTACTO
      </h1>
      <p className="mx-auto mt-3 max-w-md text-center text-gray-600 dark:text-gray-400">
        Cuéntanos tu caso y nuestro equipo te ayudará a resolverlo.
      </p>

      <div className="mt-10">
        <ContactForm />
      </div>
    </div>
  )
}
