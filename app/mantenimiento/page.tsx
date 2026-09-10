import type { Metadata } from 'next'
import StatusPage from '@/components/errors/StatusPage'

// Página 503 — mantenimiento temporal. Conceptualmente distinta de la 404
// (404 = ruta inexistente; 503 = servicio disponible pero temporalmente
// caído por mantenimiento).
//
// Mecanismo (arquitectura actual de Next.js): esta ruta es el destino al que
// `proxy.ts` reescribe TODO el tráfico —con estado HTTP 503 y cabecera
// `Retry-After`— cuando la variable de entorno MAINTENANCE_MODE está
// activada. Con la variable sin definir (estado por defecto), el proxy se
// comporta exactamente igual que antes y esta ruta simplemente existe como
// página normal accesible en /mantenimiento.
export const metadata: Metadata = {
  title: 'Estamos en mantenimiento',
  description: 'Madcarmo está temporalmente en mantenimiento. Volvemos muy pronto.',
  robots: { index: false, follow: false },
}

export default function MaintenancePage() {
  return (
    <StatusPage
      code="503"
      title="Estamos haciendo algunos ajustes"
      message={
        <>
          <p>Madcarmo está temporalmente en mantenimiento: estamos trabajando para mejorar la tienda.</p>
          <p className="mt-1">Lamentamos las molestias y esperamos volver a estar disponibles muy pronto.</p>
        </>
      }
      actionHref="/"
      actionLabel="Volver a intentar"
    />
  )
}
