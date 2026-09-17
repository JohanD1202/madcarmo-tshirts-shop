export type Gender = {
  id: string
  slug: string
  name: string
  display_order: number
}

// Tipo(s) de producto al que aplica una Colección o Etiqueta (ver
// 20260828000000_categories_product_type.sql /
// 20260828000001_tags_product_type_and_active.sql /
// 20260831010000_category_tag_product_types_multi.sql). Selección MÚLTIPLE
// (Category.product_types/Tag.product_types: ProductType[], mínimo 1) y
// obligatoria en sus formularios de Admin — ya no existe 'both': "camisetas
// y gorras" se expresa como dos valores en el array (['tshirt', 'cap']),
// nunca como un tercer valor especial.
export type ProductType = 'tshirt' | 'cap' | 'combo'

export type Tag = {
  id: string
  name: string
  slug: string
  product_types: ProductType[]
  // Estado Activa/Inactiva (mismo contrato que Category.active): toggle
  // inmediato desde /admin/etiquetas, sin borrar la fila. Respetado también
  // en los filtros públicos de la tienda.
  active: boolean
  // Controla el orden de aparición en el dropdown del header y en los
  // filtros de tienda (ver tags_service.ts). UNIQUE en base de datos.
  display_order: number
  created_at: string
  // Solo poblado por getTagsWithCounts(); no existe como columna.
  tshirt_count?: number
  // Solo poblado por getTagsWithCounts(); no existe como columna.
  cap_count?: number
}

export type TagInsert = {
  name: string
  // Mínimo 1 (obligatorio) — ver createTag en tags_service.ts.
  product_types: ProductType[]
  // Obligatorio (a diferencia de category_ids en TshirtInsert): una
  // etiqueta debe pertenecer a >= 1 categoría, para evitar combinaciones
  // sin sentido (ej. categoría "Weed Urbano" + tag "Rock") al asignarla a
  // una camiseta. Ver category_tags en
  // 20260729000003_category_tags.sql.
  category_ids: string[]
  // Nota: display_order NO es parte del input — se asigna automáticamente
  // al final del listado (ver getNextDisplayOrder) y solo se modifica desde
  // el drag & drop de /admin/etiquetas (reorderTags), nunca a mano. slug
  // tampoco es parte del input: se genera siempre server-side desde `name`
  // (ver tags_service.ts) — el panel de Admin ya no expone ningún campo de
  // slug editable.
}

export type TagUpdate = Partial<{
  name: string
  product_types: ProductType[]
  active: boolean
  category_ids: string[]
}>

export type Tshirt = {
  id: string
  name: string
  slug: string
  // Identificador corto autogenerado por el sistema (MDC-0001...).
  // Protegido a nivel de base de datos (ver
  // supabase/migrations/20260730000000_tshirt_reference_auto_generation.sql):
  // nunca forma parte de TshirtInsert/TshirtUpdate a propósito, para que no
  // haya forma de compilar código que intente asignarlo o modificarlo.
  reference: string
  price: number
  description: string
  created_at: string
  categories: Category[]
  genders: Gender[]
  // A diferencia de categories/genders (obligatorias, >= 1), tags es
  // opcional: una camiseta puede tener cero etiquetas.
  tags: Tag[]
  is_visible: boolean
  meta_title: string | null
  meta_description: string | null
  // Si es true, slug/meta_title/meta_description se regeneran automáticamente
  // desde `name` (ver lib/services/tshirts_service.ts). Se apaga solo al
  // editar SEO manualmente desde el panel "Modificar SEO".
  seo_auto: boolean
  // Orden manual del catálogo en /admin/camisetas (drag & drop). No editable
  // directamente — solo vía reorderTshirtsSubset/moveTshirtToPosition (ver
  // lib/services/tshirts_service.ts).
  display_order: number
  // "Bajo pedido": producto que se fabrica cuando se compra. Independiente
  // de is_visible y de la lógica de stock/reservas/checkout — solo cambia el
  // texto "En Stock" -> "Bajo Pedido" en la ficha de tienda y habilita el
  // filtro homónimo en Admin. DEFAULT FALSE en base de datos (ver
  // 20260930000000_tshirt_cap_made_to_order.sql): toda camiseta existente
  // queda como antes.
  made_to_order: boolean
  image: TshirtImage[]
  tshirt_variants: TshirtVariant[]
}

export type TshirtImage = {
  id: string
  tshirt_id: string
  url: string
  sequence: number
}

export type TshirtVariant = {
  id: string
  tshirt_id: string
  color: string
  size: Size
  available: boolean
}

export type TshirtInsert = {
  // Generado en el cliente antes de subir la imagen a Storage, para poder
  // usar la ruta definitiva `tshirts/{id}/...` sin depender del default de la DB.
  id?: string
  name: string
  // Siempre generados por el servicio al crear (ver tshirts_service.ts);
  // opcionales solo a nivel de tipo porque el repositorio no los exige.
  slug?: string
  meta_title?: string | null
  meta_description?: string | null
  seo_auto?: boolean
  price: number
  description: string
  category_ids: string[]
  gender_ids: string[]
  // Opcional (a diferencia de category_ids/gender_ids): una camiseta puede
  // crearse sin etiquetas.
  tag_ids?: string[]
  // Siempre generado por el servicio al crear (getNextDisplayOrder, ver
  // tshirts_service.ts) — nunca a mano, igual que en CategoryInsert/TagInsert.
  display_order?: number
  // Opcional: si se omite, la columna toma su DEFAULT FALSE en base de datos.
  made_to_order?: boolean
}

export type TshirtUpdate = Partial<{
  name: string
  slug: string
  meta_title: string | null
  meta_description: string | null
  seo_auto: boolean
  price: number
  description: string
  category_ids: string[]
  gender_ids: string[]
  tag_ids: string[]
  is_visible: boolean
  made_to_order: boolean
}>

export type TshirtVariantInsert = {
  tshirt_id: string
  color: string
  size: Size
  available: boolean
}

// Segundo tipo de producto (ver 20260827000000_caps_product_type.sql). A
// diferencia de Tshirt, el género es una FK directa obligatoria (gender_id
// NOT NULL) — no una relación many-to-many como tshirt_genders — así que
// `genders` embebe un único objeto, no un array. Mismo criterio para color
// (ver 20260828000002_cap_color.sql): un único color obligatorio por gorra,
// columna directa en `cap`, no en cap_variants (que solo representa talla —
// hoy siempre 'U', ver CapSize). categories/tags sí son many-to-many
// (cap_categories/cap_tags, ver 20260828000003), igual forma que en Tshirt:
// colección obligatoria (>= 1), etiquetas opcionales.
export type CapSize = 'U'

export type Cap = {
  id: string
  name: string
  slug: string
  reference: string
  price: number
  description: string
  created_at: string
  is_visible: boolean
  meta_title: string | null
  meta_description: string | null
  seo_auto: boolean
  display_order: number
  // "Bajo pedido": mismo contrato que Tshirt.made_to_order (ver ahí). DEFAULT
  // FALSE en base de datos — toda gorra existente queda como antes.
  made_to_order: boolean
  gender_id: string
  genders: Gender
  color: string
  color_hex: string
  categories: Category[]
  tags: Tag[]
  cap_images: CapImage[]
  cap_variants: CapVariant[]
}

export type CapImage = {
  id: string
  cap_id: string
  url: string
  sequence: number
}

export type CapVariant = {
  id: string
  cap_id: string
  size: CapSize
  available: boolean
}

export type CapVariantInsert = {
  cap_id: string
  size: CapSize
  available: boolean
}

export type CapInsert = {
  // Generado en el cliente antes de subir la imagen a Storage (mismo patrón
  // que TshirtInsert.id), para poder usar la ruta definitiva
  // `caps/{id}/...` sin depender del default de la DB.
  id?: string
  name: string
  slug?: string
  meta_title?: string | null
  meta_description?: string | null
  seo_auto?: boolean
  price: number
  description: string
  gender_id: string
  color: string
  color_hex: string
  category_ids: string[]
  // Opcional (a diferencia de category_ids): una gorra puede crearse sin
  // etiquetas, igual que Tshirt.tag_ids.
  tag_ids?: string[]
  display_order?: number
  // Opcional: si se omite, la columna toma su DEFAULT FALSE en base de datos.
  made_to_order?: boolean
}

export type CapUpdate = Partial<{
  name: string
  slug: string
  meta_title: string | null
  meta_description: string | null
  seo_auto: boolean
  price: number
  description: string
  gender_id: string
  color: string
  color_hex: string
  category_ids: string[]
  tag_ids: string[]
  is_visible: boolean
  made_to_order: boolean
}>

