// Servidor de pagos de RobinGames Shop (Cloudflare Worker).
// Solo atiende direcciones /api/*. Aquí viven los secretos (Wompi y Supabase): NUNCA se envían al navegador.
//
//   POST /api/checkout        crea el pedido (precios calculados AQUÍ, no por el navegador) y devuelve el enlace de pago
//   POST /api/coupon          valida un código de descuento contra el carrito
//   POST /api/wompi-webhook   Wompi avisa el resultado del pago; se verifica su firma y se entrega el pedido
//   GET  /api/order           el cliente consulta su pedido con su código privado

interface Env {
  ASSETS: { fetch(request: Request): Promise<Response> }
  SITE_URL: string
  SUPABASE_URL: string
  WOMPI_PUBLIC_KEY: string
  SUPABASE_SERVICE_KEY: string // secreto
  WOMPI_INTEGRITY_SECRET: string // secreto
  WOMPI_EVENTS_SECRET: string // secreto
  RESEND_API_KEY?: string // secreto (correos al cliente; si falta, no se envían)
  EMAIL_FROM?: string // ej. "RobinGames Shop <pedidos@robingames.shop>"
  SUPABASE_PUBLIC_KEY?: string // llave publicable (para comprobar que quien pide un correo de prueba es administrador)
  WHATSAPP_NUMBER?: string
}

// Videos con los pasos para instalar el juego, por plataforma ("(PS5)" / "(PS4)" al final del nombre) y tipo de cuenta.
const INSTALL_GUIDES = {
  PS5: { principal: 'https://youtu.be/_pYcSaiqano', secundaria: 'https://youtu.be/dWvCzf5oocE' },
  PS4: { principal: 'https://youtu.be/NNPse6vdqLs', secundaria: 'https://youtu.be/s7AZvw9nNZw' },
} as const
function installGuideUrl(productName: string, accountType?: string | null): string | undefined {
  if (accountType !== 'principal' && accountType !== 'secundaria') return undefined
  const m = /\((PS5|PS4)\)\s*$/i.exec(productName.trim())
  if (!m) return undefined
  return INSTALL_GUIDES[m[1].toUpperCase() as 'PS5' | 'PS4'][accountType]
}
// Wompi no cobra montos muy pequeños: con saldo parcial siempre queda al menos esto por pagar en línea.
const MIN_CASH_PAYMENT = 2000
const WOMPI_CHECKOUT = 'https://checkout.wompi.co/p/'
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const PAID_STATUSES = ['pagado', 'enviado', 'entregado', 'requiere_atencion']

// ---------------------------------------------------------------- utilidades
function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  })
}

async function sha256Hex(text: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('')
}

function randomHex(bytes: number): string {
  const data = crypto.getRandomValues(new Uint8Array(bytes))
  return Array.from(data, (b) => b.toString(16).padStart(2, '0')).join('')
}

function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false
  let diff = 0
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return diff === 0
}

function supabase(env: Env, path: string, init: RequestInit = {}): Promise<Response> {
  const key = env.SUPABASE_SERVICE_KEY
  const headers: Record<string, string> = { apikey: key, 'content-type': 'application/json' }
  // Las llaves antiguas (JWT) también van en Authorization; las nuevas (sb_secret_...) solo en apikey.
  if (key.startsWith('eyJ')) headers.Authorization = `Bearer ${key}`
  return fetch(`${env.SUPABASE_URL}${path}`, { ...init, headers: { ...headers, ...(init.headers as Record<string, string> | undefined) } })
}

async function rpc<T>(env: Env, fn: string, args: Record<string, unknown>): Promise<T> {
  const res = await supabase(env, `/rest/v1/rpc/${fn}`, { method: 'POST', body: JSON.stringify(args) })
  if (!res.ok) throw new Error(`rpc ${fn} falló (${res.status}): ${await res.text()}`)
  return (await res.json()) as T
}

async function select<T>(env: Env, path: string): Promise<T[]> {
  const res = await supabase(env, `/rest/v1/${path}`)
  if (!res.ok) throw new Error(`consulta falló (${res.status}): ${await res.text()}`)
  return (await res.json()) as T[]
}

async function readBody(request: Request, maxChars: number): Promise<string | null> {
  const text = await request.text()
  return text.length > maxChars ? null : text
}

// ---------------------------------------------------------------- POST /api/checkout
interface ProductRow {
  id: string
  name: string
  platform: string | null
  price: number | string
  price_secondary: number | string | null
  options: { label: string; price: number | string }[] | null
  available: boolean
  buy_mode: string
  stock: number | null
  fulfillment: string | null
}

interface CouponResult {
  ok: boolean
  error?: string
  code?: string
  kind?: string
  value?: number
  discount?: number
}

interface OrderLine {
  product_id: string
  product_name: string
  account_type: string
  option_label: string
  fulfillment: string
  quantity: number
  unit_price: number
}

/** Precios y disponibilidad SIEMPRE desde la base de datos. Devuelve las líneas del pedido o una respuesta de error. */
async function priceCart(env: Env, rawItems: unknown): Promise<{ lines: OrderLine[]; needsShipping: boolean } | Response> {
  if (!Array.isArray(rawItems) || rawItems.length === 0 || rawItems.length > 20) {
    return json({ error: 'Tu carrito está vacío.' }, 400)
  }
  const wanted: { productId: string; accountType: string; optionLabel: string; quantity: number }[] = []
  for (const it of rawItems as Record<string, unknown>[]) {
    const productId = String(it.productId ?? '')
    const quantity = Number(it.quantity)
    if (!UUID_RE.test(productId) || !Number.isInteger(quantity) || quantity < 1 || quantity > 10) {
      return json({ error: 'Hay un producto inválido en el carrito.' }, 400)
    }
    wanted.push({
      productId,
      accountType: it.accountType === 'secundaria' ? 'secundaria' : 'principal',
      optionLabel: String(it.optionLabel ?? '').slice(0, 100),
      quantity,
    })
  }

  // Precios y disponibilidad SIEMPRE desde la base de datos.
  const ids = [...new Set(wanted.map((w) => w.productId))]
  const products = await select<ProductRow>(
    env,
    `products?id=in.(${ids.join(',')})&select=id,name,platform,price,price_secondary,options,available,buy_mode,stock,fulfillment`,
  )
  const byId = new Map(products.map((p) => [p.id, p]))
  const availability = await select<{ product_id: string; account_type: string; available: number }>(
    env,
    `account_availability?product_id=in.(${ids.join(',')})&select=product_id,account_type,available`,
  ).catch(() => [])

  const lines: OrderLine[] = []
  let needsShipping = false // hay productos físicos: se piden los datos de envío
  const used = new Map<string, number>() // unidades pedidas por producto+tipo (para no pasarse del inventario)
  for (const w of wanted) {
    const p = byId.get(w.productId)
    if (!p || !p.available) return json({ error: 'Un producto del carrito ya no está disponible.' }, 409)
    if (p.buy_mode !== 'online') return json({ error: `"${p.name}" se compra por WhatsApp.` }, 409)

    let unit: number
    let accountType = ''
    let optionLabel = ''
    const options = p.options ?? []
    if (options.length > 0) {
      const opt = options.find((o) => o.label === w.optionLabel)
      if (!opt) return json({ error: `Elige una opción para "${p.name}".` }, 400)
      unit = Number(opt.price)
      optionLabel = opt.label
    } else if (w.accountType === 'secundaria' || (p.price_secondary !== null && Number(p.price_secondary) === Number(p.price))) {
      if (p.price_secondary === null) return json({ error: `"${p.name}" no tiene cuenta secundaria.` }, 409)
      unit = Number(p.price_secondary)
      accountType = 'secundaria'
    } else {
      unit = Number(p.price)
      accountType = p.price_secondary !== null || p.fulfillment === 'auto' ? 'principal' : ''
    }
    if (!Number.isFinite(unit) || unit <= 0) return json({ error: 'Precio no válido.' }, 409)

    const key = `${p.id}|${accountType}`
    const total = (used.get(key) ?? 0) + w.quantity
    used.set(key, total)
    if (p.fulfillment === 'auto') {
      const left = availability.find((a) => a.product_id === p.id && a.account_type === accountType)?.available ?? 0
      if (total > left) return json({ error: `"${p.name}" está agotado o quedan menos unidades.` }, 409)
    }
    if (p.stock !== null) needsShipping = true
    if (p.stock !== null && total > p.stock) {
      return json({ error: `De "${p.name}" solo quedan ${p.stock} unidades.` }, 409)
    }

    lines.push({
      product_id: p.id,
      product_name: p.platform ? `${p.name} (${p.platform})` : p.name,
      account_type: accountType,
      option_label: optionLabel,
      fulfillment: p.fulfillment === 'auto' ? 'auto' : 'manual',
      quantity: w.quantity,
      unit_price: unit,
    })
  }
  return { lines, needsShipping }
}

