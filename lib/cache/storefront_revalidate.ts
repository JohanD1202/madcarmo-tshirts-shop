import { revalidatePath } from 'next/cache'

// El storefront público (home + páginas de género + sale) usa ISR
// (`export const revalidate = 60`, ver esas páginas), así que las escrituras
// de admin que puedan cambiar lo que se ve o su precio (camisetas,
// categorías, promociones) deben invalidar explícitamente esas rutas para
// que el cambio se refleje de inmediato en vez de esperar la ventana de 60s.
// El dropdown del header (lib/services/header_nav_service.ts) no usa caché
// propio (ver comentario ahí) — se recalcula en cada request, así que no
// necesita invalidación aquí.
export function revalidateStorefront(): void {
  revalidatePath('/')
  revalidatePath('/hombre')
  revalidatePath('/mujer')
  revalidatePath('/ninos')
  revalidatePath('/unisex')
  revalidatePath('/sale')
}
