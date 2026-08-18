-- ============================================================
-- Migration: nuevo tipo de producto — Combos (public.combo)
-- ============================================================
-- Contexto:
--   Tercer tipo de producto, después de Camisetas (tshirt) y Gorras (cap):
--   un Combo agrupa una o varias camisetas y/o gorras, con su propia
--   referencia, precio, SEO e imágenes — independiente de los productos que
--   contiene. Esta migración SOLO crea la base de datos (tablas,
--   relaciones, FKs, índices, constraints, RLS) y la deja lista para que la
--   capa de aplicación (datasource/repositorio/servicio) y el CRUD de
--   Admin se construyan encima en una tarea posterior — mismo alcance
--   deliberadamente acotado que tuvo 20260827000000_caps_product_type.sql
--   para Gorras: NO se implementa Server Action, componente de Admin, ruta
--   pública, soporte de carrito/checkout/order_items, ni ninguna fila de
--   datos (todas las tablas quedan vacías tras esta migración).
--
--   Esquema revisado antes de escribir esto (para no romper nada
--   existente ni duplicar mecanismos ya resueltos):
--     - public.tshirt / public.tshirt_variants: drift, sin migración de
--       creación versionada (ver comentarios en
--       20260730000000_tshirt_reference_auto_generation.sql). tshirt.id es
--       la FK real y estable a la que sí se puede apuntar con seguridad;
--       tshirt_variants (color+talla) NO se toca ni se referencia — un
--       Combo fija una única talla para TODAS sus camisetas (ver punto 3
--       abajo), no una variante color+talla específica por camiseta.
--     - public.cap / public.cap_variants / public.cap_images: tablas
--       nuevas y completas (creadas en 20260827000000), mismo patrón de
--       reference/RLS que se reutiliza acá tal cual.
--     - public.image / public.cap_images: cada tipo de producto tiene su
--       propia tabla de imágenes (nunca una tabla `image` polimórfica
--       compartida) — un Combo sigue exactamente ese mismo criterio con
--       `combo_images` en vez de reutilizar `image`/`cap_images`.
--     - public.order_items: soporta product_type ('tshirt'|'cap') sin FK
--       dura hacia el producto (ver 20260828000004_order_items_product_type.sql)
--       — a propósito NO se agrega 'combo' a ese CHECK ni se toca
--       order_items en esta migración: Combos no participa todavía del
--       carrito/checkout, así que no hay ningún pedido que pueda
--       necesitar guardar una línea de tipo combo.
--     - public.favorites / category_tags / tshirt_categories / tshirt_tags
--       / cap_categories / cap_tags: no se tocan — Combos no participa de
--       Colecciones, Etiquetas ni Favoritos en este alcance.
--     - public.is_admin(): función ya existente (ver
--       20260706000001_unify_admin_authorization.sql), reutilizada tal
--       cual para las policies de escritura — no se crea ninguna función
--       de autorización nueva.
--
-- Alcance:
--   1. `combo`: tabla principal, 100% nueva. Mismas columnas/contratos que
--      ya usan tshirt/cap donde aplica (name, slug, price, description,
--      is_visible, meta_title, meta_description, seo_auto, display_order,
--      created_at) — ver comentarios columna por columna más abajo.
--      Adicionalmente:
--        - `size`: talla única que aplica a TODAS las camisetas incluidas
--          en el Combo (ver punto 3 más abajo sobre por qué vive acá y no
--          repetida en cada item). NULLABLE a propósito: un Combo compuesto
--          únicamente por gorras no tiene ninguna camiseta a la que
--          aplicarle una talla, así que no tiene sentido forzar un valor.
--          Cuando sí tiene valor, un CHECK lo restringe al mismo dominio
--          que ya usa tshirt_variants.size (XS/S/M/L/XL/XXL, ver
--          20260826000000_tshirt_variants_add_xs_size.sql) para que nunca
--          pueda quedar un valor inventado que no exista como variante real
--          de ninguna camiseta.
--   2. `reference`: mismo mecanismo exacto que tshirt.reference/cap.reference
--      (secuencia propia `combo_reference_seq` + trigger BEFORE INSERT que
--      la asigna siempre desde la secuencia, ignorando cualquier valor
--      entrante, + trigger BEFORE UPDATE que la bloquea por completo) — ver
--      20260730000000_tshirt_reference_auto_generation.sql para el
--      razonamiento completo, que aplica acá sin cambios: nunca editable,
--      nunca reutilizable (la secuencia nunca retrocede ni repite un
--      valor), nunca elegible por el cliente ni siquiera al crear.
--      Formato `COMBO-MDC-0001`: prefijo `COMBO-` propio (nunca colisiona
--      con `MDC-0001` de camiseta ni `MDCG-0001` de gorra, identificable a
--      simple vista) sobre una secuencia 100% independiente de
--      tshirt_reference_seq/cap_reference_seq — un Combo nunca reutiliza ni
--      deriva la referencia de los productos individuales que contiene,
--      esos conservan la suya sin ningún cambio.
--   3. `combo_tshirt_items` / `combo_cap_items`: dos tablas puente propias
--      (no una única tabla polimórfica `combo_items` con columnas
--      nullable) — mismo criterio que ya separa cap_variants de
--      tshirt_variants: cada tipo de producto tiene su propia relación,
--      con FKs directas y NOT NULL (nunca una columna "product_id +
--      product_type" genérica que dependa de un CHECK cruzado para saber
--      contra qué tabla resolver). Cada fila = un producto + cuánta
--      cantidad de ese producto lleva el Combo (UNIQUE por combo, así que
--      "2 camisetas del mismo diseño" es UNA fila con quantity = 2, no dos
--      filas repetidas).
--        - `combo_tshirt_items`: SIN columna `size` propia — la talla es
--          la de `combo.size` (punto 1), un único valor por Combo que
--          aplica a todas sus camisetas por definición. Duplicarla en cada
--          fila (una copia por item) obligaría a mantenerla sincronizada
--          con un trigger para que nunca pudiera divergir del valor del
--          Combo; no duplicarla la hace imposible de desincronizar porque
--          solo existe en un lugar — la garantía más fuerte posible de
--          "una única talla para todas las camisetas del Combo".
--        - `combo_cap_items`: sin columna de talla: toda gorra ya tiene
--          una única variante 'U' en cap_variants (ver
--          20260827000000_caps_product_type.sql) — no hay nada que elegir
--          ni que guardar acá, igual que CapPurchasePanel no ofrece
--          selector de talla para gorras.
--      `tshirt_id`/`cap_id` con ON DELETE RESTRICT (no CASCADE, a
--      diferencia de favorites.tshirt_id -> tshirt ON DELETE CASCADE): un
--      Combo es un producto vendido a un precio fijo por una composición
--      específica — si se permitiera CASCADE, borrar una camiseta común a
--      varios Combos los dejaría silenciosamente incompletos (menos
--      unidades de las que su precio y su nombre siguen prometiendo) sin
--      que nadie lo note. RESTRICT obliga a resolverlo explícitamente
--      (quitar el item del Combo, o borrar el Combo entero) antes de poder
--      borrar la camiseta o la gorra — ningún Combo puede quedar huérfano
--      de un producto que ya no existe.
--   4. `combo_images`: mismo funcionamiento que `cap_images` (múltiples
--      imágenes, `sequence` para el orden / la imagen principal =
--      sequence 0). Reutiliza la infraestructura de Storage EXISTENTE sin
--      ningún cambio: mismo bucket "images", prefijo de ruta propio
--      "combos/<id>/..." (igual patrón que "tshirts/<id>/..." y
--      "caps/<id>/...") — las políticas de storage.objects ya vigentes
--      (ver 20260722000001_storage_images_admin_delete_policies.sql) solo
--      filtran por bucket_id, nunca por ruta, así que ya cubren objetos de
--      Combos sin necesidad de ninguna policy nueva.
--   5. RLS: las 4 tablas son nuevas, así que llevan políticas versionadas
--      desde el día uno — mismo patrón exacto que cap/cap_variants/
--      cap_images: lectura pública total (`USING (TRUE)`) y escritura solo
--      admin (`public.is_admin()`). El filtro real de "solo Combos
--      visibles" para el storefront público se aplica en la capa de
--      servicio (mismo criterio que tshirt.is_visible/cap.is_visible), no
--      en RLS.
--
-- No incluido a propósito (queda para la tarea de CRUD/UI posterior):
--   - Ninguna Server Action, componente de Admin ni ruta pública.
--   - Ninguna fila de datos (las 4 tablas quedan vacías tras esta
--     migración).
--   - Sin soporte de carrito/checkout/order_items para Combos (no se toca
--     order_items.product_type ni ninguna función de checkout).
--   - Sin Categorías/Etiquetas/Favoritos/Promociones para Combos.
--   - Sin validación de "el Combo debe tener al menos un item": requiere
--     lógica cruzada entre `combo` y las tablas puente que, siguiendo el
--     mismo criterio que ya usa el resto del esquema (ver comentario de
--     order_items sobre por qué variant_id no tiene FK: "la integridad se
--     garantiza en el momento de la inserción, no con constraints de
--     esquema"), corresponde validar en la capa de aplicación cuando se
--     construya el CRUD — un trigger que bloqueara el INSERT de `combo`
--     antes de que existan sus items sería además imposible de satisfacer
--     en un flujo de creación típico (crear el Combo, después agregarle
--     items).
--   - Sin cálculo automático de `combo.price` a partir de los items: el
--     precio del Combo es un valor propio e independiente, igual que
--     tshirt.price/cap.price.
--   - No se toca `tshirt`, `tshirt_variants`, `cap`, `cap_variants`,
--     `cap_images`, `image`, `genders`, `categories`, `tags`, `orders`,
--     `order_items`, `favorites`, `promotions` ni ninguna tabla existente.
-- ============================================================

BEGIN;

CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- ============================================================
-- 1. COMBO — tabla principal
-- ============================================================
CREATE TABLE public.combo (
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
  -- Talla única aplicada a TODAS las camisetas del Combo (ver contexto
  -- arriba) — NULL solo válido para un Combo sin ninguna camiseta
  -- (compuesto únicamente por gorras).
  size              TEXT,
  CONSTRAINT combo_slug_key UNIQUE (slug),
  CONSTRAINT combo_reference_key UNIQUE (reference),
  CONSTRAINT combo_size_check CHECK (size IS NULL OR size IN ('XS', 'S', 'M', 'L', 'XL', 'XXL'))
);

COMMENT ON TABLE public.combo IS 'Combos: tercer tipo de producto, agrupa una o varias camisetas y/o gorras bajo un precio, referencia e imágenes propias. Sin CRUD de Admin ni soporte de carrito/checkout todavía (ver 20260829000000_combos.sql).';
COMMENT ON COLUMN public.combo.slug IS 'Slug único para la futura ficha pública /combos/<slug> (o la ruta que se defina en la tarea de UI). Mismo contrato que tshirt.slug/cap.slug.';
COMMENT ON COLUMN public.combo.reference IS 'Identificador corto autogenerado (COMBO-MDC-0001...), gestionado exclusivamente por el sistema. Nunca editable (ver triggers set_combo_reference / prevent_combo_reference_change) ni reutilizable (respaldado por combo_reference_seq, que nunca retrocede ni repite un valor). Independiente de las referencias de los productos que contiene (tshirt.reference / cap.reference no se tocan). Mismo contrato que tshirt.reference/cap.reference.';
COMMENT ON COLUMN public.combo.is_visible IS 'Visibilidad manual del Combo. Mismo contrato que tshirt.is_visible/cap.is_visible: el storefront público solo debe listar combo.is_visible = true (aplicado en la capa de servicio, no en RLS).';
COMMENT ON COLUMN public.combo.seo_auto IS 'Si es TRUE, slug/meta_title/meta_description se regeneran automáticamente desde name. Mismo contrato que tshirt.seo_auto/cap.seo_auto.';
COMMENT ON COLUMN public.combo.display_order IS 'Orden manual del catálogo de Combos (futuro drag & drop en Admin, mismo mecanismo que tshirt.display_order/cap.display_order).';
COMMENT ON COLUMN public.combo.size IS 'Talla única (XS/S/M/L/XL/XXL) aplicada a TODAS las camisetas incluidas en este Combo — ver combo_tshirt_items, que a propósito NO repite esta columna por fila (una sola fuente de verdad, imposible de desincronizar). NULL si el Combo no incluye ninguna camiseta. Las gorras del Combo siempre usan la talla universal U (ver cap_variants), sin relación con esta columna.';

CREATE INDEX combo_is_visible_idx ON public.combo (is_visible);

-- ------------------------------------------------------------
-- Referencia autogenerada (mismo mecanismo que tshirt.reference/
-- cap.reference, ver 20260730000000_tshirt_reference_auto_generation.sql)
-- ------------------------------------------------------------
CREATE SEQUENCE public.combo_reference_seq;

CREATE OR REPLACE FUNCTION public.set_combo_reference()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  NEW.reference := 'COMBO-MDC-' || lpad(nextval('public.combo_reference_seq')::text, 4, '0');
  RETURN NEW;
END;
$$;

CREATE TRIGGER combo_set_reference
BEFORE INSERT ON public.combo
FOR EACH ROW
EXECUTE FUNCTION public.set_combo_reference();

CREATE OR REPLACE FUNCTION public.prevent_combo_reference_change()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.reference IS DISTINCT FROM OLD.reference THEN
    RAISE EXCEPTION 'combo.reference no es editable: es generada y administrada exclusivamente por el sistema';
  END IF;

  RETURN NEW;
END;
$$;

CREATE TRIGGER combo_prevent_reference_change
BEFORE UPDATE ON public.combo
FOR EACH ROW
EXECUTE FUNCTION public.prevent_combo_reference_change();


-- ============================================================
-- 2. COMBO_TSHIRT_ITEMS — qué camisetas y cuántas unidades
-- ============================================================
CREATE TABLE public.combo_tshirt_items (
  id         UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  combo_id   UUID NOT NULL REFERENCES public.combo(id) ON DELETE CASCADE,
  -- RESTRICT (no CASCADE): ver contexto arriba — un Combo nunca debe
  -- quedar silenciosamente incompleto porque se borró una de sus camisetas.
  tshirt_id  UUID NOT NULL REFERENCES public.tshirt(id) ON DELETE RESTRICT,
  quantity   INTEGER NOT NULL DEFAULT 1 CHECK (quantity > 0),
  CONSTRAINT combo_tshirt_items_combo_id_tshirt_id_key UNIQUE (combo_id, tshirt_id)
);

COMMENT ON TABLE public.combo_tshirt_items IS 'Camisetas incluidas en un Combo y su cantidad. UNIQUE (combo_id, tshirt_id): la misma camiseta no puede repetirse en dos filas del mismo Combo, se ajusta quantity en su lugar. Sin columna de talla propia a propósito: todas las camisetas de un Combo comparten la talla de combo.size (ver comentario en la tabla combo). tshirt_id con ON DELETE RESTRICT: no se puede borrar una camiseta mientras siga formando parte de algún Combo.';

CREATE INDEX combo_tshirt_items_combo_id_idx ON public.combo_tshirt_items (combo_id);
CREATE INDEX combo_tshirt_items_tshirt_id_idx ON public.combo_tshirt_items (tshirt_id);


-- ============================================================
-- 3. COMBO_CAP_ITEMS — qué gorras y cuántas unidades
-- ============================================================
CREATE TABLE public.combo_cap_items (
  id        UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  combo_id  UUID NOT NULL REFERENCES public.combo(id) ON DELETE CASCADE,
  -- RESTRICT (no CASCADE): mismo criterio que combo_tshirt_items.tshirt_id.
  cap_id    UUID NOT NULL REFERENCES public.cap(id) ON DELETE RESTRICT,
  quantity  INTEGER NOT NULL DEFAULT 1 CHECK (quantity > 0),
  CONSTRAINT combo_cap_items_combo_id_cap_id_key UNIQUE (combo_id, cap_id)
);

COMMENT ON TABLE public.combo_cap_items IS 'Gorras incluidas en un Combo y su cantidad. UNIQUE (combo_id, cap_id): la misma gorra no puede repetirse en dos filas del mismo Combo, se ajusta quantity en su lugar. Sin columna de talla: toda gorra ya tiene una única variante universal U en cap_variants (ver 20260827000000_caps_product_type.sql), no hay talla que elegir ni guardar acá. cap_id con ON DELETE RESTRICT: no se puede borrar una gorra mientras siga formando parte de algún Combo.';

CREATE INDEX combo_cap_items_combo_id_idx ON public.combo_cap_items (combo_id);
CREATE INDEX combo_cap_items_cap_id_idx ON public.combo_cap_items (cap_id);


-- ============================================================
-- 4. COMBO_IMAGES — mismo funcionamiento que cap_images
-- ============================================================
CREATE TABLE public.combo_images (
  id        UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  combo_id  UUID NOT NULL REFERENCES public.combo(id) ON DELETE CASCADE,
  url       TEXT NOT NULL,
  sequence  INTEGER NOT NULL DEFAULT 0
);

COMMENT ON TABLE public.combo_images IS 'Imágenes de un Combo (múltiples, ordenadas por sequence; sequence = 0 es la imagen principal). Mismo funcionamiento que cap_images, mismo bucket de Storage ("images", prefijo "combos/<id>/..."), sin necesidad de ninguna policy de storage.objects nueva (ya filtran solo por bucket_id).';

CREATE INDEX combo_images_combo_id_idx ON public.combo_images (combo_id);


-- ============================================================
-- 5. RLS — mismo patrón que cap/cap_variants/cap_images
--    (20260827000000_caps_product_type.sql)
-- ============================================================
ALTER TABLE public.combo              ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.combo_tshirt_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.combo_cap_items    ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.combo_images       ENABLE ROW LEVEL SECURITY;

CREATE POLICY "anyone can view combo"
  ON public.combo FOR SELECT
  USING (TRUE);

CREATE POLICY "only admin manages combo"
  ON public.combo FOR ALL
  USING (public.is_admin());

CREATE POLICY "anyone can view combo_tshirt_items"
  ON public.combo_tshirt_items FOR SELECT
  USING (TRUE);

CREATE POLICY "only admin manages combo_tshirt_items"
  ON public.combo_tshirt_items FOR ALL
  USING (public.is_admin());

CREATE POLICY "anyone can view combo_cap_items"
  ON public.combo_cap_items FOR SELECT
  USING (TRUE);

CREATE POLICY "only admin manages combo_cap_items"
  ON public.combo_cap_items FOR ALL
  USING (public.is_admin());

CREATE POLICY "anyone can view combo_images"
  ON public.combo_images FOR SELECT
  USING (TRUE);

CREATE POLICY "only admin manages combo_images"
  ON public.combo_images FOR ALL
  USING (public.is_admin());

COMMIT;
