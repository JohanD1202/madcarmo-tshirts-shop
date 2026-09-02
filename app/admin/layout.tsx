import { redirect } from 'next/navigation'
import AdminShell from '@/components/admin/AdminShell'
import { requireAdmin } from '@/lib/auth/require_admin'

// La estructura visual del panel (barra lateral fija en escritorio / menú
// hamburguesa en tablet y móvil, padding responsive del contenido) vive en
// AdminShell.
//
// SEGURIDAD (Fase 1 · H2): además del redirect de proxy.ts (que bloquea
// /admin en el borde) y de requireAdmin() en cada Server Action, este layout
// hace su PROPIA verificación server-side antes de renderizar cualquier
// contenido de admin. Es defensa en profundidad: si el proxy/middleware
// fuera puenteado (bypass conocido en algunas versiones de Next.js) o
// cambiara su comportamiento, un usuario no administrador NO puede llegar a
// renderizar el panel — muchas páginas de admin leen datos con la
// service_role key (createAdminClient), que ignora RLS.
//
// requireAdmin() lanza AppError (401 sin sesión, 403 sin rol admin);
// cualquiera de los dos casos = fuera del panel. proxy.ts ya envía a /login
// cuando falta la sesión; acá basta con sacar a la home. Sigue siendo un
// Server Component async: las páginas de admin se resuelven en el servidor
// exactamente igual que antes.
export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  try {
    await requireAdmin()
  } catch {
    redirect('/')
  }

  return <AdminShell>{children}</AdminShell>
}
