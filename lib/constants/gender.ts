// Slugs estables, sembrados una sola vez por la migración de genders (ver
// supabase/migrations/20260729000000_tshirt_categories_genders_many_to_many.sql).
// Se usan solo para validación liviana sin roundtrip a DB (ej. las 4 rutas de
// género, que siguen hardcodeadas por slug). Labels/orden/ids reales siempre
// vienen de la tabla `genders` vía lib/services/genders_service.ts.
export const GENDER_SLUGS = ['hombre', 'mujer', 'niños', 'unisex'] as const

export type GenderSlug = typeof GENDER_SLUGS[number]

export function isGenderSlug(value: string): value is GenderSlug {
  return (GENDER_SLUGS as readonly string[]).includes(value)
}
