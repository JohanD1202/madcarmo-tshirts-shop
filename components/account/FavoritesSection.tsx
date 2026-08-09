import { Heart } from 'lucide-react'

// Solo estructura visual: sin lectura ni guardado de favoritos todavía.
export default function FavoritesSection() {
  return (
    <div className="bg-white rounded-2xl shadow-sm border border-gray-100 dark:bg-gray-900 dark:border-gray-800 p-6 sm:p-8">
      <h2 className="text-lg font-semibold mb-6">Mis favoritos</h2>

      <div className="border border-dashed border-gray-200 dark:border-gray-800 rounded-xl p-6 flex flex-col items-center text-center gap-3">
        <div className="w-12 h-12 rounded-full bg-gray-100 dark:bg-gray-800 flex items-center justify-center">
          <Heart size={20} className="text-gray-400 dark:text-gray-500" />
        </div>
        <p className="text-sm text-gray-500 dark:text-gray-400">No tienes favoritos guardados.</p>
      </div>
    </div>
  )
}
