export default function LoadingAnalytics() {
  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-4 mb-8">
        <div className="h-8 w-40 bg-gray-200 dark:bg-gray-800 rounded-lg animate-pulse" />
        <div className="h-10 w-64 bg-gray-200 dark:bg-gray-800 rounded-lg animate-pulse" />
      </div>

      {/* KPIs */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-6 mb-8">
        {Array.from({ length: 8 }).map((_, i) => (
          <div key={i} className="bg-white dark:bg-gray-900 rounded-2xl p-6 border dark:border-gray-800">
            <div className="h-3 w-24 bg-gray-200 dark:bg-gray-800 rounded animate-pulse mb-3" />
            <div className="h-9 w-20 bg-gray-200 dark:bg-gray-800 rounded animate-pulse" />
          </div>
        ))}
      </div>

      {/* Embudo + gráfico */}
      <div className="h-56 bg-white dark:bg-gray-900 rounded-2xl border dark:border-gray-800 animate-pulse mb-8" />
      <div className="h-48 bg-white dark:bg-gray-900 rounded-2xl border dark:border-gray-800 animate-pulse mb-8" />

      {/* Tabla de productos */}
      <div className="bg-white dark:bg-gray-900 rounded-2xl border dark:border-gray-800 overflow-hidden">
        {Array.from({ length: 6 }).map((_, i) => (
          <div key={i} className="flex items-center gap-4 px-6 py-4 border-b dark:border-gray-800 last:border-0">
            <div className="h-4 w-40 bg-gray-200 dark:bg-gray-800 rounded animate-pulse" />
            <div className="h-4 w-24 bg-gray-200 dark:bg-gray-800 rounded animate-pulse" />
            <div className="h-4 w-12 bg-gray-200 dark:bg-gray-800 rounded animate-pulse ml-auto" />
            <div className="h-4 w-12 bg-gray-200 dark:bg-gray-800 rounded animate-pulse" />
            <div className="h-4 w-12 bg-gray-200 dark:bg-gray-800 rounded animate-pulse" />
          </div>
        ))}
      </div>

      {/* Google Search Console */}
      <div className="mt-16 pt-12 border-t dark:border-gray-800">
        <div className="h-6 w-56 bg-gray-200 dark:bg-gray-800 rounded-lg animate-pulse mb-8" />
        <div className="grid grid-cols-2 md:grid-cols-4 gap-6 mb-8">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="bg-white dark:bg-gray-900 rounded-2xl p-6 border dark:border-gray-800">
              <div className="h-3 w-24 bg-gray-200 dark:bg-gray-800 rounded animate-pulse mb-3" />
              <div className="h-9 w-20 bg-gray-200 dark:bg-gray-800 rounded animate-pulse" />
            </div>
          ))}
        </div>
        <div className="h-48 bg-white dark:bg-gray-900 rounded-2xl border dark:border-gray-800 animate-pulse mb-8" />
        <div className="bg-white dark:bg-gray-900 rounded-2xl border dark:border-gray-800 overflow-hidden">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="flex items-center gap-4 px-6 py-4 border-b dark:border-gray-800 last:border-0">
              <div className="h-4 w-48 bg-gray-200 dark:bg-gray-800 rounded animate-pulse" />
              <div className="h-4 w-12 bg-gray-200 dark:bg-gray-800 rounded animate-pulse ml-auto" />
              <div className="h-4 w-12 bg-gray-200 dark:bg-gray-800 rounded animate-pulse" />
              <div className="h-4 w-12 bg-gray-200 dark:bg-gray-800 rounded animate-pulse" />
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
