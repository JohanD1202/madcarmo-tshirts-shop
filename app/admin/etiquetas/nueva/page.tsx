import TagForm from '@/components/admin/TagForm'

export default function NuevaEtiquetaPage() {
  return (
    <div className="max-w-xl">
      <h1 className="text-2xl font-semibold mb-8">Nueva etiqueta</h1>
      <TagForm mode="create" />
    </div>
  )
}