async function handleCheckout(request: Request, env: Env, url: URL): Promise<Response> {
  if (request.method !== 'POST') return json({ error: 'Método no permitido.' }, 405)
  // Solo se acepta desde la propia página (evita que otros sitios disparen pedidos).
  if (request.headers.get('Origin') !== url.origin) return json({ error: 'Origen no permitido.' }, 403)
  if (!env.WOMPI_PUBLIC_KEY || !env.WOMPI_INTEGRITY_SECRET || !env.SUPABASE_SERVICE_KEY) {
    return json({ error: 'El pago en línea todavía no está disponible. Puedes comprar por WhatsApp.' }, 503)
  }

  const raw = await readBody(request, 20_000)
  if (raw === null) return json({ error: 'Solicitud demasiado grande.' }, 413)
  let body: { items?: unknown; coupon?: unknown; useWallet?: unknown; customer?: { shipping?: Record<string, unknown>; name?: unknown; email?: unknown; emailConfirm?: unknown; phone?: unknown } }
  try {
    body = JSON.parse(raw)
  } catch {
    return json({ error: 'Solicitud inválida.' }, 400)
  }

  // --- pago con saldo: exige sesión con correo confirmado
  let walletUser: AuthedUser | null = null
  if (body.useWallet === true) {
    const u = await confirmedUser(request, env)
    if (u instanceof Response) return u
    walletUser = u
  }
  // Con sesión iniciada (correo confirmado) la compra suma cashback; sin sesión se compra normal.
  let shopper: AuthedUser | null = walletUser
  if (!shopper && (request.headers.get('Authorization') ?? '').startsWith('Bearer ')) {
    const u = await confirmedUser(request, env)
    if (!(u instanceof Response)) shopper = u
  }

  // --- datos del cliente
  const name = String(body.customer?.name ?? '').trim()
  const email = String(body.customer?.email ?? '').trim().toLowerCase()
  const phone = String(body.customer?.phone ?? '').replace(/[^\d+]/g, '')
  if (name.length < 2 || name.length > 80) return json({ error: 'Escribe tu nombre.' }, 400)
  if (email.length > 254 || !EMAIL_RE.test(email)) return json({ error: 'El correo no es válido.' }, 400)
  // El correo se escribe dos veces: ahí llegan las credenciales y un error significaría perderlas.
  const emailConfirm = String(body.customer?.emailConfirm ?? '').trim().toLowerCase()
  if (emailConfirm !== email) return json({ error: 'Los dos correos no coinciden. Revísalos.' }, 400)
  if (phone.replace(/\D/g, '').length < 7 || phone.length > 16) return json({ error: 'El celular no es válido.' }, 400)

  // --- productos pedidos
  const priced = await priceCart(env, body.items)
  if (priced instanceof Response) return priced
  const { lines, needsShipping } = priced

  // --- datos de envío (solo si hay productos físicos o consolas)
  let shipping: { document: string; department: string; city: string; address: string; notes: string } | null = null
  if (needsShipping) {
    const sh = body.customer?.shipping ?? {}
    const clean = (v: unknown, max: number) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max)
    shipping = {
      document: clean(sh.document, 20).replace(/[^\dA-Za-z.-]/g, ''),
      department: clean(sh.department, 40),
      city: clean(sh.city, 60),
      address: clean(sh.address, 160),
      notes: clean(sh.notes, 200),
    }
    if (shipping.document.replace(/\D/g, '').length < 5) return json({ error: 'Escribe tu número de documento (cédula) para el envío.' }, 400)
    if (shipping.department.length < 3) return json({ error: 'Elige el departamento del envío.' }, 400)
    if (shipping.city.length < 2) return json({ error: 'Escribe la ciudad o municipio del envío.' }, 400)
    if (shipping.address.length < 6) return json({ error: 'Escribe la dirección completa del envío.' }, 400)
  }

  const subtotal = lines.reduce((sum, l) => sum + l.unit_price * l.quantity, 0)
  // Cupón: se vuelve a validar aquí; el descuento nunca lo decide el navegador.
  let couponCode: string | null = null
  let discount = 0
  const couponText = String(body.coupon ?? '').trim()
  if (couponText) {
    const v = await rpc<CouponResult>(env, 'validate_coupon', { p_code: couponText.slice(0, 40), p_subtotal: subtotal })
    if (!v.ok) return json({ error: v.error ?? 'El código no es válido.' }, 400)
    couponCode = v.code ?? null
    discount = Number(v.discount ?? 0)
  }
  const total = subtotal - discount
  // Saldo del cliente: si alcanza paga todo el pedido; si no, se descuenta lo que tenga y el resto se paga en línea.
  let walletFull = false
  let walletPart = 0
  if (walletUser) {
    try {
      await rpc(env, 'wallet_refund_stale', { p_user: walletUser.id })
    } catch {
      /* sin migración de cashback todavía */
    }
    const balance = Number(await rpc<number>(env, 'wallet_balance', { p_user: walletUser.id }))
    if (balance >= total) walletFull = true
    else walletPart = Math.max(0, Math.min(balance, total - MIN_CASH_PAYMENT))
    if (!walletFull && walletPart <= 0) return json({ error: 'No tienes saldo disponible. Paga en línea.' }, 409)
  }
  const reference = `GR-${randomHex(8).toUpperCase()}`
  const token = randomHex(24) // 48 caracteres: es la "llave" privada para ver el pedido

  await rpc<string>(env, 'create_order', {
    p_name: name,
    p_email: email,
    p_phone: phone,
    p_ref: reference,
    p_token: token,
    p_items: lines,
    p_shipping: shipping,
    p_coupon: couponCode,
    p_discount: discount,
  })

  if (shopper) {
    // Se deja constancia de quién compró (así se le acredita el cashback cuando el pago se confirme).
    await supabase(env, `/rest/v1/orders?public_ref=eq.${reference}`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json', Prefer: 'return=minimal' },
      body: JSON.stringify({ customer_id: shopper.id }),
    })
  }

  let payable = total
  if (walletUser && walletPart > 0) {
    const reserved = await rpc<string>(env, 'wallet_reserve', { p_ref: reference, p_user: walletUser.id, p_amount: walletPart })
    if (reserved !== 'ok') {
      await supabase(env, `/rest/v1/orders?public_ref=eq.${reference}&status=eq.pendiente`, {
        method: 'PATCH',
        headers: { 'content-type': 'application/json', Prefer: 'return=minimal' },
        body: JSON.stringify({ status: 'cancelado' }),
      })
      return json({ error: 'Tu saldo cambió. Revisa el total e intenta de nuevo.' }, 409)
    }
    payable = total - walletPart
  }

  if (walletUser && walletFull) {
    const paid = await rpc<string>(env, 'pay_order_with_wallet', { p_ref: reference, p_user: walletUser.id })
    if (paid === 'entregado' || paid === 'pagado') {
      try {
        await sendOrderEmail(env, reference)
      } catch (err) {
        console.error('correo no enviado:', err instanceof Error ? err.message : err)
      }
      return json({ orderUrl: `/pedido/${reference}?t=${token}` })
    }
    // Sin saldo suficiente (u otro problema): el pedido no se cobró, se cancela.
    await supabase(env, `/rest/v1/orders?public_ref=eq.${reference}&status=eq.pendiente`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json', Prefer: 'return=minimal' },
      body: JSON.stringify({ status: 'cancelado' }),
    })
    return json({ error: paid === 'insufficient' ? 'Tu saldo no alcanza para este pedido. Recarga o paga en línea.' : 'No se pudo pagar con saldo. Intenta de nuevo.' }, 409)
  }

  const amountInCents = Math.round(payable * 100)
  // Firma de integridad de Wompi: SHA-256 de  referencia + monto en centavos + moneda + secreto
  const integrity = await sha256Hex(`${reference}${amountInCents}COP${env.WOMPI_INTEGRITY_SECRET}`)
  const params = new URLSearchParams({
    'public-key': env.WOMPI_PUBLIC_KEY,
    currency: 'COP',
    'amount-in-cents': String(amountInCents),
    reference,
    'signature:integrity': integrity,
    'redirect-url': `${env.SITE_URL}/pedido/${reference}?t=${token}`,
    'customer-data:email': email,
    'customer-data:full-name': name,
  })
  return json({ checkoutUrl: `${WOMPI_CHECKOUT}?${params.toString()}` })
}

