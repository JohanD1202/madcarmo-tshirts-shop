'use client'

import Link from 'next/link'
import { useState } from 'react'
import SocialLinks from './SocialLinks'
import FooterAccordion from './FooterAccordion'
import FooterBenefits from './FooterBenefits'
import PaymentMethodsRow from './PaymentMethodsRow'
import NewsletterSubscribeForm from '@/components/newsletter/NewsletterSubscribeForm'
import CookieSettingsButton from '@/components/consent/CookieSettingsButton'
import { GENDER_BASE_PATHS } from '@/lib/constants/gender_paths'
import type { HeaderNavGender } from '@/lib/services/header_nav_service'

type FooterProps = {
  navData: HeaderNavGender[]
}

type FooterCollection = { slug: string; name: string; href: string }

// "Colecciones" del footer = las colecciones de Camisetas que ya arma
// getHeaderNavData para el menú del Header (género -> tipo de producto ->
// colecciones), sin volver a consultar Supabase: se deriva de la prop
// `navData`, que app/layout.tsx ya calcula una vez por request para el
// Header. Solo el tipo "tshirt" (Gorras/Combos quedaron fuera de este
// listado desde antes de que existiera esa distinción, ver historial de
// este archivo) — una colección puede aparecer bajo más de un género (no
// tiene un género fijo en el modelo, ver categories_service.ts), así que se
// deduplica por slug y enlaza al primer género bajo el que aparece — mismo
// patrón de URL (`${basePath}?categoria=${slug}`) que ya usa GenderNavLink
// en el Header, así que el link siempre lleva a una página real con esos
// productos.
function getFooterCollections(navData: HeaderNavGender[]): FooterCollection[] {
  const bySlug = new Map<string, FooterCollection>()

  for (const gender of navData) {
    const basePath = GENDER_BASE_PATHS[gender.slug] ?? `/${gender.slug}`
    const tshirtCollections = gender.productTypes.find((productType) => productType.type === 'tshirt')?.collections ?? []
    for (const collection of tshirtCollections) {
      if (bySlug.has(collection.slug)) continue
      bySlug.set(collection.slug, {
        slug: collection.slug,
        name: collection.name,
        href: `${basePath}?categoria=${collection.slug}`,
      })
    }
  }

  return [...bySlug.values()]
}

type SectionId = 'ayuda' | 'nosotros' | 'colecciones' | 'legal'