// Tercer tipo de producto (ver 20260829000000_combos.sql /
// 20260830000000_combo_gender_categories_tags.sql): agrupa una o varias
// camisetas y/o gorras bajo un precio, referencia e imágenes propias.
// Mismo criterio que Cap para género (gender_id NOT NULL, un único
// género — no many-to-many) y para colección (categories/tags many-to-many
// vía combo_categories/combo_tags, obligatoriedad de colección exigida en
// la capa de aplicación, no en el esquema). `sizes` (ver
// 20260831000000_combo_multiple_sizes.sql) son las 1..N tallas
// disponibles que aplican a TODAS las camisetas incluidas (ver
// combo_tshirt_items, que a propósito no repite esta columna por fila) —
// array vacío si el Combo no incluye ninguna camiseta.
export type Combo = {
  id: string
  name: string
  slug: string
  reference: string
  price: number
  description: string
  created_at: string
  is_visible: boolean
  meta_title: string | null
  meta_description: string | null
  seo_auto: boolean
  display_order: number
  sizes: Size[]
  gender_id: string
  genders: Gender
  categories: Category[]
  tags: Tag[]
  combo_images: ComboImage[]
  combo_tshirt_items: ComboTshirtItem[]
  combo_cap_items: ComboCapItem[]
}

export type ComboImage = {
  id: string
  combo_id: string
  url: string
  sequence: number
}

// `tshirt` embebido (solo reference/name) para que ComboForm pueda
// prellenar el input de referencia de un item ya existente sin tener que
// traer/filtrar el catálogo completo de camisetas (ver
// resolveProductReferenceAction en admin_combos_actions.ts, que resuelve
// por referencia a demanda mientras el admin escribe).
export type ComboTshirtItem = {
  id: string
  combo_id: string
  tshirt_id: string
  quantity: number
  // Color específico de tshirt_variants que este Combo fija para esta
  // camiseta (ver 20260913000000_combo_tshirt_items_color.sql). NULL para
  // Combos creados antes de esta migración o pendientes de configurar en
  // Admin — mientras sea NULL, get_combo_availability trata este ítem como
  // 0 unidades disponibles (nunca como "cualquier color").
  color: string | null
  tshirt: { reference: string; name: string }
}

export type ComboCapItem = {
  id: string
  combo_id: string
  cap_id: string
  quantity: number
  // color/color_hex: la gorra tiene un único color propio, obligatorio y ya
  // fijado en `cap` (ver 20260828000002_cap_color.sql) — a diferencia de
  // combo_tshirt_items.color, acá no hace falta que el Admin elija nada al
  // armar el Combo, siempre viene poblado. Embebidos para poder mostrar el
  // mismo círculo de color que ya usa VariantDisplay.tsx en la ficha
  // pública del Combo, sin resolverlo por nombre en cada render.
  cap: { reference: string; name: string; color: string; color_hex: string }
}

export type ComboTshirtItemInput = {
  tshirt_id: string
  quantity: number
  // Ver ComboTshirtItem.color — opcional a nivel de tipo (columna
  // NULLABLE en esquema) pero exigido en Admin al crear/editar un Combo con
  // camisetas para que el stock derivado sea calculable.
  color?: string | null
}

export type ComboCapItemInput = {
  cap_id: string
  quantity: number
}

export type ComboInsert = {
  id?: string
  name: string
  slug?: string
  meta_title?: string | null
  meta_description?: string | null
  seo_auto?: boolean
  price: number
  description: string
  gender_id: string
  sizes: Size[]
  category_ids: string[]
  tag_ids?: string[]
  tshirt_items: ComboTshirtItemInput[]
  cap_items: ComboCapItemInput[]
  display_order?: number
}

export type ComboUpdate = Partial<{
  name: string
  slug: string
  meta_title: string | null
  meta_description: string | null
  seo_auto: boolean
  price: number
  description: string
  gender_id: string
  sizes: Size[]
  category_ids: string[]
  tag_ids: string[]
  tshirt_items: ComboTshirtItemInput[]
  cap_items: ComboCapItemInput[]
  is_visible: boolean
}>

export type Category = {
  id: string
  name: string
  slug: string
  active: boolean
  product_types: ProductType[]
  meta_title: string | null
  meta_description: string | null
  // Mismo contrato que Tshirt.seo_auto (ver categories_service.ts).
  seo_auto: boolean
  display_order: number
  created_at: string
  updated_at: string
  // Solo poblado por getCategoriesWithCounts(); no existe como columna.
  tshirt_count?: number
  // Solo poblado por getCategoriesWithCounts(); no existe como columna.
  cap_count?: number
}

export type CategoryInsert = {
  name: string
  // Mínimo 1 (obligatorio) — ver createCategory en categories_service.ts.
  product_types: ProductType[]
  // Siempre generados por el servicio al crear (ver categories_service.ts).
  slug?: string
  meta_title?: string | null
  meta_description?: string | null
  seo_auto?: boolean
  // Nota: display_order NO es parte del input — se asigna automáticamente
  // al final del listado (ver getNextDisplayOrder) y solo se modifica desde
  // el drag & drop de /admin/categorias (reorderCategories), nunca a mano.
}

export type CategoryUpdate = Partial<{
  name: string
  slug: string
  meta_title: string | null
  meta_description: string | null
  seo_auto: boolean
  active: boolean
  product_types: ProductType[]
}>

export type PromotionDiscountType = 'percentage' | 'fixed_amount' | 'free_shipping'

export type Promotion = {
  id: string
  name: string
  description: string | null
  discount_type: PromotionDiscountType
  discount_value: number
  starts_at: string | null
  ends_at: string | null
  active: boolean
  created_at: string
  // Campaña a la que pertenece esta promoción (opcional). NULL para
  // promociones independientes, igual que antes de que existieran campañas.
  campaign_id: string | null
  // Si es true, starts_at/ends_at se mantienen sincronizados con los de
  // campaign_id (ver syncPromotionsToCampaignSchedule en
  // promotions_service.ts). Sin efecto si campaign_id es null.
  use_campaign_schedule: boolean
  // "Aplicar a todas las camisetas / gorras / combos" — banderas globales de
  // aplicación (ver 20261003000000_promotion_targets_cap_and_all_flags.sql y
  // 20261016000000_promotion_all_combos_flag.sql). Excluyentes con la
  // selección manual del mismo tipo en promotion_products (la capa de
  // aplicación la vacía al activar la bandera).
  applies_to_all_tshirts: boolean
  applies_to_all_caps: boolean
  applies_to_all_combos: boolean
}

export type PromotionInsert = {
  name: string
  description?: string | null
  discount_type: PromotionDiscountType
  discount_value: number
  starts_at?: string | null
  ends_at?: string | null
  campaign_id?: string | null
  use_campaign_schedule?: boolean
}

export type PromotionUpdate = Partial<{
  name: string
  description: string | null
  discount_type: PromotionDiscountType
  discount_value: number
  starts_at: string | null
  ends_at: string | null
  active: boolean
  campaign_id: string | null
  use_campaign_schedule: boolean
  applies_to_all_tshirts: boolean
  applies_to_all_caps: boolean
  applies_to_all_combos: boolean
}>

// Fila única (id = 1) de public.newsletter_settings (ver
// 20260821000000_newsletter_first_purchase_discount.sql). Única fuente de
// verdad del % de descuento de primera compra del Newsletter — leída tanto
// por el popup/checkout (lectura pública) como por create_checkout_order
// (cálculo del monto real a cobrar) y editable únicamente desde Admin ->
// Promociones -> Newsletter.
export type NewsletterSettings = {
  id: 1
  discount_percentage: number
  updated_at: string
}

// Tipos predefinidos de campaña (ver CAMPAIGN_TYPE_OPTIONS en
// lib/constants/campaign_types.ts para las etiquetas en español, y
// CAMPAIGN_DEFAULT_SCHEDULES en lib/constants/campaign_default_schedules.ts
// para los horarios predeterminados 2026). "normal" (antes "otro") permite
// que el admin le dé cualquier nombre libre a la campaña, y representa la
// apariencia habitual de la tienda cuando no hay campaña especial activa.
// "colombia" es el tipo genérico
// para cualquier evento relacionado con Colombia (reemplaza a los antiguos
// "partido_de_colombia"/"dia_de_la_independencia", consolidados en la
// migración 20260814000000_campaign_types_schedule_update.sql). "night_sale"
// solo está activa de 6:00 PM a 6:00 AM (ver lib/utils/night_sale.ts).
export type CampaignType =
  | 'navidad'
  | 'ano_nuevo'
  | 'ano_viejo'
  | 'reyes_magos'
  | 'san_valentin'
  | 'semana_santa'
  | 'dia_de_la_madre'
  | 'dia_del_padre'
  | 'colombia'
  | 'halloween'
  | 'hot_sale'
  | 'black_friday'
  | 'cyberlunes'
  | 'night_sale'
  | 'summer'
  | 'normal'

// Una campaña concreta (ej. "Navidad 2026"). El estado (programada / activa
// / finalizada) no se guarda: se deriva de starts_at/ends_at contra la
// fecha actual (ver getCampaignStatus en lib/services/campaigns_service.ts).
// starts_at/ends_at son NULL únicamente para campaign_type = 'normal' (la
// base permanente de la tienda, sin fecha de inicio/fin ni contador — ver
// campaigns_normal_dates_null en BD y getCampaignStatus, que la trata
// siempre como 'active'). Para el resto de tipos, ambas son obligatorias.
export type Campaign = {
  id: string
  name: string
  campaign_type: CampaignType
  starts_at: string | null
  ends_at: string | null
  // Texto opcional junto al contador en el Header. Si es NULL/vacío, se usa
  // `name` (ver getCampaignCountdownText en lib/utils/campaign_status.ts).
  countdown_text: string | null
  // Interruptor manual del admin, independiente de starts_at/ends_at (ver
  // getCampaignStatus vs. getActiveCampaign en campaigns_service.ts).
  is_active: boolean
  // Nombre de color (ver lib/constants/color_palette.ts), NULL = usa el
  // default de Madcarmo (ver lib/constants/campaign_theme.ts). El CHECK
  // campaigns_countdown_colors_distinct en BD impide que coincida con
  // countdown_text_color.
  countdown_bg_color: string | null
  countdown_text_color: string | null
  // Título/subtítulo libres del Hero de campaña (ver campaign_hero_media).
  hero_title: string | null
  hero_subtitle: string | null
  created_at: string
  updated_at: string
}

