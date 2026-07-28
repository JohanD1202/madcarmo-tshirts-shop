'use client'

import Link from 'next/link'
import { useState, useEffect } from 'react'
import { User } from 'lucide-react'
import ButtonTextBar from '../header/ButtonTextBar'
import CartIcon from '../cart/CartIcon'
import { createClient } from '@/lib/supabase/client'
import type { User as SupabaseUser } from '@supabase/supabase-js'

export default function Header() {
  const [indiceWidget, setIndiceWidget] = useState(0)
  const [user, setUser] = useState<SupabaseUser | null>(null)
  const styleTextHeader = "text-sm font-normal text-gray-700 tracking-wide"
  const supabase = createClient()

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
    <div className="flex flex-col w-full">

      {/* 🔸 Barra superior */}
      <div className="w-full h-[40px] bg-gray-300 flex items-center">
        <div className="flex-[5]" />
        <span className={styleTextHeader}>ENVÍO GRATIS AL COMPRAR 3 O MÁS CAMISETAS</span>
        <div className="w-5" />
        <span className={styleTextHeader}>|</span>
        <div className="w-5" />
        <span className={styleTextHeader}>6 CAMISETAS x $255.000</span>
        <div className="flex-[2]" />
        <span className={styleTextHeader}>|</span>
        <button
          onClick={() => setIndiceWidget(6)}
          className="h-[40px] w-[200px] bg-gray-300 text-gray-700 text-sm font-medium"
        >
          ¿NECESITAS AYUDA?
        </button>
        <span className={styleTextHeader}>|</span>
        <div className="flex-1" />
      </div>

      {/* 🔸 Navbar */}
      <div className="relative flex items-center justify-between py-4 px-6">

        {/* 🔹 IZQUIERDA */}
        <div className="flex items-center gap-8">
          <ButtonTextBar text="Inicio" onClick={() => setIndiceWidget(0)} />
          <Link href="/hombre" className="text-[15px] font-medium text-black hover:text-gray-500 transition" style={{ fontFamily: 'Fredoka' }}>
            Hombre
          </Link>
          <Link href="/mujer" className="text-[15px] font-medium text-black hover:text-gray-500 transition" style={{ fontFamily: 'Fredoka' }}>
            Mujer
          </Link>
          <Link href="/ninos" className="text-[15px] font-medium text-black hover:text-gray-500 transition" style={{ fontFamily: 'Fredoka' }}>
            Niños
          </Link>
          <Link href="/unisex" className="text-[15px] font-medium text-black hover:text-gray-500 transition" style={{ fontFamily: 'Fredoka' }}>
            Unisex
          </Link>
          <Link href="/sale" className="text-[15px] font-medium text-red-600 hover:text-red-400 transition" style={{ fontFamily: 'Fredoka' }}>
            Sale
          </Link>
          <ButtonTextBar text="Guía de Tallas" onClick={() => setIndiceWidget(8)} />
        </div>

        {/* 🔹 CENTRO */}
        <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-[60%]">
          <span className="text-3xl font-semibold tracking-[0.1em]">Madcarmo</span>
        </div>

        {/* 🔹 DERECHA */}
        <div className="flex items-center gap-1">

        {/* 🛒 Carrito */}
        <CartIcon />

        {/* 👤 Usuario con dropdown */}
<div className="relative group">
  <button className="hover:bg-gray-200 p-2 rounded inline-flex">
    <User size={26} />
  </button>

  <div className="absolute right-0 top-8 w-52 pt-2 hidden group-hover:block z-50">
    <div className="bg-white border border-gray-100 rounded-xl shadow-lg overflow-hidden">
      {user ? (
        <>
          <p className="px-4 py-3 text-xs text-gray-400 border-b truncate">
            {user.email}
          </p>
          <Link
            href="/mi-cuenta"
            className="block px-4 py-3 text-sm hover:bg-gray-50 transition"
          >
            Mi cuenta
          </Link>
          <button className="w-full text-left px-4 py-3 text-sm hover:bg-gray-50 transition text-gray-500">
            Rastrear mi pedido
          </button>
        </>
      ) : (
        <>
          <Link
            href="/login"
            className="block px-4 py-3 text-sm hover:bg-gray-50 transition"
          >
            Iniciar sesión
          </Link>
          <button className="w-full text-left px-4 py-3 text-sm hover:bg-gray-50 transition text-gray-500">
            Rastrear mi pedido
          </button>
        </>
      )}
    </div>
  </div>
</div>

        </div>
      </div>
    </div>
  )
}