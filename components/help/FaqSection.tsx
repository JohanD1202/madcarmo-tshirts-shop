import type { ReactNode } from 'react'
import Accordion from '@/components/ui/Accordion'

// Un grupo de preguntas frecuentes bajo un subtítulo (ej. "COMPRAS ONLINE").
// La página /preguntas-frecuentes mapea un array de estas secciones, así que
// agregar una categoría nueva (Pagos, Cambios y devoluciones, …) es solo
// añadir un objeto más a ese array — sin tocar este componente.
//
// Cada pregunta reutiliza el <Accordion> del storefront (components/ui/
// Accordion): su estado `open` es local a cada instancia, por lo que se
// pueden mantener varias abiertas a la vez y abrir una no cierra las demás.

export type FaqItem = {
  question: string
  answer: ReactNode
}

export default function FaqSection({ title, items }: { title: string; items: FaqItem[] }) {
  return (
    <section>
      <h2 className="mb-6 text-xl font-semibold uppercase tracking-wide">{title}</h2>
      <div className="flex flex-col gap-3">
        {items.map((item) => (
          <Accordion key={item.question} title={item.question}>
            {item.answer}
          </Accordion>
        ))}
      </div>
    </section>
  )
}
