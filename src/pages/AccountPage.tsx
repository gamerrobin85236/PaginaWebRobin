import { useEffect, useState, type FormEvent } from 'react'
import { Link, Navigate, useSearchParams } from 'react-router-dom'
import { Headphones, LayoutGrid, Library as LibraryIcon, Lock, LogOut, MessageCircle, ShoppingBag, User, Wallet } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { useAuth } from '../hooks/useAuth'
import { useWalletBalance } from '../hooks/useWalletBalance'
import WalletCard from '../components/WalletCard'
import Library from '../components/account/Library'
import { STORE_CONFIG } from '../config/store'
import { fetchMyOrders, type MyOrder } from '../lib/accountApi'
import { formatPrice } from '../utils/formatPrice'

type Tab = 'escritorio' | 'pedidos' | 'biblioteca' | 'saldo' | 'soporte' | 'detalles'

const STATUS: Record<MyOrder['status'], { label: string; cls: string }> = {
  pendiente: { label: 'Esperando pago', cls: 'text-muted' },
  pagado: { label: 'Preparando entrega', cls: 'text-primary' },
  enviado: { label: 'Completado', cls: 'text-ink' },
  entregado: { label: 'Completado', cls: 'text-ink' },
  cancelado: { label: 'Cancelado', cls: 'text-muted' },
  requiere_atencion: { label: 'En revisión', cls: 'text-muted' },
}

const MENU: { tab: Tab; label: string; Icon: LucideIcon }[] = [
  { tab: 'escritorio', label: 'Escritorio', Icon: LayoutGrid },
  { tab: 'pedidos', label: 'Pedidos', Icon: ShoppingBag },
  { tab: 'biblioteca', label: 'Mi Biblioteca', Icon: LibraryIcon },
  { tab: 'saldo', label: 'Mi saldo', Icon: Wallet },
  { tab: 'soporte', label: 'Soporte', Icon: Headphones },
  { tab: 'detalles', label: 'Detalles de la cuenta', Icon: User },
]

function ChangePassword({ onSave }: { onSave: (p: string) => Promise<string | null> }) {
  const [pass, setPass] = useState('')
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const [busy, setBusy] = useState(false)
  async function submit(e: FormEvent) {
    e.preventDefault()
    if (pass.length < 8) return setMsg({ ok: false, text: 'Mínimo 8 caracteres.' })
    setBusy(true)
    const err = await onSave(pass)
    setBusy(false)
    if (err) return setMsg({ ok: false, text: err })
    setPass('')
    setMsg({ ok: true, text: 'Contraseña actualizada.' })
  }
  return (
    <form onSubmit={submit} className="flex flex-wrap items-center gap-2">
      <div className="relative flex-1 min-w-[200px]">
        <Lock className="w-4 h-4 text-muted absolute left-3 top-1/2 -translate-y-1/2" />
        <input
          type="password"
          autoComplete="new-password"
          maxLength={128}
          value={pass}
          onChange={(e) => setPass(e.target.value)}
          placeholder="Nueva contraseña"
          className="w-full rounded-xl bg-surface2 border border-line py-2.5 pl-10 pr-4 text-sm focus:outline-none focus:border-primary/60"
        />
      </div>
      <button disabled={busy || !pass} className="rounded-xl border border-primary/60 text-primary px-4 py-2.5 text-sm font-semibold disabled:opacity-50">
        Cambiar contraseña
      </button>
      {msg && <p className={`w-full text-xs ${msg.ok ? 'text-primary' : 'text-danger'}`}>{msg.text}</p>}
    </form>
  )
}

const dateText = (iso: string) => new Date(iso).toLocaleDateString('es-CO', { day: 'numeric', month: 'long', year: 'numeric' })
const countText = (n: number) => `${formatPrice(n)}`

