-- ============================================================
-- Migration: Imagen secundaria obligatoria — backfill de productos
-- existentes con un placeholder
-- ============================================================
-- Contexto:
--   Camisetas, Gorras y Combos ahora exigen, en la capa de aplicación (ver
--   TshirtForm/CapForm/ComboForm, createTshirtAction/createCapAction/
--   createComboAction y sus equivalentes de Carga Masiva), una segunda
--   imagen obligatoria además de la principal — usada por las tarjetas de
--   producto en toda la tienda (ProductCard/CapCard/ComboCard) para el
--   hover que muestra la imagen secundaria en vez de hacer zoom sobre la
--   principal (ver components/ui/ProductCardImage.tsx).
--
--   La estructura de imágenes NO cambia: `image`/`cap_images`/
--   `combo_images` ya son {id, <producto>_id, url, sequence}, y `sequence`
--   ya es la única señal de orden (0 = principal, 1 = secundaria, 2+ =
--   adicionales) — no existe ni hace falta una columna
--   is_main/is_secondary nueva, así que esta migración no altera ningún
--   esquema, solo hace un backfill de datos.
--
--   Los productos creados ANTES de este cambio (todos datos de prueba,
--   según el negocio) solo tienen su imagen principal (sequence 0). Se les
--   asigna automáticamente un placeholder como imagen secundaria
--   (sequence 1) para que queden consistentes con la nueva regla sin
--   depender de conseguir imágenes reales para cada uno.
--
-- Alcance:
--   Para cada tshirt/cap/combo que NO tenga ya una imagen en sequence >= 1,
--   inserta una fila con url = '/images/placeholder-product.png' (archivo
--   estático de /public, el mismo que ya se usa como fallback de imagen
--   principal en toda la tienda — ver ProductGrid.tsx/CapGrid.tsx/
--   ComboGrid.tsx) y sequence = 1.
--
-- No incluido a propósito:
--   - Sin CHECK/constraint de "al menos 2 imágenes" a nivel de esquema: la
--     imagen principal ya se sube a Storage y se inserta en un segundo paso
--     después de crear la fila del producto (ver createTshirtAction et
--     al.), así que un producto pasa por un instante intermedio sin ninguna
--     imagen — un CHECK a nivel de fila no puede expresar esa secuencia de
--     pasos. La obligatoriedad de la imagen secundaria se aplica en el
--     formulario y en la Server Action, igual que la principal siempre se
--     aplicó (mismo criterio documentado en migraciones anteriores para
--     "al menos 1 categoría/etiqueta").
--   - No reemplaza ni reordena imágenes existentes: un producto que ya
--     tenga 2+ imágenes (sequence 0 y 1 ya ocupados) no se toca.
-- ============================================================

BEGIN;

INSERT INTO public.image (tshirt_id, url, sequence)
SELECT t.id, '/images/placeholder-product.png', 1
FROM public.tshirt t
WHERE NOT EXISTS (
  SELECT 1 FROM public.image i WHERE i.tshirt_id = t.id AND i.sequence >= 1
);

INSERT INTO public.cap_images (cap_id, url, sequence)
SELECT c.id, '/images/placeholder-product.png', 1
FROM public.cap c
WHERE NOT EXISTS (
  SELECT 1 FROM public.cap_images ci WHERE ci.cap_id = c.id AND ci.sequence >= 1
);

INSERT INTO public.combo_images (combo_id, url, sequence)
SELECT co.id, '/images/placeholder-product.png', 1
FROM public.combo co
WHERE NOT EXISTS (
  SELECT 1 FROM public.combo_images cio WHERE cio.combo_id = co.id AND cio.sequence >= 1
);

COMMIT;