export default function Footer({ navData }: FooterProps) {
  // Un solo id "abierto" a la vez (no un boolean por sección): abrir una
  // sección nueva automáticamente cierra la anterior, sin coordinar estado
  // entre acordeones hermanos.
  const [openSection, setOpenSection] = useState<SectionId | null>(null)
  const collections = getFooterCollections(navData)

  function toggle(section: SectionId) {
    setOpenSection((current) => (current === section ? null : section))
  }

  return (
    // border-t: divider en el punto donde empieza el footer, visible en
    // ambos modos (ver requisito) — mismo color/opacidad que el resto de
    // los dividers internos de este archivo (border-gray-200 en claro,
    // dark:border-white/10 en oscuro), no uno nuevo. Antes solo se percibía
    // en modo oscuro porque el fondo del <body> (--background: gray-900,
    // ver globals.css) contrasta contra el negro puro de este footer
    // (dark:bg-black) — pura coincidencia de color, no un divider real; en
    // claro ambos fondos son blancos y no había ningún borde que lo marcara.
    <footer className="mt-auto border-t border-gray-200 bg-white text-black dark:border-white/10 dark:bg-black dark:text-white">
      {/* Redes sociales */}
      <div className="border-b border-gray-200 px-6 py-8 dark:border-white/10">
        <SocialLinks />
      </div>

      {/* Beneficios de compra */}
      <div className="border-b border-gray-200 px-6 py-8 dark:border-white/10">
        <FooterBenefits />
      </div>

      {/* Newsletter + menú desplegable — Newsletter vive a la izquierda de
          "Centro de ayuda" (primer elemento del grid de abajo), envueltos
          juntos en una fila flex para no tocar el grid de 4 columnas que ya
          usan los acordeones (mismo max-w-5xl de siempre). En mobile
          (flex-col, por defecto) el Newsletter cae arriba de los
          acordeones, igual que pide el layout responsive. */}
      <div className="px-6 py-8 md:py-10">
        <div className="mx-auto flex max-w-5xl flex-col gap-10 md:flex-row md:items-start md:gap-10">
          <div className="md:max-w-sm md:shrink-0">
            <h3 className="text-xl sm:text-xl font-medium tracking-tight text-black dark:text-white mb-4">
              SUSCRÍBETE A NUESTRO NEWSLETTER
            </h3>
            <NewsletterSubscribeForm variant="footer" />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-4 md:gap-8 md:flex-1">
            <FooterAccordion title="Centro de ayuda" isOpen={openSection === 'ayuda'} onToggle={() => toggle('ayuda')}>
              <Link href="/rastrear-pedido" className="hover:text-black dark:hover:text-white transition">Rastrea tu pedido</Link>
              <Link href="/como-hacer-una-devolucion" className="hover:text-black dark:hover:text-white transition">Cómo hacer las devoluciones</Link>
              <Link href="/mi-cuenta" className="hover:text-black dark:hover:text-white transition">Mi Cuenta</Link>
            </FooterAccordion>

            <FooterAccordion title="Nosotros" isOpen={openSection === 'nosotros'} onToggle={() => toggle('nosotros')}>
              {/* Ya existe la página /nosotros ("Acerca de nuestra organización"):
                  se enlaza con el mismo patrón de <Link> + estilos hover que el
                  resto de este footer. */}
              <Link href="/nosotros" className="hover:text-black dark:hover:text-white transition">Acerca de Madcarmo</Link>
            </FooterAccordion>

            <FooterAccordion title="Colecciones" isOpen={openSection === 'colecciones'} onToggle={() => toggle('colecciones')}>
              {collections.length > 0 ? (
                collections.map((collection) => (
                  <Link key={collection.slug} href={collection.href} className="hover:text-black dark:hover:text-white transition">
                    {collection.name}
                  </Link>
                ))
              ) : (
                <span className="text-gray-500">Próximamente</span>
              )}
            </FooterAccordion>

            <FooterAccordion title="Información legal" isOpen={openSection === 'legal'} onToggle={() => toggle('legal')}>
              <Link href="/politicas#tratamiento-datos" className="hover:text-black dark:hover:text-white transition">Tratamiento de datos</Link>
              <Link href="/politicas#cookies" className="hover:text-black dark:hover:text-white transition">Política de cookies</Link>
              <CookieSettingsButton />
              <Link href="/terminos-y-condiciones" className="hover:text-black dark:hover:text-white transition">Términos y condiciones</Link>
              <Link href="/entregas-y-devoluciones" className="hover:text-black dark:hover:text-white transition">Política de entregas y devoluciones</Link>
            </FooterAccordion>
          </div>
        </div>
      </div>

      {/* Medios de pago + copyright — mismo comportamiento de tema que el
          resto del footer (border-t + dark:border-white/10 como los demás
          dividers de esta página, sin bg-white fijo): el fondo lo sigue
          dando el <footer> (bg-white dark:bg-black, ver arriba). Legibilidad
          de Nequi/DaviPlata/Wompi en modo oscuro se resuelve dentro de
          PaymentMethodsRow (fondo blanco ajustado solo a esos tres logos,
          ver ese componente), no en este contenedor. PaymentMethodsRow es
          el mismo componente reutilizado en el detalle de producto (ver
          components/layout/PaymentMethodsRow.tsx): mismos logos, mismo
          orden, mismos tamaños, sin duplicarlos. */}
      <div className="border-t border-gray-200 dark:border-white/10">
        <div className="px-6 py-8">
          <PaymentMethodsRow />
        </div>

        <div className="border-t border-gray-200 px-6 py-6 text-center text-xs text-gray-500 dark:border-white/10">
          © {new Date().getFullYear()} Madcarmo. Todos los derechos reservados.
        </div>
      </div>
    </footer>
  )
}
