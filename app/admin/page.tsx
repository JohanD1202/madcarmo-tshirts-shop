import { getDashboardStats } from '@/lib/services/dashboard_service'

export default async function AdminPage() {
  const stats = await getDashboardStats()

  const cards = [
    { label: 'Camisetas', value: stats.totalTshirts },
    { label: 'Colecciones', value: stats.totalCategories },
    { label: 'Clientes', value: stats.totalCustomers },
    { label: 'Etiquetas', value: stats.totalTags },
    { label: 'En Sale', value: stats.onSale },
    { label: 'Ocultos', value: stats.hidden },
    { label: 'Sin imagen', value: stats.withoutImage },
    { label: 'Sin descripción', value: stats.withoutDescription },
  ]

  return (
    <div>
      <h1 className="text-2xl font-semibold mb-8">Dashboard</h1>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-6">
        {cards.map((card) => (
          <div key={card.label} className="bg-white dark:bg-gray-900 rounded-2xl p-6 border dark:border-gray-800">
            <p className="text-sm text-gray-500 dark:text-gray-400 mb-1">{card.label}</p>
            <p className="text-4xl font-semibold">{card.value}</p>
          </div>
        ))}
      </div>
    </div>
  )
}
