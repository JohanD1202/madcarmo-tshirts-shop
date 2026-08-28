import { beforeEach, describe, expect, it, vi } from 'vitest'

const h = vi.hoisted(() => {
  const rpc = vi.fn()
  return {
    rpc,
    createAdminClient: vi.fn(() => ({ rpc })),
    resolveCartWriteIdentity: vi.fn(),
    resolveCartReadIdentity: vi.fn(),
    resolveMergeIdentity: vi.fn(),
    clearGuestToken: vi.fn(async () => {}),
    enrichCartLines: vi.fn(async () => [] as unknown[]),
  }
})

vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: h.createAdminClient }))
vi.mock('@/lib/cart/cart_server_identity', () => ({
  resolveCartWriteIdentity: h.resolveCartWriteIdentity,
  resolveCartReadIdentity: h.resolveCartReadIdentity,
  resolveMergeIdentity: h.resolveMergeIdentity,
  clearGuestToken: h.clearGuestToken,
}))
vi.mock('@/lib/cart/cart_enrichment', () => ({ enrichCartLines: h.enrichCartLines }))

const {
  getServerCart,
  serverCartAddItem,
  serverCartSetQuantity,
  serverCartMergeGuestIntoAccount,
  CartServiceError,
} = await import('./cart_service')

const GUEST = { profileId: null, guestTokenHash: 'hash-abc' }
const USER = { profileId: 'user-1', guestTokenHash: null }

beforeEach(() => {
  vi.clearAllMocks()
  h.rpc.mockResolvedValue({ data: [], error: null })
  h.enrichCartLines.mockResolvedValue([])
})

describe('getServerCart', () => {
  it('sin identidad -> [] y NO llama a cart_get', async () => {
    h.resolveCartReadIdentity.mockResolvedValue(null)
    expect(await getServerCart()).toEqual([])
    expect(h.rpc).not.toHaveBeenCalled()
  })

  it('con identidad de invitado -> cart_get con el hash resuelto server-side', async () => {
    h.resolveCartReadIdentity.mockResolvedValue(GUEST)
    h.rpc.mockResolvedValue({ data: [{ item_id: 'i1', product_type: 'tshirt', product_id: 'p1', variant_id: 'v1', size: 'M', quantity: 2 }], error: null })

    await getServerCart()

    expect(h.rpc).toHaveBeenCalledWith('cart_get', { p_profile_id: null, p_guest_token_hash: 'hash-abc' })
    expect(h.enrichCartLines).toHaveBeenCalledWith([
      { productType: 'tshirt', productId: 'p1', variantId: 'v1', size: 'M', quantity: 2 },
    ])
  })
})

describe('serverCartAddItem', () => {
  const line = { productType: 'tshirt' as const, productId: 'p1', variantId: 'v1', size: 'M' }

  it('rechaza cantidad no entera o < 1', async () => {
    h.resolveCartWriteIdentity.mockResolvedValue(USER)
    await expect(serverCartAddItem({ ...line, quantity: 0, maxQuantity: null })).rejects.toMatchObject({ code: 'INVALID_QUANTITY' })
    await expect(serverCartAddItem({ ...line, quantity: 1.5, maxQuantity: null })).rejects.toMatchObject({ code: 'INVALID_QUANTITY' })
    expect(h.rpc).not.toHaveBeenCalled()
  })

  it('sin identidad -> INVALID_GUEST_TOKEN', async () => {
    h.resolveCartWriteIdentity.mockResolvedValue(null)
    await expect(serverCartAddItem({ ...line, quantity: 1, maxQuantity: null })).rejects.toMatchObject({ code: 'INVALID_GUEST_TOKEN' })
  })

  it('usa la identidad resuelta SERVER-SIDE (nunca del input) y devuelve el carrito enriquecido', async () => {
    h.resolveCartWriteIdentity.mockResolvedValue(USER)
    h.enrichCartLines.mockResolvedValue([{ productId: 'p1' }])

    const result = await serverCartAddItem({ ...line, quantity: 3, maxQuantity: 10 })

    expect(h.rpc).toHaveBeenCalledWith('cart_add_item', expect.objectContaining({
      p_profile_id: 'user-1',
      p_guest_token_hash: null,
      p_product_type: 'tshirt',
      p_product_id: 'p1',
      p_variant_id: 'v1',
      p_size: 'M',
      p_quantity: 3,
      p_max_quantity: 10,
    }))
    expect(result).toEqual([{ productId: 'p1' }])
  })

  it('error de la RPC -> CartServiceError PRODUCT_UNAVAILABLE', async () => {
    h.resolveCartWriteIdentity.mockResolvedValue(GUEST)
    h.rpc.mockResolvedValue({ data: null, error: { message: 'incoherente' } })
    await expect(serverCartAddItem({ ...line, quantity: 1, maxQuantity: null }))
      .rejects.toMatchObject({ code: 'PRODUCT_UNAVAILABLE' })
  })
})

describe('serverCartSetQuantity', () => {
  it('propaga la cantidad y llama cart_set_quantity con la identidad server-side', async () => {
    h.resolveCartWriteIdentity.mockResolvedValue(GUEST)
    await serverCartSetQuantity({ productType: 'cap', productId: 'c1', variantId: 'cv1', size: 'U', quantity: 0, maxQuantity: null })
    expect(h.rpc).toHaveBeenCalledWith('cart_set_quantity', expect.objectContaining({
      p_profile_id: null, p_guest_token_hash: 'hash-abc', p_quantity: 0,
    }))
  })
})

describe('serverCartMergeGuestIntoAccount', () => {
  it('con cookie de invitado: fusiona, borra la cookie y devuelve el carrito de la cuenta', async () => {
    h.resolveMergeIdentity.mockResolvedValue({ profileId: 'user-1', guestTokenHash: 'hash-abc' })
    h.resolveCartReadIdentity.mockResolvedValue(USER)

    await serverCartMergeGuestIntoAccount()

    expect(h.rpc).toHaveBeenCalledWith('cart_merge_guest_into_account', { p_profile_id: 'user-1', p_guest_token_hash: 'hash-abc' })
    expect(h.clearGuestToken).toHaveBeenCalled()
    expect(h.rpc).toHaveBeenCalledWith('cart_get', { p_profile_id: 'user-1', p_guest_token_hash: null })
  })

  it('sin cookie de invitado: no fusiona, solo devuelve el carrito de la cuenta', async () => {
    h.resolveMergeIdentity.mockResolvedValue(null)
    h.resolveCartReadIdentity.mockResolvedValue(USER)

    await serverCartMergeGuestIntoAccount()

    expect(h.rpc).not.toHaveBeenCalledWith('cart_merge_guest_into_account', expect.anything())
    expect(h.clearGuestToken).not.toHaveBeenCalled()
    expect(h.rpc).toHaveBeenCalledWith('cart_get', { p_profile_id: 'user-1', p_guest_token_hash: null })
  })
})

describe('CartServiceError', () => {
  it('lleva un code', () => {
    expect(new CartServiceError('INVALID_QUANTITY').code).toBe('INVALID_QUANTITY')
  })
})
