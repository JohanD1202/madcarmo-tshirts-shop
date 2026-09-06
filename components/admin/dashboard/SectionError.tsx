import { CircleAlert } from 'lucide-react'

// Estado de fallo de UNA sección — nunca tumba el resto del Dashboard.
// Mensaje genérico: no se filtran detalles internos, SQL ni credenciales.
export default function SectionError({ title }: { title: string }) {
  return (
    <section className="bg-white dark:bg-gray-900 rounded-2xl border border-gray-200 dark:border-gray-800 p-4 sm:p-6">
      <h2 className="text-base sm:text-lg font-semibold text-gray-900 dark:text-gray-100 mb-3">{title}</h2>
      <div className="flex items-center gap-2 text-sm text-amber-700 dark:text-amber-400">
        <CircleAlert size={16} aria-hidden="true" />
        <span>No se pudo cargar esta sección. Intenta recargar la página.</span>
      </div>
    </section>
  )
}