// ---------------------------------------------------------------- POST /api/coupon
// Revisa un código contra el carrito y dice cuánto descuenta (el pedido lo vuelve a validar).
async function handleCoupon(request: Request, env: Env, url: URL): Promise<Response> {
  if (request.method !== 'POST') return json({ error: 'Método no permitido.' }, 405)
  if (request.headers.get('Origin') !== url.origin) return json({ error: 'Origen no permitido.' }, 403)
  if (!env.SUPABASE_SERVICE_KEY) return json({ error: 'Los códigos no están disponibles todavía.' }, 503)
  const raw = await readBody(request, 20_000)
  if (raw === null) return json({ error: 'Solicitud demasiado grande.' }, 413)
  let body: { items?: unknown; code?: unknown }
  try {
    body = JSON.parse(raw)
  } catch {
    return json({ error: 'Solicitud inválida.' }, 400)
  }
  const code = String(body.code ?? '').trim()
  if (code.length < 3 || code.length > 40) return json({ error: 'Escribe tu código de descuento.' }, 400)
  const priced = await priceCart(env, body.items)
  if (priced instanceof Response) return priced
  const subtotal = priced.lines.reduce((sum, l) => sum + l.unit_price * l.quantity, 0)
  const v = await rpc<CouponResult>(env, 'validate_coupon', { p_code: code, p_subtotal: subtotal })
  if (!v.ok) return json({ error: v.error ?? 'El código no es válido.' }, 400)
  return json({ code: v.code, kind: v.kind, value: v.value, discount: v.discount })
}

// ---------------------------------------------------------------- POST /api/wompi-webhook
function pick(data: unknown, path: string): string | undefined {
  let cur: unknown = data
  for (const part of path.split('.')) {
    if (cur === null || typeof cur !== 'object') return undefined
    cur = (cur as Record<string, unknown>)[part]
  }
  return cur === undefined || cur === null ? undefined : String(cur)
}

async function handleWebhook(request: Request, env: Env): Promise<Response> {
  if (request.method !== 'POST') return json({ error: 'Método no permitido.' }, 405)
  if (!env.WOMPI_EVENTS_SECRET || !env.SUPABASE_SERVICE_KEY) return json({ error: 'No configurado.' }, 503)

  const raw = await readBody(request, 100_000)
  if (raw === null) return json({ error: 'Solicitud demasiado grande.' }, 413)
  let event: {
    event?: string
    data?: { transaction?: { id?: string; reference?: string; status?: string; amount_in_cents?: number } }
    signature?: { properties?: string[]; checksum?: string }
    timestamp?: number
  }
  try {
    event = JSON.parse(raw)
  } catch {
    return json({ error: 'Solicitud inválida.' }, 400)
  }

  // Verificación de la firma: valores de "properties" (en orden) + timestamp + secreto de eventos → SHA-256.
  const props = event.signature?.properties
  if (!Array.isArray(props) || props.length === 0 || typeof event.timestamp !== 'number') {
    return json({ error: 'Firma ausente.' }, 401)
  }
  const values = props.map((p) => pick(event.data, p))
  if (values.some((v) => v === undefined)) return json({ error: 'Firma inválida.' }, 401)
  const expected = await sha256Hex(`${values.join('')}${event.timestamp}${env.WOMPI_EVENTS_SECRET}`)
  const provided = (request.headers.get('X-Event-Checksum') ?? event.signature?.checksum ?? '').toLowerCase()
  if (!safeEqual(expected, provided)) return json({ error: 'Firma inválida.' }, 401)

  // Firma válida: solo importan los cambios de estado de una transacción.
  const tx = event.data?.transaction
  if (event.event !== 'transaction.updated' || !tx?.reference || !tx.status || typeof tx.amount_in_cents !== 'number') {
    return json({ ok: true })
  }
  // Las recargas de saldo (referencia SR-...) se acreditan aparte; nunca tocan los pedidos.
  if (tx.reference.startsWith('SR-')) {
    const credited = await rpc<string>(env, 'apply_topup', {
      p_ref: tx.reference,
      p_tx: String(tx.id ?? ''),
      p_status: tx.status,
      p_amount_cents: tx.amount_in_cents,
    })
    return json({ ok: true, result: credited })
  }
  const result = await rpc<string>(env, 'apply_payment', {
    p_ref: tx.reference,
    p_tx: String(tx.id ?? ''),
    p_status: tx.status,
    p_amount_cents: tx.amount_in_cents,
  })
  // Solo en el momento en que el pedido pasa a pagado/entregado se envía el correo (un reenvío de Wompi no lo duplica).
  if (result === 'entregado' || result === 'pagado') {
    try {
      await sendOrderEmail(env, tx.reference)
    } catch (err) {
      console.error('correo no enviado:', err instanceof Error ? err.message : err)
    }
    try {
      await rpc(env, 'grant_cashback', { p_ref: tx.reference }) // 0,5% para clientes con sesión
    } catch (err) {
      console.error('cashback no acreditado:', err instanceof Error ? err.message : err)
    }
  } else if (result === 'cancelled') {
    try {
      await rpc(env, 'wallet_refund', { p_ref: tx.reference }) // si usó saldo, se le devuelve
    } catch (err) {
      console.error('saldo no devuelto:', err instanceof Error ? err.message : err)
    }
  }
  return json({ ok: true, result })
}

