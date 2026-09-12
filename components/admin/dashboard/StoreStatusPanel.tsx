import type { StoreServiceState, StoreStatusItem } from '@/lib/services/admin_dashboard_service'

const STATE: Record<StoreServiceState, { dot: string; label: string; text: string }> = {
  ok: { dot: 'bg-emerald-500', label: 'Operativa', text: 'text-emerald-700 dark:text-emerald-400' },
  configured: { dot: 'bg-emerald-500', label: 'Configurado', text: 'text-emerald-700 dark:text-emerald-400' },
  not_configured: { dot: 'bg-gray-400', label: 'Sin configurar', text: 'text-gray-500 dark:text-gray-400' },
  down: { dot: 'bg-red-500', label: 'Con problemas', text: 'text-red-700 dark:text-red-400' },
}

// Estado de la tienda — honesto: la base de datos se comprueba en vivo; el
// resto refleja solo si las credenciales están presentes (nunca se hace un
// ping al proveedor).
export default function StoreStatusPanel({ items }: { items: StoreStatusItem[] }) {
  return (
    <>
      <ul className="flex flex-col divide-y divide-gray-100 dark:divide-gray-800 -my-2">
        {items.map((item) => {
          const cfg = STATE[item.state]
          return (
            <li key={item.id} className="flex items-center justify-between gap-3 py-2.5">
              <div className="min-w-0">
                <p className="text-sm text-gray-800 dark:text-gray-200">{item.label}</p>
                <p className="text-xs text-gray-400 dark:text-gray-500 truncate">{item.detail}</p>
              </div>
              <span className={`shrink-0 inline-flex items-center gap-1.5 text-xs font-medium ${cfg.text}`}>
                <span className={`h-2 w-2 rounded-full ${cfg.dot}`} aria-hidden="true" />
                {cfg.label}
              </span>
            </li>
          )
        })}
      </ul>
      <p className="text-[11px] text-gray-400 dark:text-gray-500 mt-3">
        La base de datos se verifica en vivo. El resto indica si las credenciales están presentes en el entorno.
      </p>
    </>
  )
}
