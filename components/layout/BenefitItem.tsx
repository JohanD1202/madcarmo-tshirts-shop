import type { LucideIcon } from 'lucide-react'

type BenefitItemProps = {
  Icon: LucideIcon
  label: string
}

// Extraído de components/layout/Footer.tsx (BENEFITS) para reutilizarse
// tal cual (mismo ícono + estilo) fuera del footer — ver el bloque "Compra
// 100% Segura." en el detalle de producto (ProductPurchasePanel y
// equivalentes de Gorras/Combos).
export default function BenefitItem({ Icon, label }: BenefitItemProps) {
  return (
    <div className="flex items-center gap-3 text-center sm:text-left">
      <Icon size={22} className="shrink-0 text-black/70 dark:text-white/80" />
      <span className="text-sm text-gray-600 dark:text-gray-200">{label}</span>
    </div>
  )
}