// ---------------------------------------------------------------- correo al cliente (Resend)
function esc(text: unknown): string {
  return String(text ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

function cop(value: number): string {
  return `$${Math.round(value).toLocaleString('es-CO')}`
}

// Textos del correo que Robin puede editar en el panel (tabla store_settings). {nombre} y {pedido} se reemplazan.
const EMAIL_DEFAULTS = {
  email_subject: 'Tu pedido {pedido} · datos de tu compra',
  email_intro: '¡Gracias por tu compra, {nombre}! Aquí tienes los datos de tu pedido.',
  email_footer:
    'Guarda este correo: aquí están tus datos de acceso. Si el código de verificación no te funciona o tienes cualquier problema, escríbenos por WhatsApp. No compartas estos datos con nadie.',
}
type EmailTexts = typeof EMAIL_DEFAULTS

async function loadEmailTexts(env: Env): Promise<EmailTexts> {
  const texts: EmailTexts = { ...EMAIL_DEFAULTS }
  try {
    const rows = await select<{ key: string; value: string }>(
      env,
      'store_settings?select=key,value&key=in.(email_subject,email_intro,email_footer)',
    )
    for (const r of rows) {
      if (r.key in texts && r.value.trim()) texts[r.key as keyof EmailTexts] = r.value.trim().slice(0, 2000)
    }
  } catch {
    /* si la tabla aún no existe se usan los textos por defecto */
  }
  return texts
}

interface MailAccount {
  account_type: string
  login: string
  secret: string
  verification_code: string
  notes: string
}
interface MailItem {
  product_name: string
  account_type?: string | null
  option_label: string | null
  quantity: number
  fulfillment: string
  accounts: MailAccount[]
}
interface MailData {
  shipping?: boolean // pedido con envío físico
  ref: string
  name: string
  total: number
  link: string
  items: MailItem[]
}

function fill(text: string, data: MailData): string {
  return text.replace(/\{nombre\}/g, data.name.split(' ')[0]).replace(/\{pedido\}/g, data.ref)
}

function renderEmail(env: Env, textsIn: EmailTexts, data: MailData): { subject: string; html: string } {
  let texts = textsIn
  const para = (t: string) => esc(fill(t, data)).replace(/\n/g, '<br>')
  const field = (label: string, value: string) =>
    `<tr><td style="padding:6px 0;color:#6b7a70;font-size:12px;width:130px;vertical-align:top">${esc(label)}</td><td style="padding:6px 0;font-family:Consolas,monospace;font-size:15px;color:#111;word-break:break-all"><b>${esc(value)}</b></td></tr>`

  const blocks = data.items
    .map((it) => {
      const title = `${esc(it.product_name)}${it.option_label ? ` · ${esc(it.option_label)}` : ''} <span style="color:#6b7a70">x${it.quantity}</span>`
      if (it.accounts.length === 0) {
        const msg = data.shipping
          ? 'Estamos preparando tu envío; te avisaremos cuando salga.'
          : 'Estamos preparando tus datos de acceso. Te los enviaremos a este mismo correo en un momento.'
        return `<div style="margin:18px 0"><p style="margin:0 0 6px;font-weight:bold">${title}</p><p style="margin:0;color:#6b7a70;font-size:13px">${msg}</p></div>`
      }
      const guide = installGuideUrl(it.product_name, it.account_type)
      const cards = it.accounts
        .map(
          (a) => `<table role="presentation" style="width:100%;border:1px solid #bfe6cb;background:#f1fbf4;border-radius:10px;margin:8px 0" cellspacing="0" cellpadding="10"><tr><td>
<p style="margin:0 0 4px;color:#0a7a3a;font-size:12px;font-weight:bold">${a.secret === '-' ? 'TU TARJETA DE REGALO' : a.account_type === 'secundaria' ? 'CUENTA SECUNDARIA' : a.account_type === 'principal' ? 'CUENTA PRINCIPAL' : 'TUS DATOS DE ACCESO'}</p>
<table role="presentation" cellspacing="0" cellpadding="0" style="width:100%">${a.secret === '-' ? field('Código de la tarjeta', a.login) : field('Correo / usuario', a.login) + field('Contraseña', a.secret)}${a.verification_code ? field(a.secret === '-' ? 'PIN / clave' : a.account_type ? 'Código de verificación' : 'Perfil / PIN', a.verification_code) : ''}</table>
${a.notes ? `<p style="margin:6px 0 0;color:#444;font-size:12px">${esc(a.notes)}</p>` : ''}${!guide ? '' : `<p style="margin:10px 0 0"><a href="${guide}" style="display:inline-block;background:#0a7a3a;color:#ffffff;text-decoration:none;font-weight:bold;font-size:13px;padding:9px 16px;border-radius:999px">&#9654; Pasos de instalación</a></p>`}</td></tr></table>`,
        )
        .join('')
      return `<div style="margin:18px 0"><p style="margin:0 0 6px;font-weight:bold">${title}</p>${cards}</div>`
    })
    .join('')

  // Aún sin datos para entregar (pago recién confirmado): correo de "compra confirmada".
  const pendingOnly = data.items.length > 0 && data.items.every((it) => it.accounts.length === 0)
  if (pendingOnly) {
    texts = {
      email_subject: 'Compra confirmada · pedido {pedido}',
      email_intro: '¡Gracias por tu compra, {nombre}! Recibimos tu pago correctamente.',
      email_footer: data.shipping
        ? 'Estamos preparando tu envío. Guarda este correo y revisa el estado de tu pedido con el botón de abajo. Si tienes cualquier duda, escríbenos por WhatsApp.'
        : 'En un momento te enviaremos los datos de tu compra a este mismo correo. Si tienes cualquier duda, escríbenos por WhatsApp.',
    }
  }
  const wa = env.WHATSAPP_NUMBER ? `https://wa.me/${env.WHATSAPP_NUMBER}` : ''
  const html = `<!doctype html><html><body style="margin:0;background:#eef2ef">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#eef2ef"><tr><td align="center" style="padding:20px 10px">
<table role="presentation" width="560" cellspacing="0" cellpadding="0" style="max-width:560px;width:100%;background:#ffffff;border-radius:14px;overflow:hidden;font-family:Arial,Helvetica,sans-serif;color:#111">
<tr><td align="center" style="background:#000000;padding:18px"><img src="${esc(env.SITE_URL)}/logo-email.png" width="120" height="120" alt="RobinGames Shop" style="display:block;border:0"></td></tr>
<tr><td style="padding:24px 26px">
<h2 style="margin:0 0 8px;font-size:20px">${para(texts.email_intro)}</h2>
<p style="margin:0;color:#6b7a70;font-size:13px">Pedido ${esc(data.ref)} · Total ${cop(data.total)}</p>
${blocks}
<p style="margin:20px 0 14px;font-size:13px;color:#333;line-height:1.5">${para(texts.email_footer)}</p>
<p style="margin:0 0 6px"><a href="${esc(data.link)}" style="display:inline-block;background:#16c75a;color:#04210f;text-decoration:none;font-weight:bold;font-size:14px;padding:11px 20px;border-radius:999px">Ver mi pedido</a>
${wa ? ` <a href="${esc(wa)}" style="display:inline-block;border:1px solid #16c75a;color:#0a7a3a;text-decoration:none;font-weight:bold;font-size:14px;padding:10px 20px;border-radius:999px">Escribir por WhatsApp</a>` : ''}</p>
<p style="margin:14px 0 0;font-size:11px;color:#8a978f">La página de tu pedido es privada: no compartas el enlace.</p>
</td></tr>
<tr><td align="center" style="background:#f6f8f7;padding:12px;font-size:11px;color:#8a978f">RobinGames Shop · Santa Rosa de Cabal</td></tr>
</table></td></tr></table></body></html>`
  return { subject: fill(texts.email_subject, data), html }
}

async function resendSend(env: Env, to: string, mail: { subject: string; html: string }): Promise<void> {
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, 'content-type': 'application/json' },
    body: JSON.stringify({ from: env.EMAIL_FROM, to: [to], subject: mail.subject, html: mail.html }),
  })
  if (!res.ok) throw new Error(`Resend ${res.status}: ${await res.text()}`)
}

