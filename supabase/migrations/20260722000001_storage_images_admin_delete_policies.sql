-- ============================================================
-- Migration: storage.objects — policies DELETE/SELECT para bucket "images"
-- ============================================================
-- Contexto:
--   - En storage.objects solo existía una policy con cmd = INSERT para el
--     bucket "images" (creada manualmente desde el dashboard, fuera de
--     control de versiones). Por eso subir imágenes funcionaba pero
--     deleteStorageObjectByUrl() (-> supabase.storage.from('images').remove())
--     nunca eliminaba el archivo.
--   - remove() requiere permisos DELETE **y** SELECT sobre storage.objects
--     (SELECT para que el backend pueda localizar la fila antes de borrarla).
--     Sin SELECT, Supabase responde { data: [], error: null } — sin error,
--     pero sin borrar nada — que es el síntoma que se confirmó en desarrollo.
--
-- Alcance:
--   - Se agregan únicamente las policies que faltaban: DELETE y SELECT.
--   - La policy de INSERT existente NO se toca.
--   - Ambas policies nuevas se restringen a usuarios autenticados con
--     profiles.role = 'admin' (vía public.is_admin(), la misma función que
--     usa el resto del panel de administración). No se otorgan permisos
--     públicos: los usuarios anónimos siguen sin poder listar ni borrar
--     objetos del bucket vía la Storage API (la lectura pública de imágenes
--     en la tienda sigue funcionando por separado, vía el flag "public" del
--     bucket, que no depende de estas policies).
-- ============================================================

BEGIN;

DROP POLICY IF EXISTS "Admins can delete images bucket objects" ON storage.objects;

CREATE POLICY "Admins can delete images bucket objects"
ON storage.objects
FOR DELETE
TO authenticated
USING (
  bucket_id = 'images'
  AND public.is_admin()
);

DROP POLICY IF EXISTS "Admins can select images bucket objects" ON storage.objects;

CREATE POLICY "Admins can select images bucket objects"
ON storage.objects
FOR SELECT
TO authenticated
USING (
  bucket_id = 'images'
  AND public.is_admin()
);

COMMIT;