export type CampaignInsert = {
  // Generado en el cliente antes de subir los Heroes a Storage, para poder
  // asociarlos a la campaña en la misma Server Action que la crea (ver
  // CampaignForm.tsx modo "create" y createCampaignAction) — mismo patrón
  // que TshirtInsert.id.
  id?: string
  name: string
  campaign_type: CampaignType
  // NULL únicamente para campaign_type = 'normal' (ver Campaign más arriba)
  // — createCampaignAction siempre resuelve un valor explícito, nunca deja
  // que Postgres use un default.
  starts_at: string | null
  ends_at: string | null
  countdown_text?: string | null
  countdown_bg_color?: string | null
  countdown_text_color?: string | null
  hero_title?: string | null
  hero_subtitle?: string | null
}

export type CampaignUpdate = Partial<{
  name: string
  campaign_type: CampaignType
  starts_at: string | null
  ends_at: string | null
  countdown_text: string | null
  is_active: boolean
  countdown_bg_color: string | null
  countdown_text_color: string | null
  hero_title: string | null
  hero_subtitle: string | null
}>

// Un elemento del Hero de campaña (imagen o video, ver
// lib/services/campaign_hero_media_service.ts). Hasta 5 por campaña,
// garantizado por campaign_hero_media_enforce_max_trigger en BD y por
// addCampaignHeroMedia en la capa de servicio.
export type CampaignHeroMedia = {
  id: string
  campaign_id: string
  media_type: 'image' | 'video'
  url: string
  // Orden de subida/carrusel — asignado por addCampaignHeroMedia, nunca a mano.
  sequence: number
  // Hero principal: como máximo uno por campaña (índice único parcial
  // campaign_hero_media_one_primary_per_campaign). El primero subido queda
  // principal automáticamente; ver setPrimaryCampaignHeroMedia para cambiarlo.
  is_primary: boolean
  created_at: string
}

// Fila de promotion_products: objetivo polimórfico, exactamente uno de los
// cinco presente (garantizado por el CHECK en la base de datos).
export type PromotionTarget = {
  id: string
  promotion_id: string
  tshirt_id: string | null
  category_id: string | null
  tag_id: string | null
  gender_id: string | null
  combo_id: string | null
}

export type Size = 'XS' | 'S' | 'M' | 'L' | 'XL' | 'XXL'

// Mismos valores que el CHECK de profiles.document_type / orders.recipient_document_type.
export type DocumentType = 'CC' | 'CE' | 'NIT' | 'PPT' | 'PA'

// Únicos dos valores que toma profiles.role: 'customer' (lo asigna el
// trigger handle_new_user en cada registro) y 'admin' (lo concede
// Admin -> Clientes o la migración de bootstrap del dueño). No hay más
// roles — cualquier lógica que dependa de esto debe ser exhaustiva sobre
// estos dos. La lista runtime + labels viven en lib/constants/user_roles.ts.
export type UserRole = 'customer' | 'admin'

export type Profile = {
  id: string
  role: UserRole
  address: string | null
  phone: string | null
  first_name: string | null
  second_name: string | null
  last_name: string | null
  second_last_name: string | null
  document_type: DocumentType | null
  document_number: string | null
}

export type ProfileUpdate = Partial<{
  first_name: string
  second_name: string | null
  last_name: string
  second_last_name: string | null
  document_type: DocumentType | null
  document_number: string | null
  phone: string | null
}>

// Fila de public.addresses (ver 20260806010000_account_addresses.sql).
// Direcciones guardadas por el usuario en Mi Cuenta — independientes de
// orders.shipping_*, que congela la dirección al momento de cada pedido.
// Fila de public.newsletter_subscribers (ver
// 20260819000000_newsletter_subscribers.sql). pending = pidió el enlace de
// confirmación y no ha hecho clic; confirmed = confirmó por el enlace;
// unsubscribed = se dio de baja desde Mi Cuenta. Solo 'confirmed' cuenta
// como suscriptor activo (ver getConfirmedSubscriberEmails en
// newsletter_service.ts, preparado para el futuro envío de promociones
// desde Admin).
export type NewsletterSubscriptionStatus = 'pending' | 'confirmed' | 'unsubscribed'

export type NewsletterSubscriber = {
  id: string
  email: string
  // Nombre ingresado en el formulario (ver NewsletterSubscribeForm.tsx) —
  // obligatorio para solicitudes nuevas, NULL solo en filas creadas antes
  // de este campo (ver 20260919000000_newsletter_subscribers_name.sql).
  // Es lo que se envía a MailerLite como fields.name al confirmar.
  name: string | null
  // NULL para visitantes sin cuenta Madcarmo — vínculo best-effort, nunca
  // la clave de identidad de esta tabla (esa es email).
  profile_id: string | null
  status: NewsletterSubscriptionStatus
  subscribed_at: string
  confirmed_at: string | null
  unsubscribed_at: string | null
  created_at: string
  updated_at: string
}

// ============================================================
// PQRSF — Peticiones, Quejas, Reclamos, Sugerencias, Felicitaciones
// ============================================================
// Fila de public.pqrsf (ver 20261007000000_pqrsf_system.sql). Se crea desde
// /contacto (vía la RPC create_pqrsf) y se gestiona desde el Panel Admin.

// Slug estable guardado en pqrsf.case_type. Etiquetas y lista runtime en
// lib/pqrsf/pqrsf_constants.ts.
export type PqrsfCaseType = 'peticion' | 'queja' | 'reclamo' | 'sugerencia' | 'felicitacion'

// Ciclo de vida (pqrsf.status). Nace en 'recibida'; solo un admin lo mueve, y
// solo hacia adelante: recibida -> en_revision -> respondida -> cerrada (ver
// PQRSF_STATUS_TRANSITIONS en lib/pqrsf/pqrsf_constants.ts y el trigger
// pqrsf_prevent_status_regression). El antiguo 'en_gestion' se retiró (migración
// 20261008000000): las filas históricas se remapearon a 'en_revision'.
export type PqrsfStatus = 'recibida' | 'en_revision' | 'respondida' | 'cerrada'

export type Pqrsf = {
  id: string
  radicado: string
  // NULL para solicitudes de visitantes sin cuenta.
  profile_id: string | null
  full_name: string
  document_type: string
  document_number: string
  email: string
  phone: string
  case_type: PqrsfCaseType
  reason: string
  subject: string
  details: string
  status: PqrsfStatus
  // Respuesta al cliente (la registra la RPC respond_pqrsf al pasar de
  // En revisión a Respondida). NULL mientras no se haya respondido.
  response_message: string | null
  responded_at: string | null
  // auth.users.id del administrador que respondió.
  responded_by: string | null
  created_at: string
  updated_at: string
}

// Bitácora de estados de una PQRSF (public.pqrsf_status_history). Append-only,
// la escribe sola un trigger. Espejo de ReturnStatusHistoryRow.
export type PqrsfStatusHistoryRow = {
  id: string
  pqrsf_id: string
  status: PqrsfStatus
  previous_status: PqrsfStatus | null
  created_at: string
}

// Parámetros que acepta la RPC create_pqrsf. profile_id y radicado NO van
// acá: los pone el servidor (auth.uid() / secuencia).
export type CreatePqrsfParams = {
  fullName: string
  documentType: string
  documentNumber: string
  email: string
  phone: string
  caseType: PqrsfCaseType
  reason: string
  subject: string
  details: string
}

export type CreatePqrsfResult = { id: string; radicado: string }

// Fila del listado de Admin → PQRSF (subconjunto de columnas). `subject` NO
// se incluye: el card/resumen dejó de mostrarlo (sigue en la tabla y en el
// detalle). `created_at` alimenta el semáforo de "Plazo Máximo" del card.
export type PqrsfListItem = Pick<
  Pqrsf,
  'id' | 'radicado' | 'full_name' | 'case_type' | 'reason' | 'status' | 'created_at'
>

// Detalle de Admin → PQRSF: la fila completa + la bitácora de estados
// (resuelta aparte, no es columna de pqrsf).
export type PqrsfDetail = Pqrsf & {
  history: PqrsfStatusHistoryRow[]
}

// Fila de "PQRS activas" en la ficha de Cliente (Admin → Clientes).
export type CustomerPqrsfItem = Pick<
  Pqrsf,
  'id' | 'radicado' | 'case_type' | 'reason' | 'status' | 'created_at'
>

