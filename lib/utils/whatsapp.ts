// Número de contacto de Madcarmo (sin indicativo de país) y mensaje
// predefinido para el botón flotante y el ícono de WhatsApp del footer —
// una sola fuente de verdad para que ambos siempre abran el mismo chat.
const WHATSAPP_PHONE_CO = '573052623591' // 57 = indicativo Colombia + número oficial Madcarmo (305 262 3591), sin el 0/espacios
const WHATSAPP_DEFAULT_MESSAGE = 'Hola, necesito asesoría para comprar.'

// Arma el enlace wa.me con el mensaje URL-encoded (encodeURIComponent, no a
// mano: espacios/tildes/coma deben salir exactamente como wa.me los espera,
// ej. "í" -> %C3%AD, " " -> %20, "," -> %2C).
export function getWhatsAppLink(message: string = WHATSAPP_DEFAULT_MESSAGE): string {
  return `https://wa.me/${WHATSAPP_PHONE_CO}?text=${encodeURIComponent(message)}`
}
