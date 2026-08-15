import { defineConfig } from 'vitest/config'
import path from 'node:path'

// Config mínima: solo lo necesario para que los tests puedan importar con
// el mismo alias `@/` que usa el resto del proyecto (ver tsconfig.json).
// Sin plugin de React/JSX a propósito — los tests de este proyecto cubren
// lógica pura (ver lib/orders/order_status_rules.test.ts), no componentes.
export default defineConfig({
  resolve: {
    alias: {
      '@': path.resolve(import.meta.dirname, '.'),
    },
  },
})
