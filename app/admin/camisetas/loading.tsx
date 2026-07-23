export default function LoadingCamisetas() {
  return (
    <div>
      <div className="flex items-center justify-between mb-8">
        <div className="h-8 w-40 bg-gray-200 rounded-lg animate-pulse" />
        <div className="h-10 w-40 bg-gray-200 rounded-lg animate-pulse" />
      </div>

      <div className="bg-white rounded-2xl border overflow-hidden">
        {Array.from({ length: 5 }).map((_, index) => (
          <div key={index} className="flex items-center gap-4 px-6 py-4 border-b last:border-0">
            <div className="w-12 h-12 bg-gray-200 rounded-lg animate-pulse" />
            <div className="h-4 w-40 bg-gray-200 rounded animate-pulse" />
            <div className="h-4 w-20 bg-gray-200 rounded animate-pulse ml-auto" />
          </div>
        ))}
      </div>
    </div>
  )
}
