'use client'

import Link from 'next/link'
import Image from 'next/image'
import { useState, useEffect, useRef } from 'react'
import { Heart, User } from 'lucide-react'
import CartIcon from '../cart/CartIcon'
import SearchBar from '../search/SearchBar'
import CampaignCountdownBar from './CampaignCountdownBar'
import AnnouncementBar from './AnnouncementBar'
import MobileNavMenu from './MobileNavMenu'
import { createClient } from '@/lib/supabase/client'
import type { User as SupabaseUser } from '@supabase/supabase-js'
import type { Campaign } from '@/types/database'
import type { HeaderNavGender } from '@/lib/services/header_nav_service'
import type { SaleMenuSection } from '@/lib/services/sale_menu_service'
import { GENDER_BASE_PATHS } from '@/lib/constants/gender_paths'
import { collectionHref, productTypeBasePath } from '@/lib/navigation/header_nav_links'
import { CAMPAIGN_TYPE_DECORATION, type CampaignDecorationImage } from '@/lib/constants/campaign_theme'
import ThemeToggle from '@/components/ui/ThemeToggle'
import { useTheme } from '@/contexts/ThemeContext'

type HeaderProps = {
  navData: HeaderNavGender[]
  // Resuelto server-side en app/layout.tsx con el mismo check que
  // app/mi-cuenta/layout.tsx (profiles.role === 'admin'). Solo controla si
  // el link "Panel Admin" se muestra acá — la autorización real es
  // proxy.ts + requireAdmin(), no este prop.
  isAdmin: boolean
  // Campaña vigente ahora mismo (ver getActiveCampaign), resuelta
  // server-side en layout.tsx. Reemplaza la barra superior por defecto por
  // el contador (CampaignCountdownBar) y agrega la decoración automática
  // junto al logo — null cuando no hay campaña, el Header se ve exactamente
  // igual que antes de esta funcionalidad.
  activeCampaign: Campaign | null
  // % vigente del descuento del Newsletter (ver getNewsletterPromoConfig en
  // layout.tsx — misma fuente de verdad que usa el modal/barra lateral del
  // Newsletter, nunca un segundo valor hardcodeado). Alimenta el mensaje
  // rotativo de AnnouncementBar.
  newsletterDiscountPercentage: number
  // Mega-menú del link "Sale": tipos con producto en Sale ahora mismo y, por
  // tipo, los % OFF vigentes (ver getSaleMenu). [] => el link "Sale" se
  // comporta como antes, sin dropdown.
  saleMenu: SaleMenuSection[]
}

