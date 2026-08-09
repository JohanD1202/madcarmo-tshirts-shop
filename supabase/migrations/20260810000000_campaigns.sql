-- ============================================================
-- Campañas (Navidad, Halloween, Black Friday, etc.)
--
-- Contexto:
--   Promociones (public.promotions) ya permite aplicar descuentos a
--   productos/colecciones/etiquetas de forma independiente del tiempo. Esta
--   migración añade el concepto de "campaña" como contexto opcional al que
--   pueden pertenecer las promociones, y como fuente mínima de contenido
--   dinámico para el Home (ver getActiveCampaign en
--   lib/services/campaigns_service.ts).
--
-- Diseño:
--   1. public.campaigns: una fila por campaña concreta (ej. "Navidad 2026").
--      `campaign_type` es un CHECK con la lista predefinida de tipos, igual
--      que `promotions.discount_type` — no se crea una tabla lookup aparte
--      porque el catálogo es fijo y pequeño.
--   2. Estado (programada/activa/finalizada) NO se almacena: se deriva de
--      starts_at/ends_at contra NOW(), igual que isPromotionInEffect() para
--      promociones. Así el admin nunca "activa" nada a mano.
--   3. Regla "solo una campaña activa a la vez": se garantiza a nivel de
--      base de datos con un EXCLUDE USING gist sobre el rango
--      [starts_at, ends_at] — dos campañas cuyos rangos se solapen no
--      pueden coexistir, así que como mucho una cubre cualquier instante
--      dado. Requiere la extensión btree_gist (para operadores GiST sobre
--      UUID/TIMESTAMPTZ).
--   4. promotions.campaign_id: FK NULLABLE con ON DELETE SET NULL. Las
--      promociones existentes (o nuevas) sin campaña siguen funcionando
--      exactamente igual que hoy; borrar una campaña nunca borra ni rompe
--      sus promociones, solo las desasocia.
--
-- No incluido a propósito (fuera de alcance de esta etapa):
--   - Envío de emails / newsletters.
--   - Theming visual del Home (colores, banners, countdowns).
--   - Tabla lookup de tipos de campaña (se usa CHECK, ver arriba).
-- ============================================================

BEGIN;

CREATE EXTENSION IF NOT EXISTS btree_gist;

CREATE TABLE public.campaigns (
  id            UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  name          TEXT NOT NULL,
  campaign_type TEXT NOT NULL CHECK (campaign_type IN (
    'navidad',
    'ano_nuevo',
    'ano_viejo',
    'reyes_magos',
    'san_valentin',
    'dia_de_la_madre',
    'dia_del_padre',
    'dia_de_la_independencia',
    'partido_de_colombia',
    'halloween',
    'black_friday',
    'cyberlunes',
    'otro'
  )),
  starts_at     TIMESTAMPTZ NOT NULL,
  ends_at       TIMESTAMPTZ NOT NULL,
  home_message  TEXT,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT campaigns_dates_valid CHECK (ends_at > starts_at),
  CONSTRAINT campaigns_no_overlap EXCLUDE USING gist (
    tstzrange(starts_at, ends_at, '[]') WITH &&
  )
);

COMMENT ON TABLE public.campaigns IS 'Campañas temáticas (Navidad, Halloween, Black Friday, etc.). Estado programada/activa/finalizada se deriva de starts_at/ends_at, no se almacena. El constraint campaigns_no_overlap garantiza que nunca haya dos campañas activas al mismo tiempo.';
COMMENT ON COLUMN public.campaigns.campaign_type IS 'Tipo predefinido (ver CAMPAIGN_TYPE_OPTIONS en lib/constants/campaign_types.ts). "otro" permite nombre completamente libre en `name`.';
COMMENT ON COLUMN public.campaigns.home_message IS 'Texto opcional a mostrar en el Home mientras la campaña está activa. Si es NULL, el Home usa la etiqueta del tipo (o el nombre de la campaña si el tipo es "otro").';
COMMENT ON CONSTRAINT campaigns_no_overlap ON public.campaigns IS 'Evita solapamiento de fechas entre campañas: garantiza que como máximo una campaña cubra cualquier instante dado.';

CREATE TRIGGER set_campaigns_updated_at
BEFORE UPDATE ON public.campaigns
FOR EACH ROW
EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.promotions
  ADD COLUMN campaign_id UUID REFERENCES public.campaigns(id) ON DELETE SET NULL;

CREATE INDEX ON public.promotions (campaign_id);

COMMENT ON COLUMN public.promotions.campaign_id IS 'Campaña a la que pertenece esta promoción (opcional). Las promociones sin campaign_id siguen funcionando de forma completamente independiente, igual que antes de esta migración.';

ALTER TABLE public.campaigns ENABLE ROW LEVEL SECURITY;

-- El Home necesita leer la campaña activa sin autenticación; los datos
-- (nombre, tipo, fechas, mensaje) no son sensibles, igual que categories/tags.
CREATE POLICY "anyone can view campaigns"
  ON public.campaigns FOR SELECT
  USING (true);

CREATE POLICY "admin manages all campaigns"
  ON public.campaigns FOR ALL
  USING (public.is_admin());

COMMIT;
