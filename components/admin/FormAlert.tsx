import type { ReactNode } from 'react'

type FormAlertProps = {
  // ReactNode (no solo string) para que un llamador pueda incrustar un
  // elemento accionable dentro del mensaje — ej. el enlace "Inicia Sesión"
  // en negrilla/subrayado de "Este correo ya está registrado" (ver
  // app/registro/page.tsx / AuthenticationSection.tsx). Todo el resto de
  // llamadores sigue pasando strings planos sin ningún cambio.
  error?: ReactNode
  success?: ReactNode
}

export default function FormAlert({ error, success }: FormAlertProps) {
  if (!error && !success) return null

  return (
    <p
      className={`text-sm p-3 rounded-lg mb-4 ${
        error ? 'text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-950/40' : 'text-green-700 dark:text-green-400 bg-green-50 dark:bg-green-950/40'
      }`}
    >
      {error ?? success}
    </p>
  )
}