function OrdersTable({ orders, error }: { orders: MyOrder[] | null; error: { text: string; unconfirmed?: boolean } | null }) {
  return (
    <div>
      <h2 className="font-display font-bold text-3xl">Pedidos</h2>
      {error && (
        <p className={`mt-4 text-sm rounded-xl border p-3 ${error.unconfirmed ? 'border-primary/50 bg-primary/10 text-primary' : 'border-line text-danger'}`}>{error.text}</p>
      )}
      {!error && orders === null && <p className="mt-4 text-sm text-muted">Cargando tus pedidos...</p>}
      {orders && orders.length === 0 && (
        <p className="mt-4 text-sm text-muted">
          Todavía no tienes compras con este correo. <Link to="/" className="text-primary underline">Ir a la tienda</Link>
        </p>
      )}
      {orders && orders.length > 0 && (
        <div className="mt-4 overflow-hidden rounded-2xl border border-line bg-surface">
          <table className="hidden w-full text-sm md:table">
            <thead className="text-left text-xs text-muted">
              <tr className="border-b border-line">
                <th className="px-4 py-3 font-medium">Pedido</th>
                <th className="px-4 py-3 font-medium">Fecha</th>
                <th className="px-4 py-3 font-medium">Estado</th>
                <th className="px-4 py-3 font-medium">Total</th>
                <th className="px-4 py-3 text-right font-medium">Acciones</th>
              </tr>
            </thead>
            <tbody>
              {orders.map((o) => {
                const n = o.items.reduce((s, i) => s + i.quantity, 0)
                return (
                  <tr key={o.ref} className="border-b border-line last:border-0">
                    <td className="px-4 py-3.5 font-semibold">{o.ref}</td>
                    <td className="px-4 py-3.5">{dateText(o.createdAt)}</td>
                    <td className={`px-4 py-3.5 ${STATUS[o.status].cls}`}>{STATUS[o.status].label}</td>
                    <td className="px-4 py-3.5">
                      <span className="font-semibold text-primary">{countText(o.total)}</span> para {n} {n === 1 ? 'artículo' : 'artículos'}
                    </td>
                    <td className="px-4 py-3.5 text-right">
                      <Link to={`/pedido/${o.ref}?t=${o.token}`} className="inline-block rounded-full bg-primary px-4 py-1.5 text-xs font-bold text-primary-ink hover:brightness-110">
                        Ver
                      </Link>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>

          <ul className="md:hidden divide-y divide-line">
            {orders.map((o) => {
              const n = o.items.reduce((s, i) => s + i.quantity, 0)
              return (
                <li key={o.ref} className="flex items-center justify-between gap-3 p-4">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold">{o.ref}</p>
                    <p className="text-xs text-muted">{dateText(o.createdAt)}</p>
                    <p className={`text-xs mt-0.5 ${STATUS[o.status].cls}`}>{STATUS[o.status].label}</p>
                    <p className="text-xs mt-0.5">
                      <span className="font-semibold text-primary">{countText(o.total)}</span> · {n} {n === 1 ? 'artículo' : 'artículos'}
                    </p>
                  </div>
                  <Link to={`/pedido/${o.ref}?t=${o.token}`} className="shrink-0 rounded-full bg-primary px-4 py-2 text-xs font-bold text-primary-ink">
                    Ver
                  </Link>
                </li>
              )
            })}
          </ul>
        </div>
      )}
    </div>
  )
}

function Support() {
  return (
    <div className="max-w-xl">
      <h2 className="font-display font-bold text-3xl">Soporte</h2>
      <p className="text-sm text-muted mt-1">¿Algún problema con tu cuenta o tu pedido? Escríbenos por WhatsApp.</p>
      <div className="mt-4 flex flex-col gap-3">
        {STORE_CONFIG.supportLines.map((l) => (
          <a
            key={l.number}
            href={`https://wa.me/${l.number}?text=${encodeURIComponent(`Hola, necesito ayuda con mi cuenta en ${STORE_CONFIG.name}.`)}`}
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center gap-3 rounded-xl border border-line bg-surface p-4 hover:border-primary/60 transition-colors"
          >
            <MessageCircle className="w-6 h-6 text-primary shrink-0" />
            <div>
              <p className="text-sm font-semibold">{l.label}</p>
              <p className="text-xs text-muted">{l.display}</p>
            </div>
          </a>
        ))}
      </div>
    </div>
  )
}

export default function AccountPage() {
  const { session, isAuthenticated, loading, signOut, changePassword } = useAuth()
  const [params, setParams] = useSearchParams()
  const [orders, setOrders] = useState<MyOrder[] | null>(null)
  const [error, setError] = useState<{ text: string; unconfirmed?: boolean } | null>(null)
  const userId = session?.user.id
  const saldo = useWalletBalance(!!userId)

  useEffect(() => {
    if (!userId) return
    let off = false
    fetchMyOrders().then((r) => {
      if (off) return
      if ('orders' in r) setOrders(r.orders)
      else setError({ text: r.error, unconfirmed: r.unconfirmed })
    })
    return () => {
      off = true
    }
  }, [userId])

  if (loading) return <p className="text-sm text-muted">Cargando...</p>
  if (!isAuthenticated || !session) return <Navigate to="/login" replace />

  // Al volver de recargar saldo (?recarga=...) se abre directo "Mi saldo".
  const asked = params.get('s') as Tab | null
  const tab: Tab = MENU.some((m) => m.tab === asked) ? (asked as Tab) : params.has('recarga') ? 'saldo' : 'escritorio'
  const go = (t: Tab) => {
    const next = new URLSearchParams(params)
    next.delete('recarga')
    if (t === 'escritorio') next.delete('s')
    else next.set('s', t)
    setParams(next)
    window.scrollTo({ top: 0 })
  }

  const meta = session.user.user_metadata as { name?: string } | undefined
  const name = meta?.name || session.user.email?.split('@')[0] || 'cliente'
  const gamesCount = (orders ?? [])
    .filter((o) => ['pagado', 'entregado', 'enviado', 'requiere_atencion'].includes(o.status))
    .reduce((s, o) => s + o.items.length, 0)

  const tiles: { tab: Tab | 'salir'; label: string; Icon: LucideIcon; hint?: string }[] = [
    { tab: 'pedidos', label: 'Pedidos', Icon: ShoppingBag, hint: orders ? `${orders.length}` : undefined },
    { tab: 'biblioteca', label: 'Mi Biblioteca', Icon: LibraryIcon, hint: orders ? `${gamesCount} juegos` : undefined },
    { tab: 'saldo', label: 'Mi saldo', Icon: Wallet, hint: saldo !== null ? formatPrice(saldo) : undefined },
    { tab: 'soporte', label: 'Soporte', Icon: Headphones },
    { tab: 'detalles', label: 'Detalles de la cuenta', Icon: User },
    { tab: 'salir', label: 'Cerrar sesión', Icon: LogOut },
  ]

  const itemCls = (on: boolean) =>
    `flex shrink-0 items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium transition-colors ${
      on ? 'bg-primary/15 text-primary' : 'text-ink/80 hover:bg-surface2'
    }`

  return (
    <div className="max-w-5xl mx-auto">
      <div className="grid gap-6 md:grid-cols-[230px_1fr]">
        <nav aria-label="Mi cuenta" className="md:border-r md:border-line md:pr-4">
          <h1 className="hidden md:block px-3 pb-3 font-display font-bold text-lg uppercase tracking-wide">Mi cuenta</h1>
          <div className="flex gap-1 overflow-x-auto pb-1 md:flex-col md:overflow-visible md:pb-0 scroll-row -mx-4 px-4 md:mx-0 md:px-0">
            {MENU.map(({ tab: t, label, Icon }) => (
              <button key={t} onClick={() => go(t)} aria-current={tab === t ? 'page' : undefined} className={itemCls(tab === t)}>
                <Icon className="w-[18px] h-[18px]" />
                <span className="whitespace-nowrap">{label}</span>
              </button>
            ))}
            <button onClick={signOut} className={itemCls(false)}>
              <LogOut className="w-[18px] h-[18px]" />
              <span className="whitespace-nowrap">Cerrar sesión</span>
            </button>
          </div>
        </nav>

        <section className="min-w-0">
          {tab === 'escritorio' && (
            <div>
              <h2 className="font-display font-bold text-2xl">
                Hola, <span className="text-primary">{name}</span>
              </h2>
              <p className="text-sm text-muted mt-1">
                ¿No eres {name}?{' '}
                <button onClick={signOut} className="underline hover:text-primary">
                  Cerrar sesión
                </button>
              </p>
              <p className="text-sm text-muted mt-3">
                Desde tu escritorio puedes ver tus pedidos, abrir tus juegos con sus datos de acceso, revisar tu saldo y cambiar tu contraseña.
              </p>
              <div className="mt-5 grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-3">
                {tiles.map(({ tab: t, label, Icon, hint }) => (
                  <button
                    key={label}
                    onClick={() => (t === 'salir' ? signOut() : go(t))}
                    className="flex flex-col items-center justify-center gap-2 rounded-2xl border border-line bg-surface px-3 py-7 hover:border-primary/60 hover:bg-surface2 transition-colors"
                  >
                    <Icon className="w-11 h-11 text-muted" strokeWidth={1.4} />
                    <span className="text-sm font-semibold">{label}</span>
                    {hint && <span className="text-xs text-primary">{hint}</span>}
                  </button>
                ))}
              </div>
            </div>
          )}
          {tab === 'pedidos' && <OrdersTable orders={orders} error={error} />}
          {tab === 'biblioteca' && <Library orders={orders} error={error} />}
          {tab === 'saldo' && (
            <div className="max-w-xl">
              <h2 className="font-display font-bold text-3xl mb-4">Mi saldo</h2>
              <WalletCard />
            </div>
          )}
          {tab === 'soporte' && <Support />}
          {tab === 'detalles' && (
            <div className="max-w-xl">
              <h2 className="font-display font-bold text-3xl">Detalles de la cuenta</h2>
              <dl className="mt-4 rounded-2xl border border-line bg-surface p-4 text-sm flex flex-col gap-3">
                {meta?.name && (
                  <div>
                    <dt className="text-xs text-muted">Nombre</dt>
                    <dd className="font-semibold">{meta.name}</dd>
                  </div>
                )}
                <div>
                  <dt className="text-xs text-muted">Correo</dt>
                  <dd className="font-semibold break-all">{session.user.email}</dd>
                </div>
              </dl>
              <h3 className="font-display font-bold text-lg mt-6 mb-3">Seguridad</h3>
              <ChangePassword onSave={changePassword} />
            </div>
          )}
        </section>
      </div>
    </div>
  )
}
