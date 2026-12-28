import { useCallback, useEffect, useState } from 'react'
import { Check, Copy, MessageCircle, RefreshCw } from 'lucide-react'
import { deliverOrder, fetchOrders, markOrderDelivered, markOrderShipped, retryDelivery, type AdminOrder, type DeliveryInput, type OrderStatus } from '../../lib/adminApi'
import { formatPrice } from '../../utils/formatPrice'
import { buildWhatsAppLink } from '../../utils/whatsapp'

const LABEL: Record<OrderStatus, string> = {
  pendiente: 'Esperando pago',
  pagado: 'Pagado · por entregar',
  enviado: 'Enviado',
  entregado: 'Entregado',
  cancelado: 'Cancelado',
  requiere_atencion: 'Requiere atención',
}
const COLOR: Record<OrderStatus, string> = {
  pendiente: 'text-muted border-line',
  pagado: 'text-primary border-primary/60',
  enviado: 'text-primary border-primary/60',
  entregado: 'text-muted border-line',
  cancelado: 'text-muted border-line',
  requiere_atencion: 'text-red-400 border-red-400/60',
}
const filtersFor = (physical: boolean): { value: OrderStatus | ''; label: string }[] => [
  { value: '', label: 'Todos' },
  { value: 'pagado', label: physical ? 'Por enviar' : 'Por entregar' },
  ...(physical ? [{ value: 'enviado' as OrderStatus, label: 'Enviados' }] : []),
  { value: 'requiere_atencion', label: 'Requieren atención' },
  { value: 'entregado', label: 'Entregados' },
  { value: 'pendiente', label: 'Sin pagar' },
  { value: 'cancelado', label: 'Cancelados' },
]

function shippingText(o: AdminOrder): string {
  const sh = o.shipping
  if (!sh) return ''
  return `Nombre: ${o.name}\nDocumento: ${sh.document}\nCelular: ${o.phone}\nDepartamento: ${sh.department}\nCiudad: ${sh.city}\nDirección: ${sh.address}${sh.notes ? `\nIndicaciones: ${sh.notes}` : ''}`
}

function ShipBox({ o, busy, onShip }: { o: AdminOrder; busy: boolean; onShip: (tracking: string) => void }) {
  const [tracking, setTracking] = useState('')
  return (
    <div className="flex flex-wrap items-center gap-2 w-full">
      <input
        value={tracking}
        onChange={(e) => setTracking(e.target.value)}
        maxLength={120}
        placeholder={`Guía o empresa de envío (opcional)`}
        aria-label={`Guía del pedido ${o.ref}`}
        className="flex-1 min-w-[180px] rounded-lg bg-bg border border-line px-3 py-1.5 text-xs focus:outline-none focus:border-primary"
      />
      <button disabled={busy} onClick={() => onShip(tracking)} className="rounded-lg bg-primary text-primary-ink px-3.5 py-2.5 text-xs font-semibold disabled:opacity-50">
        Marcar como enviado
      </button>
    </div>
  )
}

function CopyShipping({ o }: { o: AdminOrder }) {
  const [done, setDone] = useState(false)
  return (
    <button
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(shippingText(o))
          setDone(true)
          setTimeout(() => setDone(false), 1500)
        } catch {
          /* el navegador no permitió copiar */
        }
      }}
      className="inline-flex items-center gap-1 text-xs text-primary underline"
    >
      {done ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />} Copiar datos de envío
    </button>
  )
}

