'use client'

import { useState } from 'react'
import Link from 'next/link'
import {
  Package,
  ShoppingBag,
  MessageCircle,
  MessageSquareText,
  RotateCcw,
  Ruler,
  Truck,
  UserRound,
  type LucideIcon,
} from 'lucide-react'
import SizeGuideModal from '@/components/tshirts/SizeGuideModal'
import { useSurveyModal } from '@/contexts/SurveyModalContext'

// Centro de Ayuda — capa puramente visual + de navegación. Reutiliza el
// lenguaje de cards del resto del storefront (rounded-2xl + border + p-5,
// hover de borde/sombra, focus ring negro/blanco), el sistema de iconos
// (lucide-react) y el modal de Guía de Tallas ya existente. Las opciones sin
// funcionalidad todavía se renderizan como una card NO interactiva (borde
// punteado, cursor por defecto, sin foco): no aparentan llevar a una página
// inexistente (ver requisito de accesibilidad).

const CARD_BASE = 'flex items-start gap-4 rounded-2xl border p-5 text-left'

const CARD_INTERACTIVE =
  `${CARD_BASE} border-gray-200 bg-white cursor-pointer transition hover:border-gray-300 hover:shadow-sm ` +
  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-black ' +
  'dark:border-gray-800 dark:bg-gray-900 dark:hover:border-gray-700 dark:focus-visible:ring-white'

const CARD_INACTIVE =
  `${CARD_BASE} border-dashed border-gray-200 bg-gray-50 cursor-default ` +
  'dark:border-gray-800 dark:bg-gray-900/40'

function IconBadge({ icon: Icon }: { icon: LucideIcon }) {
  return (
    <span className="shrink-0 rounded-xl bg-gray-100 p-2.5 text-gray-700 dark:bg-gray-800 dark:text-gray-300">
      <Icon size={20} />
    </span>
  )
}

// Solo contenido "phrasing" (spans con display block): esta estructura se
// monta también dentro de un <button>, que no admite <div>/<p> como hijos.
function CardBody({ icon, title, subtitle }: { icon?: LucideIcon; title: string; subtitle?: string[] }) {
  return (
    <>
      {icon && <IconBadge icon={icon} />}
      <span className="min-w-0">
        <span className="block font-medium text-black dark:text-white">{title}</span>
        {subtitle && subtitle.length > 0 && (
          <span className="mt-1 block text-sm text-gray-600 dark:text-gray-400">
            {subtitle.map((line) => (
              <span key={line} className="block">
                {line}
              </span>
            ))}
          </span>
        )}
      </span>
    </>
  )
}

// `href` -> navegación (Link). `onClick` -> acción en cliente (modal). Sin
// ninguno de los dos -> card inerte, todavía sin implementar.
function HelpCard({
  icon,
  title,
  subtitle,
  href,
  onClick,
}: {
  icon?: LucideIcon
  title: string
  subtitle?: string[]
  href?: string
  onClick?: () => void
}) {
  const body = <CardBody icon={icon} title={title} subtitle={subtitle} />

  if (href) {
    return (
      <Link href={href} className={CARD_INTERACTIVE}>
        {body}
      </Link>
    )
  }

  if (onClick) {
    return (
      <button type="button" onClick={onClick} className={CARD_INTERACTIVE}>
        {body}
      </button>
    )
  }

  return <div className={CARD_INACTIVE}>{body}</div>
}

// Cada columna es un bloque propio dentro de un grid de 1/3 columnas: en
// móvil (1 columna) las columnas se apilan y el orden de lectura queda
// exactamente 1..N; en desktop van lado a lado, cada una apilando sus cards.
function Column({ children }: { children: React.ReactNode }) {
  return <div className="flex flex-col gap-4 sm:gap-5">{children}</div>
}

function SectionHeading({ children }: { children: React.ReactNode }) {
  return <h2 className="mb-6 mt-14 text-xl font-semibold uppercase tracking-wide">{children}</h2>
}

