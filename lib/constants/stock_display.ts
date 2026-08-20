// Tope puramente visual de la barra de "últimas unidades" del detalle de
// producto (ver ProductPurchasePanel.tsx) — NO es el umbral de negocio que
// decide cuándo mostrar el aviso (ese es stock_reservation_settings.
// low_stock_threshold, configurable desde Admin -> Stock y nunca expuesto
// crudo al cliente, ver TshirtVariantAvailability.is_low_stock). Este valor
// solo define a partir de cuántas unidades la barra se considera "llena"
// (30 disponibles o más = barra al 100%); cambiarlo no altera cuándo se
// muestra el aviso, solo qué tan larga se ve la barra.
export const LOW_STOCK_BAR_MAX = 30