/** Formulario para escribir los datos de acceso de cada producto de entrega manual y enviarlos por correo. */
function DeliveryForm({ o, busy, onSend }: { o: AdminOrder; busy: boolean; onSend: (items: DeliveryInput[]) => void }) {
  const manual = o.items.filter((i) => i.fulfillment === 'manual')
  const [vals, setVals] = useState<Record<string, DeliveryInput>>({})
  const get = (id: string): DeliveryInput => vals[id] ?? { itemId: id, login: '', secret: '', code: '', notes: '' }
  const set = (id: string, patch: Partial<DeliveryInput>) => setVals((v) => ({ ...v, [id]: { ...get(id), ...patch } }))
  const ready = manual.length > 0 && manual.every((i) => get(i.id).login.trim() && get(i.id).secret.trim())
  const field = 'rounded-lg bg-bg border border-line px-3 py-2 text-sm focus:outline-none focus:border-primary w-full'
  if (manual.length === 0) return null
  return (
    <div className="rounded-lg border border-primary/50 bg-primary/5 p-3 flex flex-col gap-3 w-full">
      <p className="text-xs font-semibold text-primary">📧 Enviar los datos al cliente ({o.email})</p>
      {manual.map((i) => (
        <div key={i.id} className="flex flex-col gap-2">
          <p className="text-sm font-semibold">
            {i.name}
            {i.option ? ` · ${i.option}` : ''}
          </p>
          <div className="grid gap-2 sm:grid-cols-2">
            {/^gift card/i.test(i.name) ? (
              <>
                <input className={field} placeholder="Código de la tarjeta *" maxLength={200} value={get(i.id).login} onChange={(e) => set(i.id, { login: e.target.value, secret: '-' })} />
                <input className={field} placeholder="PIN o clave (opcional)" maxLength={500} value={get(i.id).code} onChange={(e) => set(i.id, { code: e.target.value, secret: '-' })} />
              </>
            ) : (
              <>
                <input className={field} placeholder="Correo o usuario *" maxLength={200} value={get(i.id).login} onChange={(e) => set(i.id, { login: e.target.value })} />
                <input className={field} placeholder="Contraseña *" maxLength={200} value={get(i.id).secret} onChange={(e) => set(i.id, { secret: e.target.value })} />
                <input className={field} placeholder="Perfil / PIN (opcional)" maxLength={500} value={get(i.id).code} onChange={(e) => set(i.id, { code: e.target.value })} />
              </>
            )}
            <input className={field} placeholder="Notas para el cliente (opcional)" maxLength={1000} value={get(i.id).notes} onChange={(e) => set(i.id, { notes: e.target.value })} />
          </div>
        </div>
      ))}
      <button
        disabled={busy || !ready}
        onClick={() => onSend(manual.map((i) => get(i.id)))}
        className="rounded-lg bg-primary text-primary-ink px-3.5 py-2.5 text-xs font-semibold disabled:opacity-50 self-start"
      >
        {busy ? 'Enviando...' : 'Enviar por correo y marcar entregado'}
      </button>
    </div>
  )
}

function whatsappTo(phone: string, text: string): string {
  // Los celulares colombianos se guardan con 10 dígitos; se les antepone el 57.
  const digits = phone.replace(/\D/g, '')
  const full = digits.length === 10 ? `57${digits}` : digits
  return `https://wa.me/${full}?text=${encodeURIComponent(text)}`
}

