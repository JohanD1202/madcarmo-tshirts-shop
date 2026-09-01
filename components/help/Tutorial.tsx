import type { ReactNode } from 'react'
import TutorialImagePlaceholder from '@/components/help/TutorialImagePlaceholder'

// Patrón visual compartido por los instructivos del Centro de Ayuda
// ("¿Cómo comprar…?" hoy; "Cómo hacer devoluciones" a futuro): título +
// subtítulo centrados, un divider y una lista de pasos en dos columnas
// (imagen / texto) que alternan su posición en patrón 1×1 en desktop. En
// móvil cada paso pasa a una sola columna con el orden natural de lectura
// (imagen → título → texto), sin forzar las dos columnas. La imagen es un
// placeholder uniforme (TutorialImagePlaceholder) hasta tener las capturas
// reales. Sin estado ni interacción: es un Server Component.

export type TutorialStep = {
  // Ej: "Paso 1." — se respeta tal cual, incluido el punto final.
  title: string
  // Cuerpo del paso como JSX para conservar negrillas (<strong>), listas y
  // comillas exactamente como se especifican, sin re-parsear texto.
  body: ReactNode
  // Texto alternativo del placeholder de imagen de ese paso.
  imageLabel?: string
}

export default function Tutorial({
  title,
  subtitle,
  steps,
  note,
  noteAlign = 'center',
}: {
  title: ReactNode
  subtitle: ReactNode
  steps: TutorialStep[]
  // Aclaración opcional que se muestra centrada al final, después del
  // último paso (ej. qué pasa tras completar la compra).
  note?: ReactNode
  // El bloque de la nota SIEMPRE va centrado en la página (mx-auto +
  // max-w-2xl). `noteAlign` solo controla la alineación del texto dentro
  // del bloque: 'center' (por defecto, como en "¿Cómo comprar…?") o 'left'
  // (bloque centrado, texto a la izquierda).
  noteAlign?: 'center' | 'left'
}) {
  return (
    // Mismo gutter horizontal (px-6) que el resto del sitio; centrado con
    // mx-auto para que el instructivo se lea como una guía.
    <div className="mx-auto max-w-5xl px-6 py-16">
      <header className="text-center">
        <h1
          className="text-3xl font-semibold sm:text-4xl"
          style={{ fontFamily: 'Fredoka' }}
        >
          {title}
        </h1>
        <p className="mx-auto mt-4 max-w-2xl text-lg text-gray-600 dark:text-gray-400">
          {subtitle}
        </p>
      </header>

      <hr className="my-12 border-gray-200 dark:border-gray-800" />

      <div className="flex flex-col gap-16 md:gap-24">
        {steps.map((step, index) => {
          // Paso 1 (index 0) → imagen a la izquierda; paso 2 → imagen a la
          // derecha; y así alternando. En móvil el grid colapsa a una
          // columna y el orden del DOM (imagen primero) es el que manda.
          const imageOnRight = index % 2 === 1

          return (
            <section
              key={step.title}
              className="grid items-center gap-6 md:grid-cols-2 md:gap-12"
            >
              <div className={imageOnRight ? 'md:order-2' : 'md:order-1'}>
                <TutorialImagePlaceholder label={step.imageLabel ?? step.title} />
              </div>
              <div className={imageOnRight ? 'md:order-1' : 'md:order-2'}>
                <h2 className="text-xl font-semibold">{step.title}</h2>
                <div className="mt-3 space-y-3 leading-relaxed text-gray-700 dark:text-gray-300">
                  {step.body}
                </div>
              </div>
            </section>
          )
        })}
      </div>

      {note && (
        <p
          className={`mx-auto mt-16 max-w-2xl leading-relaxed text-gray-600 dark:text-gray-400 md:mt-24 ${
            noteAlign === 'left' ? 'text-left' : 'text-center'
          }`}
        >
          {note}
        </p>
      )}
    </div>
  )
}
