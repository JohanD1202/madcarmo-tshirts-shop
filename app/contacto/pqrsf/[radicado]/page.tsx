import type { Metadata } from 'next'
import Link from 'next/link'
import { ArrowLeft } from 'lucide-react'
import PqrsfLookupDetail from '@/components/contact/PqrsfLookupDetail'

export const metadata: Metadata = {
  title: 'Estado de tu PQRSF',
  // Página por-radicado: no debe indexarse.
  robots: { index: false, follow: false },
}

// Página independiente de la consulta pública de una PQRSF (FASE 4). El
// servidor solo entrega la cáscara: el radicado viene en la ruta (no es un
// dato sensible — el cliente ya lo conoce), pero NO se consulta nada acá. El
// componente cliente exige el número de identificación (recuperado de
// sessionStorage tras venir del formulario de /contacto, o escrito a mano si
// se llega por URL directa) y valida la pareja en el servidor vía
// lookupPqrsfAction. Una URL directa nunca muestra datos sin esa validación.
export default async function PqrsfLookupDetailPage({
  params,
}: {
  params: Promise<{ radicado: string }>
}) {
  const { radicado: raw } = await params
  const radicado = decodeURIComponent(raw).trim().toUpperCase()

  return (
    <div className="mx-auto max-w-3xl px-6 py-16">
      <Link
        href="/contacto"
        className="mb-4 inline-flex items-center gap-1 text-sm text-gray-500 transition hover:text-black dark:text-gray-400 dark:hover:text-gray-100"
      >
        <ArrowLeft size={14} />
        Volver a Contacto
      </Link>

      <h1 className="text-2xl font-semibold" style={{ fontFamily: 'Fredoka' }}>
        Estado de tu PQRSF
      </h1>

      <div className="mt-8">
        <PqrsfLookupDetail radicado={radicado} />
      </div>
    </div>
  )
}
