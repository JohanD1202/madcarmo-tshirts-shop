import StatusPage from '@/components/errors/StatusPage'

// Página 404 personalizada de Madcarmo. Convención de Next.js App Router:
// `app/not-found.tsx` en la raíz cubre TODA ruta inexistente del sitio y
// también los `notFound()` que se lancen sin un not-found más específico.
// Next.js devuelve estado HTTP 404 e inyecta automáticamente
// <meta name="robots" content="noindex"> para respuestas con ese código, así
// que no se indexa como una página normal (sin tocar el SEO del resto).
// Se renderiza dentro del layout raíz -> ya trae el Header y el Footer.
export default function NotFound() {
  return (
    <StatusPage
      code="404"
      title="Esta página no existe"
      message={
        <>
          <p>Parece que llegaste a un lugar que no encontramos.</p>
          <p className="mt-1">Puede que el enlace esté roto o que la página se haya movido. Disculpa las molestias.</p>
        </>
      }
      actionHref="/"
      actionLabel="Volver al inicio"
    />
  )
}
