-- ============================================================
-- Bucket de Storage dedicado para medios de Hero de campaña
-- ============================================================
-- Contexto:
--   El bucket "images" (usado por tshirt_images.ts) fue creado a mano desde
--   el dashboard de Supabase, fuera de control de versiones (ver comentario
--   en 20260722000001_storage_images_admin_delete_policies.sql) — no hay
--   forma de confirmar desde este repo si tiene restringido allowed_mime_types
--   solo a imágenes. Reutilizarlo para los .mp4 del Hero de campaña
--   arriesgaría que la subida de video falle en producción por una
--   restricción invisible desde el código.
--
--   Por eso el Hero de campaña usa un bucket nuevo y propio,
--   "campaign-media", creado 100% por esta migración (bucket + policies),
--   sin ningún paso manual de dashboard — a diferencia del bucket "images".
--
-- Diseño:
--   - public = true: igual que "images", la lectura pública en la tienda no
--     depende de RLS sino de este flag (ver comentario en
--     20260722000001_storage_images_admin_delete_policies.sql).
--   - allowed_mime_types restringido a exactamente los formatos de salida
--     que produce el pipeline de subida (image/webp — las imágenes .jpg/.png
--     se convierten a webp en el navegador antes de subir, igual que
--     tshirt_images_client.ts; video/mp4 sin conversión).
--   - file_size_limit generoso (30MB) porque cubre tanto imágenes (~5MB,
--     ver MAX_HERO_IMAGE_FILE_SIZE) como video (~20MB, ver
--     MAX_HERO_VIDEO_FILE_SIZE) — el límite real y más ajustado por tipo se
--     aplica en lib/storage/campaign_media_constraints.ts antes de subir.
-- ============================================================

BEGIN;

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('campaign-media', 'campaign-media', true, 31457280, ARRAY['image/webp', 'video/mp4'])
ON CONFLICT (id) DO NOTHING;

CREATE POLICY "Admins can insert campaign-media bucket objects"
ON storage.objects
FOR INSERT
TO authenticated
WITH CHECK (
  bucket_id = 'campaign-media'
  AND public.is_admin()
);

CREATE POLICY "Admins can select campaign-media bucket objects"
ON storage.objects
FOR SELECT
TO authenticated
USING (
  bucket_id = 'campaign-media'
  AND public.is_admin()
);

CREATE POLICY "Admins can delete campaign-media bucket objects"
ON storage.objects
FOR DELETE
TO authenticated
USING (
  bucket_id = 'campaign-media'
  AND public.is_admin()
);

COMMIT;
