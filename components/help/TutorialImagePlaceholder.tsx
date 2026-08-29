import { ImageIcon } from 'lucide-react'

// Marcador de imagen para los instructivos del Centro de Ayuda mientras no
// existen las capturas definitivas. Reutiliza el lenguaje visual de las
// cards del storefront (rounded-2xl + border + fondo gris del tema, mismo
// que components/tshirts/SizeGuideModal) y una proporción fija 4:3 para que
// todos los pasos se vean uniformes y el bloque parezca intencional, no una
// imagen rota. `w-full` + `aspect-[4/3]` lo mantienen responsive; cuando
// lleguen las imágenes reales basta con reemplazar este componente por un
// <Image> con la misma proporción.
export default function TutorialImagePlaceholder({ label }: { label?: string }) {
  return (
    <div
      role="img"
      aria-label={label ?? 'Imagen de ejemplo pendiente'}
      className="flex aspect-[4/3] w-full flex-col items-center justify-center gap-2 rounded-2xl border border-gray-200 bg-gray-100 text-gray-400 dark:border-gray-800 dark:bg-gray-800/50 dark:text-gray-500"
    >
      <ImageIcon size={40} strokeWidth={1.5} />
      <span className="text-xs font-medium uppercase tracking-wide">Imagen próximamente</span>
    </div>
  )
}
