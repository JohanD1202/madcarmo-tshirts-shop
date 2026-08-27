# Entregabilidad del correo de bienvenida del Newsletter (MADCARMO10)

> Objetivo: mejorar **legítimamente** la probabilidad de que el correo de
> bienvenida del Newsletter llegue a la pestaña **Principal** de Gmail en
> lugar de **Promociones**. No hay ninguna forma garantizada desde el código
> de forzar esa clasificación, y no se deben aplicar trucos que dañen la
> reputación del dominio.

## 1. Cómo se envía hoy este correo (auditoría)

El correo de bienvenida con el cupón `MADCARMO10` **no lo compone ni lo envía
Madcarmo**. El flujo real es:

1. `requestNewsletterSubscriptionAction` (`lib/actions/newsletter_actions.ts`)
   valida nombre/email/consentimientos server-side.
2. Registra al suscriptor como `confirmed` en `newsletter_subscribers`
   (`upsertConfirmedNewsletterSubscription`).
3. Llama a `syncNewsletterSubscriberToMailerLite`
   (`lib/newsletter/mailerlite_client.ts`), que hace `POST /subscribers` a la
   Connect API de MailerLite con `email`, `fields.name` y
   `fields.newsletter_discount`, y agrega al suscriptor al grupo
   **"Newsletter Madcarmo"** (`MAILERLITE_GROUP_ID` / `MAILERLITE_GROUP_NAME`).
4. **MailerLite** dispara su automatización de bienvenida configurada para ese
   grupo y **envía el correo desde su propia infraestructura**, con su propio
   remitente, su propio dominio de envío y su propia plantilla.

### Conclusión de la auditoría del código

- El único código que toca MailerLite es `mailerlite_client.ts`. **No arma
  asuntos, cuerpos, encabezados, `From`, `Reply-To` ni contenido** del correo
  de bienvenida: solo crea/actualiza un suscriptor y lo mete a un grupo.
- **No hay nada en el código que provoque una clasificación promocional.** No
  se añaden encabezados tipo `Precedence: bulk`, no se fuerza `List-Unsubscribe`
  de forma incorrecta, no se manipulan `X-*` headers, no se envía HTML pesado
  desde aquí. La operación es idempotente y mínima.
- El correo transaccional de Madcarmo (Resend, `lib/email/*`) es **otro
  sistema** (confirmaciones de pedido, códigos de verificación) y no
  interviene en el Newsletter.
- Con el cambio del punto 2 ("correo ya suscrito"), un email que ya está
  `confirmed` **ya no se reenvía a MailerLite**, así que Gmail deja de recibir
  envíos repetidos del mismo contenido al mismo destinatario (los envíos
  repetidos y de bajo engagement empujan a "Promociones" y a veces a Spam).

**Por lo tanto: el punto 1 es casi enteramente configuración en
MailerLite + DNS. No se requieren cambios de código** (más allá del punto 2,
ya aplicado, que reduce reenvíos innecesarios).

## 2. Por qué Gmail lo pone en "Promociones"

La pestaña la decide Gmail con señales que **el código no controla**:

- El correo se envía **desde el dominio de MailerLite** (o desde un dominio de
  envío propio verificado en MailerLite), no desde `@madcarmo.*` directamente.
- Es un correo **masivo/automatizado** con `List-Unsubscribe`, enlaces de
  tracking de MailerLite y, normalmente, contenido con imágenes, botón de CTA
  y un cupón — señales legítimas de "promoción".
- Reputación del dominio/IP de envío y **engagement histórico** (aperturas,
  clics, marcado como spam, mover a Principal) de esa lista.

Nada de esto se puede "forzar" a Principal sin engañar los filtros, lo cual
está fuera de alcance por decisión explícita.

## 3. Acciones manuales recomendadas (MailerLite / DNS / Vercel)

Ninguna de estas es un cambio de código. Priorizadas:

### 3.1 Autenticación del dominio (la más importante) — DNS

En MailerLite → *Settings → Domains*, autenticar el dominio de envío y
publicar en el DNS del dominio:

- **SPF**: incluir el mecanismo de MailerLite en el registro TXT `v=spf1` del
  dominio de envío (ej. `include:_spf.mailerlite.com`), sin superar 10 lookups
  y con un único registro SPF.
- **DKIM**: publicar el/los CNAME o TXT de clave DKIM que MailerLite genera
  para el dominio. Verificar que MailerLite lo marque como "verificado".