interface MailOrder {
  id: string
  public_ref: string
  access_token: string
  customer_name: string
  customer_email: string
  total: number | string
  shipping_city: string | null
  order_items: { id: string; product_name: string; account_type: string | null; option_label: string | null; quantity: number; fulfillment: string }[]
}

async function sendOrderEmail(env: Env, ref: string): Promise<void> {
  if (!env.RESEND_API_KEY || !env.EMAIL_FROM) return // correo no configurado: la página igual muestra los datos
  const rows = await select<MailOrder>(
    env,
    `orders?public_ref=eq.${ref}&select=id,public_ref,access_token,customer_name,customer_email,total,shipping_city,order_items(id,product_name,account_type,option_label,quantity,fulfillment)`,
  )
  const order = rows[0]
  if (!order) return
  const accounts = await select<MailAccount & { order_item_id: string }>(
    env,
    `game_accounts?order_id=eq.${order.id}&select=order_item_id,account_type,login,secret,verification_code,notes`,
  )
  // Datos que Robin escribió a mano desde el panel (streaming, suscripciones...). La tabla puede no existir aún.
  try {
    const manual = await select<{ order_item_id: string; login: string; secret: string; verification_code: string; notes: string }>(
      env,
      `manual_deliveries?order_id=eq.${order.id}&select=order_item_id,login,secret,verification_code,notes&order=created_at`,
    )
    for (const m of manual) accounts.push({ ...m, account_type: '' })
  } catch {
    /* sin migración: no hay entregas manuales */
  }
  const data: MailData = {
    shipping: Boolean(order.shipping_city),
    ref: order.public_ref,
    name: order.customer_name,
    total: Number(order.total),
    link: `${env.SITE_URL}/pedido/${order.public_ref}?t=${order.access_token}`,
    items: order.order_items.map((it) => ({
      product_name: it.product_name,
      account_type: it.account_type,
      option_label: it.option_label,
      quantity: it.quantity,
      fulfillment: it.fulfillment,
      accounts: accounts.filter((a) => a.order_item_id === it.id),
    })),
  }
  await resendSend(env, order.customer_email, renderEmail(env, await loadEmailTexts(env), data))
}

// Comprueba que quien llama es un administrador con sesión iniciada. Devuelve la respuesta de error, o null si está bien.
async function requireAdmin(request: Request, env: Env, url: URL): Promise<Response | null> {
  if (request.method !== 'POST') return json({ error: 'Método no permitido.' }, 405)
  if (request.headers.get('Origin') !== url.origin) return json({ error: 'Origen no permitido.' }, 403)
  const auth = request.headers.get('Authorization') ?? ''
  if (!auth.startsWith('Bearer ') || !env.SUPABASE_PUBLIC_KEY) return json({ error: 'No autorizado.' }, 401)
  const adminRes = await fetch(`${env.SUPABASE_URL}/rest/v1/rpc/is_admin`, {
    method: 'POST',
    headers: { apikey: env.SUPABASE_PUBLIC_KEY, Authorization: auth, 'content-type': 'application/json' },
    body: '{}',
  })
  if (!adminRes.ok || (await adminRes.json()) !== true) return json({ error: 'No autorizado.' }, 403)
  return null
}

// Usuario de la sesión (Bearer) con correo confirmado por el enlace. Devuelve el usuario o la respuesta de error.
type AuthedUser = { id: string; email: string; name: string }
async function confirmedUser(request: Request, env: Env): Promise<AuthedUser | Response> {
  const auth = request.headers.get('Authorization') ?? ''
  if (!auth.startsWith('Bearer ') || !env.SUPABASE_PUBLIC_KEY) return json({ error: 'No autorizado.' }, 401)
  const res = await fetch(`${env.SUPABASE_URL}/auth/v1/user`, { headers: { apikey: env.SUPABASE_PUBLIC_KEY, Authorization: auth } })
  if (!res.ok) return json({ error: 'Tu sesión venció. Entra de nuevo.' }, 401)
  const u = (await res.json()) as { id?: string; email?: string; email_confirmed_at?: string | null; confirmation_sent_at?: string | null; user_metadata?: { name?: unknown } }
  if (!u.id || !u.email || !u.email_confirmed_at || !u.confirmation_sent_at) {
    return json({ error: 'Confirma tu correo con el enlace que te enviamos para poder comentar.' }, 403)
  }
  const name = String(u.user_metadata?.name ?? '').trim().split(/\s+/)[0]?.slice(0, 30) || u.email.split('@')[0].slice(0, 30)
  return { id: u.id, email: u.email, name }
}

// ---------------------------------------------------------------- POST /api/comment (cliente registrado)
// Anti-spam: correo confirmado, máx. 1 comentario por minuto y 10 al día, sin enlaces, sin repetir texto.
async function handleComment(request: Request, env: Env, url: URL): Promise<Response> {
  if (request.method !== 'POST') return json({ error: 'Método no permitido.' }, 405)
  if (request.headers.get('Origin') !== url.origin) return json({ error: 'Origen no permitido.' }, 403)
  if (!env.SUPABASE_SERVICE_KEY) return json({ error: 'No configurado.' }, 503)
  const user = await confirmedUser(request, env)
  if (user instanceof Response) return user

  const raw = await readBody(request, 4_000)
  let body: { text?: unknown }
  try {
    body = JSON.parse(raw ?? '{}')
  } catch {
    return json({ error: 'Solicitud inválida.' }, 400)
  }
  const text = String(body.text ?? '').replace(/\s+/g, ' ').trim()
  if (text.length < 3) return json({ error: 'Escribe un comentario un poco más largo.' }, 400)
  if (text.length > 500) return json({ error: 'El comentario es muy largo (máximo 500 caracteres).' }, 400)
  if (/https?:|www\.|\b[\w-]+\.(com|co|net|org|shop|store|xyz|io|me|ly|info|click|top)\b|@\w{3,}|\b3\d{9}\b/i.test(text)) {
    return json({ error: 'No se permiten enlaces, correos ni números de teléfono en los comentarios.' }, 400)
  }
  if (/(.)\1{9,}/.test(text)) return json({ error: 'Tu comentario parece spam. Escríbelo de nuevo con tus palabras.' }, 400)

  const since = (ms: number) => encodeURIComponent(new Date(Date.now() - ms).toISOString())
  const lastMinute = await select<{ id: string }>(env, `comments?user_id=eq.${user.id}&created_at=gte.${since(60_000)}&select=id&limit=1`)
  if (lastMinute.length > 0) return json({ error: 'Espera un minuto antes de publicar otro comentario.' }, 429)
  const lastDay = await select<{ body: string }>(env, `comments?user_id=eq.${user.id}&created_at=gte.${since(86_400_000)}&select=body&limit=20`)
  if (lastDay.length >= 10) return json({ error: 'Llegaste al límite de comentarios de hoy. Vuelve mañana.' }, 429)
  if (lastDay.some((c) => c.body.toLowerCase() === text.toLowerCase())) return json({ error: 'Ya publicaste ese mismo comentario.' }, 409)

  const ins = await fetch(`${env.SUPABASE_URL}/rest/v1/comments`, {
    method: 'POST',
    headers: { apikey: env.SUPABASE_SERVICE_KEY, Authorization: `Bearer ${env.SUPABASE_SERVICE_KEY}`, 'content-type': 'application/json', Prefer: 'return=minimal' },
    body: JSON.stringify({ user_id: user.id, author_name: user.name, body: text }),
  })
  if (!ins.ok) {
    const t = await ins.text()
    if (/comments/.test(t) && /relation|does not exist|schema cache/i.test(t)) return json({ error: 'Los comentarios aún no están activados.' }, 503)
    return json({ error: 'No se pudo publicar tu comentario.' }, 502)
  }
  return json({ ok: true })
}

