import AdminShell from '@/components/admin/AdminShell'

// La estructura visual del panel (barra lateral fija en escritorio / menú
// hamburguesa en tablet y móvil, padding responsive del contenido) vive en
// AdminShell. Este layout sigue siendo un Server Component y solo delega el
// render de `children`, así que las páginas de admin se siguen resolviendo
// en el servidor exactamente igual. La autorización real la hacen proxy.ts
// (bloquea /admin) y requireAdmin() en cada Server Action — no cambia.
export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return <AdminShell>{children}</AdminShell>
}
