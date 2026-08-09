export default function LoadingPedidos() {
  return (
    <div>
      <div className="flex items-center justify-between mb-8">
        <div className="h-8 w-32 bg-gray-200 dark:bg-gray-800 rounded-lg animate-pulse" />
      </div>

      <div className="h-16 bg-gray-200 dark:bg-gray-800 rounded-2xl animate-pulse mb-6" />

      <div className="bg-white dark:bg-gray-900 rounded-2xl border dark:border-gray-800 overflow-hidden">
        {Array.from({ length: 8 }).map((_, index) => (
          <div key={index} className="flex items-center gap-4 px-6 py-4 border-b dark:border-gray-800 last:border-0">
            <div className="h-4 w-24 bg-gray-200 dark:bg-gray-800 rounded animate-pulse" />
            <div className="h-4 w-32 bg-gray-200 dark:bg-gray-800 rounded animate-pulse" />
            <div className="h-4 w-20 bg-gray-200 dark:bg-gray-800 rounded animate-pulse ml-auto" />
            <div className="h-6 w-20 bg-gray-200 dark:bg-gray-800 rounded-full animate-pulse" />
          </div>
        ))}
      </div>
    </div>
  )
}
