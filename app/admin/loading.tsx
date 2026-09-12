const block = 'bg-white dark:bg-gray-900 rounded-2xl border border-gray-200 dark:border-gray-800'
const pulse = 'bg-gray-200 dark:bg-gray-800 rounded animate-pulse'

// Esqueleto del Dashboard — refleja la estructura real (encabezado, 5 KPIs,
// gráfica + actividad, atención + estado, productos + tipos, campaña +
// acciones). Responsive igual que la página.
export default function LoadingDashboard() {
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4">
        <div className="space-y-2">
          <div className={`h-8 w-40 ${pulse}`} />
          <div className={`h-4 w-64 ${pulse}`} />
        </div>
        <div className={`h-9 w-60 ${pulse}`} />
      </div>

      <div>
        <div className={`h-5 w-48 ${pulse} mb-3`} />
        <div className="grid grid-cols-2 lg:grid-cols-5 gap-3 sm:gap-4">
          {Array.from({ length: 5 }).map((_, i) => (
            <div key={i} className={`${block} p-4 sm:p-5`}>
              <div className={`h-3 w-20 ${pulse} mb-3`} />
              <div className={`h-7 w-24 ${pulse} mb-2`} />
              <div className={`h-3 w-28 ${pulse}`} />
            </div>
          ))}
        </div>
      </div>

      <div>
        <div className={`h-5 w-44 ${pulse} mb-3`} />
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-4">
          {Array.from({ length: 8 }).map((_, i) => (
            <div key={i} className={`${block} p-4 sm:p-5`}>
              <div className={`h-3 w-20 ${pulse} mb-3`} />
              <div className={`h-7 w-16 ${pulse}`} />
            </div>
          ))}
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <div className={`${block} p-6 lg:col-span-2 h-64`} />
        <div className={`${block} p-6 h-64`} />
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <div className={`${block} p-6 lg:col-span-2 h-48`} />
        <div className={`${block} p-6 h-48`} />
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <div className={`${block} p-6 h-56`} />
        <div className={`${block} p-6 h-56`} />
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <div className={`${block} p-6 h-52`} />
        <div className={`${block} p-6 lg:col-span-2 h-52`} />
      </div>
    </div>
  )
}