// Resultado de la consulta pública de estado (/contacto → "Consulta el estado
// de tu PQRSF"). Es EXACTAMENTE el whitelist que devuelve la RPC
// get_pqrsf_status (SECURITY DEFINER, ver 20261008000000): nunca incluye
// identidad del solicitante (full_name/email/phone/document_*), ids internos
// (id/profile_id/order_id) ni nada administrativo. La combinación
// identificación + radicado se valida en el servidor, no acá.
export type PublicPqrsfLookup = Pick<
  Pqrsf,
  | 'radicado'
  | 'case_type'
  | 'reason'
  | 'subject'
  | 'details'
  | 'status'
  | 'created_at'
  | 'updated_at'
>

// Datos que consume downloadPqrsfPdf (lib/pdf/pqrsf_pdf.ts). Hoy coincide con
// PublicPqrsfLookup — se mantiene como alias con nombre propio para que el
// generador de PDF no dependa del tipo de la consulta pública si alguno de los
// dos evoluciona.
export type PqrsfPdfData = PublicPqrsfLookup

// ============================================================
// Sistema de devoluciones (ver 20261009000000_returns_system.sql)
// ============================================================

// Motivo por línea de devolución (return_items.reason). Slugs estables; las
// etiquetas viven en RETURN_REASON_OPTIONS (lib/returns/return_constants.ts).
export type ReturnReason =
  | 'talla_incorrecta'
  | 'color_incorrecto'
  | 'producto_equivocado'
  | 'producto_averiado'
  | 'defecto_fabrica'
  | 'no_cumple_descripcion'
  | 'retracto'
  | 'otro'

// Ciclo de vida (returns.status). Nace en 'solicitud_recibida'; solo un
// admin lo mueve, y solo hacia adelante (ver RETURN_STATUS_TRANSITIONS en
// lib/returns/return_constants.ts y el trigger returns_prevent_status_regression).
export type ReturnStatus =
  | 'solicitud_recibida'
  | 'en_revision'
  | 'informacion_adicional_requerida'
  | 'aprobada'
  | 'recogida_pendiente'
  | 'en_transito'
  | 'recibida'
  | 'en_inspeccion'
  | 'aceptada'
  // Estado activo definitivo: une "Aceptada" + "Reembolsada" (ver
  // 20261010000000_returns_flow_warranty.sql). Solo alcanzable desde 'recibida'.
  | 'aceptada_y_reembolsada'
  | 'no_aceptada'
  | 'reembolso_pendiente'
  | 'reembolsada'
  | 'rechazada'
  | 'cerrada'

export type ReturnInspectionResult = 'aceptada' | 'no_aceptada'

export type ReturnRow = {
  id: string
  number: string
  order_id: string
  profile_id: string
  customer_name: string
  customer_email: string
  customer_phone: string
  pickup_address: string
  pickup_city: string
  pickup_department: string
  pickup_notes: string
  status: ReturnStatus
  admin_notes: string
  pickup_scheduled_at: string | null
  tracking_number: string | null
  carrier_info: string | null
  received_at: string | null
  inspection_result: ReturnInspectionResult | null
  inspection_notes: string
  refund_amount: number | null
  refund_method: string | null
  refund_reference: string | null
  refunded_at: string | null
  created_at: string
  updated_at: string
}

export type ReturnItemRow = {
  id: string
  return_id: string
  order_item_id: string
  // Snapshot congelado al crear la solicitud (ver
  // 20261009000002_returns_flow_simplification.sql). product_id es
  // referencia BLANDA — se usa para resolver EN VIVO la composición de un
  // Combo. NULL en líneas de devoluciones anteriores a esa migración.
  product_id: string | null
  product_reference: string | null
  product_type: string
  product_name: string
  color: string
  size: string
  image_url: string
  unit_price: number
  quantity: number
  reason: ReturnReason
  reason_detail: string
}

// return_item_evidence.storage_path resuelto a una URL firmada (server-side).
export type ReturnItemEvidence = {
  id: string
  return_item_id: string
  storage_path: string
  signed_url: string | null
}

export type ReturnStatusHistoryRow = {
  id: string
  return_id: string
  status: ReturnStatus
  previous_status: ReturnStatus | null
  created_at: string
}

// Fila de get_returnable_order_items (RPC): una línea del pedido con el dato
// de made_to_order y la cantidad ya comprometida en otras devoluciones.
export type ReturnableOrderItem = {
  order_item_id: string
  product_type: string
  product_id: string
  // Referencia congelada (MDC-0001... / referencia del combo). null en
  // pedidos anteriores a 20260808000000.
  product_reference: string | null
  product_name: string
  color: string
  size: string
  image_url: string
  unit_price: number
  quantity: number
  already_returned: number
  made_to_order: boolean
  // Composición real de un Combo, resuelta EN VIVO contra `combo` por
  // product_id (ver getReturnableOrderItems / resolveOrderItemsDetail).
  // Solo presente cuando product_type === 'combo'.
  combo?: AdminOrderItemCombo | null
}

// Una línea que el cliente pide devolver, tal como la envía el asistente a
// createReturnAction / la RPC create_return.
export type CreateReturnItemInput = {
  orderItemId: string
  quantity: number
  reason: ReturnReason
  reasonDetail: string
  // Rutas en el bucket return-evidence (prefijo <uid>/...), ya subidas por
  // el cliente antes de enviar el formulario.
  evidencePaths: string[]
}

export type CreateReturnParams = {
  orderId: string
  items: CreateReturnItemInput[]
  pickupAddress: string
  pickupCity: string
  pickupDepartment: string
  pickupNotes: string
}

export type CreateReturnResult = { id: string; number: string }

// Fila del listado de Admin → Devoluciones y de "Mis devoluciones".
export type ReturnListItem = Pick<
  ReturnRow,
  'id' | 'number' | 'order_id' | 'customer_name' | 'status' | 'created_at'
> & { order_reference: string | null; items_count: number }

// Detalle completo: la fila + líneas + evidencias + historial + referencia
// del pedido. `combo` de cada línea: composición real resuelta EN VIVO
// (buildDetail en return_service.ts), solo para product_type === 'combo'.
export type ReturnDetailItem = ReturnItemRow & {
  evidence: ReturnItemEvidence[]
  combo?: AdminOrderItemCombo | null
}

export type ReturnDetail = ReturnRow & {
  order_reference: string | null
  items: ReturnDetailItem[]
  history: ReturnStatusHistoryRow[]
}

// Fila de "Devoluciones activas" en la ficha de Cliente (Admin → Clientes).
export type CustomerReturnItem = Pick<ReturnRow, 'id' | 'number' | 'status' | 'created_at'>

export type Address = {
  id: string
  profile_id: string
  // Nombre con el que el usuario identifica la dirección (ej. "Casa",
  // "Trabajo"). Solo presentación, no participa en el checkout.
  label: string
  recipient_name: string
  department: string
  city: string
  address: string
  neighborhood: string
  complement: string | null
  // Como máximo una fila TRUE por profile_id (ver índice
  // addresses_one_default_per_profile en
  // 20260806010000_account_addresses.sql). Cambiarla se hace únicamente
  // vía setDefaultAddress (RPC set_default_address), nunca con un UPDATE
  // directo de esta columna.
  is_default: boolean
  created_at: string
  updated_at: string
}

export type AddressInsert = {
  label: string
  recipient_name: string
  department: string
  city: string
  address: string
  neighborhood: string
  complement?: string | null
  // Si es true, createAddress inserta la fila como no-default y luego
  // llama a setDefaultAddress — nunca se inserta directamente con
  // is_default = true (ver addresses_service.ts).
  is_default?: boolean
}

// Mismos valores que el CHECK de order_status_history.status / orders.status
// (ver 20260823000000_order_status_flow_and_tracking.sql). 'confirmed' es
// el status inicial de todo pedido nuevo (create_checkout_order). Flujo
// permitido: confirmed -> packed -> shipped -> delivered, con cancelled
// alcanzable desde confirmed/packed/shipped (ver ORDER_STATUS_TRANSITIONS
// en lib/constants/order_status.ts, única fuente de verdad de qué
// transición es válida).
export type OrderStatus = 'confirmed' | 'packed' | 'shipped' | 'delivered' | 'cancelled'

// Payload de inserción para orders. `reference` NO es parte de este tipo a
// propósito (igual que Tshirt.reference): la genera exclusivamente el
// trigger orders_set_reference (ver
// 20260802000000_orders_payment_structure_improvement.sql), nunca el
// cliente. `shipping_cost`/`currency` tampoco se envían: shipping_cost
// queda NULL (sin lógica de tarifas todavía) y currency usa el DEFAULT
// 'COP' de la base de datos.
export type OrderInsert = {
  profile_id: string
  recipient_name: string
  recipient_document_type: DocumentType | null
  recipient_document_number: string | null
  shipping_department: string
  shipping_city: string
  shipping_address: string
  shipping_neighborhood: string
  shipping_complement: string | null
  shipping_notes: string | null
  shipping_phone: string
  customer_name: string
  customer_email: string
  customer_document: string
  customer_phone: string
  subtotal: number
  discount: number
  shipping_cost: null
  total: number
  status: OrderStatus
}

export type Order = OrderInsert & {
  id: string
  reference: string
}

