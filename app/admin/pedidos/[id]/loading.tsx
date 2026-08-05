export default function LoadingPedidoDetalle() {
  return (
    <div className="max-w-4xl flex flex-col gap-6">
      <div className="h-8 w-64 bg-gray-200 rounded-lg animate-pulse" />

      {Array.from({ length: 4 }).map((_, index) => (
        <div key={index} className="bg-white rounded-2xl border p-6">
          <div className="h-4 w-32 bg-gray-200 rounded animate-pulse mb-4" />
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
            {Array.from({ length: 4 }).map((_, fieldIndex) => (
              <div key={fieldIndex} className="h-10 bg-gray-200 rounded-lg animate-pulse" />
            ))}
          </div>
        </div>
      ))}
    </div>
  )
}