// ---------------------------------------------------------------- GET /api/sales (público)
// Unidades vendidas por producto (solo pedidos pagados). No expone datos de clientes; se guarda 5 minutos en caché.
async function handleSales(request: Request, env: Env): Promise<Response> {
  if (request.method !== 'GET') return json({ error: 'Método no permitido.' }, 405)
  if (!env.SUPABASE_SERVICE_KEY) return json({ error: 'No configurado.' }, 503)
  const totals: Record<string, number> = {}
  for (let page = 0; page < 10; page++) {
    const rows = await select<{ product_id: string; quantity: number }>(
      env,
      `order_items?product_id=not.is.null&orders.status=in.(pagado,enviado,entregado)&select=product_id,quantity,orders!inner(status)&order=id&limit=1000&offset=${page * 1000}`,
    )
    for (const r of rows) totals[r.product_id] = (totals[r.product_id] ?? 0) + Number(r.quantity || 1)
    if (rows.length < 1000) break
  }
  return new Response(JSON.stringify(totals), {
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'public, max-age=300' },
  })
}

// ---------------------------------------------------------------- POST /api/rate (solo quien compró el producto)
async function handleRate(request: Request, env: Env, url: URL): Promise<Response> {
  if (request.method !== 'POST') return json({ error: 'Método no permitido.' }, 405)
  if (request.headers.get('Origin') !== url.origin) return json({ error: 'Origen no permitido.' }, 403)
  if (!env.SUPABASE_SERVICE_KEY) return json({ error: 'No configurado.' }, 503)
  const user = await confirmedUser(request, env)
  if (user instanceof Response) return user

  const raw = await readBody(request, 1_000)
  let body: { productId?: unknown; stars?: unknown }
  try {
    body = JSON.parse(raw ?? '{}')
  } catch {
    return json({ error: 'Solicitud inválida.' }, 400)
  }
  const productId = String(body.productId ?? '')
  const stars = Number(body.stars)
  if (!/^[0-9a-f-]{36}$/.test(productId)) return json({ error: 'Producto no válido.' }, 400)
  if (!Number.isInteger(stars) || stars < 1 || stars > 5) return json({ error: 'La calificación debe ser de 1 a 5 estrellas.' }, 400)

  // Solo califica quien tiene una compra pagada de este producto con el correo de su cuenta.
  const bought = await select<{ id: string }>(
    env,
    `order_items?product_id=eq.${productId}&orders.customer_email=eq.${encodeURIComponent(user.email.toLowerCase())}&orders.status=in.(pagado,enviado,entregado)&select=id,orders!inner(customer_email,status)&limit=1`,
  )
  if (bought.length === 0) return json({ error: 'Solo quienes compraron este producto pueden calificarlo.' }, 403)

  const up = await fetch(`${env.SUPABASE_URL}/rest/v1/ratings?on_conflict=product_id,user_id`, {
    method: 'POST',
    headers: { apikey: env.SUPABASE_SERVICE_KEY, Authorization: `Bearer ${env.SUPABASE_SERVICE_KEY}`, 'content-type': 'application/json', Prefer: 'resolution=merge-duplicates,return=minimal' },
    body: JSON.stringify({ product_id: productId, user_id: user.id, stars }),
  })
  if (!up.ok) {
    const t = await up.text()
    if (/ratings/.test(t) && /relation|does not exist|schema cache/i.test(t)) return json({ error: 'Las valoraciones aún no están activadas.' }, 503)
    return json({ error: 'No se pudo guardar tu calificación.' }, 502)
  }
  return json({ ok: true })
}

// ---------------------------------------------------------------- saldo del cliente
// GET /api/wallet → saldo y últimos movimientos
async function handleWallet(request: Request, env: Env): Promise<Response> {
  if (request.method !== 'GET') return json({ error: 'Método no permitido.' }, 405)
  if (!env.SUPABASE_SERVICE_KEY) return json({ error: 'No configurado.' }, 503)
  const user = await confirmedUser(request, env)
  if (user instanceof Response) return user
  try {
    try {
      await rpc(env, 'wallet_refund_stale', { p_user: user.id })
    } catch {
      /* sin migración de cashback todavía */
    }
    const balance = Number(await rpc<number>(env, 'wallet_balance', { p_user: user.id }))
    const rows = await select<{ amount: number; kind: string; note: string; created_at: string }>(
      env,
      `wallet_transactions?user_id=eq.${user.id}&select=amount,kind,note,created_at&order=created_at.desc&limit=20`,
    )
    return json({
      balance,
      movements: rows.map((r) => ({ amount: Number(r.amount), kind: r.kind, note: r.note, createdAt: r.created_at })),
    })
  } catch {
    return json({ error: 'El saldo aún no está activado.' }, 503)
  }
}

// POST /api/wallet-topup { amount } → dirección de pago de Wompi para recargar
async function handleTopup(request: Request, env: Env, url: URL): Promise<Response> {
  if (request.method !== 'POST') return json({ error: 'Método no permitido.' }, 405)
  if (request.headers.get('Origin') !== url.origin) return json({ error: 'Origen no permitido.' }, 403)
  if (!env.WOMPI_PUBLIC_KEY || !env.WOMPI_INTEGRITY_SECRET || !env.SUPABASE_SERVICE_KEY) return json({ error: 'El pago en línea no está disponible.' }, 503)
  const user = await confirmedUser(request, env)
  if (user instanceof Response) return user

  const raw = await readBody(request, 500)
  let body: { amount?: unknown }
  try {
    body = JSON.parse(raw ?? '{}')
  } catch {
    return json({ error: 'Solicitud inválida.' }, 400)
  }
  const amount = Number(body.amount)
  if (!Number.isInteger(amount) || amount < 10_000 || amount > 1_000_000) {
    return json({ error: 'Puedes recargar entre $10.000 y $1.000.000.' }, 400)
  }
  try {
    const hourAgo = encodeURIComponent(new Date(Date.now() - 3_600_000).toISOString())
    const recent = await select<{ reference: string }>(env, `wallet_topups?user_id=eq.${user.id}&status=eq.pendiente&created_at=gte.${hourAgo}&select=reference&limit=10`)
    if (recent.length >= 8) return json({ error: 'Demasiados intentos. Espera un rato e intenta de nuevo.' }, 429)
  } catch {
    return json({ error: 'El saldo aún no está activado.' }, 503)
  }

  const reference = `SR-${randomHex(8).toUpperCase()}`
  const ins = await supabase(env, '/rest/v1/wallet_topups', {
    method: 'POST',
    headers: { 'content-type': 'application/json', Prefer: 'return=minimal' },
    body: JSON.stringify({ reference, user_id: user.id, amount }),
  })
  if (!ins.ok) return json({ error: 'No se pudo iniciar la recarga.' }, 502)

  const cents = amount * 100
  const integrity = await sha256Hex(`${reference}${cents}COP${env.WOMPI_INTEGRITY_SECRET}`)
  const params = new URLSearchParams({
    'public-key': env.WOMPI_PUBLIC_KEY,
    currency: 'COP',
    'amount-in-cents': String(cents),
    reference,
    'signature:integrity': integrity,
    'redirect-url': `${env.SITE_URL}/cuenta?recarga=${reference}`,
    'customer-data:email': user.email,
    'customer-data:full-name': user.name,
  })
  return json({ checkoutUrl: `${WOMPI_CHECKOUT}?${params.toString()}` })
}

