export default function LoadingCamisetaDetalle() {
  return (
    <div className="max-w-2xl flex flex-col gap-8">
      <div className="h-8 w-64 bg-gray-200 dark:bg-gray-800 rounded-lg animate-pulse" />

      <div className="bg-white dark:bg-gray-900 rounded-2xl border dark:border-gray-800 p-6 flex flex-col gap-6">
        <div className="w-40 h-40 bg-gray-200 dark:bg-gray-800 rounded-xl animate-pulse" />
        <div className="h-10 bg-gray-200 dark:bg-gray-800 rounded-lg animate-pulse" />
        <div className="h-20 bg-gray-200 dark:bg-gray-800 rounded-lg animate-pulse" />
        <div className="h-10 bg-gray-200 dark:bg-gray-800 rounded-lg animate-pulse" />
      </div>

      <div className="bg-white dark:bg-gray-900 rounded-2xl border dark:border-gray-800 p-6">
        <div className="h-5 w-24 bg-gray-200 dark:bg-gray-800 rounded animate-pulse mb-4" />
        <div className="grid grid-cols-3 gap-4">
          {Array.from({ length: 3 }).map((_, index) => (
            <div key={index} className="aspect-square bg-gray-200 dark:bg-gray-800 rounded-xl animate-pulse" />
          ))}
        </div>
      </div>
    </div>
  )
}