// Snapshot del producto comprado al momento de la compra (ver
// 20260726150000_checkout_database_refactor.sql /
// 20260802000000_orders_payment_structure_improvement.sql). variant_id
// identifica la variante real comprada (color + talla, o talla única para
// gorras); product_id es el vínculo "blando" al producto (tshirt o cap
// según product_type, ver 20260828000004_order_items_product_type.sql),
// nulo si se elimina después — el historial de la compra sigue viviendo en
// las columnas congeladas (product_name/color/size/image_url/unit_price),
// no en estos vínculos.
export type OrderItemInsert = {
  order_id: string
  variant_id: string
  product_id: string
  product_type: 'tshirt' | 'cap' | 'combo'
  quantity: number
  unit_price: number
  product_name: string
  color: string
  size: Size | CapSize
  image_url: string
}

// Único status que este código escribe. El CHECK real de payment.status en
// la base de datos puede admitir más valores (ej. 'approved', 'rejected'),
// pero esos los escribirá la futura integración con la pasarela, no el
// checkout.
export type PaymentStatus = 'pending'

// Payload de inserción para payment, creado junto con el pedido pero antes
// de cualquier integración real de pago. Todas las columnas relacionadas
// con el proveedor (provider_transaction_id, external_reference,
// webhook_payload, provider_response, provider_fee, net_amount,
// payment_method_detail, failure_reason, checkout_session_id, refunded_at)
// se omiten a propósito y quedan NULL: todavía no existe transacción real
// que las llene — las completará la futura integración con Wompi.
export type PaymentInsert = {
  order_id: string
  status: PaymentStatus
  amount: number
  // Pasarela prevista (ver lib/checkout/checkout_order_payload.ts); no hay
  // integración real todavía, así que ningún campo específico del
  // proveedor se llena aquí.
  provider: string
}

// Item tal como lo espera el parámetro p_items de la función
// create_checkout_order (ver
// 20260803000000_checkout_create_order_rpc.sql): mismas columnas que
// OrderItemInsert, sin order_id — lo asigna la función internamente, no
// existe todavía cuando se arma este payload en el cliente.
export type CheckoutOrderItemPayload = Omit<OrderItemInsert, 'order_id'>

// Parámetros de la RPC create_checkout_order — única forma en la que el
// checkout crea orders + order_items + payment (una sola llamada,
// atómica: ver la función en Postgres). Los campos opcionales del
// formulario (documento del destinatario, complemento, notas) se envían
// como '' cuando están vacíos; la función los normaliza a NULL con
// NULLIF, así que este tipo no necesita `| null` en ningún campo.
export type CreateCheckoutOrderParams = {
  p_recipient_name: string
  p_recipient_document_type: string
  p_recipient_document_number: string
  p_shipping_department: string
  p_shipping_city: string
  p_shipping_address: string
  p_shipping_neighborhood: string
  p_shipping_complement: string
  p_shipping_notes: string
  p_shipping_phone: string
  p_customer_name: string
  p_customer_email: string
  p_customer_document: string
  p_customer_phone: string
  p_subtotal: number
  p_discount: number
  p_total: number
  p_payment_provider: string
  p_items: CheckoutOrderItemPayload[]
}

export type CreateCheckoutOrderResult = {
  id: string
  reference: string
}

// ============================================================
// Wompi — pago antes de que exista un pedido real (ver
// supabase/migrations/20260825000000_wompi_payment_attempts.sql /
// 20260825010000_wompi_payment_rpcs.sql). create_checkout_order /
// CreateCheckoutOrderParams / CreateCheckoutOrderResult de arriba quedan
// intactos en la base de datos pero ya no los llama el checkout — ver
// prepare_wompi_payment más abajo, el nuevo punto de entrada.

// Item ya preciado server-side por prepare_wompi_payment (precio real,
// color/talla resueltos desde la variante, nunca lo que mandó el
// navegador), congelado dentro de payment_attempts.checkout_payload hasta
// que el pago se apruebe y finalize_wompi_payment_attempt lo convierta en
// una fila real de order_items.
export type WompiCheckoutPayloadItem = {
  variant_id: string
  product_id: string
  product_type: 'tshirt' | 'cap' | 'combo'
  quantity: number
  unit_price: number
  product_name: string
  color: string
  size: Size | CapSize
  image_url: string
  product_reference: string | null
}

// Snapshot completo guardado en payment_attempts.checkout_payload —
// exactamente lo necesario para crear orders + order_items si Wompi
// aprueba el pago (ver finalize_wompi_payment_attempt). Ya preciado: el
// total acá es el mismo monto que se le pidió cobrar a Wompi, nunca se
// vuelve a recalcular al aprobar.
export type WompiCheckoutPayload = {
  recipient_name: string
  recipient_document_type: DocumentType | null
  recipient_document_number: string | null
  shipping_department: string
  shipping_city: string
  shipping_address: string
  shipping_neighborhood: string
  shipping_complement: string | null
  shipping_notes: string | null
  shipping_phone: string
  customer_name: string
  customer_email: string
  customer_document: string
  customer_phone: string
  subtotal: number
  discount: number
  // SIEMPRE 0/NULL para intentos nuevos (ver
  // 20260918020000_prepare_wompi_payment_discount_code.sql): el auto-
  // descuento de "primera compra Newsletter" fue reemplazado por el cupón
  // MADCARMO10. Los campos se mantienen para no romper pedidos históricos
  // que sí lo tienen.
  newsletter_discount: number
  newsletter_discount_percentage: number | null
  // Cupón de descuento aplicado (ver discount_codes/discount_code_redemptions,
  // 20260918000000_discount_codes.sql). discount_code_id es NULL cuando no
  // se aplicó ningún cupón — en ese caso discount_code_amount es 0 y los
  // demás campos son NULL.
  discount_code_id: string | null
  discount_code: string | null
  discount_code_percentage: number | null
  discount_code_amount: number
  shipping_cost: number
  total: number
  items: WompiCheckoutPayloadItem[]
}

// Parámetros de la RPC prepare_wompi_payment — reemplaza a
// CreateCheckoutOrderParams como punto de entrada del checkout (ver
// lib/checkout/checkout_order_payload.ts). Sin p_subtotal/p_discount/
// p_total ni p_payment_provider: create_checkout_order nunca usaba los
// primeros tres para el cálculo real (ver
// 20260821000000_newsletter_first_purchase_discount.sql), y el proveedor
// es siempre 'wompi' acá, no un parámetro.
export type PrepareWompiPaymentParams = {
  p_recipient_name: string
  p_recipient_document_type: string
  p_recipient_document_number: string
  p_shipping_department: string
  p_shipping_city: string
  p_shipping_address: string
  p_shipping_neighborhood: string
  p_shipping_notes: string
  p_shipping_complement: string
  p_shipping_phone: string
  p_customer_name: string
  p_customer_email: string
  p_customer_document: string
  p_customer_phone: string
  p_items: CheckoutOrderItemPayload[]
  // Cupón de descuento opcional (ej. "MADCARMO10"). Se envía tal cual lo
  // tecleó el comprador (ya normalizado a mayúsculas en el cliente, ver
  // hooks/useDiscountCode.ts) — prepare_wompi_payment vuelve a validarlo
  // de forma autoritativa (evaluate_discount_code) y nunca confía en un %
  // calculado en el cliente. undefined/null cuando no se aplicó ninguno.
  p_discount_code?: string | null
  // Medición GA4 (best-effort, ver lib/analytics/ga4_identity.ts /
  // 20261014000000_payment_attempts_ga4_identity.sql). Ausentes cuando no
  // se pudieron capturar en el navegador — prepare_wompi_payment los
  // persiste tal cual en payment_attempts.ga_client_id/ga_session_id, sin
  // validarlos ni usarlos para precio/stock/reserva/comprabilidad.
  p_ga_client_id?: string | null
  p_ga_session_id?: string | null
}

export type PrepareWompiPaymentResult = {
  attempt_id: string
  reference: string
  amount_in_cents: number
  currency: string
}

// ============================================================
// Cupones de descuento (ver supabase/migrations/20260918000000_discount_codes.sql)
// ============================================================

// Motivo por el que validate_discount_code/evaluate_discount_code
// consideran un código inválido — usado por discount_code_actions.ts para
// traducir a un mensaje amigable (ver requisito "estados claros": vacío,
// formato inválido, código inexistente, ya redimido, error inesperado).
export type DiscountCodeInvalidReason = 'empty' | 'invalid_email' | 'not_found' | 'already_redeemed'

// Resultado de validate_discount_code — preview de solo lectura para el
// botón "APLICAR" del checkout. Nunca redime ni reserva nada; la
// verificación autoritativa vuelve a correr dentro de prepare_wompi_payment.
export type ValidateDiscountCodeResult = {
  is_valid: boolean
  reason: 'ok' | DiscountCodeInvalidReason
  code: string | null
  discount_type: 'percentage' | 'fixed_amount' | null
  discount_value: number | null
}

