import { useEffect, useMemo, useState } from 'react'
import { ArrowLeft, ChevronRight, Search } from 'lucide-react'
import { fetchOrder, type OrderView } from '../../lib/checkoutApi'
import type { MyOrder } from '../../lib/accountApi'
import { AccountCard } from '../../pages/OrderPage'
import { installGuideUrl } from '../../utils/installGuide'
import CoverFrame from './CoverFrame'

const LIBRARY_STATUS: MyOrder['status'][] = ['pagado', 'entregado', 'enviado', 'requiere_atencion']

interface Game {
  key: string
  orderRef: string
  token: string
  itemId: string
  name: string
  option: string | null
  image: string | null
  platform: string | null
  date: string
}

function Detail({ game, onBack }: { game: Game; onBack: () => void }) {
  const [order, setOrder] = useState<OrderView | null>(null)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    let off = false
    fetchOrder(game.orderRef, game.token).then((r) => {
      if (off) return
      if ('order' in r) setOrder(r.order)
      else setError(r.error)
    })
    return () => {
      off = true
    }
  }, [game.orderRef, game.token])

  const item = order?.items.find((i) => i.id === game.itemId)
  return (
    <div className="max-w-xl">
      <button onClick={onBack} className="inline-flex items-center gap-1.5 text-sm text-muted hover:text-primary mb-4">
        <ArrowLeft className="w-4 h-4" /> Volver a mi biblioteca
      </button>
      <div className="rounded-2xl border border-line bg-surface overflow-hidden">
        <CoverFrame url={game.image} alt={game.name} className="h-56 sm:h-64" />
        <div className="p-4">
          {game.platform && <p className="text-xs font-semibold text-primary">{game.platform}</p>}
          <h2 className="font-display font-bold text-xl leading-tight">
            {game.name}
            {game.option ? ` · ${game.option}` : ''}
          </h2>
          <p className="text-xs text-muted mt-1">Pedido {game.orderRef} · {game.date}</p>
        </div>
      </div>

      <h3 className="font-display font-bold text-lg mt-6 mb-3">Tus datos de acceso</h3>
      {error && <p className="text-sm text-danger">{error}</p>}
      {!error && !order && <p className="text-sm text-muted">Cargando...</p>}
      {order && item && item.accounts.length > 0 && (
        <div className="flex flex-col gap-3">
          {item.accounts.map((acc, i) => (
            <AccountCard key={i} acc={acc} guide={installGuideUrl(item.name, item.accountType)} />
          ))}
          <p className="text-xs text-muted">
            Guarda estos datos y no los compartas. Si el código de verificación no te funciona o tienes algún problema, escríbenos desde Soporte.
          </p>
        </div>
      )}
      {order && (!item || item.accounts.length === 0) && (
        <p className="text-sm text-muted rounded-xl border border-line bg-surface p-4">
          {item?.fulfillment === 'auto' ? 'Estamos preparando tu cuenta; vuelve en un momento.' : 'Aún estamos preparando tu entrega. Te la enviaremos por correo y por WhatsApp, y aparecerá aquí.'}
        </p>
      )}
    </div>
  )
}

/** Mi biblioteca: los juegos comprados, con su portada; al abrir uno se ven los datos de acceso. */
export default function Library({ orders, error }: { orders: MyOrder[] | null; error: { text: string; unconfirmed?: boolean } | null }) {
  const [query, setQuery] = useState('')
  const [platform, setPlatform] = useState('')
  const [open, setOpen] = useState<Game | null>(null)

  const games = useMemo<Game[]>(
    () =>
      (orders ?? [])
        .filter((o) => LIBRARY_STATUS.includes(o.status))
        .flatMap((o) =>
          o.items.map((i) => ({
            key: `${o.ref}-${i.id}`,
            orderRef: o.ref,
            token: o.token,
            itemId: i.id,
            name: i.name,
            option: i.option,
            image: i.image,
            platform: i.platform,
            date: new Date(o.createdAt).toLocaleDateString('es-CO', { day: 'numeric', month: 'short', year: 'numeric' }),
          })),
        ),
    [orders],
  )
  const platforms = useMemo(() => [...new Set(games.map((g) => g.platform).filter((p): p is string => !!p))], [games])
  const shown = games.filter(
    (g) => (!platform || g.platform === platform) && g.name.toLowerCase().includes(query.trim().toLowerCase()),
  )

  if (open) return <Detail game={open} onBack={() => setOpen(null)} />

  return (
    <div>
      <p className="text-[11px] font-semibold uppercase tracking-widest text-muted">Tus compras</p>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="font-display font-bold text-3xl">Mi Biblioteca</h2>
          <p className="text-sm text-muted mt-1">Tus juegos, sus datos de acceso y todo lo que necesitas para empezar.</p>
        </div>
        {games.length > 0 && (
          <div className="flex items-center gap-2">
            <div className="relative">
              <Search className="w-4 h-4 text-muted absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Buscar en mi biblioteca"
                className="w-48 rounded-xl bg-surface2 border border-line py-2 pl-9 pr-3 text-sm focus:outline-none focus:border-primary/60"
              />
            </div>
            {platforms.length > 1 && (
              <select
                value={platform}
                onChange={(e) => setPlatform(e.target.value)}
                className="rounded-xl bg-surface2 border border-line py-2 px-3 text-sm focus:outline-none focus:border-primary/60"
              >
                <option value="">Todas las plataformas</option>
                {platforms.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
            )}
          </div>
        )}
      </div>

      {error && (
        <p className={`mt-5 text-sm rounded-xl border p-3 ${error.unconfirmed ? 'border-primary/50 bg-primary/10 text-primary' : 'border-line text-danger'}`}>{error.text}</p>
      )}
      {!error && orders === null && <p className="mt-5 text-sm text-muted">Cargando tu biblioteca...</p>}
      {orders && games.length === 0 && (
        <p className="mt-5 text-sm text-muted">Aquí aparecerán tus juegos cuando tu pago esté confirmado.</p>
      )}
      {games.length > 0 && shown.length === 0 && <p className="mt-5 text-sm text-muted">No encontramos juegos con ese nombre.</p>}

      <div className="mt-5 grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-3">
        {shown.map((g) => (
          <button
            key={g.key}
            onClick={() => setOpen(g)}
            className="group text-left overflow-hidden rounded-xl border border-line bg-surface hover:border-primary/60 transition-colors"
          >
            <CoverFrame url={g.image} alt={g.name} />
            <div className="flex items-center justify-between gap-2 p-3">
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold">{g.name}</p>
                <p className="truncate text-[11px] text-muted mt-0.5">{g.platform ?? g.option ?? 'Ver datos de acceso'}</p>
              </div>
              <ChevronRight className="w-4 h-4 shrink-0 text-muted group-hover:text-primary" />
            </div>
          </button>
        ))}
      </div>
    </div>
  )
}
