'use client'

import BulkVariantsPicker, { type DraftVariant } from './BulkVariantsPicker'

type TshirtVariantsManagerProps = {
  value: DraftVariant[]
  onChange: (next: DraftVariant[]) => void
}

// Sección "Variantes" de la edición individual (/admin/camisetas/[id]).
// Antes tenía su propia lógica de guardado automático (addVariantAction/
// deleteVariantAction disparados en cada click) — eso quedó eliminado por
// completo: ahora es un componente CONTROLADO, envoltorio delgado sobre
// BulkVariantsPicker (el mismo selector, mismos ColorSelector/SizeSelector/
// ColorPickerModal, que ya usan Carga Masiva y Edición Masiva — cero lógica
// nueva de selección). El borrador de variantes vive en TshirtForm junto
// con el resto del formulario y solo se persiste (diffeando este `value`
// contra las variantes reales, ver handleSubmit en TshirtForm.tsx) al
// presionar "Guardar cambios" — ningún click acá dispara una petición por
// sí solo.
export default function TshirtVariantsManager({ value, onChange }: TshirtVariantsManagerProps) {
  return (
    <div className="bg-white dark:bg-gray-900 rounded-2xl border dark:border-gray-800 p-6">
      <BulkVariantsPicker value={value} onChange={onChange} />
    </div>
  )
}