// Fila de public.discount_codes tal cual la administra Admin -> Promociones
// -> Cupones de Descuento (ver lib/services/admin_discount_codes_service.ts).
// La UI de Admin solo administra el catálogo; validar/redimir un código
// sigue pasando exclusivamente por evaluate_discount_code /
// validate_discount_code / prepare_wompi_payment / finalize_wompi_payment_attempt
// (la base de datos es la única fuente de verdad — ver requisito 12).
// `has_redemptions` NO es una columna: se calcula contando
// discount_code_redemptions al listar, para que Admin sepa qué cupón ya no
// puede borrarse físicamente (el histórico es un ledger — requisito 9) y
// deba desactivarlo en su lugar.
export type AdminDiscountCode = {
  id: string
  code: string
  discount_type: 'percentage' | 'fixed_amount'
  discount_value: number
  active: boolean
  starts_at: string | null
  ends_at: string | null
  created_at: string
  updated_at: string
  has_redemptions: boolean
}

// Dominio propio de payment_attempts.status — distinto de OrderPaymentStatus
// (el de `payment`, más abajo): 'declined'/'voided'/'error'/'stock_conflict'
// nunca llegan a producir una fila de `payment`, porque el pedido solo se
// crea si el intento aprueba. 'stock_conflict' (ver
// 20260906020000_checkout_stock_reservations_integration.sql): Wompi
// aprobó el pago pero la stock_reservation asociada ya no estaba active
// (expiró o se liberó) al momento de confirmar — no se crea pedido ni se
// descuenta inventario; el cobro queda pendiente de revisión manual.
// get_wompi_payment_attempt_status sí puede devolver este valor;
// mapStatus() en app/carrito/retorno/page.tsx no lo distingue todavía de
// otros estados no contemplados (cae en su rama 'unknown' por defecto) —
// pendiente de un tratamiento de UI propio en una fase posterior.
export type WompiPaymentAttemptStatus = 'pending' | 'approved' | 'declined' | 'voided' | 'error' | 'stock_conflict'

// Resultado de get_wompi_payment_attempt_status — lo único que necesita
// mostrar /carrito/retorno.
export type WompiPaymentAttemptStatusResult = {
  status: WompiPaymentAttemptStatus
  order_reference: string | null
}

// Resultado de finalize_wompi_payment_attempt — solo se invoca desde
// servidor (ver lib/payments/wompi_payment_service.ts), nunca desde el
// navegador.
export type FinalizeWompiPaymentAttemptResult = {
  order_id: string | null
  order_reference: string | null
  already_processed: boolean
  attempt_status: string
}

// Fila de /mi-cuenta/pedidos: pedidos del usuario autenticado. Deliberadamente
// más angosto que AdminOrderListItem (sin customer_name/customer_phone/
// payment_status/payment_provider) — el dueño de la sesión ya sabe quién
// compró; solo necesita ubicar el pedido y ver su estado.
export type MyOrderListItem = {
  id: string
  reference: string
  created_at: string
  status: OrderStatus
  total: number
  // Momento en que el pedido pasó a 'delivered' (orders.delivered_at) —
  // null si todavía no. Alimenta la ventana de solicitud de devolución
  // (ver lib/returns/return_eligibility.ts).
  delivered_at: string | null
}

// Producto comprado dentro de un pedido, tal como se muestra en
// /mi-cuenta/pedidos — mismas columnas congeladas de order_items que usa
// OrderTrackingResult (product_name/color/size/image_url/quantity/unit_price).
export type MyOrderItem = {
  id: string
  product_name: string
  color: string
  size: Size | CapSize
  image_url: string
  quantity: number
  unit_price: number
}

export type MyOrderWithItems = MyOrderListItem & { items: MyOrderItem[] }

// ============================================================
// Admin de pedidos (/admin/pedidos) — tipos de LECTURA, verificados contra
// el esquema real de Supabase (orders/order_items/payment tienen drift:
// nunca se crearon con CREATE TABLE en una migración versionada). Separados
// de Order/OrderInsert/OrderItemInsert/PaymentInsert de arriba porque esos
// documentan la forma que escribe el checkout (create_checkout_order), no
// todo lo que puede leerse de las tablas.

// Mismos valores que el CHECK payment_status_check en la base de datos.
// Distinto de PaymentStatus (arriba): ese documenta el único valor que el
// checkout escribe hoy ('pending'); este cubre también lo que una futura
// integración de pasarela puede llegar a escribir.
export type OrderPaymentStatus = 'pending' | 'approved' | 'rejected' | 'refunded'

// Fila de /admin/pedidos. payment_status/payment_provider salen de
// `payment`, una tabla distinta de `orders` (ver getAdminOrdersPage) — null
// solo si un pedido nunca tuvo fila de payment asociada (no debería ocurrir
// en pedidos creados por create_checkout_order, pero no se asume).
export type AdminOrderListItem = {
  id: string
  reference: string
  created_at: string
  customer_name: string | null
  customer_phone: string | null
  total: number
  status: OrderStatus
  payment_status: OrderPaymentStatus | null
  // Valor real de payment.provider ('wompi' hoy; cualquier otro proveedor
  // futuro se muestra tal cual, sin mapeo hardcodeado — ver columna "Método
  // de pago" en OrdersTable).
  payment_provider: string | null
}

// Fila de /admin/clientes — devuelta tal cual por la RPC admin_list_customers
// (ver 20260921000000_admin_list_customers_filters.sql; el correo vive en
// auth.users, no en profiles, por eso hace falta una RPC en vez de una
// consulta directa vía PostgREST). El listado es la UNION deduplicada de
// las categorías elegidas por checkbox (autenticados, suscritos al
// Newsletter, etc.).
//   - id: identidad estable de la fila — el id del profile (UUID como
//     texto) cuando el cliente tiene cuenta de Supabase Auth, o el email en
//     minúsculas cuando es un suscriptor del Newsletter sin cuenta.
//   - full_name: de profiles para autenticados, de newsletter_subscribers.name
//     para suscriptores sin cuenta. NULL si no hay ninguno.
//   - phone: de profiles; '—' (NULL) para suscriptores sin cuenta.
//   - role: profiles.role del usuario autenticado. NULL SOLO para las filas
//     que no son un usuario de Auth (suscriptores del Newsletter sin
//     cuenta) — esas no tienen rol y su columna "Rol" no es interactiva.
//   - newsletter_subscribed: newsletter_subscribers.status = 'confirmed'
//     (por profile_id o por email), nunca la sola existencia del profile.
//     Independiente del rol (un admin puede o no estar suscrito).
export type AdminCustomerListItem = {
  id: string
  full_name: string | null
  email: string
  phone: string | null
  role: UserRole | null
  newsletter_subscribed: boolean
}

// Composición REAL y ACTUAL de un Combo comprado (ver getAdminOrder en
// orders_service.ts) — order_items no congela la composición del Combo al
// momento de la compra (solo su nombre/referencia/precio propios, como
// cualquier otro item), así que esto se resuelve en vivo contra `combo`
// por product_id (= combo.id para una línea de Combo, ver
// 20260902000000_checkout_support_combo_product_type.sql). Mismos datos y
// mismo criterio de color que ya usa la ficha pública del Combo (ver
// app/combos/[slug]/page.tsx): color de camiseta = combo_tshirt_items.color
// (null si el Combo nunca lo tuvo fijado, nunca se muestra un color
// inventado); color de gorra = cap.color/cap.color_hex, siempre presente
// (columna obligatoria del propio producto, ver
// 20260828000002_cap_color.sql).
export type AdminOrderItemComboTshirt = { id: string; name: string; reference: string; quantity: number; color: string | null }
export type AdminOrderItemComboCap = { id: string; name: string; reference: string; quantity: number; color: string; color_hex: string }
export type AdminOrderItemCombo = { tshirtItems: AdminOrderItemComboTshirt[]; capItems: AdminOrderItemComboCap[] }

// Producto comprado, tal como quedó congelado en order_items al momento de
// la compra (ver checkout_database_refactor.sql) — no se joinea `tshirt`.
export type AdminOrderItem = {
  id: string
  product_name: string | null
  color: string | null
  size: string | null
  image_url: string | null
  quantity: number
  unit_price: number
  // Copia congelada de tshirt.reference (MDC-0001...) al momento de la
  // compra (ver 20260808000000_order_items_product_reference.sql). Solo
  // poblada por getAdminOrder (admin) — get_order_tracking (público) no la
  // selecciona, así que en PublicOrderDetail siempre llega undefined.
  product_reference?: string | null
  // 'tshirt' | 'cap' | 'combo' (ver order_items.product_type,
  // 20260902000000_checkout_support_combo_product_type.sql). Opcional:
  // solo poblado por getAdminOrder — get_order_tracking (PublicOrderDetail)
  // no lo selecciona, así que ahí siempre llega undefined (mismo criterio
  // que product_reference).
  product_type?: 'tshirt' | 'cap' | 'combo'
  // Solo poblado cuando product_type === 'combo' — ver AdminOrderItemCombo.
  // undefined para tshirt/cap (no aplica); null si el item es un Combo pero
  // ya no existe en `combo` (fue eliminado después de la compra).
  combo?: AdminOrderItemCombo | null
}

export type AdminOrderPayment = {
  id: string
  status: OrderPaymentStatus
  provider: string
  method: string | null
  amount: number
  currency: string
  provider_transaction_id: string | null
  external_reference: string | null
  payment_method_detail: string | null
  failure_reason: string | null
  provider_fee: number | null
  net_amount: number | null
  checkout_session_id: string | null
  payment_date: string | null
  refunded_at: string | null
}

