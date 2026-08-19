// Colores preseleccionados al crear una camiseta nueva (compone la matriz
// DEFAULT_TSHIRT_CREATE_COLORS × SIZE_ORDER que arranca precargada en el
// selector de Variantes del formulario de creación, ver TshirtForm.tsx) —
// no es el catálogo completo (ver KNOWN_COLORS en color_map.ts, que sigue
// intacto y es lo que ofrece el selector para agregar más colores). Vive en
// un archivo compartido porque tanto el cliente (TshirtForm, para precargar
// el borrador editable) como el servidor (createTshirtAction, como
// fallback si no llega ningún borrador) necesitan el mismo valor.
export const DEFAULT_TSHIRT_CREATE_COLORS = ['negro', 'blanco', 'crema']
