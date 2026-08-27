import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// syncNewsletterSubscriberToMailerLite es el único punto de contacto con la
// API de MailerLite (ver cabecera de mailerlite_client.ts) — estos tests
// mockean `fetch` global (límite real de red) para verificar: el endpoint/
// método/headers correctos, que un suscriptor ya existente sigue el MISMO
// camino exitoso (MailerLite hace upsert nativo por email, no hay una
// rama distinta que codear acá), que un fallo de red/HTTP se traduce en
// { ok: false } sin lanzar, y que el API key NUNCA aparece en el mensaje
// de error devuelto (requisito 19, "no exponer MAILERLITE_API_KEY").
const ORIGINAL_ENV = { ...process.env }

describe('syncNewsletterSubscriberToMailerLite', () => {
  beforeEach(() => {
    vi.resetModules()
    process.env = { ...ORIGINAL_ENV, MAILERLITE_API_KEY: 'sk_test_super_secreto_12345' }
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    process.env = { ...ORIGINAL_ENV }
  })

  it('éxito: llama a POST /subscribers con Authorization Bearer y el grupo configurado por id', async () => {
    process.env.MAILERLITE_GROUP_ID = 'group-123'
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, status: 201, json: async () => ({ data: { id: 'sub-1' } }) })
    vi.stubGlobal('fetch', fetchMock)

    const { syncNewsletterSubscriberToMailerLite } = await import('./mailerlite_client')
    const result = await syncNewsletterSubscriberToMailerLite('ana@example.com')

    expect(result).toEqual({ ok: true })
    expect(fetchMock).toHaveBeenCalledWith(
      'https://connect.mailerlite.com/api/subscribers',
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({ email: 'ana@example.com', groups: ['group-123'] }),
      })
    )
    const [, init] = fetchMock.mock.calls[0]
    expect((init.headers as Record<string, string>).Authorization).toBe('Bearer sk_test_super_secreto_12345')
  })

  it('suscriptor ya existente (MailerLite responde 200, no 201) -> mismo camino exitoso, sin duplicar nada', async () => {
    process.env.MAILERLITE_GROUP_ID = 'group-123'
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => ({ data: { id: 'sub-1' } }) })
    vi.stubGlobal('fetch', fetchMock)

    const { syncNewsletterSubscriberToMailerLite } = await import('./mailerlite_client')
    const result = await syncNewsletterSubscriberToMailerLite('ana@example.com')

    expect(result).toEqual({ ok: true })
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('sin MAILERLITE_GROUP_ID configurado -> busca el grupo por nombre y lo incluye en el POST', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({ data: [{ id: 'group-456', name: 'Newsletter Madcarmo' }] }),
      })
      .mockResolvedValueOnce({ ok: true, status: 201, json: async () => ({ data: { id: 'sub-1' } }) })
    vi.stubGlobal('fetch', fetchMock)

    const { syncNewsletterSubscriberToMailerLite } = await import('./mailerlite_client')
    const result = await syncNewsletterSubscriberToMailerLite('ana@example.com')

    expect(result).toEqual({ ok: true })
    expect(fetchMock).toHaveBeenNthCalledWith(1, expect.stringContaining('/groups?filter[name]=Newsletter%20Madcarmo'), expect.anything())
    const [, secondInit] = fetchMock.mock.calls[1]
    expect(JSON.parse(secondInit.body as string)).toEqual({ email: 'ana@example.com', groups: ['group-456'] })
  })

  it('el nombre del grupo solo hace match EXACTO (filter[name] de MailerLite es parcial) — un resultado parecido no se usa', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({ data: [{ id: 'group-999', name: 'Newsletter Madcarmo VIP' }] }),
      })
      .mockResolvedValueOnce({ ok: true, status: 201, json: async () => ({ data: { id: 'sub-1' } }) })
    vi.stubGlobal('fetch', fetchMock)

    const { syncNewsletterSubscriberToMailerLite } = await import('./mailerlite_client')
    await syncNewsletterSubscriberToMailerLite('ana@example.com')

    const [, secondInit] = fetchMock.mock.calls[1]
    expect(JSON.parse(secondInit.body as string)).toEqual({ email: 'ana@example.com' })
  })

  it('error HTTP de MailerLite -> { ok: false, error }, nunca lanza, y el error NUNCA incluye el API key', async () => {
    process.env.MAILERLITE_GROUP_ID = 'group-123'
    const fetchMock = vi.fn().mockResolvedValue({ ok: false, status: 422, text: async () => 'email is invalid' })
    vi.stubGlobal('fetch', fetchMock)

    const { syncNewsletterSubscriberToMailerLite } = await import('./mailerlite_client')
    const result = await syncNewsletterSubscriberToMailerLite('no-es-un-correo')

    expect(result.ok).toBe(false)
    if (!result.ok) {
      expect(result.error).toContain('422')
      expect(result.error).not.toContain('sk_test_super_secreto_12345')
    }
  })

  it('error de red -> { ok: false }, nunca lanza hacia el llamador', async () => {
    process.env.MAILERLITE_GROUP_ID = 'group-123'
    vi.stubGlobal(
      'fetch',
      vi.fn().mockRejectedValue(new Error('fetch failed'))
    )

    const { syncNewsletterSubscriberToMailerLite } = await import('./mailerlite_client')
    const result = await syncNewsletterSubscriberToMailerLite('ana@example.com')

    expect(result.ok).toBe(false)
  })

  it('MAILERLITE_API_KEY faltante -> { ok: false }, mensaje sin el valor de ninguna variable de entorno', async () => {
    delete process.env.MAILERLITE_API_KEY
    vi.stubGlobal('fetch', vi.fn())

    const { syncNewsletterSubscriberToMailerLite } = await import('./mailerlite_client')
    const result = await syncNewsletterSubscriberToMailerLite('ana@example.com')

    expect(result).toEqual({ ok: false, error: 'Falta configurar MAILERLITE_API_KEY' })
  })

  // ---- Nombre -> fields.name (campo ESTÁNDAR de MailerLite, alimenta $name) ----
  it('con nombre -> se envía dentro de fields.name (el campo estándar que MailerLite ya trae por defecto, no uno personalizado)', async () => {
    process.env.MAILERLITE_GROUP_ID = 'group-123'
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, status: 201, json: async () => ({ data: { id: 'sub-1' } }) })
    vi.stubGlobal('fetch', fetchMock)

    const { syncNewsletterSubscriberToMailerLite } = await import('./mailerlite_client')
    const result = await syncNewsletterSubscriberToMailerLite('ana@example.com', 'Johan')

    expect(result).toEqual({ ok: true })
    const [, init] = fetchMock.mock.calls[0]
    const body = JSON.parse(init.body as string)
    expect(body).toEqual({ email: 'ana@example.com', fields: { name: 'Johan' }, groups: ['group-123'] })
    // Nunca se manda el texto literal "$name" como valor — eso lo resuelve
    // MailerLite al renderizar, a partir de fields.name.
    expect(JSON.stringify(body)).not.toContain('$name')
  })

  it('nombre con espacios sobrantes -> se recorta antes de enviarlo', async () => {
    process.env.MAILERLITE_GROUP_ID = 'group-123'
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, status: 201, json: async () => ({ data: {} }) })
    vi.stubGlobal('fetch', fetchMock)

    const { syncNewsletterSubscriberToMailerLite } = await import('./mailerlite_client')
    await syncNewsletterSubscriberToMailerLite('ana@example.com', '  Johan  ')

    const [, init] = fetchMock.mock.calls[0]
    expect(JSON.parse(init.body as string).fields).toEqual({ name: 'Johan' })
  })

  it('sin nombre (undefined) -> nunca incluye `fields` en el payload, mismo comportamiento que antes de este campo', async () => {
    process.env.MAILERLITE_GROUP_ID = 'group-123'
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, status: 201, json: async () => ({ data: {} }) })
    vi.stubGlobal('fetch', fetchMock)

    const { syncNewsletterSubscriberToMailerLite } = await import('./mailerlite_client')
    await syncNewsletterSubscriberToMailerLite('ana@example.com')

    const [, init] = fetchMock.mock.calls[0]
    expect(JSON.parse(init.body as string)).not.toHaveProperty('fields')
  })

  it('nombre null (fila de antes de este campo) -> tampoco incluye `fields`, nunca envía una cadena vacía', async () => {
    process.env.MAILERLITE_GROUP_ID = 'group-123'
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, status: 201, json: async () => ({ data: {} }) })
    vi.stubGlobal('fetch', fetchMock)

    const { syncNewsletterSubscriberToMailerLite } = await import('./mailerlite_client')
    await syncNewsletterSubscriberToMailerLite('ana@example.com', null)

    const [, init] = fetchMock.mock.calls[0]
    expect(JSON.parse(init.body as string)).not.toHaveProperty('fields')
  })

  it('nombre en blanco ("   ") -> tratado igual que sin nombre', async () => {
    process.env.MAILERLITE_GROUP_ID = 'group-123'
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, status: 201, json: async () => ({ data: {} }) })
    vi.stubGlobal('fetch', fetchMock)

    const { syncNewsletterSubscriberToMailerLite } = await import('./mailerlite_client')
    await syncNewsletterSubscriberToMailerLite('ana@example.com', '   ')

    const [, init] = fetchMock.mock.calls[0]
    expect(JSON.parse(init.body as string)).not.toHaveProperty('fields')
  })

  // ---- discountPercentage -> fields.newsletter_discount (campo personalizado, ver requisito "MailerLite — newsletter_discount") ----
  it('con discountPercentage -> se envía dentro de fields.newsletter_discount, como número (nunca con el símbolo %)', async () => {
    process.env.MAILERLITE_GROUP_ID = 'group-123'
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, status: 201, json: async () => ({ data: {} }) })
    vi.stubGlobal('fetch', fetchMock)

    const { syncNewsletterSubscriberToMailerLite } = await import('./mailerlite_client')
    const result = await syncNewsletterSubscriberToMailerLite('ana@example.com', 'Johan', 15)

    expect(result).toEqual({ ok: true })
    const [, init] = fetchMock.mock.calls[0]
    const body = JSON.parse(init.body as string)
    expect(body).toEqual({ email: 'ana@example.com', fields: { name: 'Johan', newsletter_discount: 15 }, groups: ['group-123'] })
    expect(typeof body.fields.newsletter_discount).toBe('number')
  })

  it('discountPercentage sin nombre -> igual se envía fields.newsletter_discount, sin fields.name', async () => {
    process.env.MAILERLITE_GROUP_ID = 'group-123'
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, status: 201, json: async () => ({ data: {} }) })
    vi.stubGlobal('fetch', fetchMock)

    const { syncNewsletterSubscriberToMailerLite } = await import('./mailerlite_client')
    await syncNewsletterSubscriberToMailerLite('ana@example.com', null, 20)

    const [, init] = fetchMock.mock.calls[0]
    expect(JSON.parse(init.body as string).fields).toEqual({ newsletter_discount: 20 })
  })

  it('discountPercentage undefined/null -> nunca incluye fields.newsletter_discount (nunca un valor inventado)', async () => {
    process.env.MAILERLITE_GROUP_ID = 'group-123'
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, status: 201, json: async () => ({ data: {} }) })
    vi.stubGlobal('fetch', fetchMock)

    const { syncNewsletterSubscriberToMailerLite } = await import('./mailerlite_client')
    await syncNewsletterSubscriberToMailerLite('ana@example.com', 'Johan', null)

    const [, init] = fetchMock.mock.calls[0]
    expect(JSON.parse(init.body as string).fields).toEqual({ name: 'Johan' })
  })

  it('reintento con el mismo email+nombre -> mismo payload, sin crear un segundo subscriber (upsert nativo de MailerLite)', async () => {
    process.env.MAILERLITE_GROUP_ID = 'group-123'
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => ({ data: { id: 'sub-1' } }) })
    vi.stubGlobal('fetch', fetchMock)

    const { syncNewsletterSubscriberToMailerLite } = await import('./mailerlite_client')
    const first = await syncNewsletterSubscriberToMailerLite('ana@example.com', 'Johan')
    const second = await syncNewsletterSubscriberToMailerLite('ana@example.com', 'Johan')

    expect(first).toEqual({ ok: true })
    expect(second).toEqual({ ok: true })
    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(fetchMock.mock.calls[0][1].body).toEqual(fetchMock.mock.calls[1][1].body)
  })
})