// Ficha pública de /rastrear-pedido (ver get_order_tracking en
// 20260805020000_orders_add_shipping_neighborhood.sql /
// 20260917000000_public_order_tracking_customer_info.sql). Requiere
// referencia + customer_document coincidiendo, validados en una única
// consulta dentro de la RPC. Deliberadamente más angosto que
// AdminOrderDetail: sin id/profile_id, sin payment y sin
// shipping_address/shipping_complement/shipping_notes — la RPC que la
// alimenta jamás selecciona esas columnas, así que este tipo nunca podría
// rellenarlas aunque quisiera. customer_name/customer_email/
// customer_document/customer_phone (Card "Cliente" de /rastrear-pedido) y
// recipient_name/recipient_document_number/shipping_phone/
// shipping_neighborhood viajan completos hasta el server component para
// poder enmascararse de forma consistente en la UI (ver
// lib/utils/mask_personal_data.ts) — nunca se renderizan tal cual, salvo
// customer_email (el requisito pide mostrarlo completo). items reutiliza
// AdminOrderItem: la RPC devuelve las mismas columnas por producto.
export type PublicOrderDetail = {
  reference: string
  created_at: string
  status: OrderStatus
  delivery_method: 'standard' | 'pickup' | null
  subtotal: number
  discount: number
  shipping_cost: number | null
  total: number
  customer_name: string | null
  customer_email: string | null
  customer_document: string | null
  customer_phone: string | null
  recipient_name: string | null
  recipient_document_type: DocumentType | null
  recipient_document_number: string | null
  shipping_department: string | null
  shipping_city: string | null
  shipping_neighborhood: string | null
  shipping_phone: string
  items: AdminOrderItem[]
}

// Ficha de /admin/pedidos/[id]. payment es null solo si el pedido no tiene
// ninguna fila en `payment` (ver getAdminOrder).
export type AdminOrderDetail = {
  id: string
  reference: string
  created_at: string
  updated_at: string
  status: OrderStatus
  subtotal: number
  discount: number
  // Descuento de primera compra del Newsletter aplicado a este pedido (0 si
  // no aplicó), y el % vigente en el momento de la compra (NULL si
  // newsletter_discount es 0) — ver create_checkout_order en
  // 20260821000000_newsletter_first_purchase_discount.sql. Independiente de
  // `discount`, que sigue siendo exclusivamente el de promociones de producto.
  newsletter_discount: number
  newsletter_discount_percentage: number | null
  shipping_cost: number
  total: number
  currency: string
  delivery_method: 'standard' | 'pickup' | null
  customer_name: string | null
  customer_email: string | null
  customer_document: string | null
  customer_phone: string | null
  recipient_name: string | null
  recipient_document_type: DocumentType | null
  recipient_document_number: string | null
  shipping_department: string | null
  shipping_city: string | null
  shipping_address: string | null
  shipping_neighborhood: string | null
  shipping_complement: string | null
  shipping_notes: string | null
  // Teléfono de contacto para la entrega. No existe recipient_phone en el
  // esquema (ver checkout_database_refactor.sql): shipping_phone cumple ese
  // rol, incluso en pedidos con recoger en tienda.
  shipping_phone: string
  // Guía/transportadora (ver 20260823000000_order_status_flow_and_tracking.sql).
  // NULL hasta que el pedido pasa a 'shipped' — se capturan juntos en ese
  // mismo cambio de estado, nunca por separado.
  tracking_number: string | null
  carrier_info: string | null
  paid_at: string | null
  delivered_at: string | null
  cancelled_at: string | null
  refunded_at: string | null
  items: AdminOrderItem[]
  payment: AdminOrderPayment | null
}

// ============================================================
// Correos automáticos de pedido (ver
// lib/notifications/order_notifications_service.ts). Fila devuelta por el
// "claim" atómico sobre orders.notifications_sent_at (UPDATE ... WHERE
// notifications_sent_at IS NULL ... RETURNING) — solo las columnas que
// necesitan las plantillas de correo, no todo AdminOrderDetail.
export type OrderNotificationData = {
  id: string
  reference: string
  customer_name: string | null
  customer_email: string | null
  subtotal: number
  discount: number
  shipping_cost: number
  total: number
  created_at: string
}

// Item de order_items para las plantillas de correo — mismas columnas que
// AdminOrderItem, sin id/image_url (las plantillas de correo no muestran
// imágenes de producto). product_reference/product_type/combo (mismo
// contrato que AdminOrderItem) permiten que el correo muestre referencia y
// el desglose completo de un Combo, no solo nombre/color/talla — ver
// resolveOrderItemsDetail en orders_service.ts, ÚNICA función que resuelve
// esto (Admin → Pedidos, /rastrear-pedido y ahora también los correos
// automáticos reutilizan la misma).
export type OrderNotificationItem = {
  product_name: string | null
  color: string | null
  size: string | null
  quantity: number
  unit_price: number
  product_reference?: string | null
  product_type?: 'tshirt' | 'cap' | 'combo'
  combo?: AdminOrderItemCombo | null
}

// Fila devuelta por el "claim" atómico sobre order_status_history.notified_at
// (ver lib/notifications/order_notifications_service.ts /
// sendOrderStatusChangeNotification) — solo lo que necesitan las plantillas
// de correo de cambio de estado (Empacado/Enviado/Entregado/Cancelado).
// tracking_number/carrier_info solo se usan para el correo de Enviado.
export type OrderStatusChangeEmailData = {
  id: string
  reference: string
  customer_name: string | null
  customer_email: string | null
  tracking_number: string | null
  carrier_info: string | null
}

// ============================================================
// Inventario y reservas de stock — Fase 1, solo camisetas (ver
// supabase/migrations/20260906000000_stock_reservations_schema.sql /
// 20260906010000_stock_reservations_functions.sql /
// 20260906020000_checkout_stock_reservations_integration.sql). Sin
// Insert/Update: en esta fase toda escritura pasa exclusivamente por
// funciones SQL (reserve_tshirt_variant_stock, transition_stock_reservation,
// prepare_wompi_payment, finalize_wompi_payment_attempt), nunca por un
// INSERT/UPDATE tipado desde el cliente — no hay todavía ningún
// datasource/servicio que lea o escriba estas tablas directamente.

// Inventario físico real de una variante de camiseta (producto+talla+color,
// ver tshirt_variants). Autoridad final: on_hand/reserved. `available` (el
// campo de negocio, no columna) siempre se calcula como on_hand - reserved,
// nunca se guarda. Una variante sin fila acá está "no rastreada todavía" =
// disponibilidad ilimitada para el checkout.
export type TshirtVariantStock = {
  id: string
  variant_id: string
  on_hand: number
  reserved: number
  created_at: string
  updated_at: string
}

// Fila única (id=1) — único origen del TTL de una reserva de stock, mismo
// patrón singleton que NewsletterSettings. low_stock_threshold (Fase 3,
// ver 20260908000000_public_stock_availability.sql): umbral de "últimas
// unidades" — nunca se expone crudo al storefront, solo vía los booleanos
// ya evaluados de get_tshirt_variant_availability/admin_tshirt_variant_stock.
export type StockReservationSettings = {
  id: 1
  reservation_minutes: number
  low_stock_threshold: number
  updated_at: string
}

// Máquina de estados de una stock_reservations: active -> {consumed,
// released, expired} únicamente (ver trigger
// enforce_stock_reservation_transition) — nunca vuelve a active.
export type StockReservationStatus = 'active' | 'consumed' | 'released' | 'expired'

// Reserva de stock, 1:1 con un payment_attempts (payment_attempt_id es
// UNIQUE). Creada por prepare_wompi_payment; consumida/liberada por
// finalize_wompi_payment_attempt o expirada por
// release_expired_stock_reservations, siempre vía transition_stock_reservation.
export type StockReservation = {
  id: string
  payment_attempt_id: string
  status: StockReservationStatus
  created_at: string
  expires_at: string
  updated_at: string
}

// Línea de una StockReservation. product_type admite 'tshirt' | 'cap'
// desde Fase 4A (antes solo 'tshirt') — mismo mecanismo de extensión que
// order_items.product_type. variant_id es una referencia blanda (sin FK,
// ver 20260909010000_stock_reservations_polymorphic_cap_support.sql):
// apunta a tshirt_variants.id o cap_variants.id según product_type.
export type StockReservationItem = {
  id: string
  reservation_id: string
  product_type: StockProductType
  variant_id: string
  quantity: number
  created_at: string
}

export type InventoryMovementType = 'sale' | 'restock' | 'return' | 'adjustment'

// Historial de movimientos de inventario. 'sale' se genera automáticamente
// al consumir una reserva (Fase 1, ver transition_stock_reservation).
// 'restock'/'adjustment' se generan desde Admin -> Stock (Fase 2 camisetas
// / Fase 4A gorras, ver admin_set_tshirt_variant_stock/
// admin_set_cap_variant_stock: restock si on_hand sube, adjustment si
// baja). 'return' queda preparado para el futuro flujo de devoluciones —
// ninguna función de este proyecto lo genera todavía. product_type admite
// 'tshirt' | 'cap' desde Fase 4A (antes solo 'tshirt').
export type InventoryMovement = {
  id: string
  variant_id: string
  product_type: StockProductType
  movement_type: InventoryMovementType
  quantity_delta: number
  order_id: string | null
  reservation_id: string | null
  created_by: string | null
  note: string | null
  created_at: string
  // Instantánea inmutable de la variante al momento del movimiento (ver
  // 20261002000000_inventory_movements_variant_snapshot.sql). El historial
  // de Admin -> Stock las usa en vez de resolver el estado actual de la
  // variante. NULL solo en filas históricas cuya variante ya no existía al
  // hacer el backfill.
  variant_color: string | null
  variant_size: string | null
}

