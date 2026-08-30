// Traspaso del "número de identificación" desde el formulario de /contacto a
// la página independiente de consulta (/contacto/pqrsf/[radicado]).
//
// El número de identificación es un dato personal: NO puede viajar en la URL
// (historial, logs, Referer) — por eso la consulta usa una Server Action y no
// query params. Para navegar a una página propia sin perder ese dato, se
// guarda un instante en sessionStorage (solo esta pestaña, se borra al
// cerrarla) asociado al radicado. La página lo lee y vuelve a validar la
// pareja en el servidor (lookupPqrsfAction) — sessionStorage nunca es la
// fuente de verdad, solo evita volver a pedir el dato. Si no está (enlace
// directo, otra pestaña, recarga en limpio), la página muestra un campo para
// escribir la identificación: una URL directa NUNCA muestra datos sin pasar
// por la validación.

const STORAGE_KEY = 'pqrsf-lookup'

type StashedLookup = { radicado: string; documentNumber: string }

function safeSession(): Storage | null {
  try {
    if (typeof window === 'undefined' || !window.sessionStorage) return null
    return window.sessionStorage
  } catch {
    return null
  }
}

export function stashPqrsfLookupDoc(radicado: string, documentNumber: string): void {
  const store = safeSession()
  if (!store) return
  try {
    store.setItem(STORAGE_KEY, JSON.stringify({ radicado, documentNumber } satisfies StashedLookup))
  } catch {
    // sin sessionStorage utilizable — la página pedirá la identificación
  }
}

// Devuelve el número de identificación guardado SOLO si corresponde a este
// radicado; en cualquier otro caso, null.
export function readPqrsfLookupDoc(radicado: string): string | null {
  const store = safeSession()
  if (!store) return null
  try {
    const raw = store.getItem(STORAGE_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as Partial<StashedLookup>
    if (parsed?.radicado === radicado && typeof parsed.documentNumber === 'string' && parsed.documentNumber) {
      return parsed.documentNumber
    }
    return null
  } catch {
    return null
  }
}

export function clearPqrsfLookupDoc(): void {
  const store = safeSession()
  if (!store) return
  try {
    store.removeItem(STORAGE_KEY)
  } catch {
    // no-op
  }
}
