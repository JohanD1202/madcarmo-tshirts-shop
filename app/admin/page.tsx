import { createClient } from '@/lib/supabase/server'

export default async function AdminPage() {
  const supabase = await createClient()

  const { count: totalCamisetas } = await supabase
    .from('tshirt')
    .select('*', { count: 'exact', head: true })

  const { count: totalClientes } = await supabase
    .from('profiles')
    .select('*', { count: 'exact', head: true })
    .eq('role', 'customer')

  return (
    <div>
      <h1 className="text-2xl font-semibold mb-8">Dashboard</h1>

      <div className="grid grid-cols-2 gap-6 max-w-lg">
        <div className="bg-white rounded-2xl p-6 border">
          <p className="text-sm text-gray-500 mb-1">Camisetas</p>
          <p className="text-4xl font-semibold">{totalCamisetas ?? 0}</p>
        </div>
        <div className="bg-white rounded-2xl p-6 border">
          <p className="text-sm text-gray-500 mb-1">Clientes</p>
          <p className="text-4xl font-semibold">{totalClientes ?? 0}</p>
        </div>
      </div>
    </div>
  )
}