// Colores preseleccionados al crear una camiseta nueva (compone la matriz
// DEFAULT_TSHIRT_CREATE_COLORS × SIZE_ORDER que arranca precargada en el
// selector de Variantes del formulario de creación, ver TshirtForm.tsx) —
// no es el catálogo completo (ver KNOWN_COLORS en color_map.ts, que sigue
// intacto y es lo que ofrece el selector para agregar más colores). Vive en
// un archivo compartido porque tanto el cliente (TshirtForm, para precargar
// el borrador editable) como el servidor (createTshirtAction, como
// fallback si no llega ningún borrador) necesitan el mismo valor.
// Title Case (igual que produce formatColorName, ver
// lib/utils/format_color_name.ts) — a propósito, NO en minúscula. Es la
// única fuente de color de este archivo que antes no pasaba por
// formatColorName antes de guardarse; esa inconsistencia de casing era la
// causa raíz de que una misma camiseta terminara con dos cadenas de color
// distintas ("negro"/"Negro") para lo que debía ser un único color — ver
// createTshirtAction (admin_tshirts_actions.ts), que además ahora normaliza
// con formatColorName como defensa en profundidad server-side.
export const DEFAULT_TSHIRT_CREATE_COLORS = ['Negro', 'Blanco', 'Crema']
