import { createClient } from '@/lib/supabase/server'

export default async function EditarCamisetaPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {

  const { id } = await params

  const supabase = await createClient()

  const { data: camiseta } = await supabase
    .from('tshirt')
    .select('*')
    .eq('id', id)
    .single()

  if (!camiseta) {
    return <div>No encontrada</div>
  }

  return (
    <div>
      <h1>Editar {camiseta.name}</h1>
    </div>
  )
}