// Dropdown de 2 niveles (tipo de producto -> colecciones) para un género,
// mismo patrón CSS-only group/group-hover ya usado para el menú de usuario
// más abajo en este archivo — sin estado JS nuevo. Solo desktop (hover),
// igual que el resto de esta barra hoy (sin variante móvil). Los tipos de
// producto y sus colecciones ya llegan filtrados por género+visibilidad
// desde getHeaderNavData (ver header_nav_service.ts) — este componente solo
// arma los hrefs, sin lógica de negocio propia.
function GenderNavLink({ gender }: { gender: HeaderNavGender }) {
  const basePath = GENDER_BASE_PATHS[gender.slug] ?? `/${gender.slug}`

  return (
    <div className="relative group/gender">
      <Link
        href={basePath}
        className="text-[15px] font-medium text-black hover:text-gray-500 dark:text-gray-100 dark:hover:text-gray-400 underline decoration-transparent hover:decoration-current underline-offset-4 transition"
        style={{ fontFamily: 'Fredoka' }}
      >
        {gender.name}
      </Link>

      {gender.productTypes.length > 0 && (
        <div className="absolute left-0 top-full pt-2 hidden group-hover/gender:block z-50">
          <div className="bg-white border border-gray-100 rounded-xl shadow-lg overflow-visible py-2 min-w-[180px] dark:bg-gray-900 dark:border-gray-800 dark:shadow-black/40">
            {gender.productTypes.map((productType) => (
              <div key={productType.type} className="relative group/type">
                <Link
                  href={productTypeBasePath(productType.type, gender.slug, basePath)}
                  className="block px-4 py-2 text-sm font-medium hover:bg-gray-50 dark:hover:bg-gray-800 transition"
                >
                  {productType.label}
                </Link>

                {productType.collections.length > 0 && (
                  <div className="absolute left-full top-0 pl-2 hidden group-hover/type:block">
                    <div className="bg-white border border-gray-100 rounded-xl shadow-lg overflow-hidden py-2 min-w-[160px] dark:bg-gray-900 dark:border-gray-800 dark:shadow-black/40">
                      {productType.collections.map((collection) => (
                        <Link
                          key={collection.id}
                          href={collectionHref(productType.type, gender.slug, basePath, collection.slug)}
                          className="block px-4 py-2 text-sm hover:bg-gray-50 dark:hover:bg-gray-800 transition"
                        >
                          {collection.name}
                        </Link>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}

// Mega-menú del link "Sale" — mismo patrón CSS-only group/group-hover de 2
// niveles que GenderNavLink (tipo -> % OFF), sin estado JS nuevo, solo
// desktop. Los datos ya llegan resueltos y filtrados desde getSaleMenu (ver
// sale_menu_service.ts): tipos con producto en Sale y, por tipo, los % OFF
// vigentes deduplicados y ordenados. Este componente solo arma los hrefs
// (/sale?tipo=… y /sale?tipo=…&descuento=…), sin lógica de negocio. Si
// saleMenu está vacío, se comporta igual que el <Link> plano de antes.
function SaleNavLink({ saleMenu }: { saleMenu: SaleMenuSection[] }) {
  const linkClass =
    'text-[15px] font-medium text-red-600 hover:text-red-400 dark:text-red-500 dark:hover:text-red-400 underline decoration-transparent hover:decoration-current underline-offset-4 transition'

  return (
    <div className="relative group/sale">
      <Link href="/sale" className={linkClass} style={{ fontFamily: 'Fredoka' }}>
        Sale
      </Link>

      {saleMenu.length > 0 && (
        <div className="absolute left-0 top-full pt-2 hidden group-hover/sale:block z-50">
          <div className="bg-white border border-gray-100 rounded-xl shadow-lg overflow-visible py-2 min-w-[180px] dark:bg-gray-900 dark:border-gray-800 dark:shadow-black/40">
            {saleMenu.map((section) => (
              <div key={section.tipo} className="relative group/saletype">
                <Link
                  href={`/sale?tipo=${section.tipo}`}
                  className="block px-4 py-2 text-sm font-medium hover:bg-gray-50 dark:hover:bg-gray-800 transition"
                >
                  {section.label}
                </Link>

                {section.discounts.length > 0 && (
                  <div className="absolute left-full top-0 pl-2 hidden group-hover/saletype:block">
                    <div className="bg-white border border-gray-100 rounded-xl shadow-lg overflow-hidden py-2 min-w-[140px] dark:bg-gray-900 dark:border-gray-800 dark:shadow-black/40">
                      {section.discounts.map((discount) => (
                        <Link
                          key={discount}
                          href={`/sale?tipo=${section.tipo}&descuento=${discount}`}
                          className="block px-4 py-2 text-sm hover:bg-gray-50 dark:hover:bg-gray-800 transition"
                        >
                          {discount}% OFF
                        </Link>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}

// Resuelve qué archivo mostrar según el modo actual — `srcDark` es opcional
// (ver CampaignDecorationImage en campaign_theme.ts), así que las campañas
// que no lo definen siguen usando `src` en ambos modos sin cambios.
function decorationSrc(image: CampaignDecorationImage, theme: 'light' | 'dark') {
  return theme === 'dark' && image.srcDark ? image.srcDark : image.src
}

// Contenido del menú de cuenta — exactamente las mismas opciones/condiciones
// de siempre (email + Mi cuenta + Panel Admin si corresponde + Rastrea tu
// pedido cuando hay sesión; Iniciar sesión + Rastrea tu pedido si no la hay),
// extraído para que el dropdown desktop (hover, ver DERECHA más abajo) y el
// popover móvil (tap, ver MobileProfileButton) pinten idéntico sin duplicar
// esta lista en dos lugares — ninguno de los dos agrega ni quita opciones
// respecto a lo que ya mostraba el Header antes de la Fase Responsive.
function AccountMenuLinks({ user, isAdmin, onNavigate }: { user: SupabaseUser | null; isAdmin: boolean; onNavigate?: () => void }) {
  if (user) {
    return (
      <>
        <p className="px-4 py-3 text-xs text-gray-400 border-b dark:text-gray-500 dark:border-gray-800 truncate">
          {user.email}
        </p>
        <Link
          href="/mi-cuenta"
          onClick={onNavigate}
          className="block px-4 py-3 text-sm hover:bg-gray-50 dark:hover:bg-gray-800 transition"
        >
          Mi cuenta
        </Link>
        {isAdmin && (
          <Link
            href="/admin"
            onClick={onNavigate}
            className="flex items-center gap-2 px-4 py-3 text-sm hover:bg-gray-50 dark:hover:bg-gray-800 transition"
          >
            Panel Admin
          </Link>
        )}
        <Link
          href="/rastrear-pedido"
          onClick={onNavigate}
          className="block px-4 py-3 text-sm hover:bg-gray-50 dark:hover:bg-gray-800 transition"
        >
          Rastrea tu pedido
        </Link>
      </>
    )
  }

  return (
    <>
      <Link
        href="/login"
        onClick={onNavigate}
        className="block px-4 py-3 text-sm hover:bg-gray-50 dark:hover:bg-gray-800 transition"
      >
        Iniciar sesión
      </Link>
      <Link
        href="/rastrear-pedido"
        onClick={onNavigate}
        className="block px-4 py-3 text-sm hover:bg-gray-50 dark:hover:bg-gray-800 transition"
      >
        Rastrea tu pedido
      </Link>
    </>
  )
}

// Botón de perfil móvil — mismo contenido que el dropdown desktop
// (AccountMenuLinks) pero accionado por tap en vez de hover (en móvil no
// existe :hover), con el mismo patrón de click-afuera-cierra ya usado por
// SearchBar.tsx para su panel.
function MobileProfileButton({ user, isAdmin }: { user: SupabaseUser | null; isAdmin: boolean }) {
  const [open, setOpen] = useState(false)
  const containerRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return

    function handlePointerDown(event: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false)
      }
    }
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') setOpen(false)
    }

    document.addEventListener('mousedown', handlePointerDown)
    document.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('mousedown', handlePointerDown)
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [open])

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label="Cuenta"
        aria-haspopup="menu"
        aria-expanded={open}
        className="inline-flex items-center justify-center rounded-full p-1 hover:bg-gray-100 dark:hover:bg-gray-800"
      >
        <User size={20} />
      </button>

      {open && (
        <div className="absolute right-0 top-9 z-50 w-52 pt-2">
          <div className="bg-white border border-gray-100 rounded-xl shadow-lg overflow-hidden dark:bg-gray-900 dark:border-gray-800 dark:shadow-black/40">
            <AccountMenuLinks user={user} isAdmin={isAdmin} onNavigate={() => setOpen(false)} />
          </div>
        </div>
      )}
    </div>
  )
}

export default function Header({ navData, isAdmin, activeCampaign, newsletterDiscountPercentage, saleMenu }: HeaderProps) {
  const [indiceWidget, setIndiceWidget] = useState(0)
  const [user, setUser] = useState<SupabaseUser | null>(null)
  const supabase = createClient()
  const { theme } = useTheme()
  // Reutiliza la campaña activa ya resuelta server-side (ver activeCampaign
  // en HeaderProps) — sin segunda consulta a Supabase solo para saber qué
  // decoración mostrar. null cuando no hay campaña o el tipo no tiene
  // decoración configurada (ej. "normal"): el Header se ve exactamente igual
  // que antes de esta funcionalidad.
  const decoration = activeCampaign ? CAMPAIGN_TYPE_DECORATION[activeCampaign.campaign_type] : null
  // Colombia es la única campaña cuya decoración #1 se queda junto al logo
  // sin una #2 que la contrapese — eso descentra visualmente el logo dentro
  // del cluster [bandera, logo] (ver bloque CENTRO más abajo). Caso especial
  // acotado a este único tipo, no un mecanismo genérico.
  const isColombia = activeCampaign?.campaign_type === 'colombia'
  // Sin campaña activa (o "normal"): se muestra AnnouncementBar, que ahora
  // es `sticky top-0` (ver requisito "debe comportarse como la barra
  // principal del Home") — el navbar de abajo debe pegarse justo debajo de
  // ella, no debajo del borde superior de la ventana, o se solaparían. Con
  // campaña activa (CampaignCountdownBar, que sigue sin ser sticky, sin
  // cambios) el navbar conserva su comportamiento de siempre (top-0).
  const showAnnouncementBar = !activeCampaign || activeCampaign.campaign_type === 'normal'

  useEffect(() => {
    // Obtener sesión actual
    supabase.auth.getUser().then(({ data }) => setUser(data.user))

    // Escuchar cambios de sesión
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      setUser(session?.user ?? null)
    })

    return () => subscription.unsubscribe()
  }, [])

  return (
    <>

      {/* 🔸 Barra superior: contador de campaña activa, o el banner
          promocional rotativo por defecto. "normal" (base permanente de la
          tienda) nunca tiene contador — se trata igual que "sin campaña
          activa" acá, aunque activeCampaign sí exista (para decoración,
          Hero, etc.), ver getActiveCampaign en campaigns_service.ts.
          AnnouncementBar es `sticky top-0` (ver ese componente) — queda
          pegada arriba del todo igual que el navbar de abajo. Hermana (no
          envuelta junto a) la fila del navbar a propósito: si compartieran
          un wrapper `flex flex-col`, ese wrapper solo mediría el alto de sus
          dos hijos (~110px) y el navbar sticky dejaría de pegarse apenas ese
          wrapper saliera de pantalla — la "containing block" de un elemento
          sticky no puede ser más alta que su padre. Como hermanos directos
          dentro de <body> (ver app/layout.tsx), el padre real de ambos
          sticky es <body>, que mide el alto de toda la página, así que los
          dos se mantienen pegados durante todo el scroll, cada uno en su
          propia franja (ver `top-[40px]` del navbar más abajo, que evita que
          se solapen). CampaignCountdownBar NO es sticky (sin cambios): con
          campaña activa, el navbar vuelve a su `top-0` de siempre. */}
      {showAnnouncementBar ? (
        <AnnouncementBar newsletterDiscountPercentage={newsletterDiscountPercentage} />
      ) : (
        <CampaignCountdownBar campaign={activeCampaign!} />
      )}

      {/* 🔸 Navbar — dark:bg-gray-900 es el mismo token de fondo que usa el
          panel Admin (ver app/admin/layout.tsx: aside/cards) para su
          superficie oscura elevada, reutilizado acá para que el Header no
          se vea negro puro (heredaría --background: #0a0a0a de body) sino
          ese mismo azul oscuro ya establecido en el resto de la app.
          `sticky` la deja fija en la parte superior durante el scroll —
          `top-[40px]` (con AnnouncementBar, que mide exactamente 40px, ver
          barContent en AnnouncementBar.tsx) para pegarse justo debajo de
          ella sin solaparse; `top-0` con CampaignCountdownBar (que no es
          sticky, comportamiento sin cambios). `bg-white` explícito (antes
          implícito por heredar el fondo del body) es necesario ahora que hay
          contenido de la página desplazándose por debajo: sin fondo opaco
          propio se vería transparente. z-50 iguala al de los dropdowns
          internos (GenderNavLink, menú de usuario) y queda por encima del
          Hero de la Home (que es `position: relative` sin z-index propio),
          evitando que el video/Hero se pinte sobre el Header al hacer scroll.
          Sin `relative` aparte: `sticky` ya es un valor de `position` que
          funciona como contenedor de posicionamiento para los hijos
          `absolute` (dropdowns de género/usuario más abajo).
          `hidden md:flex` (Fase Responsive): esta fila completa es la
          versión desktop, sin cambios de contenido/lógica — por debajo de
          `md` (768px) se reemplaza por el navbar móvil de abajo (mismo
          `sticky`/offset, ver siguiente bloque), nunca los dos a la vez. */}
      <div className={`sticky z-50 hidden items-center justify-between py-4 px-6 bg-white dark:bg-gray-900 md:flex ${showAnnouncementBar ? 'top-[40px]' : 'top-0'}`}>

        {/* 🔹 IZQUIERDA */}
        <div className="flex items-center gap-8 shrink-0">
          {navData.map((gender) => (
            <GenderNavLink key={gender.slug} gender={gender} />
          ))}
          <Link href="/gorras" className="text-[15px] font-medium text-black hover:text-gray-500 dark:text-gray-100 dark:hover:text-gray-400 underline decoration-transparent hover:decoration-current underline-offset-4 transition" style={{ fontFamily: 'Fredoka' }}>
            Gorras
          </Link>
          <Link href="/combos" className="text-[15px] font-medium text-black hover:text-gray-500 dark:text-gray-100 dark:hover:text-gray-400 underline decoration-transparent hover:decoration-current underline-offset-4 transition" style={{ fontFamily: 'Fredoka' }}>
            Combos
          </Link>
          <SaleNavLink saleMenu={saleMenu} />
        </div>

        {/* 🔹 CENTRO — ya no es `absolute` (eso sacaba el bloque del flujo del
            flex y evitaba que las decoraciones pudieran crecer en alto sin
            solaparse con la barra superior/Hero). Ahora es un hijo flex-1
            más de la fila: se centra en el espacio real disponible entre
            IZQUIERDA y DERECHA (min-w-0 permite que ceda ese espacio en vez
            de forzar overflow), y su alto participa en el alto de la fila
            junto a los demás elementos — así el Header crece lo justo para
            acomodar decoraciones más grandes, sin alturas fijas ni hacks de
            translate-y para centrar verticalmente (lo hace `items-center`
            de la fila, igual que con IZQUIERDA/DERECHA).
            La imagen #2 ya NO vive acá — ver el bloque pegado al buscador
            justo debajo de este. Solo la imagen #1 se queda junto al logo.
            Todas las decoraciones son clicables a /sale (mismo patrón que
            el Hero de campaña: Link con aria-label="Ver Sale"); `className="contents"`
            en el Link para que el ancla no participe en el layout flex y no
            afecte tamaño/posición/centrado de nada. */}
        <div className="flex-1 min-w-0 flex items-center justify-center">
          {decoration?.left && !isColombia && (
            <Link href="/sale" aria-label="Ver Sale" className="contents">
              <Image
                src={decorationSrc(decoration.left, theme)}
                alt=""
                width={decoration.left.width}
                height={decoration.left.height}
                className="hidden md:block md:h-9 md:mr-4 lg:h-12 lg:mr-6 xl:h-14 w-auto object-contain shrink-0"
                aria-hidden="true"
              />
            </Link>
          )}
          {/* `relative` es inofensivo para el resto de campañas (no tienen
              nada posicionado `absolute` adentro) — solo cobra efecto para
              Colombia, ver más abajo. */}
          {/* 🔷 LOGO PRINCIPAL — versión IMAGEN (public/images/logo/logo.png).
              Reemplaza al wordmark de texto "Madcarmo". Se conserva el mismo
              <span relative shrink-0> como contenedor para que la decoración
              de campaña "Colombia" (Image absolute right-full, más abajo)
              siga anclada exactamente igual, y el mismo <Link href="/"> para
              no alterar navegación ni comportamiento. */}
          <span className="relative shrink-0 inline-flex items-center">
            {/* ⬇️ CÓDIGO ANTERIOR DEL LOGO — BACKUP, NO ELIMINAR.
                Logo basado en texto. Para restaurarlo: descomentar la línea
                <Link> de abajo, borrar el bloque <Link>/<Image> nuevo, y
                devolver a este <span> las clases
                "text-3xl font-semibold tracking-[0.1em]".
            <Link href="/">Madcarmo</Link>
            */}
            <Link href="/" aria-label="Madcarmo — Ir al inicio" className="inline-flex items-center">
              <Image
                src="/images/logo/logo.png"
                alt="Madcarmo"
                width={500}
                height={500}
                loading="eager"
                sizes="(max-width: 1024px) 48px, 56px"
                className="h-12 w-auto object-contain lg:h-14"
              />
            </Link>
            {/* Colombia: la bandera se saca del flujo del flex (absolute,
                anclada al borde izquierdo de este <span>) para que el logo
                sea el único elemento que participa del `justify-center` de
                arriba y quede centrado — sin mover la bandera de su
                posición visual actual (mismo tamaño/gap que antes, solo
                cambia el mecanismo de posicionamiento). */}
            {decoration?.left && isColombia && (
              <Link href="/sale" aria-label="Ver Sale" className="contents">
                <Image
                  src={decorationSrc(decoration.left, theme)}
                  alt=""
                  width={decoration.left.width}
                  height={decoration.left.height}
                  className="hidden md:block absolute right-full top-1/2 -translate-y-1/2 md:mr-4 lg:mr-6 md:h-9 lg:h-12 xl:h-14 w-auto object-contain"
                  aria-hidden="true"
                />
              </Link>
            )}
          </span>
        </div>

        {/* Imagen #2 — pegada a la barra de búsqueda (mr-2 = 8px de
            separación real respecto a DERECHA/SearchBar, dentro del rango
            de 5-10px pedido). Vive fuera del cluster centrado de CENTRO a
            propósito: así su presencia no vuelve a descentrar el logo, y la
            separación al buscador es un margen fijo (no depende de cuánto
            espacio sobre entre nav e íconos). */}
        {decoration?.right && (
          <Link href="/sale" aria-label="Ver Sale" className="contents">
            <Image
              src={decorationSrc(decoration.right, theme)}
              alt=""
              width={decoration.right.width}
              height={decoration.right.height}
              className="hidden md:block md:h-9 lg:h-12 xl:h-14 w-auto object-contain shrink-0 mr-2"
              aria-hidden="true"
            />
          </Link>
        )}

        {/* 🔹 DERECHA */}
        <div className="flex items-center gap-1 shrink-0">

        {/* 🔎 Buscador */}
        <SearchBar />

        {/* 🌙 Modo claro/oscuro — mismo gap-1 de esta fila que separa
            buscador/carrito/usuario, así que no necesita margen propio. */}
        <ThemeToggle />

        {/* ❤️ Favoritos — link directo a "Mis Favoritos" (dentro de
            /mi-cuenta, ver AccountNavigation.tsx), no un FavoriteButton
            (ese alterna el favorito de UN producto puntual; acá no hay
            ningún producto en contexto, solo se navega al listado). Mismas
            validaciones que hoy: proxy.ts ya redirige a /login si no hay
            sesión antes de llegar a /mi-cuenta/favoritos (ver
            app/mi-cuenta/layout.tsx), igual que el link "Mi cuenta" de
            abajo — sin lógica de autenticación paralela acá. */}
        <Link
          href="/mi-cuenta/favoritos"
          aria-label="Ver Mis Favoritos"
          className="hover:bg-gray-200 dark:hover:bg-gray-700 p-2 rounded inline-flex"
        >
          <Heart size={26} />
        </Link>

        {/* 🛒 Carrito */}
        <CartIcon />

        {/* 👤 Usuario con dropdown */}
<div className="relative group">
  <button className="hover:bg-gray-200 dark:hover:bg-gray-800 p-2 rounded inline-flex">
    <User size={26} />
  </button>

  <div className="absolute right-0 top-8 w-52 pt-2 hidden group-hover:block z-50">
    <div className="bg-white border border-gray-100 rounded-xl shadow-lg overflow-hidden dark:bg-gray-900 dark:border-gray-800 dark:shadow-black/40">
      <AccountMenuLinks user={user} isAdmin={isAdmin} />
    </div>
  </div>
</div>

        </div>
      </div>

      {/* 🔸 Navbar móvil — reemplaza a la fila de arriba por debajo de `md`
          (768px). Mismo `sticky`/offset (misma barra superior gris de
          siempre), mismo z-50: nunca se renderizan los dos a la vez, así
          que no hay superposición ni doble espacio reservado. Distribución
          pedida (ver requisito "Header móvil"): IZQUIERDA = hamburguesa +
          buscador, CENTRO = logo, DERECHA = modo oscuro + carrito +
          favoritos + perfil, en ese orden. El logo se centra con
          `absolute left-1/2 -translate-x-1/2` (no con `justify-between`):
          así queda centrado respecto al ancho real del header sin importar
          que el cluster de la derecha (4 íconos) sea más ancho que el de la
          izquierda (2 íconos) — ver requisito "no asumir que justify-between
          garantiza un centrado perfecto". Íconos compactos (p-1/p-1.5,
          20px) para que las 6 acciones + el logo convivan cómodas incluso en
          teléfonos pequeños (~360-375px de ancho); el resto de la app sigue
          usando los tamaños de siempre (26px, ver DERECHA arriba) — ningún
          componente reusado cambia su comportamiento, solo su tamaño acá. */}
      <div className={`sticky z-50 flex md:hidden items-center justify-between px-2 py-2 bg-white dark:bg-gray-900 ${showAnnouncementBar ? 'top-[40px]' : 'top-0'}`}>
        {/* 🔹 IZQUIERDA: hamburguesa + buscador */}
        <div className="flex items-center gap-0 shrink-0">
          <MobileNavMenu navData={navData} />
          <SearchBar />
        </div>

        {/* 🔹 CENTRO: logo, centrado de verdad respecto al header */}
        {/* ⬇️ CÓDIGO ANTERIOR DEL LOGO MÓVIL — BACKUP, NO ELIMINAR.
            Wordmark de texto. Para restaurarlo: descomentar este bloque y
            borrar el <Link>/<Image> nuevo de abajo.
        <Link
          href="/"
          className="absolute left-1/2 -translate-x-1/2 max-w-[50vw] overflow-hidden text-ellipsis whitespace-nowrap text-base font-semibold tracking-normal"
          style={{ fontFamily: 'Fredoka' }}
        >
          Madcarmo
        </Link>
        */}
        <Link
          href="/"
          aria-label="Madcarmo — Ir al inicio"
          className="absolute left-1/2 -translate-x-1/2 inline-flex items-center"
        >
          <Image
            src="/images/logo/logo.png"
            alt="Madcarmo"
            width={500}
            height={500}
            loading="eager"
            sizes="36px"
            className="h-9 w-auto object-contain"
          />
        </Link>

        {/* 🔹 DERECHA: modo oscuro, carrito, favoritos, perfil */}
        <div className="flex items-center gap-0 shrink-0">
          <ThemeToggle
            size={20}
            className="inline-flex items-center justify-center rounded-full p-1 bg-white text-black hover:bg-gray-100 dark:bg-gray-900 dark:text-white dark:hover:bg-gray-800 transition-colors shrink-0"
          />

          <CartIcon size={20} className="relative hover:bg-gray-100 dark:hover:bg-gray-800 p-1 rounded-full inline-flex" />

          <Link
            href="/mi-cuenta/favoritos"
            aria-label="Ver Mis Favoritos"
            className="hover:bg-gray-100 dark:hover:bg-gray-800 p-1 rounded-full inline-flex"
          >
            <Heart size={20} />
          </Link>

          <MobileProfileButton user={user} isAdmin={isAdmin} />
        </div>
      </div>
    </>
  )
}