// ============================================================
// Admin -> Stock (Fase 2, ver
// supabase/migrations/20260907000000_admin_stock_management.sql)
// ============================================================

// Qué tabla de producto originó esta fila/movimiento de stock — mismo
// dominio que CartItem.productType, pero acotado a los dos tipos que
// participan de inventario real propio (tshirt_variant_stock/
// cap_variant_stock/inventory_movements/stock_reservations). Un Combo
// nunca tiene inventario propio (se deriva del de sus componentes, ver
// combo_draft_availability.ts), así que sigue sin aparecer acá aunque el
// LISTADO de Admin -> Stock sí lo muestre — ver AdminStockProductType.
export type StockProductType = 'tshirt' | 'cap'

// Fila de la vista admin_variant_stock (Fase 4A, ver
// 20260909040000_admin_variant_stock_unified.sql) — una por variante de
// CAMISETA O GORRA (product_type distingue cuál), ya aplanada para
// buscar/filtrar/paginar con PostgREST. Reemplaza a
// AdminTshirtVariantStockRow (vista admin_tshirt_variant_stock,
// eliminada) — antes solo cubría camisetas. Para gorras, `color` sale de
// cap.color (cap_variants no tiene columna color propia, ver auditoría de
// Fase 4A), no de la variante. Cuando is_managed=false, la variante nunca
// tuvo fila en tshirt_variant_stock/cap_variant_stock ("no gestionada" —
// disponibilidad ilimitada para el checkout) y
// on_hand/reserved/available/stock_updated_at/is_out_of_stock/is_low_stock
// llegan NULL. Ese mismo NULL es lo que devuelve la vista para cualquier
// consultante que no sea admin (security_invoker=true respeta la RLS real
// de tshirt_variant_stock/cap_variant_stock) — en la práctica nunca
// ocurre, porque esta vista solo se consulta desde código ya protegido
// por requireAdmin().
export type AdminVariantStockRow = {
  product_type: StockProductType
  variant_id: string
  product_id: string
  product_name: string
  product_reference: string
  color: string
  size: Size | CapSize
  image_url: string | null
  on_hand: number | null
  reserved: number | null
  available: number | null
  is_managed: boolean
  stock_updated_at: string | null
  is_out_of_stock: boolean | null
  is_low_stock: boolean | null
}

// Filtro de disponibilidad del listado de Admin -> Stock — partición
// exacta, sin solape: 'available' = gestionada, available > 0 y NO
// is_low_stock (stock sano); 'low_stock' = gestionada e is_low_stock
// (implica available > 0); 'out_of_stock' = gestionada e is_out_of_stock
// (available <= 0); 'not_managed' = is_managed = false. Cada variante cae
// en exactamente uno de los cuatro.
export type AdminStockAvailabilityFilter = 'all' | 'available' | 'low_stock' | 'out_of_stock' | 'not_managed'

// Tipos de producto que aparecen en Admin -> Stock — a diferencia de
// StockProductType (solo 'tshirt' | 'cap', los únicos con inventario
// propio en tshirt_variant_stock/cap_variant_stock), acá se agrega 'combo':
// un Combo sigue sin inventario propio (ver combo_draft_availability.ts /
// get_combo_availability), pero el listado de Admin -> Stock ahora también
// lo muestra como fila (informativa, ver getAdminStockProductsPage) — por
// eso este tipo vive separado de StockProductType en vez de ensancharlo:
// StockProductType sigue acotado a los dos tipos que sí participan de
// inventory_movements/stock_reservations, sin arrastrar 'combo' a esa
// superficie que nunca lo necesitó.
export type AdminStockProductType = StockProductType | 'combo'

// Filtro de tipo de producto — independiente del filtro de disponibilidad,
// ambos se combinan con AND en getAdminStockProductsPage.
export type AdminStockProductTypeFilter = 'all' | AdminStockProductType

export type AdminStockFilters = {
  search?: string
  availability?: AdminStockAvailabilityFilter
  productType?: AdminStockProductTypeFilter
  // Mismo criterio OR-dentro-de-cada-dimensión/AND-entre-dimensiones que
  // TshirtsPageFilters/CapsPageFilters/CombosPageFilters — se resuelven
  // delegando en getAdminTshirtsPage/getAdminCapsPage/getAdminCombosPage
  // (ver getAdminStockProductsPage), nunca reimplementando el filtro de
  // género/colección/etiqueta acá.
  genderIds?: string[]
  categoryIds?: string[]
  tagIds?: string[]
  // Checkbox "Bajo Pedido": true -> solo productos con made_to_order = true.
  // false/undefined no filtra. Solo aplica a camisetas y gorras (los Combos
  // no tienen esta propiedad): con el checkbox activo, getAdminStockProductsPage
  // deja de listar Combos.
  madeToOrder?: boolean
  // "Solo en Sale": restringe a productos con una promoción vigente ahora
  // mismo, reutilizando getTshirtIdsOnSale() / getCapIdsOnSale() /
  // getComboIdsOnSale() (la misma lógica del storefront). Con este filtro
  // activo, getAdminStockProductsPage lista camisetas, gorras y combos que
  // tengan una promoción vigente.
  onlySale?: boolean
}

export type AdminStockPageParams = { page: number; pageSize: number }

// Una fila por PRODUCTO (camiseta, gorra o combo), no por variante — ver
// getAdminStockProductsPage. on_hand/reserved/available son la SUMA de
// todas las variantes gestionadas de ese producto (null si ninguna está
// gestionada todavía, mismo criterio "sin dato = sin inventar un número"
// que AdminVariantStockRow); is_out_of_stock/is_low_stock se recalculan
// sobre esa suma con el mismo umbral global (stock_reservation_settings).
// Para 'combo', estos cinco campos se derivan de get_combo_availability en
// vez de sumar variant_stock (un Combo no tiene inventario propio) — ver
// aggregateComboAvailability en stock_service.ts.
export type AdminStockProductRow = {
  product_type: AdminStockProductType
  product_id: string
  product_name: string
  product_reference: string
  price: number
  image_url: string | null
  on_hand: number | null
  reserved: number | null
  available: number | null
  is_managed: boolean
  is_out_of_stock: boolean
  is_low_stock: boolean
}

export type AdminStockProductsPageResult = { items: AdminStockProductRow[]; total: number }

// Resultado compartido de admin_set_tshirt_variant_stock /
// admin_set_cap_variant_stock — misma forma exacta en ambas RPCs (ver
// 20260909040000_admin_variant_stock_unified.sql), así que un único tipo
// las cubre a las dos.
export type AdminSetVariantStockResult = {
  variant_id: string
  on_hand: number
  reserved: number
  available: number
  // NULL cuando el nuevo valor era igual al anterior (sin cambio real, sin
  // movimiento registrado).
  movement_id: string | null
}

// ============================================================
// Disponibilidad pública de stock — Fase 3 (camisetas) / Fase 4A (gorras)
// (ver supabase/migrations/20260908000000_public_stock_availability.sql /
// 20260909030000_public_cap_stock_availability.sql)
// ============================================================

// Fila de get_tshirt_variant_availability / get_cap_variant_availability —
// misma forma exacta en ambas RPCs. SOLO variantes gestionadas (con fila
// en tshirt_variant_stock/cap_variant_stock) aparecen en el resultado; una
// variante ausente del arreglo devuelto es "no gestionada" =
// disponibilidad ilimitada, mismo contrato que usan internamente
// reserve_tshirt_variant_stock/reserve_cap_variant_stock. Nunca incluye
// on_hand/reserved crudos — a diferencia de AdminVariantStockRow, esta es
// la única forma en que el storefront (detalle de producto, carrito,
// checkout) puede leer disponibilidad, y solo ve el número ya derivado +
// dos banderas.
export type VariantAvailability = {
  variant_id: string
  available: number
  is_out_of_stock: boolean
  is_low_stock: boolean
}

// Fila de get_combo_availability (ver
// 20260913010000_combo_derived_stock_availability.sql) — un Combo nunca
// tiene inventario propio, su disponibilidad se deriva en tiempo de lectura
// del stock real de sus camisetas/gorras. SIEMPRE devuelve una fila por
// cada talla del Combo consultado (a diferencia de VariantAvailability, que
// omite lo no gestionado): `size` es una de combo.sizes, o el sentinel 'U'
// para un Combo sin camisetas (mismo sentinel que ya usa
// ComboPurchasePanel.tsx). `available` es NULL cuando ningún componente de
// esa talla está gestionado todavía en tshirt_variant_stock/
// cap_variant_stock (= sin límite conocido, nunca se inventa un número).
export type ComboAvailability = {
  combo_id: string
  size: Size | 'U'
  available: number | null
  is_out_of_stock: boolean
  is_low_stock: boolean
}
