'use client'

// Input de código de verificación de 6 dígitos, extraído de
// AuthenticationSection.tsx / app/recuperar-contrasena/page.tsx (ambos
// tenían el mismo <input> duplicado) para que cualquier flujo nuevo que
// necesite el mismo paso (ver NewsletterSubscribeForm.tsx) lo reutilice en
// vez de volver a copiarlo. Solo filtra a dígitos y recorta a 6 caracteres —
// el resto (limpiar el error al escribir, qué hacer al completarse) sigue
// siendo responsabilidad de quien lo usa, igual que antes.
const DEFAULT_CLASSNAME =
  'w-full max-w-[160px] border border-gray-300 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-100 rounded-lg px-4 py-3 outline-none focus:ring-2 focus:ring-black dark:focus:ring-gray-500 text-sm tracking-[0.3em] text-center'

type CodeInputProps = {
  value: string
  onChange: (value: string) => void
  error?: string
  className?: string
}

export default function CodeInput({ value, onChange, error, className }: CodeInputProps) {
  return (
    <div>
      <input
        type="text"
        inputMode="numeric"
        autoComplete="one-time-code"
        value={value}
        onChange={(e) => onChange(e.target.value.replace(/\D/g, '').slice(0, 6))}
        maxLength={6}
        placeholder="000000"
        className={className ?? DEFAULT_CLASSNAME}
      />
      {error && <p className="text-xs text-red-600 dark:text-red-400 mt-1">{error}</p>}
    </div>
  )
}
