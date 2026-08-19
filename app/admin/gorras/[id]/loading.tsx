export default function LoadingGorraDetalle() {
  return (
    <div className="max-w-2xl flex flex-col gap-8">
      <div className="h-8 w-64 bg-gray-200 dark:bg-gray-800 rounded-lg animate-pulse" />

      <div className="bg-white dark:bg-gray-900 rounded-2xl border dark:border-gray-800 p-6 flex flex-col gap-6">
        <div className="w-40 h-40 bg-gray-200 dark:bg-gray-800 rounded-xl animate-pulse" />
        <div className="h-10 bg-gray-200 dark:bg-gray-800 rounded-lg animate-pulse" />
        <div className="h-20 bg-gray-200 dark:bg-gray-800 rounded-lg animate-pulse" />
        <div className="h-10 bg-gray-200 dark:bg-gray-800 rounded-lg animate-pulse" />
      </div>
    </div>
  )
}
