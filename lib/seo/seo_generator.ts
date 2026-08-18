export type GeneratedSeoText = {
  metaTitle: string
  metaDescription: string
}

// Texto SEO autogenerado para una camiseta a partir de su nombre. Sin sufijo
// de marca: app/layout.tsx ya aplica el template `%s | Madcarmo` a todo
// título de página, así que agregarlo aquí también lo duplicaría.
export function generateTshirtSeoText(name: string): GeneratedSeoText {
  return {
    metaTitle: `Camiseta ${name}`,
    metaDescription: `${name}: camiseta oversized original de Madcarmo, diseño único y envío a toda Colombia.`,
  }
}

// Mismo contrato que generateTshirtSeoText, para categorías.
export function generateCategorySeoText(name: string): GeneratedSeoText {
  return {
    metaTitle: `Camisetas de ${name}`,
    metaDescription: `Descubre las camisetas de ${name} en Madcarmo: diseños únicos, oversized y streetwear auténtico.`,
  }
}

// Mismo contrato que generateTshirtSeoText, para gorras.
export function generateCapSeoText(name: string): GeneratedSeoText {
  return {
    metaTitle: `Gorra ${name}`,
    metaDescription: `${name}: gorra original de Madcarmo, diseño único y envío a toda Colombia.`,
  }
}

// Mismo contrato que generateTshirtSeoText/generateCapSeoText, para Combos.
export function generateComboSeoText(name: string): GeneratedSeoText {
  return {
    metaTitle: `Combo ${name}`,
    metaDescription: `${name}: combo original de Madcarmo, diseño único y envío a toda Colombia.`,
  }
}
