import Image from 'next/image'

// Assets existentes en public/images/footer/ (ver requisito "usar esos
// assets existentes", sin renombrarlos ni generarlos). Orden fijo exigido
// por la guía de marca: Visa, Mastercard, American Express, Bancolombia,
// Nequi, DaviPlata, PSE, Su+Pay, Wompi — no reordenar. width/height son las
// dimensiones intrínsecas reales de cada archivo (verificadas con sharp;
// necesarias para next/image sin `fill`), usadas solo para que el navegador
// calcule el ancho automático a partir de la relación de aspecto real —
// heightClass fija la altura visual de cada logo sin deformarlo ni
// recortarlo. needsWhiteBg: Nequi/DaviPlata/Wompi usan colores casi negros
// (Nequi/Wompi) o poco legibles (DaviPlata) sobre transparente — sin fondo
// blanco casi desaparecen contra un fondo oscuro (verificado con sharp:
// colores dominantes rgb(31,0,31), rgb(221,19,29) y rgb(43,41,40)). El
// fondo blanco se mantiene fijo en claro y oscuro (en claro es
// indistinguible del fondo de la página, que ya es blanco). Solo estos
// tres llevan el halo blanco ajustado de más abajo; el resto se muestra
// tal cual, sin fondo. Extraído de components/layout/Footer.tsx para
// reutilizarse tal cual (mismos logos, mismo orden, mismos tamaños) en el
// detalle de producto — ver ProductPurchasePanel/CapPurchasePanel/
// ComboPurchasePanel.
export const PAYMENT_METHODS = [
  { name: 'Visa', src: '/images/footer/visa.svg', width: 38, height: 24, heightClass: 'h-4', needsWhiteBg: false },
  { name: 'Mastercard', src: '/images/footer/mastercard.svg', width: 38, height: 24, heightClass: 'h-4', needsWhiteBg: false },
  { name: 'American Express', src: '/images/footer/american_express.svg', width: 38, height: 24, heightClass: 'h-4', needsWhiteBg: false },
  { name: 'Bancolombia', src: '/images/footer/bancolombia.svg', width: 38, height: 24, heightClass: 'h-4', needsWhiteBg: false },
  { name: 'Nequi', src: '/images/footer/nequi.svg', width: 38, height: 12, heightClass: 'h-4', needsWhiteBg: true },
  { name: 'DaviPlata', src: '/images/footer/daviplata.svg', width: 38, height: 31, heightClass: 'h-4', needsWhiteBg: true },
  { name: 'PSE', src: '/images/footer/pse.svg', width: 38, height: 24, heightClass: 'h-4', needsWhiteBg: false },
  { name: 'Su+Pay', src: '/images/footer/su_mas_pay.svg', width: 38, height: 38, heightClass: 'h-4', needsWhiteBg: false },
  { name: 'Wompi', src: '/images/footer/wompi.svg', width: 38, height: 11, heightClass: 'h-4', needsWhiteBg: true },
]

type PaymentMethodsRowProps = {
  className?: string
}

// Sin tarjeta ni fondo blanco por logo en general (los assets se muestran
// tal cual, sobre el fondo de quien lo use): cada Image se renderiza a la
// altura visual fija de heightClass con ancho automático (el navegador lo
// calcula a partir del width/height intrínseco de cada archivo), así se
// preserva la proporción original de cada logo sin deformarlo ni
// recortarlo. Excepción puntual: Nequi/DaviPlata/Wompi (needsWhiteBg, ver
// arriba) van envueltos en un halo blanco fijo (bg-white + padding mínimo,
// en claro y oscuro por igual) recortado al tamaño real del logo (padding
// mínimo, sin tarjeta grande). gap-x/gap-y uniformes evitan que los logos
// se toquen, también con flex-wrap en pantallas angostas. `className`
// permite ajustar el contenedor (alineación/ancho) según dónde se use, sin
// duplicar el row.
export default function PaymentMethodsRow({ className = '' }: PaymentMethodsRowProps) {
  return (
    <div className={`mx-auto flex max-w-5xl flex-wrap items-center justify-center gap-x-4 gap-y-3 sm:gap-x-5 ${className}`}>
      {PAYMENT_METHODS.map(({ name, src, width, height, heightClass, needsWhiteBg }) => (
        <span
          key={name}
          className={needsWhiteBg ? 'inline-flex shrink-0 items-center justify-center rounded-sm bg-white px-1 py-0.5' : 'contents'}
        >
          <Image
            src={src}
            alt={name}
            width={width}
            height={height}
            className={`${heightClass} w-auto shrink-0`}
          />
        </span>
      ))}
    </div>
  )
}
