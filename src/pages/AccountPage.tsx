import { useEffect, useState, type FormEvent } from 'react'
import { Link, Navigate } from 'react-router-dom'
import { Lock, LogOut, Package } from 'lucide-react'
import { useAuth } from '../hooks/useAuth'
import WalletCard from '../components/WalletCard'
import { fetchMyOrders, type MyOrder } from '../lib/accountApi'
import { formatPrice } from '../utils/formatPrice'

const STATUS: Record<MyOrder['status'], { label: string; cls: string }> = {
  pendiente: { label: 'Esperando pago', cls: 'text-muted border-line' },
  pagado: { label: 'Pagado · preparando tu entrega', cls: 'text-primary border-primary/60' },
  enviado: { label: 'Enviado', cls: 'text-primary border-primary/60' },
  entregado: { label: 'Entregado', cls: 'text-primary border-primary/60' },
  cancelado: { label: 'Cancelado', cls: 'text-muted border-line' },
  requiere_atencion: { label: 'En revisión', cls: 'text-muted border-line' },
}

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

export default function AccountPage() {
  const { session, isAuthenticated, loading, signOut, changePassword } = useAuth()
  const [orders, setOrders] = useState<MyOrder[] | null>(null)
  const [error, setError] = useState<{ text: string; unconfirmed?: boolean } | null>(null)
  const userId = session?.user.id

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

  const meta = session.user.user_metadata as { name?: string } | undefined
  return (
    <div className="max-w-2xl mx-auto">
      <div className="flex items-start justify-between gap-3 flex-wrap">
        <div className="min-w-0">
          <h1 className="font-display font-bold text-3xl">Mi cuenta</h1>
          <p className="text-sm text-muted mt-1 break-all">
            {meta?.name ? `${meta.name} · ` : ''}
            {session.user.email}
          </p>
        </div>
        <button
          onClick={signOut}
          className="inline-flex items-center gap-2 rounded-xl border border-line px-4 py-2 text-sm hover:border-primary/60"
        >
          <LogOut className="w-4 h-4" /> Cerrar sesión
        </button>
      </div>

      <div className="mt-6">
        <WalletCard />
      </div>

      <h2 className="font-display font-bold text-xl mt-8 mb-3 flex items-center gap-2">
        <Package className="w-5 h-5 text-primary" /> Mis compras
      </h2>
      {error && (
        <p className={`text-sm rounded-xl border p-3 ${error.unconfirmed ? 'border-primary/50 bg-primary/10 text-primary' : 'border-line text-danger'}`}>{error.text}</p>
      )}
      {!error && orders === null && <p className="text-sm text-muted">Cargando tus compras...</p>}
      {orders && orders.length === 0 && (
        <p className="text-sm text-muted">
          Todavía no tienes compras con este correo. <Link to="/" className="text-primary underline">Ir a la tienda</Link>
        </p>
      )}
      <ul className="flex flex-col gap-3">
        {orders?.map((o) => (
          <li key={o.ref} className="rounded-xl border border-line bg-surface p-4 flex flex-col gap-2">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="text-[11px] text-muted">
                  {o.ref} · {new Date(o.createdAt).toLocaleDateString('es-CO', { day: 'numeric', month: 'short', year: 'numeric' })}
                </p>
                <span className={`inline-block mt-1 rounded-full border px-2 py-0.5 text-[11px] ${STATUS[o.status].cls}`}>{STATUS[o.status].label}</span>
              </div>
              <p className="font-display font-bold shrink-0">{formatPrice(o.total)}</p>
            </div>
            <ul className="text-sm border-t border-line pt-2">
              {o.items.map((i, k) => (
                <li key={k}>
                  {i.name}
                  {i.option ? ` · ${i.option}` : ''} x{i.quantity}
                </li>
              ))}
            </ul>
            <Link
              to={`/pedido/${o.ref}?t=${o.token}`}
              className="self-start rounded-lg border border-primary/60 px-3.5 py-2.5 text-xs font-semibold text-primary"
            >
              {o.status === 'entregado' || o.status === 'enviado' ? 'Ver mis datos de acceso' : 'Ver el estado del pedido'}
            </Link>
          </li>
        ))}
      </ul>

      <h2 className="font-display font-bold text-xl mt-8 mb-3">Seguridad</h2>
      <ChangePassword onSave={changePassword} />
    </div>
  )
}
