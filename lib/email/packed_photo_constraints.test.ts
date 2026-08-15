import { describe, expect, it } from 'vitest'
import { assertValidPackedPhotoType, PACKED_PHOTO_MAX_BYTES } from './packed_photo_constraints'

function fakeFile(type: string): File {
  return new File([new Uint8Array(10)], 'foto', { type })
}

describe('assertValidPackedPhotoType', () => {
  it('acepta JPEG, PNG y WebP', () => {
    expect(() => assertValidPackedPhotoType(fakeFile('image/jpeg'))).not.toThrow()
    expect(() => assertValidPackedPhotoType(fakeFile('image/png'))).not.toThrow()
    expect(() => assertValidPackedPhotoType(fakeFile('image/webp'))).not.toThrow()
  })

  it('rechaza formatos no permitidos (ej. HEIC de iPhone, PDF, video)', () => {
    expect(() => assertValidPackedPhotoType(fakeFile('image/heic'))).toThrow(/JPEG, PNG o WebP/)
    expect(() => assertValidPackedPhotoType(fakeFile('application/pdf'))).toThrow(/JPEG, PNG o WebP/)
    expect(() => assertValidPackedPhotoType(fakeFile('video/mp4'))).toThrow(/JPEG, PNG o WebP/)
  })

  it('el presupuesto de tamaño queda cómodamente bajo el límite de 1MB de Server Actions', () => {
    expect(PACKED_PHOTO_MAX_BYTES).toBeLessThan(1024 * 1024)
  })
})