// POST /api/wallet-adjust { email, amount, note } (solo administradores): suma o resta saldo a mano
async function handleWalletAdjust(request: Request, env: Env, url: URL): Promise<Response> {
  const denied = await requireAdmin(request, env, url)
  if (denied) return denied
  if (!env.SUPABASE_SERVICE_KEY) return json({ error: 'No configurado.' }, 503)
  const raw = await readBody(request, 1_000)
  let body: { email?: unknown; amount?: unknown; note?: unknown }
  try {
    body = JSON.parse(raw ?? '{}')
  } catch {
    return json({ error: 'Solicitud inválida.' }, 400)
  }
  const email = String(body.email ?? '').trim().toLowerCase()
  const amount = Number(body.amount)
  if (!EMAIL_RE.test(email) || email.length > 254) return json({ error: 'El correo no es válido.' }, 400)
  if (!Number.isInteger(amount) || amount === 0 || Math.abs(amount) > 5_000_000) return json({ error: 'El monto no es válido.' }, 400)
  const r = await rpc<string>(env, 'wallet_adjust', { p_email: email, p_amount: amount, p_note: String(body.note ?? '').slice(0, 200) })
  if (r === 'no_user') return json({ error: 'Ese correo no tiene cuenta registrada.' }, 404)
  if (r === 'insufficient') return json({ error: 'No se puede restar más de lo que tiene el cliente.' }, 409)
  if (r !== 'ok') return json({ error: 'No se pudo aplicar el ajuste.' }, 400)
  return json({ ok: true })
}

// ---------------------------------------------------------------- GET /api/my-orders (cliente con sesión)
// Devuelve las compras hechas con el correo CONFIRMADO de la cuenta. Nunca devuelve contraseñas: solo el enlace al pedido.
async function handleMyOrders(request: Request, env: Env): Promise<Response> {
  if (request.method !== 'GET') return json({ error: 'Método no permitido.' }, 405)
  const auth = request.headers.get('Authorization') ?? ''
  if (!auth.startsWith('Bearer ') || !env.SUPABASE_PUBLIC_KEY || !env.SUPABASE_SERVICE_KEY) return json({ error: 'No autorizado.' }, 401)

  const userRes = await fetch(`${env.SUPABASE_URL}/auth/v1/user`, { headers: { apikey: env.SUPABASE_PUBLIC_KEY, Authorization: auth } })
  if (!userRes.ok) return json({ error: 'Tu sesión venció. Entra de nuevo.' }, 401)
  const user = (await userRes.json()) as { email?: string; email_confirmed_at?: string | null; confirmation_sent_at?: string | null }
  const email = String(user.email ?? '').trim().toLowerCase()
  // Solo con correo confirmado por el enlace que se envía al registrarse (así nadie ve compras de un correo que no es suyo).
  if (!email || !user.email_confirmed_at || !user.confirmation_sent_at) {
    return json({ error: 'Confirma tu correo con el enlace que te enviamos para ver tus compras.', unconfirmed: true }, 403)
  }

  type Row = { public_ref: string | null; access_token: string | null; status: string; total: number | string; created_at: string; order_items: { id: string; product_id: string | null; product_name: string; option_label: string | null; quantity: number }[] }
  const rows = await select<Row>(
    env,
    `orders?customer_email=eq.${encodeURIComponent(email)}&public_ref=not.is.null&select=public_ref,access_token,status,total,created_at,order_items(id,product_id,product_name,option_label,quantity)&order=created_at.desc&limit=50`,
  )
  // Portada y plataforma de cada juego, para "Mi biblioteca".
  const ids = [...new Set(rows.flatMap((o) => o.order_items.map((i) => i.product_id).filter((x): x is string => !!x && /^[0-9a-f-]{36}$/.test(x))))]
  const info = new Map<string, { image_url: string | null; platform: string | null; slug: string }>()
  if (ids.length > 0) {
    const prods = await select<{ id: string; image_url: string | null; platform: string | null; slug: string }>(
      env,
      `products?id=in.(${ids.join(',')})&select=id,image_url,platform,slug`,
    )
    for (const p of prods) info.set(p.id, p)
  }
  return json({
    email,
    orders: rows.map((o) => ({
      ref: o.public_ref,
      token: o.access_token,
      status: o.status,
      total: Number(o.total),
      createdAt: o.created_at,
      items: o.order_items.map((i) => {
        const p = i.product_id ? info.get(i.product_id) : undefined
        return { id: i.id, name: i.product_name, option: i.option_label, quantity: i.quantity, image: p?.image_url ?? null, platform: p?.platform ?? null, slug: p?.slug ?? null }
      }),
    })),
  })
}

// ---------------------------------------------------------------- POST /api/deliver (solo administradores)
// Robin escribe los datos de acceso de un pedido pagado (streaming, suscripciones...), se guardan,
// el pedido pasa a "entregado" y el cliente los recibe por correo. Con { resend: true } solo se reenvía el correo.
async function handleDeliver(request: Request, env: Env, url: URL): Promise<Response> {
  const denied = await requireAdmin(request, env, url)
  if (denied) return denied
  if (!env.SUPABASE_SERVICE_KEY) return json({ error: 'No configurado.' }, 503)

  const raw = await readBody(request, 40_000)
  let body: { orderId?: unknown; resend?: unknown; items?: unknown }
  try {
    body = JSON.parse(raw ?? '{}')
  } catch {
    return json({ error: 'Solicitud inválida.' }, 400)
  }
  const orderId = String(body.orderId ?? '')
  if (!/^[0-9a-f-]{36}$/.test(orderId)) return json({ error: 'Pedido no válido.' }, 400)

  const orders = await select<{ id: string; status: string; public_ref: string; order_items: { id: string }[] }>(
    env,
    `orders?id=eq.${orderId}&select=id,status,public_ref,order_items(id)`,
  )
  const order = orders[0]
  if (!order) return json({ error: 'Pedido no encontrado.' }, 404)

  const clean = (v: unknown, max: number) => String(v ?? '').trim().slice(0, max)
  if (body.resend !== true) {
    if (order.status !== 'pagado' && order.status !== 'requiere_atencion') {
      return json({ error: 'Este pedido ya no está pendiente de entrega.' }, 409)
    }
    if (!Array.isArray(body.items) || body.items.length === 0 || body.items.length > 30) {
      return json({ error: 'Escribe los datos que vas a enviar.' }, 400)
    }
    const validIds = new Set(order.order_items.map((i) => i.id))
    const rows: Record<string, string>[] = []
    for (const it of body.items as Record<string, unknown>[]) {
      const itemId = String(it.itemId ?? '')
      const login = clean(it.login, 200)
      const secret = clean(it.secret, 200)
      if (!validIds.has(itemId)) return json({ error: 'Un producto no pertenece a este pedido.' }, 400)
      if (!login || !secret) return json({ error: 'Cada entrega necesita el correo/usuario y la contraseña.' }, 400)
      rows.push({
        order_id: order.id,
        order_item_id: itemId,
        login,
        secret,
        verification_code: clean(it.code, 500),
        notes: clean(it.notes, 1000),
      })
    }
    const ins = await fetch(`${env.SUPABASE_URL}/rest/v1/manual_deliveries`, {
      method: 'POST',
      headers: { apikey: env.SUPABASE_SERVICE_KEY, Authorization: `Bearer ${env.SUPABASE_SERVICE_KEY}`, 'content-type': 'application/json', Prefer: 'return=minimal' },
      body: JSON.stringify(rows),
    })
    if (!ins.ok) {
      const t = await ins.text()
      if (/manual_deliveries/.test(t)) return json({ error: 'Falta ejecutar migracion_entrega_manual.sql en Supabase.' }, 503)
      return json({ error: 'No se pudo guardar la entrega.' }, 502)
    }
    const upd = await fetch(`${env.SUPABASE_URL}/rest/v1/orders?id=eq.${order.id}`, {
      method: 'PATCH',
      headers: { apikey: env.SUPABASE_SERVICE_KEY, Authorization: `Bearer ${env.SUPABASE_SERVICE_KEY}`, 'content-type': 'application/json', Prefer: 'return=minimal' },
      body: JSON.stringify({ status: 'entregado', delivered_at: new Date().toISOString() }),
    })
    if (!upd.ok) return json({ error: 'Se guardaron los datos pero no se pudo marcar como entregado.' }, 502)
  } else if (!PAID_STATUSES.includes(order.status)) {
    return json({ error: 'Este pedido no está pagado.' }, 409)
  }

  if (!env.RESEND_API_KEY || !env.EMAIL_FROM) return json({ ok: true, emailSent: false, error: 'Falta configurar el correo (RESEND_API_KEY y EMAIL_FROM).' })
  try {
    await sendOrderEmail(env, order.public_ref)
  } catch (err) {
    console.error(err instanceof Error ? err.message : err)
    return json({ ok: true, emailSent: false, error: 'La entrega quedó guardada, pero el correo no se pudo enviar. Usa "Reenviar correo".' })
  }
  return json({ ok: true, emailSent: true })
}

