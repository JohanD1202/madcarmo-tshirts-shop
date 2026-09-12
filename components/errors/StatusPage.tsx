import type { ReactNode } from 'react'

type StatusPageProps = {
  // Código HTTP grande y decorativo (404 / 503).
  code: string
  title: string
  message: ReactNode
  // Acción de recuperación. `<a href>` (no `<Link>`): provoca una carga
  // completa — es lo que se quiere tanto para "Volver al inicio" (404) como
  // para "Volver a intentar" (503), y funciona igual aunque la página se
  // sirva mediante un rewrite del proxy (donde la navegación de cliente
  // podría estar limitada).
  actionHref: string
  actionLabel: string
}

// Cuerpo central compartido por la página 404 (app/not-found.tsx) y la 503 de
// mantenimiento (app/mantenimiento/page.tsx). Ambas se renderizan DENTRO del
// layout raíz, así que ya traen el Header y el Footer de Madcarmo — este
// componente solo aporta el contenido. Identidad visual de Madcarmo: Fredoka
// en el número y el título, contenedor de lectura acotado, tokens de color
// claro/oscuro, botón con el estilo de acción primaria del sitio, responsive.
export default function StatusPage({ code, title, message, actionHref, actionLabel }: StatusPageProps) {
  return (
    <main className="mx-auto flex min-h-[60vh] max-w-xl flex-col items-center justify-center px-6 py-16 text-center">
      <p
        className="text-6xl font-semibold tracking-[0.15em] text-gray-300 dark:text-gray-700 sm:text-7xl"
        style={{ fontFamily: 'Fredoka' }}
        aria-hidden="true"
      >
        {code}
      </p>

      <h1
        className="mt-4 text-2xl font-semibold text-black dark:text-white sm:text-3xl"
        style={{ fontFamily: 'Fredoka' }}
      >
        <span className="sr-only">{code}. </span>
        {title}
      </h1>

      <div className="mt-3 text-sm leading-relaxed text-gray-600 dark:text-gray-400 sm:text-base">
        {message}
      </div>

      <a
        href={actionHref}
        className="mt-8 inline-flex rounded-full bg-black px-6 py-3 text-sm font-medium text-white transition hover:bg-gray-800 dark:bg-white dark:text-black dark:hover:bg-gray-200"
      >
        {actionLabel}
      </a>
    </main>
  )
}
