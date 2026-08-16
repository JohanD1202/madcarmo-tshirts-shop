-- ============================================================
-- Migration: nuevo tipo de producto — Gorras (public.cap)
-- ============================================================
-- Contexto:
--   Primer paso de un segundo tipo de producto (Gorras), separado de
--   `tshirt`. Esta migración SOLO crea la base de datos y dejarla lista
--   para que la capa de aplicación (datasource/repositorio/servicio, ver
--   lib/services/caps_service.ts) y más adelante el CRUD de Admin se
--   construyan encima. NO se implementa todavía el CRUD administrativo de
--   gorras (creación/edición/eliminación/gestión de imágenes desde el
--   panel) — eso queda para una tarea posterior, ver AGENTS.md/tarea.
--
-- Alcance:
--   1. `cap`: tabla principal, 100% nueva (a diferencia de `tshirt`, que es
--      drift sin migración de creación en este repo — ver comentarios en
--      20260730000000_tshirt_reference_auto_generation.sql). Como no existe
--      dato previo, el esquema se declara completo desde el día uno (NOT
--      NULL/UNIQUE donde corresponde) sin backfill: no hace falta la
--      evolución incremental que sí necesitó `tshirt`.
--      Columnas pedidas: name, price, description, created_at, is_visible,
--      slug, meta_title, meta_description, seo_auto, display_order,
--      reference. A propósito NO incluye category_id/tag_id ni relaciones
--      many-to-many con categories/tags: el alcance de "Gorras" pedido no
--      las incluye todavía. Género SÍ es obligatorio desde esta misma
--      migración (ver punto 2 abajo) — el negocio pidió explícitamente que
--      toda gorra pertenezca a un género, igual que toda camiseta.
--   2. `gender_id`: FK obligatoria (NOT NULL) a `public.genders` — LA MISMA
--      tabla de catálogo que ya usa `tshirt_genders` (creada en
--      20260729000000_tshirt_categories_genders_many_to_many.sql), reutilizada
--      tal cual: esta migración no crea ninguna tabla de géneros nueva ni
--      duplica sus 4 filas (hombre/mujer/niños/unisex).
--      A propósito NO es una tabla puente many-to-many como
--      `tshirt_genders`: el negocio pidió una relación obligatoria, un único
--      género por gorra, así que una columna `gender_id UUID NOT NULL
--      REFERENCES genders(id)` directa sobre `cap` es lo que realmente
--      garantiza "no debe ser posible crear una gorra sin género" a nivel de
--      base de datos — un INSERT sin gender_id (o con un id inexistente en
--      `genders`) falla siempre, sin depender de que la capa de aplicación
--      lo valide. Esto además es exactamente cómo `tshirt` mismo empezó
--      (columna `gender` NOT NULL, ver
--      20260727000000_tshirt_gender_slug_visibility.sql) antes de evolucionar
--      a multi-selección; si Gorras necesita selección múltiple más
--      adelante, esa evolución es una migración futura análoga a
--      20260729000000, no algo que haya que anticipar aquí.
--      Sin DEFAULT a propósito (a diferencia del `gender` original de
--      tshirt, que sí tenía DEFAULT 'unisex' porque debía backfillear filas
--      ya existentes): `cap` arranca vacía, así que no hay nada que
--      backfillear, y no tener DEFAULT obliga a que quien cree una gorra
--      (el futuro CRUD de Admin) elija el género explícitamente en vez de
--      heredar uno silencioso.
--      `ON DELETE RESTRICT` (no CASCADE, a diferencia de
--      `tshirt_genders.gender_id`): borrar un género nunca debe borrar en
--      cascada gorras completas — si algún género llegara a tener gorras
--      asociadas, el DELETE sobre `genders` falla en vez de arrastrar
--      productos. `tshirt_genders` puede usar CASCADE porque ahí borrar la
--      fila puente solo quita una etiqueta de género de la camiseta (que
--      sigue existiendo); acá `gender_id` es una columna del propio `cap`,
--      así que CASCADE borraría la gorra entera.
--   3. `reference`: mismo mecanismo que tshirt.reference (secuencia propia
--      `cap_reference_seq` + trigger BEFORE INSERT que la asigna siempre,
--      ignorando cualquier valor entrante, + trigger BEFORE UPDATE que la
--      bloquea) — ver 20260730000000_tshirt_reference_auto_generation.sql
--      para el razonamiento completo. Prefijo distinto ("MDCG-0001") para
--      que nunca colisione con una referencia de camiseta ("MDC-0001") y
--      quede identificable a simple vista como gorra.
--   4. `cap_variants`: representa la talla, pero a propósito NO es una copia
--      de `tshirt_variants` — sin columna `color` (las gorras no tienen
--      color todavía) y sin ningún otro atributo que no se haya pedido. Solo
--      `(id, cap_id, size, available)`. `size` tiene un CHECK restringido a
--      ('U') hoy, con el mismo mecanismo de evolución que ya usó
--      tshirt_variants.size para sumar 'XS' (ver
--      20260826000000_tshirt_variants_add_xs_size.sql): en el futuro, sumar
--      otra talla es un ALTER de ese CHECK, no un rediseño de tabla. UNIQUE
--      (cap_id, size) evita variantes duplicadas para la misma gorra (nunca
--      impuesto a nivel de base para tshirt_variants, que sí puede repetir
--      color+talla en teoría; acá se agrega porque es una tabla nueva sin
--      ese riesgo heredado).
--   5. `cap_images`: mismo funcionamiento que la tabla `image` de camisetas
--      (múltiples imágenes, `sequence` para el orden / la imagen principal
--      = sequence 0, ver setMainTshirtImage en tshirts_repository_impl.ts).
--      Se crea como tabla propia en vez de agregarle una columna `cap_id`
--      nullable a `image`: `image` es drift (nunca tuvo una migración de
--      creación ni políticas RLS versionadas en este repo — ver comentario
--      en 20260730000000), así que no hay forma de confirmar desde acá su
--      NOT NULL real sobre tshirt_id ni sus políticas actuales; alterarla a
--      ciegas arriesgaría romper las imágenes de camisetas ya en producción.
--      La infraestructura de STORAGE (bucket "images", conversión a webp,
--      límites de tamaño — ver lib/storage/image_constraints.ts) SÍ se
--      reutiliza tal cual para gorras (mismo bucket, prefijo de ruta
--      distinto "caps/<id>/..." en vez de "tshirts/<id>/..."): las políticas
--      de storage.objects ya existentes solo filtran por bucket_id, no por
--      ruta, así que cubren objetos de gorras sin ningún cambio.
--   6. RLS: `cap`/`cap_variants`/`cap_images` son tablas nuevas (no drift),
--      así que sí llevan políticas versionadas desde el día uno — mismo
--      patrón que `genders`/`tshirt_categories`/`tshirt_genders` en
--      20260729000000_tshirt_categories_genders_many_to_many.sql: lectura
--      pública total (`USING (TRUE)`) y escritura solo admin
--      (`public.is_admin()`). El filtro real de "solo gorras visibles" para
--      el storefront público se aplica en la capa de servicio (mismo
--      criterio que tshirt.is_visible), no en RLS. `genders` ya tiene su
--      propia policy de lectura pública desde 20260729000000 — no hace
--      falta ninguna policy nueva ahí para que `cap.gender_id` funcione.
--
-- No incluido a propósito (ver tarea — CRUD posterior):
--   - Nada de category_id/tag_id para gorras (gender_id SÍ se incluye, ver
--     punto 2 arriba).
--   - Ninguna Server Action ni componente de Admin.
--   - Ninguna fila de datos (tabla vacía tras esta migración).
--   - No se toca `tshirt`, `tshirt_variants`, `image`, `genders`,
--     `tshirt_genders`, `orders`, `order_items`, `favorites` ni ninguna
--     tabla existente — `genders` solo se referencia desde una FK nueva,
--     nunca se altera.
-- ============================================================

