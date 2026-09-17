import { ShieldCheck, Wallet, Truck } from 'lucide-react'
import BenefitItem from './BenefitItem'

// Los 3 mensajes del footer, en su orden fijo (ver requisito "mismo orden
// actual del footer"): Compra 100% Segura -> Paga en línea -> Envío
// gratis. Extraído de components/layout/Footer.tsx para reutilizarse tal
// cual (mismo texto, mismos íconos, sin duplicar) en el detalle de
// producto — ver ProductPurchasePanel/CapPurchasePanel/ComboPurchasePanel.
export const FOOTER_BENEFITS = [
  { Icon: ShieldCheck, label: 'Compra 100% Segura' },
  { Icon: Wallet, label: 'Paga en línea' },
  { Icon: Truck, label: 'ENVÍO GRATIS a TULUA o por compras iguales o superiores desde $250.000.' },
]

type FooterBenefitsProps = {
  className?: string
  // Separado del resto de className: el footer usa un espaciado más
  // holgado (gap-6/gap-12) que no cabe bien en la columna angosta del
  // detalle de producto — un prop dedicado evita el choque de utilidades
  // Tailwind duplicadas (dos clases `gap-*` en el mismo string no se
  // sobreescriben de forma confiable entre sí) sin tocar el valor por
  // defecto que sigue usando el footer.
  gapClassName?: string
}

export default function FooterBenefits({ className = '', gapClassName = 'gap-6 sm:gap-12' }: FooterBenefitsProps) {
  return (
    <div className={`mx-auto flex max-w-5xl flex-col items-center sm:flex-row sm:items-stretch sm:justify-center ${gapClassName} ${className}`}>
      {FOOTER_BENEFITS.map(({ Icon, label }) => (
        <BenefitItem key={label} Icon={Icon} label={label} />
      ))}
    </div>
  )
}
