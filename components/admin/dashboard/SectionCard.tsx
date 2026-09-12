import Link from 'next/link'
import { ArrowRight } from 'lucide-react'

// Contenedor visual compartido de las secciones del Dashboard — misma
// tarjeta que ya usa el resto del panel (rounded-2xl + border, claro y
// oscuro). El enlace opcional del encabezado lleva a la sección completa
// correspondiente (el Dashboard solo resume).
export default function SectionCard({
  title,
  subtitle,
  href,
  linkLabel,
  action,
  children,
  className = '',
}: {
  title: string
  subtitle?: string
  href?: string
  linkLabel?: string
  action?: React.ReactNode
  children: React.ReactNode
  className?: string
}) {
  return (
    <section
      className={`bg-white dark:bg-gray-900 rounded-2xl border border-gray-200 dark:border-gray-800 p-4 sm:p-6 ${className}`}
    >
      <div className="flex items-start justify-between gap-3 mb-4">
        <div className="min-w-0">
          <h2 className="text-base sm:text-lg font-semibold text-gray-900 dark:text-gray-100">{title}</h2>
          {subtitle && <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">{subtitle}</p>}
        </div>
        {action}
        {href && (
          <Link
            href={href}
            className="shrink-0 inline-flex items-center gap-1 text-xs font-medium text-gray-600 dark:text-gray-300 hover:text-black dark:hover:text-white transition"
          >
            {linkLabel ?? 'Ver más'}
            <ArrowRight size={14} aria-hidden="true" />
          </Link>
        )}
      </div>
      {children}
    </section>
  )
}