BEGIN;

CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- ============================================================
-- 1. CAP — tabla principal
-- ============================================================
CREATE TABLE public.cap (
  id                UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  name              TEXT NOT NULL,
  slug              TEXT NOT NULL,
  reference         TEXT NOT NULL,
  price             NUMERIC(10, 2) NOT NULL CHECK (price > 0),
  description       TEXT NOT NULL DEFAULT '',
  is_visible        BOOLEAN NOT NULL DEFAULT TRUE,
  meta_title        TEXT,
  meta_description  TEXT,
  seo_auto          BOOLEAN NOT NULL DEFAULT TRUE,
  display_order     INTEGER NOT NULL DEFAULT 0,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  -- Género obligatorio: reutiliza public.genders tal cual (ver punto 2 del
  -- contexto arriba), sin DEFAULT — no hay filas previas que backfillear, y
  -- sin DEFAULT obliga a elegirlo explícitamente al crear. ON DELETE
  -- RESTRICT (no CASCADE): borrar un género nunca debe borrar gorras.
  gender_id         UUID NOT NULL REFERENCES public.genders(id) ON DELETE RESTRICT,
  CONSTRAINT cap_slug_key UNIQUE (slug),
  CONSTRAINT cap_reference_key UNIQUE (reference)
);

COMMENT ON TABLE public.cap IS 'Gorras: segundo tipo de producto, independiente de tshirt. Sin categorías/etiquetas ni CRUD de Admin todavía (ver 20260827000000_caps_product_type.sql). Género obligatorio desde el día uno (gender_id).';
COMMENT ON COLUMN public.cap.slug IS 'Slug único para la futura ficha pública /gorras/<slug>. Mismo contrato que tshirt.slug.';
COMMENT ON COLUMN public.cap.reference IS 'Identificador corto autogenerado (MDCG-0001...), gestionado exclusivamente por el sistema. Nunca editable (ver triggers set_cap_reference / prevent_cap_reference_change) ni reutilizable (respaldado por cap_reference_seq, que nunca retrocede ni repite un valor). Mismo contrato que tshirt.reference.';
COMMENT ON COLUMN public.cap.is_visible IS 'Visibilidad manual de la gorra individual. Mismo contrato que tshirt.is_visible: el storefront público solo debe listar cap.is_visible = true (aplicado en la capa de servicio, no en RLS).';
COMMENT ON COLUMN public.cap.seo_auto IS 'Si es TRUE, slug/meta_title/meta_description se regeneran automáticamente desde name. Mismo contrato que tshirt.seo_auto.';
COMMENT ON COLUMN public.cap.display_order IS 'Orden manual del catálogo de gorras (futuro drag & drop en Admin, mismo mecanismo que tshirt.display_order).';
COMMENT ON COLUMN public.cap.gender_id IS 'Género obligatorio de la gorra (FK a public.genders, la misma tabla que usa tshirt_genders — no duplicada). A diferencia de tshirt (many-to-many vía tshirt_genders), acá es un único género NOT NULL: una gorra no puede existir sin género. ON DELETE RESTRICT: un género con gorras asociadas no se puede borrar.';

