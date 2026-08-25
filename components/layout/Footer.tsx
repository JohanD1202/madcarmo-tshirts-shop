'use client'

import Link from 'next/link'
import Image from 'next/image'
import { useState } from 'react'
import { ShieldCheck, Wallet, Truck } from 'lucide-react'
import SocialLinks from './SocialLinks'
import FooterAccordion from './FooterAccordion'
import NewsletterSubscribeForm from '@/components/newsletter/NewsletterSubscribeForm'
import { GENDER_BASE_PATHS } from '@/lib/constants/gender_paths'
import type { HeaderNavGender } from '@/lib/services/header_nav_service'

type FooterProps = {
  navData: HeaderNavGender[]
}

const BENEFITS = [
  { Icon: ShieldCheck, label: 'Compra 100% Segura.' },
  { Icon: Wallet, label: 'Paga en línea' },
  { Icon: Truck, label: 'Envío gratis desde $250.000.' },
]

// Assets existentes en public/images/footer/ (ver requisito "usar esos
// assets existentes", sin renombrarlos ni generarlos). width/height son las
// dimensiones intrínsecas reales de cada archivo (necesarias para
// next/image sin `fill`) — cada logo trae su propio recorte/padding interno
// (ej. visa.webp es un lienzo 3840x2160, su_mas_pay.webp uno cuadrado de
// 187x187), así que solo fijar la altura del contenedor y dejar el ancho en
// automático (object-contain) mantiene la proporción original de cada uno
// sin deformarlos ni recortarlos de forma pareja artificial.
const PAYMENT_METHODS = [
  { name: 'Mastercard', src: '/images/footer/mastercard.webp', width: 1280, height: 995 },
  { name: 'Visa', src: '/images/footer/visa.webp', width: 3840, height: 2160 },
  { name: 'American Express', src: '/images/footer/am_ex.webp', width: 512, height: 512 },
  { name: 'Nequi', src: '/images/footer/nequi.webp', width: 1280, height: 407 },
  { name: 'DaviPlata', src: '/images/footer/daviplata.webp', width: 2026, height: 1668 },
  { name: 'Bancolombia', src: '/images/footer/bancolombia.webp', width: 500, height: 500 },
  { name: 'PSE', src: '/images/footer/pse.webp', width: 300, height: 300 },
  { name: 'Su+Pay', src: '/images/footer/su_mas_pay.webp', width: 187, height: 187 },
]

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
    <footer className="mt-auto bg-white text-black dark:bg-black dark:text-white">
      {/* Redes sociales */}
      <div className="border-b border-gray-200 px-6 py-8 dark:border-white/10">
        <SocialLinks />
      </div>

      {/* Beneficios de compra */}
      <div className="border-b border-gray-200 px-6 py-8 dark:border-white/10">
        <div className="mx-auto flex max-w-5xl flex-col items-center gap-6 sm:flex-row sm:items-stretch sm:justify-center sm:gap-12">
          {BENEFITS.map(({ Icon, label }) => (
            <div key={label} className="flex items-center gap-3 text-center sm:text-left">
              <Icon size={22} className="shrink-0 text-black/70 dark:text-white/80" />
              <span className="text-sm text-gray-600 dark:text-gray-200">{label}</span>
            </div>
          ))}
        </div>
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
              <Link href="/mi-cuenta" className="hover:text-black dark:hover:text-white transition">Mi Cuenta</Link>
            </FooterAccordion>

            <FooterAccordion title="Nosotros" isOpen={openSection === 'nosotros'} onToggle={() => toggle('nosotros')}>
              {/* Sin página propia todavía (ver requisito "no debe navegar a
                  ninguna página, dejar preparado para futura implementación"):
                  span, no Link, para no crear un href roto. */}
              <span className="cursor-default text-gray-500">Acerca de Madcarmo</span>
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
            </FooterAccordion>
          </div>
        </div>
      </div>

      {/* Medios de pago — justo antes del último divider (ver requisito).
          Tarjeta blanca fija por logo, independiente del tema: varios de
          estos assets traen su wordmark en negro fijo dentro del propio
          archivo (mastercard, nequi) — sin un fondo claro propio quedarían
          invisibles sobre el fondo negro del Footer en modo oscuro. El
          resto (Amex, PSE, Su+Pay) ya trae su propio color de marca de
          sobra; la tarjeta blanca solo les agrega un margen mínimo
          consistente con los demás, sin alterar ningún archivo. */}
      <div className="px-6 py-8">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-center gap-3">
          {PAYMENT_METHODS.map(({ name, src, width, height }) => (
            <div
              key={name}
              className="flex h-11 w-16 shrink-0 items-center justify-center rounded-lg bg-white p-2 sm:h-12 sm:w-20"
            >
              <Image
                src={src}
                alt={name}
                width={width}
                height={height}
                className="h-full w-full object-contain"
              />
            </div>
          ))}
        </div>
      </div>

      <div className="border-t border-gray-200 px-6 py-6 text-center text-xs text-gray-500 dark:border-white/10">
        © {new Date().getFullYear()} Madcarmo. Todos los derechos reservados.
      </div>
    </footer>
  )
}
