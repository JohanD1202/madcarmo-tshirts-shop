'use client'

import Link from 'next/link'
import { createClient } from '@/lib/supabase/client'
import { useState } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { getSafeRedirectPath } from '@/lib/utils/safe_redirect'
import { validateEmail, translateAuthError } from '@/lib/auth/auth_form_validation'
import { validateNewPasswordNoConfirm } from '@/lib/auth/password_rules'
import PasswordInput from '@/components/ui/PasswordInput'
import PasswordRequirementsList from '@/components/ui/PasswordRequirementsList'

export default function RegistroPage() {
  const supabase = createClient()
  const router = useRouter()
  const searchParams = useSearchParams()
  // Mismo patrón que /login: preserva a dónde volver tras crear la cuenta
  // (ej. ?next=/carrito desde el paso 3 del checkout, ver DeliveryMethodStep).
  const safeNext = getSafeRedirectPath(searchParams.get('next'))
  const nextParam = searchParams.get('next')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  async function handleEmailAuth() {
    const validationError = validateEmail(email) ?? validateNewPasswordNoConfirm(password)
    if (validationError) return setError(validationError)

    setLoading(true)
    setError('')

    const { error } = await supabase.auth.signUp({ email, password })

    if (error) {
      setError(translateAuthError(error.message))
      setLoading(false)
      return
    }

    router.push(safeNext)
    router.refresh()
  }

  async function handleGoogle() {
    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: `${location.origin}/auth/callback?next=${encodeURIComponent(safeNext)}` }
    })

    if (error) setError(translateAuthError(error.message))
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-gray-50 dark:bg-gray-950">
      <div className="bg-white dark:bg-gray-900 p-8 rounded-2xl shadow-sm w-full max-w-md">

        <h1 className="text-2xl font-semibold mb-6">
          Crear cuenta
        </h1>

        {error && (
          <p className="text-red-500 dark:text-red-400 text-sm mb-4 bg-red-50 dark:bg-red-950/40 p-3 rounded-lg">
            {error}
          </p>
        )}

        <input
          type="email"
          placeholder="Email"
          value={email}
          onChange={e => { setEmail(e.target.value); setError('') }}
          className="w-full border dark:border-gray-700 dark:bg-gray-900 dark:text-gray-100 rounded-lg px-4 py-3 mb-3 outline-none focus:ring-2 focus:ring-black dark:focus:ring-gray-400"
        />
        <div className="mb-4">
          <PasswordInput
            placeholder="Contraseña"
            value={password}
            onChange={e => { setPassword(e.target.value); setError('') }}
            onKeyDown={e => e.key === 'Enter' && handleEmailAuth()}
            className="w-full border dark:border-gray-700 dark:bg-gray-900 dark:text-gray-100 rounded-lg px-4 py-3 outline-none focus:ring-2 focus:ring-black dark:focus:ring-gray-400"
          />
          <PasswordRequirementsList password={password} />
        </div>

        <button
          onClick={handleEmailAuth}
          disabled={loading}
          className="w-full bg-black text-white py-3 rounded-lg hover:bg-gray-800 transition disabled:opacity-50"
        >
          {loading ? 'Cargando...' : 'Registrarme'}
        </button>

        <div className="flex items-center my-4">
          <div className="flex-1 h-px bg-gray-200 dark:bg-gray-700" />
          <span className="px-3 text-gray-400 dark:text-gray-500 text-sm">o</span>
          <div className="flex-1 h-px bg-gray-200 dark:bg-gray-700" />
        </div>

        <button
          onClick={handleGoogle}
          className="w-full border dark:border-gray-700 py-3 rounded-lg flex items-center justify-center gap-3 hover:bg-gray-50 dark:hover:bg-gray-800 transition"
        >
          <svg viewBox="0 0 24 24" className="w-5 h-5">
            <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/>
            <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/>
            <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l3.66-2.84z"/>
            <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"/>
          </svg>
          Continuar con Google
        </button>

        <p className="text-center text-sm text-gray-500 dark:text-gray-400 mt-6">
          ¿Ya tienes cuenta?
          <Link
            href={nextParam ? `/login?next=${encodeURIComponent(nextParam)}` : '/login'}
            className="ml-1 underline"
          >
            Inicia sesión
          </Link>
        </p>

      </div>
    </div>
  )
}