- **DMARC**: registro TXT en `_dmarc.<dominio>` con al menos
  `v=DMARC1; p=none; rua=mailto:dmarc@<dominio>` y subir gradualmente a
  `p=quarantine` / `p=reject` una vez confirmado que SPF+DKIM alinean.
- **Custom sending domain / return-path**: si MailerLite ofrece dominio de
  envío propio (return-path alineado), usarlo. La alineación de dominio entre
  `From`, DKIM `d=` y return-path es lo que más ayuda a salir de Promociones y
  a no caer en Spam.

Comprobar con herramientas tipo `mail-tester.com` o el "Ver original" de Gmail
que aparezca `SPF: PASS`, `DKIM: PASS`, `DMARC: PASS` y alineación.

### 3.2 Remitente y Reply-To — MailerLite

- **From**: usar un remitente con nombre reconocible y una dirección del
  dominio propio ya autenticado (ej. `hola@madcarmo.co`), **no** un
  `noreply@` ni un dominio genérico.
- **Reply-To**: una dirección real y monitoreada del mismo dominio. Un
  Reply-To válido y respuestas reales de usuarios son señal positiva para
  Principal.
- Mantener el mismo remitente estable en el tiempo (cambiarlo reinicia la
  reputación).

### 3.3 Contenido de la plantilla de bienvenida — MailerLite

No quitar el contenido promocional legítimo (el cupón es el motivo del
correo). Sí conviene:

- Que el **primer correo** sea sobrio: más texto que imágenes, un solo CTA,
  ratio texto/imagen alto, sin muros de banners. Los correos que "parecen
  carta personal" tienden más a Principal.
- Asunto claro y honesto, sin `MAYÚSCULAS`, sin `!!!`, sin `$$$`, sin
  "GRATIS"/"100% OFF" gritado.
- Un solo `List-Unsubscribe` (lo pone MailerLite) y que funcione.
- Personalización real con `{$name}` (ya se envía `fields.name` desde el
  código) — un saludo por nombre ayuda.
- Evitar acortadores de URL de terceros y exceso de enlaces de tracking.
- Precargar/entibiar la lista: si el volumen sube de golpe desde una IP/d
  dominio nuevos, la reputación sufre. Crecer gradualmente.

### 3.4 Higiene de lista y engagement

- No importar listas compradas ni contactos viejos sin consentimiento.
- Con el punto 2 ya no se re-suscribe ni se reenvía a un `confirmed`; mantener
  esa idempotencia.
- Pedir a los primeros suscriptores (equipo, conocidos) que **abran, hagan
  clic y muevan el correo a Principal** y respondan: Gmail aprende esa señal
  por dominio remitente.
- Revisar en MailerLite las métricas de bounce/spam y limpiar rebotes duros.

### 3.5 Variables de entorno (Vercel) — ya soportadas por el código

- `MAILERLITE_API_KEY` (server-only).
- `MAILERLITE_GROUP_ID` recomendado (evita resolver el grupo por nombre en
  cada alta). Alternativamente `MAILERLITE_GROUP_NAME`.
- El grupo **"Newsletter Madcarmo"** debe existir **con su automatización de
  bienvenida ya publicada**; el código nunca lo crea.

## 4. Qué NO hacer (fuera de alcance por decisión)

- No inyectar encabezados para "parecer" transaccional (`Precedence`,
  `X-Priority`, categorías falsas).
- No enviar el correo de bienvenida desde Resend/Madcarmo para saltarse
  MailerLite: fragmenta la reputación y duplica sistemas.
- No quitar el cupón/oferta del correo solo para engañar el filtro.
- No usar dominios "primos" ni IPs compartidas de baja reputación.

## 5. Resumen

| Palanca | Dónde | Impacto | Cambio de código |
|---|---|---|---|
| SPF + DKIM + DMARC alineados, dominio de envío propio | DNS + MailerLite | Alto | No |
| From con dominio propio + Reply-To real | MailerLite | Alto | No |
| Primer correo sobrio (texto > imágenes, 1 CTA) | MailerLite (plantilla) | Medio | No |
| Engagement inicial (abrir/clic/mover a Principal/responder) | Usuarios | Medio/Alto | No |
| No reenviar a `confirmed` | `newsletter_actions.ts` | Bajo/Medio | **Ya aplicado (punto 2)** |
| Crecer volumen gradualmente, higiene de lista | MailerLite | Medio | No |

**El código no puede garantizar la pestaña "Principal".** Con el dominio bien
autenticado, un remitente estable del dominio propio, una plantilla de primer
contacto sobria y buen engagement inicial, se maximiza la probabilidad de
forma legítima; la decisión final es de Gmail.
