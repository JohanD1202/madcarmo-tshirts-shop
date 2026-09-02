import type { MetadataRoute } from 'next'
import { SITE_URL } from '@/lib/constants/site'

// Genera /robots.txt. Permite el rastreo de todo el sitio salvo áreas
// REALES no indexables; no bloquea /_next ni ningún recurso necesario para
// renderizar las páginas públicas. Referencia el sitemap.
export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: '*',
      allow: '/',
      disallow: [
        '/admin', // panel administrativo
        '/api/', // rutas de servidor (cron, pagos, búsqueda)
        '/mi-cuenta', // área privada del cliente (incluye /mi-cuenta/favoritos)
        '/carrito', // carrito, /carrito/retorno y /carrito/recuperar
        '/login',
        '/registro',
        '/recuperar-contrasena',
        '/auth/', // callback de OAuth
        '/buscar', // resultados de búsqueda (querystring, sin valor de indexación)
      ],
    },
    sitemap: `${SITE_URL}/sitemap.xml`,
  }
}
