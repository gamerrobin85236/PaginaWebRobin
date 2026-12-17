import { useEffect, useRef, useState } from 'react'
import { Navigate } from 'react-router-dom'
import { LogOut } from 'lucide-react'
import { useAuth } from '../hooks/useAuth'
import { checkIsAdmin, countPendingManual } from '../lib/adminApi'
import AdminDashboard from '../components/admin/AdminDashboard'
import OrdersAdmin from '../components/admin/OrdersAdmin'
import WalletAdmin from '../components/admin/WalletAdmin'
import CouponsAdmin from '../components/admin/CouponsAdmin'
import EmailAdmin from '../components/admin/EmailAdmin'
import SectionManager from '../components/admin/SectionManager'
import type { Section } from '../lib/types'

const IDLE_MS = 10 * 60 * 1000 // cierre de sesión por inactividad

type Tab = 'categories' | 'orders' | 'wallet' | 'coupons' | 'email'

export default function AdminPage() {
  const { session, isAuthenticated, loading, signOut } = useAuth()
  const [isAdmin, setIsAdmin] = useState<boolean | null>(null)
  const [tab, setTab] = useState<Tab>('categories')
  const [managing, setManaging] = useState<Section | null>(null)
  const userId = session?.user.id
  const [pending, setPending] = useState(0)
  const prevPending = useRef(0)

  // Avisa de pedidos pagados que esperan que Robin envíe los datos (revisa cada 30 s).
  useEffect(() => {
    if (!isAdmin) return
    let off = false
    const check = () =>
      countPendingManual()
        .then((n) => {
          if (off) return
          if (n > prevPending.current) {
            try {
              const ctx = new AudioContext()
              const osc = ctx.createOscillator()
              osc.connect(ctx.destination)
              osc.frequency.value = 880
              osc.start()
              osc.stop(ctx.currentTime + 0.25)
            } catch {
              /* el navegador no permitió el sonido */
            }
          }
          prevPending.current = n
          setPending(n)
        })
        .catch(() => undefined)
    void check()
    const t = window.setInterval(() => void check(), 30_000)
    return () => {
      off = true
      window.clearInterval(t)
    }
  }, [isAdmin])
  useEffect(() => {
    const base = document.title.replace(/^\(\d+\) /, '')
    document.title = pending > 0 ? `(${pending}) ${base}` : base
    return () => {
      document.title = base
    }
  }, [pending])
  const signOutRef = useRef(signOut)
  signOutRef.current = signOut

  // Cierra la sesión sola tras 10 minutos sin tocar nada (clic, teclado, toque o desplazamiento).
  useEffect(() => {
    if (!userId) return
    const out = () => void signOutRef.current()
    let timer = window.setTimeout(out, IDLE_MS)
    const reset = () => {
      window.clearTimeout(timer)
      timer = window.setTimeout(out, IDLE_MS)
    }
    const events = ['click', 'keydown', 'touchstart', 'scroll'] as const
    events.forEach((ev) => window.addEventListener(ev, reset, { passive: true }))
    return () => {
      window.clearTimeout(timer)
      events.forEach((ev) => window.removeEventListener(ev, reset))
    }
  }, [userId])

  useEffect(() => {
    if (!userId) return
    let cancelled = false
    checkIsAdmin(userId)
      .catch(() => false)
      .then((ok) => {
        if (!cancelled) setIsAdmin(ok)
      })
    return () => {
      cancelled = true
    }
  }, [userId])

  if (loading) return <p className="text-muted text-sm">Cargando...</p>
  if (!isAuthenticated) return <Navigate to="/login" replace />
  if (isAdmin === null) return <p className="text-muted text-sm">Verificando permisos...</p>

  const logout = (
    <button
      onClick={signOut}
      className="inline-flex items-center gap-2 rounded-xl border border-line px-4 py-2 text-sm hover:border-primary/60"
    >
      <LogOut className="w-4 h-4" />
      Cerrar sesión
    </button>
  )

  if (!isAdmin) {
    return (
      <div>
        <h1 className="font-display font-bold text-2xl">Sin permisos</h1>
        <p className="text-muted mt-2 text-sm">
          Tu usuario ({session?.user.email}) no está registrado como administrador de la tienda.
        </p>
        <div className="mt-5">{logout}</div>
      </div>
    )
  }

  const tabCls = (t: Tab) =>
    `px-4 py-2 text-sm font-semibold rounded-xl border ${
      tab === t ? 'border-primary text-primary' : 'border-line text-muted'
    }`

  return (
    <div>
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <h1 className="font-display font-bold text-3xl">Panel de administración</h1>
        {logout}
      </div>
      <div className="flex flex-wrap gap-2 my-5">
        <button
          className={tabCls('categories')}
          onClick={() => {
            setTab('categories')
            setManaging(null)
          }}
        >
          Mis categorías
        </button>
        <button className={tabCls('orders')} onClick={() => setTab('orders')}>
          Pedidos{pending > 0 && <span className="ml-1.5 rounded-full bg-red-500 text-white text-[11px] px-1.5 py-0.5">{pending}</span>}
        </button>
        <button className={tabCls('wallet')} onClick={() => setTab('wallet')}>
          Saldos
        </button>
        <button className={tabCls('coupons')} onClick={() => setTab('coupons')}>
          Cupones
        </button>
        <button className={tabCls('email')} onClick={() => setTab('email')}>
          Correo al cliente
        </button>
      </div>
      {pending > 0 && tab !== 'orders' && (
        <button onClick={() => setTab('orders')} className="w-full text-left rounded-xl border border-primary/60 bg-primary/10 text-primary px-4 py-3 text-sm font-semibold mb-4">
          🔔 Tienes {pending} {pending === 1 ? 'pedido pagado' : 'pedidos pagados'} esperando que envíes los datos al cliente. Toca para verlos.
        </button>
      )}
      {tab === 'wallet' ? (
        <WalletAdmin />
      ) : tab === 'orders' ? (
        <OrdersAdmin title="Pedidos" />
      ) : tab === 'email' ? (
        <EmailAdmin />
      ) : tab === 'coupons' ? (
        <CouponsAdmin />
      ) : managing ? (
        <SectionManager section={managing} onBack={() => setManaging(null)} />
      ) : (
        <AdminDashboard onOpen={setManaging} />
      )}
    </div>
  )
}
