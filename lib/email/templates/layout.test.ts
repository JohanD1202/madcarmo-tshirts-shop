import { describe, expect, it } from 'vitest'
import { renderItemsTable } from './layout'
import { formatMoney } from '@/lib/utils/format_money'
import type { AdminOrderItemCombo } from '@/types/database'

// Contenido de los correos automáticos de pedido (confirmación al
// comprador y aviso al admin, ver order_confirmation_email.ts/
// admin_new_order_email.ts) — ambos reutilizan esta misma función, así que
// cubrirla acá cubre a los dos correos a la vez. No se prueba el envoltorio
// HTML completo (renderEmailLayout) ni el envío en sí (Resend): solo que la
// información de cada línea (referencia, color/talla, desglose de Combo)
// aparece tal cual en el HTML resultante.
describe('renderItemsTable', () => {
  it('muestra nombre, referencia, color (círculo + nombre) y talla de una camiseta', () => {
    const html = renderItemsTable(
      [
        {
          product_name: 'Camiseta Básica',
          product_reference: 'MDC-0001',
          product_type: 'tshirt',
          color: 'blanco',
          size: 'L',
          quantity: 1,
          unit_price: 59900,
        },
      ],
      formatMoney
    )

    expect(html).toContain('Camiseta Básica')
    expect(html).toContain('Referencia: MDC-0001')
    expect(html).toContain('Color: Blanco')
    expect(html).toContain('Talla: L')
    expect(html).toContain('border-radius:50%') // círculo de color
    expect(html).toContain(formatMoney(59900))
  })

  it('muestra nombre, referencia, color con color_hex propio y talla U de una gorra', () => {
    const html = renderItemsTable(
      [
        {
          product_name: 'Gorra Classic',
          product_reference: 'MDCG-0001',
          product_type: 'cap',
          color: 'negro',
          size: 'U',
          quantity: 2,
          unit_price: 45000,
        },
      ],
      formatMoney
    )

    expect(html).toContain('Gorra Classic')
    expect(html).toContain('Referencia: MDCG-0001')
    expect(html).toContain('Color: Negro')
    expect(html).toContain('Talla: U')
    expect(html).toContain('x2')
    expect(html).toContain(formatMoney(90000)) // línea = cantidad × precio unitario
  })

  it('un Combo muestra su propia referencia/cantidad/precio y el desglose completo de camisetas y gorras que incluye', () => {
    const combo: AdminOrderItemCombo = {
      tshirtItems: [{ id: 'ti-1', name: 'Camiseta Urban', reference: 'MDC-0008', quantity: 1, color: 'blanco' }],
      capItems: [{ id: 'ci-1', name: 'Gorra Classic', reference: 'MDCG-0003', quantity: 1, color: 'negro', color_hex: '#000000' }],
    }

    const html = renderItemsTable(
      [
        {
          product_name: 'Combo Street',
          product_reference: 'MDC-C0001',
          product_type: 'combo',
          color: null,
          size: 'L',
          quantity: 1,
          unit_price: 99000,
          combo,
        },
      ],
      formatMoney
    )

    // Info principal del Combo
    expect(html).toContain('Combo Street')
    expect(html).toContain('Referencia: MDC-C0001')
    expect(html).toContain(formatMoney(99000))

    // Desglose "Incluye" con cada componente
    expect(html).toContain('Incluye:')
    expect(html).toContain('Camisetas:')
    expect(html).toContain('1 Camiseta Urban (Referencia: MDC-0008)')
    expect(html).toContain('Gorras:')
    expect(html).toContain('1 Gorra Classic (Referencia: MDCG-0003)')

    // La Talla del Combo (item.size = 'L') se muestra UNA sola vez, junto
    // al Combo en sí — nunca repetida dentro de "Camisetas:" (ver
    // requisito "eliminar la línea Talla que aparece dentro de cada
    // camiseta del Combo").
    expect((html.match(/Talla: L/g) ?? []).length).toBe(1)
    // Las gorras de un combo siempre son talla universal U, en su propia línea.
    expect(html).toContain('Talla: U')

    // El Combo en sí no debe mostrar un color propio (no tiene color de producto)
    expect(html).not.toMatch(/Color: <\/span>/)
  })

  it('un Combo cuyo registro ya no existe (combo eliminado tras la compra) no revienta: muestra el item sin desglose', () => {
    const html = renderItemsTable(
      [
        {
          product_name: 'Combo Descontinuado',
          product_reference: 'MDC-C0099',
          product_type: 'combo',
          color: null,
          size: 'M',
          quantity: 1,
          unit_price: 89000,
          combo: null,
        },
      ],
      formatMoney
    )

    expect(html).toContain('Combo Descontinuado')
    expect(html).toContain('Referencia: MDC-C0099')
    expect(html).not.toContain('Incluye:')
  })

  it('un item sin product_reference (pedido legacy) no muestra la línea de Referencia', () => {
    const html = renderItemsTable(
      [{ product_name: 'Camiseta Vieja', color: 'negro', size: 'M', quantity: 1, unit_price: 50000 }],
      formatMoney
    )

    expect(html).not.toContain('Referencia:')
  })
})
