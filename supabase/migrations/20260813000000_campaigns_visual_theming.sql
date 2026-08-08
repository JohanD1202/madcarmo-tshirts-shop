-- ============================================================
-- Campañas — theming visual v1 (contador + Hero)
-- ============================================================
-- Contexto:
--   20260810000000_campaigns.sql dejó explícitamente fuera de alcance el
--   theming visual del Home (colores, banners, countdowns). Esta migración
--   añade justo eso, primera versión:
--     1. Colores de la barra de contador de campaña (fondo/letras), como
--        texto libre que reutiliza el mismo catálogo de nombres de color que
--        ya usa el resto de Madcarmo (ver APPAREL_COLOR_PALETTE en
--        lib/constants/color_palette.ts) — no un color picker hex nuevo.
--     2. Título/subtítulo del Hero de campaña.
--     3. public.campaign_hero_media: hasta 5 imágenes/videos por campaña,
--        con un Hero "principal" (is_primary) — reemplaza el Hero estático
--        fijo del Home cuando la campaña activa tiene al menos 1 fila acá
--        (ver getCampaignHeroMedia en lib/services/campaign_hero_media_service.ts
--        y HeroSection.tsx). Sin filas, el Home sigue mostrando el Hero
--        estático actual sin cambios — compatibilidad total con campañas
--        creadas antes de esta migración.
--
-- No incluido a propósito (fuera de alcance de esta etapa):
--   - Newsletter/emails de campaña.
--   - Theming de colores de toda la página (solo la barra de contador).
--   - Decoración editable desde el admin (es automática por campaign_type,
--     ver lib/constants/campaign_theme.ts — no vive en base de datos).
-- ============================================================

BEGIN;

ALTER TABLE public.campaigns
  ADD COLUMN countdown_bg_color   TEXT,
  ADD COLUMN countdown_text_color TEXT,
  ADD COLUMN hero_title           TEXT,
  ADD COLUMN hero_subtitle        TEXT;

ALTER TABLE public.campaigns
  ADD CONSTRAINT campaigns_countdown_colors_distinct CHECK (
    countdown_bg_color IS NULL
    OR countdown_text_color IS NULL
    OR countdown_bg_color <> countdown_text_color
  );

COMMENT ON COLUMN public.campaigns.countdown_bg_color IS 'Nombre de color (ver lib/constants/color_palette.ts) para el fondo de la barra de contador. NULL = usa el default de Madcarmo (ver DEFAULT_COUNTDOWN_BG_COLOR en lib/constants/campaign_theme.ts).';
COMMENT ON COLUMN public.campaigns.countdown_text_color IS 'Nombre de color para el texto de la barra de contador. NULL = usa el default de Madcarmo. El CHECK campaigns_countdown_colors_distinct impide que coincida con countdown_bg_color.';
COMMENT ON COLUMN public.campaigns.hero_title IS 'Título libre mostrado sobre el Hero de campaña (ver campaign_hero_media). Sin contenido automático.';
COMMENT ON COLUMN public.campaigns.hero_subtitle IS 'Subtítulo libre mostrado debajo del título del Hero de campaña.';

CREATE TABLE public.campaign_hero_media (
  id          UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  campaign_id UUID NOT NULL REFERENCES public.campaigns(id) ON DELETE CASCADE,
  media_type  TEXT NOT NULL CHECK (media_type IN ('image', 'video')),
  url         TEXT NOT NULL,
  sequence    INTEGER NOT NULL DEFAULT 0,
  is_primary  BOOLEAN NOT NULL DEFAULT FALSE,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

COMMENT ON TABLE public.campaign_hero_media IS 'Imágenes/videos del Hero de una campaña (máx. 5, ver trigger campaign_hero_media_enforce_max e imposición equivalente en addCampaignHeroMedia). Sin filas para una campaña, el Home usa el Hero estático por defecto.';
COMMENT ON COLUMN public.campaign_hero_media.media_type IS '"image": siempre .webp (mismo pipeline que tshirt_images, ver lib/storage/campaign_hero_media_client.ts). "video": siempre .mp4, nunca convertido.';
COMMENT ON COLUMN public.campaign_hero_media.sequence IS 'Orden de subida/carrusel, asignado por addCampaignHeroMedia (nunca a mano).';
COMMENT ON COLUMN public.campaign_hero_media.is_primary IS 'Hero principal de la campaña (estrella en el admin). El índice único parcial campaign_hero_media_one_primary_per_campaign garantiza como máximo uno por campaña.';

CREATE INDEX ON public.campaign_hero_media (campaign_id);

CREATE UNIQUE INDEX campaign_hero_media_one_primary_per_campaign
  ON public.campaign_hero_media (campaign_id)
  WHERE is_primary;

-- Respaldo a nivel de BD del límite de 5 Heroes por campaña (la validación
-- principal vive en addCampaignHeroMedia, lib/services/campaign_hero_media_service.ts,
-- que consulta el conteo antes de insertar; este trigger solo cubre el caso
-- de una escritura concurrente que se salte esa capa de aplicación).
CREATE FUNCTION public.campaign_hero_media_enforce_max()
RETURNS TRIGGER AS $$
BEGIN
  IF (SELECT COUNT(*) FROM public.campaign_hero_media WHERE campaign_id = NEW.campaign_id) >= 5 THEN
    RAISE EXCEPTION 'Una campaña no puede tener más de 5 Heroes' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER campaign_hero_media_enforce_max_trigger
BEFORE INSERT ON public.campaign_hero_media
FOR EACH ROW
EXECUTE FUNCTION public.campaign_hero_media_enforce_max();

ALTER TABLE public.campaign_hero_media ENABLE ROW LEVEL SECURITY;

-- El Home necesita leer el Hero de la campaña activa sin autenticación,
-- igual que "anyone can view campaigns" en 20260810000000_campaigns.sql.
CREATE POLICY "anyone can view campaign hero media"
  ON public.campaign_hero_media FOR SELECT
  USING (true);

CREATE POLICY "admin manages all campaign hero media"
  ON public.campaign_hero_media FOR ALL
  USING (public.is_admin());

COMMIT;