CREATE INDEX cap_is_visible_idx ON public.cap (is_visible);
CREATE INDEX cap_gender_id_idx ON public.cap (gender_id);

-- ------------------------------------------------------------
-- Referencia autogenerada (mismo mecanismo que tshirt.reference, ver
-- 20260730000000_tshirt_reference_auto_generation.sql)
-- ------------------------------------------------------------
CREATE SEQUENCE public.cap_reference_seq;

CREATE OR REPLACE FUNCTION public.set_cap_reference()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  NEW.reference := 'MDCG-' || lpad(nextval('public.cap_reference_seq')::text, 4, '0');
  RETURN NEW;
END;
$$;

CREATE TRIGGER cap_set_reference
BEFORE INSERT ON public.cap
FOR EACH ROW
EXECUTE FUNCTION public.set_cap_reference();

CREATE OR REPLACE FUNCTION public.prevent_cap_reference_change()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.reference IS DISTINCT FROM OLD.reference THEN
    RAISE EXCEPTION 'cap.reference no es editable: es generada y administrada exclusivamente por el sistema';
  END IF;

  RETURN NEW;
END;
$$;

CREATE TRIGGER cap_prevent_reference_change
BEFORE UPDATE ON public.cap
FOR EACH ROW
EXECUTE FUNCTION public.prevent_cap_reference_change();


-- ============================================================
-- 2. CAP_VARIANTS — talla (sin color: ver contexto arriba)
-- ============================================================
CREATE TABLE public.cap_variants (
  id         UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  cap_id     UUID NOT NULL REFERENCES public.cap(id) ON DELETE CASCADE,
  size       TEXT NOT NULL DEFAULT 'U' CHECK (size IN ('U')),
  available  BOOLEAN NOT NULL DEFAULT TRUE,
  CONSTRAINT cap_variants_cap_id_size_key UNIQUE (cap_id, size)
);

COMMENT ON TABLE public.cap_variants IS 'Talla de una gorra. A propósito sin columna color (ver contexto en 20260827000000_caps_product_type.sql). Talla única hoy (U); el CHECK de size se extiende con un ALTER, igual que tshirt_variants.size en 20260826000000_tshirt_variants_add_xs_size.sql.';

CREATE INDEX cap_variants_cap_id_idx ON public.cap_variants (cap_id);


-- ============================================================
-- 3. CAP_IMAGES — mismo funcionamiento que la tabla `image` de camisetas
-- ============================================================
CREATE TABLE public.cap_images (
  id        UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  cap_id    UUID NOT NULL REFERENCES public.cap(id) ON DELETE CASCADE,
  url       TEXT NOT NULL,
  sequence  INTEGER NOT NULL DEFAULT 0
);

COMMENT ON TABLE public.cap_images IS 'Imágenes de una gorra (múltiples, ordenadas por sequence; sequence = 0 es la imagen principal). Mismo funcionamiento que la tabla `image` de camisetas y mismo bucket de Storage ("images", prefijo "caps/<id>/..."), pero en tabla propia por ser `image` una tabla drift sin forma de confirmar su esquema real (ver contexto arriba).';

CREATE INDEX cap_images_cap_id_idx ON public.cap_images (cap_id);


-- ============================================================
-- 4. RLS — mismo patrón que genders/tshirt_categories/tshirt_genders
--    (20260729000000_tshirt_categories_genders_many_to_many.sql)
-- ============================================================
ALTER TABLE public.cap          ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cap_variants ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cap_images   ENABLE ROW LEVEL SECURITY;

CREATE POLICY "anyone can view cap"
  ON public.cap FOR SELECT
  USING (TRUE);

CREATE POLICY "only admin manages cap"
  ON public.cap FOR ALL
  USING (public.is_admin());

CREATE POLICY "anyone can view cap_variants"
  ON public.cap_variants FOR SELECT
  USING (TRUE);

CREATE POLICY "only admin manages cap_variants"
  ON public.cap_variants FOR ALL
  USING (public.is_admin());

CREATE POLICY "anyone can view cap_images"
  ON public.cap_images FOR SELECT
  USING (TRUE);

CREATE POLICY "only admin manages cap_images"
  ON public.cap_images FOR ALL
  USING (public.is_admin());

COMMIT;