export default function HelpCenterView({ isAuthenticated }: { isAuthenticated: boolean }) {
  const [sizeGuideOpen, setSizeGuideOpen] = useState(false)
  // Reutiliza el modal de encuesta global (montado en app/layout.tsx). El
  // botón "Encuesta" no navega: abre exactamente el mismo componente que
  // cualquier otra ubicación del sitio, vía el contexto compartido.
  const { open: openSurvey } = useSurveyModal()

  // Cards que apuntan a /mi-cuenta/*: con sesión navegan directo; sin
  // sesión pasan primero por /login llevando el destino en ?next=, el mismo
  // mecanismo que ya usan /login y /registro (y que /registro propaga al
  // link "Regístrate", y /login al callback de Google OAuth). Así, tras
  // autenticarse o registrarse el usuario aterriza en la página que pidió,
  // sin hardcodear ninguna navegación posterior.
  const accountHref = (path: string) =>
    isAuthenticated ? path : `/login?next=${encodeURIComponent(path)}`

  return (
    <div className="mx-auto max-w-7xl px-6 py-16">
      <h1 className="text-3xl font-semibold" style={{ fontFamily: 'Fredoka' }}>
        CENTRO DE AYUDA
      </h1>
      <p className="mt-3 max-w-2xl text-gray-600 dark:text-gray-400">
        Hola, te invitamos a registrarte o iniciar sesión para brindarte una mejor atención. ¿Cómo te
        podemos ayudar?
      </p>

      {/* ── Opciones principales — 7 cards en 3 columnas (3 + 3 + 1) ── */}
      <section className="mt-10 grid grid-cols-1 gap-4 sm:gap-5 md:grid-cols-3">
        <Column>
          <HelpCard
            icon={Package}
            title="Tus Pedidos"
            subtitle={['Rastrear paquetes', 'Editar o cancelar pedidos']}
            href={accountHref('/mi-cuenta/pedidos')}
          />
          <HelpCard
            icon={ShoppingBag}
            title="Como comprar"
            subtitle={['Tutoriales sobre como comprar']}
            href="/como-comprar"
          />
          <HelpCard
            icon={MessageCircle}
            title="Contáctanos"
            subtitle={['Tramita/Consulta una PQRSF']}
            href="/contacto"
          />
        </Column>

        <Column>
          {/* El proceso de devolución se inicia desde un pedido entregado en
              "Mis Pedidos" — no hay una página de devoluciones propia acá.
              accountHref: con sesión navega directo; sin sesión pasa por
              /login?next=... (mismo mecanismo que el resto de cards de
              /mi-cuenta/*). */}
          <HelpCard
            icon={RotateCcw}
            title="Devoluciones"
            subtitle={['Realiza devoluciones', 'Historial de devoluciones']}
            href={accountHref('/mi-cuenta/pedidos')}
          />
          {/* Reutiliza el modal de Guía de Tallas Unisex del storefront. */}
          <HelpCard
            icon={Ruler}
            title="Guía de tallas"
            subtitle={['Conoce tu talla indicada']}
            onClick={() => setSizeGuideOpen(true)}
          />
          <HelpCard
            icon={Truck}
            title="Rastrea tu pedido"
            subtitle={['Conoce en qué procesos va tu pedido']}
            href="/rastrear-pedido"
          />
        </Column>

        <Column>
          <HelpCard
            icon={UserRound}
            title="Mi Cuenta"
            subtitle={['Administra tus preferencias']}
            href={accountHref('/mi-cuenta')}
          />
          {/* Abre el modal de encuesta (no navega). Mismo componente HelpCard
              con `onClick` — no se duplica el formulario ni el modal. */}
          <HelpCard
            icon={MessageSquareText}
            title="Encuesta"
            subtitle={['Cuéntanos tu experiencia']}
            onClick={openSurvey}
          />
        </Column>
      </section>

      {/* ── MÁS OPCIONES — 5 cards, solo título, mismo lenguaje visual ── */}
      <SectionHeading>Más opciones</SectionHeading>
      <section className="grid grid-cols-1 gap-4 sm:gap-5 md:grid-cols-3">
        <Column>
          <HelpCard title="Preguntas frecuentes" href="/preguntas-frecuentes" />
          <HelpCard title="Políticas de privacidad" href="/politicas#tratamiento-datos" />
        </Column>
        <Column>
          <HelpCard title="Acerca de Madcarmo" href="/nosotros" />
          <HelpCard title="Términos y condiciones" href="/terminos-y-condiciones" />
        </Column>
        <Column>
          <HelpCard title="Política de entregas y devoluciones" href="/entregas-y-devoluciones" />
        </Column>
      </section>

      {/* ── INSTRUCTIVOS ── */}
      <SectionHeading>Instructivos</SectionHeading>
      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 sm:gap-5 md:grid-cols-3">
        <HelpCard title="Cómo Comprar en Madcarmo" href="/como-comprar" />
        <HelpCard title="Cómo hacer las devoluciones" href="/como-hacer-una-devolucion" />
        <HelpCard title="Cómo redimir un cupón" href="/como-redimir-un-cupon" />
      </section>

      {/* Mismo componente/modal que usa la tienda (variante Unisex con
          selector Hombre/Mujer) — no se crea un segundo modal de tallas. */}
      <SizeGuideModal open={sizeGuideOpen} onClose={() => setSizeGuideOpen(false)} kind="unisex" />
    </div>
  )
}
