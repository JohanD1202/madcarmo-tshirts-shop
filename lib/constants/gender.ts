import type { Gender } from '@/types/database'

export const GENDER_OPTIONS: { value: Gender; label: string }[] = [
  { value: 'hombre', label: 'Hombre' },
  { value: 'mujer', label: 'Mujer' },
  { value: 'niños', label: 'Niños' },
  { value: 'unisex', label: 'Unisex' },
]

export function isGender(value: string): value is Gender {
  return GENDER_OPTIONS.some((option) => option.value === value)
}

export function genderLabel(gender: Gender): string {
  return GENDER_OPTIONS.find((option) => option.value === gender)?.label ?? gender
}