// ---------------------------------------------------------------- POST /api/test-email (solo administradores)
async function handleTestEmail(request: Request, env: Env, url: URL): Promise<Response> {
  if (request.method !== 'POST') return json({ error: 'Método no permitido.' }, 405)
  if (request.headers.get('Origin') !== url.origin) return json({ error: 'Origen no permitido.' }, 403)
  if (!env.RESEND_API_KEY || !env.EMAIL_FROM) {
    return json({ error: 'Falta configurar el envío de correos (RESEND_API_KEY y EMAIL_FROM).' }, 503)
  }
  // Solo un administrador con sesión iniciada puede enviar correos de prueba.
  const auth = request.headers.get('Authorization') ?? ''
  if (!auth.startsWith('Bearer ') || !env.SUPABASE_PUBLIC_KEY) return json({ error: 'No autorizado.' }, 401)
  const adminRes = await fetch(`${env.SUPABASE_URL}/rest/v1/rpc/is_admin`, {
    method: 'POST',
    headers: { apikey: env.SUPABASE_PUBLIC_KEY, Authorization: auth, 'content-type': 'application/json' },
    body: '{}',
  })
  if (!adminRes.ok || (await adminRes.json()) !== true) return json({ error: 'No autorizado.' }, 403)

  const raw = await readBody(request, 2_000)
  let to = ''
  try {
    to = String((JSON.parse(raw ?? '{}') as { to?: unknown }).to ?? '').trim()
  } catch {
    /* sin cuerpo */
  }
  if (to.length > 254 || !EMAIL_RE.test(to)) return json({ error: 'Escribe un correo válido.' }, 400)

  const data: MailData = {
    ref: 'GR-EJEMPLO000000000',
    name: 'Cliente de Ejemplo',
    total: 80000,
    link: `${env.SITE_URL}/`,
    items: [
      {
        product_name: 'Juego de ejemplo (PS5)',
        account_type: 'principal',
        option_label: null,
        quantity: 1,
        fulfillment: 'auto',
        accounts: [
          { account_type: 'principal', login: 'ejemplo@correo.com', secret: 'ClaveDeEjemplo123', verification_code: '123456', notes: '' },
        ],
      },
    ],
  }
  try {
    await resendSend(env, to, renderEmail(env, await loadEmailTexts(env), data))
  } catch (err) {
    return json({ error: err instanceof Error ? err.message : 'No se pudo enviar.' }, 502)
  }
  return json({ ok: true })
}

// ---------------------------------------------------------------- GET /api/order
interface OrderRow {
  id: string
  status: string
  total: number | string
  tracking: string | null
  shipping_city: string | null
  order_items: {
    id: string
    product_name: string
    option_label: string | null
    account_type: string | null
    quantity: number
    fulfillment: string
  }[]
}

async function handleOrder(request: Request, env: Env, url: URL): Promise<Response> {
  if (request.method !== 'GET') return json({ error: 'Método no permitido.' }, 405)
  if (!env.SUPABASE_SERVICE_KEY) return json({ error: 'No configurado.' }, 503)

  const ref = url.searchParams.get('ref') ?? ''
  const token = url.searchParams.get('t') ?? ''
  if (!/^GR-[0-9A-F]{16}$/.test(ref) || !/^[0-9a-f]{48}$/.test(token)) return json({ error: 'Pedido no encontrado.' }, 404)

  const rows = await select<OrderRow>(
    env,
    `orders?public_ref=eq.${ref}&access_token=eq.${token}&select=id,status,total,tracking,shipping_city,order_items(id,product_name,option_label,account_type,quantity,fulfillment)`,
  )
  const order = rows[0]
  if (!order) return json({ error: 'Pedido no encontrado.' }, 404)

  // Los datos de las cuentas solo se entregan cuando el pago ya fue confirmado.
  type Account = { order_item_id: string; account_type: string; login: string; secret: string; verification_code: string; notes: string }
  const accounts: Account[] = PAID_STATUSES.includes(order.status)
    ? await select<Account>(
        env,
        `game_accounts?order_id=eq.${order.id}&select=order_item_id,account_type,login,secret,verification_code,notes`,
      )
    : []
  if (PAID_STATUSES.includes(order.status)) {
    try {
      const manual = await select<{ order_item_id: string; login: string; secret: string; verification_code: string; notes: string }>(
        env,
        `manual_deliveries?order_id=eq.${order.id}&select=order_item_id,login,secret,verification_code,notes&order=created_at`,
      )
      for (const m of manual) accounts.push({ ...m, account_type: '' })
    } catch {
      /* sin migración */
    }
  }

  return json({
    reference: ref,
    status: order.status,
    total: Number(order.total),
    shipping: order.shipping_city ? { city: order.shipping_city, tracking: order.tracking ?? '' } : undefined,
    items: order.order_items.map((it) => ({
      id: it.id,
      name: it.product_name,
      option: it.option_label ?? undefined,
      accountType: it.account_type ?? undefined,
      quantity: it.quantity,
      fulfillment: it.fulfillment,
      accounts: accounts
        .filter((a) => a.order_item_id === it.id)
        .map((a) => ({ type: a.account_type, login: a.login, secret: a.secret, code: a.verification_code, notes: a.notes })),
    })),
  })
}

// ---------------------------------------------------------------- entrada
export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url)
    try {
      if (url.pathname === '/api/checkout') return await handleCheckout(request, env, url)
      if (url.pathname === '/api/coupon') return await handleCoupon(request, env, url)
      if (url.pathname === '/api/wompi-webhook') return await handleWebhook(request, env)
      if (url.pathname === '/api/order') return await handleOrder(request, env, url)
      if (url.pathname === '/api/test-email') return await handleTestEmail(request, env, url)
      if (url.pathname === '/api/sales') return await handleSales(request, env)
      if (url.pathname === '/api/rate') return await handleRate(request, env, url)
      if (url.pathname === '/api/comment') return await handleComment(request, env, url)
      if (url.pathname === '/api/wallet') return await handleWallet(request, env)
      if (url.pathname === '/api/wallet-topup') return await handleTopup(request, env, url)
      if (url.pathname === '/api/wallet-adjust') return await handleWalletAdjust(request, env, url)
      if (url.pathname === '/api/my-orders') return await handleMyOrders(request, env)
      if (url.pathname === '/api/deliver') return await handleDeliver(request, env, url)
      if (url.pathname.startsWith('/api/')) return json({ error: 'No existe.' }, 404)
      return await env.ASSETS.fetch(request)
    } catch (err) {
      console.error(err instanceof Error ? err.message : err)
      return json({ error: 'Error interno. Intenta de nuevo en un momento.' }, 500)
    }
  },
}