/** Si se pasa `productIds`, solo se muestran los pedidos (y los productos) de esa categoría. */
export default function OrdersAdmin({ productIds, title = 'Pedidos', physical = false }: { productIds?: Set<string>; title?: string; physical?: boolean }) {
  const [orders, setOrders] = useState<AdminOrder[]>([])
  const [filter, setFilter] = useState<OrderStatus | ''>('pagado')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState<string | null>(null)

  const load = useCallback((silent?: boolean) => {
    if (silent !== true) setLoading(true)
    fetchOrders()
      .then((o) => {
        setOrders(
          productIds
            ? o
                .filter((x) => x.items.some((i) => i.productId && productIds.has(i.productId)))
                .map((x) => ({ ...x, items: x.items.filter((i) => i.productId && productIds.has(i.productId)) }))
            : o,
        )
        setError(null)
      })
      .catch((e: unknown) => setError(e instanceof Error ? e.message : 'Error'))
      .finally(() => setLoading(false))
  }, [productIds])
  useEffect(() => {
    load()
    const t = window.setInterval(() => load(true), 30_000) // revisa pedidos nuevos cada 30 s
    return () => window.clearInterval(t)
  }, [load])
  const [notice, setNotice] = useState<string | null>(null)

  async function act(id: string, run: () => Promise<string | null>) {
    setBusy(id)
    const err = await run()
    setBusy(null)
    if (err) setError(err)
    load()
  }

  async function send(o: AdminOrder, items?: DeliveryInput[]) {
    setBusy(o.id)
    setNotice(null)
    const r = await deliverOrder(o.id, items ? { items } : { resend: true })
    setBusy(null)
    if (r.error) setError(r.error)
    else {
      setError(null)
      setNotice(r.warning ?? `Listo: enviado a ${o.email}${items ? ' y marcado como entregado.' : '.'}`)
    }
    load(true)
  }

  const visible = orders.filter((o) => !filter || o.status === filter)
  const chip = (active: boolean) =>
    `rounded-full border px-3.5 py-2 text-xs ${active ? 'border-primary bg-primary/10 text-primary' : 'border-line text-muted'}`

  return (
    <div>
      <div className="flex items-center justify-between gap-3 mb-4">
        <h2 className="font-display font-bold text-xl">{title}</h2>
        <button onClick={() => load()} className="inline-flex items-center gap-1.5 text-sm text-muted hover:text-primary">
          <RefreshCw className="w-4 h-4" /> Actualizar
        </button>
      </div>

      <div className="flex flex-wrap gap-2 mb-4">
        {filtersFor(physical).map((f) => (
          <button key={f.value} className={chip(filter === f.value)} onClick={() => setFilter(f.value)}>
            {f.label}
            {f.value && ` (${orders.filter((o) => o.status === f.value).length})`}
          </button>
        ))}
      </div>

      {error && <p className="text-sm text-red-400 mb-3">{error}</p>}
      {notice && <p className="text-sm text-primary mb-3">{notice}</p>}
      {loading && <p className="text-sm text-muted">Cargando...</p>}
      {!loading && visible.length === 0 && <p className="text-sm text-muted">No hay pedidos en esta lista.</p>}

      <ul className="flex flex-col gap-3">
        {visible.map((o) => (
          <li key={o.id} className="rounded-xl border border-line bg-surface p-4 flex flex-col gap-3">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="font-semibold">{o.name}</p>
                <p className="text-xs text-muted break-all">
                  {o.phone} · {o.email}
                </p>
                <p className="text-[11px] text-muted mt-0.5">
                  {o.ref} · {new Date(o.createdAt).toLocaleString('es-CO')}
                </p>
              </div>
              <div className="text-right shrink-0">
                <p className="font-display font-bold">{formatPrice(o.total)}</p>
                <span className={`inline-block mt-1 rounded-full border px-2 py-0.5 text-[11px] ${COLOR[o.status]}`}>
                  {LABEL[o.status]}
                </span>
              </div>
            </div>

            <ul className="text-sm border-t border-line pt-2 flex flex-col gap-1">
              {o.items.map((i) => (
                <li key={i.id} className="flex justify-between gap-3">
                  <span>
                    {i.name}
                    {i.option ? ` · ${i.option}` : i.accountType ? ` · ${i.accountType}` : ''} x{i.quantity}
                  </span>
                  <span className="text-xs text-muted shrink-0">
                    {i.fulfillment === 'auto' ? 'Entrega automática' : 'Entrega manual'}
                  </span>
                </li>
              ))}
            </ul>

            {o.couponCode && (
              <p className="text-xs text-primary">
                🏷️ Código {o.couponCode} · descuento de {formatPrice(o.discount)}
              </p>
            )}

            {o.shipping && (
              <div className="rounded-lg border border-line bg-bg p-3 text-sm">
                <p className="text-xs font-semibold text-primary mb-1">📦 Datos de envío</p>
                <p>
                  {o.shipping.address}
                  {o.shipping.notes ? ` · ${o.shipping.notes}` : ''}
                </p>
                <p className="text-xs text-muted mt-0.5">
                  {o.shipping.city}, {o.shipping.department} · Documento {o.shipping.document}
                </p>
                {o.tracking && <p className="text-xs mt-1">Guía: <b>{o.tracking}</b></p>}
                <div className="mt-1.5">
                  <CopyShipping o={o} />
                </div>
              </div>
            )}

            {o.notes && <p className="text-xs text-red-400">{o.notes}</p>}

            <div className="flex flex-wrap items-center gap-2">
              {o.phone && (
                <a
                  href={whatsappTo(o.phone, `Hola ${o.name}, te escribimos de RobinGames Shop por tu pedido ${o.ref}.`)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-lg border border-primary/60 px-3.5 py-2.5 text-xs font-semibold text-primary"
                >
                  <MessageCircle className="w-3.5 h-3.5" /> Escribir al cliente
                </a>
              )}
              {!o.shipping && (o.status === 'pagado' || o.status === 'requiere_atencion') && o.items.some((i) => i.fulfillment === 'manual') && (
                <DeliveryForm o={o} busy={busy === o.id} onSend={(items) => void send(o, items)} />
              )}
              {!o.shipping && o.status === 'entregado' && o.email && (
                <button
                  disabled={busy === o.id}
                  onClick={() => void send(o)}
                  className="rounded-lg border border-line px-3.5 py-2.5 text-xs text-muted hover:text-primary disabled:opacity-50"
                >
                  Reenviar correo al cliente
                </button>
              )}
              {o.status === 'requiere_atencion' && (
                <button
                  disabled={busy === o.id}
                  onClick={() => act(o.id, () => retryDelivery(o.id))}
                  className="rounded-lg border border-line px-3.5 py-2.5 text-xs text-muted hover:text-primary disabled:opacity-50"
                >
                  Reintentar entrega automática
                </button>
              )}
              {o.shipping && (o.status === 'pagado' || o.status === 'requiere_atencion') && (
                <ShipBox o={o} busy={busy === o.id} onShip={(t) => act(o.id, () => markOrderShipped(o.id, t))} />
              )}
              {(o.status === 'pagado' || o.status === 'requiere_atencion' || o.status === 'enviado') && (
                <button
                  disabled={busy === o.id}
                  onClick={() => act(o.id, () => markOrderDelivered(o.id))}
                  className="rounded-lg bg-primary text-primary-ink px-3.5 py-2.5 text-xs font-semibold disabled:opacity-50"
                >
                  {o.shipping ? 'Marcar como recibido por el cliente' : 'Marcar como entregado'}
                </button>
              )}
            </div>
          </li>
        ))}
      </ul>
    </div>
  )
}
