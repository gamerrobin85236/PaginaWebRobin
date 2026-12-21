import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Star } from 'lucide-react'
import { useAuth } from '../hooks/useAuth'
import { fetchRating, postRating } from '../lib/commentsApi'
import { salesText, useSales } from '../hooks/useSales'

/** Promedio de estrellas del producto. Quien ya lo compró puede calificarlo (una vez, y puede cambiarla). */
export default function ProductRating({ productId }: { productId: string }) {
  const { session, isAuthenticated } = useAuth()
  const userId = session?.user.id
  const sold = useSales()[productId] ?? 0
  const [data, setData] = useState({ avg: 0, count: 0, mine: 0 })
  const [hover, setHover] = useState(0)
  const [open, setOpen] = useState(false)
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)

  const load = useCallback(() => {
    fetchRating(productId, userId).then(setData)
  }, [productId, userId])
  useEffect(load, [load])

  async function rate(stars: number) {
    setMsg(null)
    const err = await postRating(productId, stars)
    if (err) return setMsg({ ok: false, text: err })
    setMsg({ ok: true, text: '¡Gracias por tu calificación!' })
    load()
  }

  const shown = hover || (open ? data.mine : Math.round(data.avg))
  return (
    <div className="mt-2">
      <div className="flex items-center gap-2 flex-wrap">
        <div className="flex" onMouseLeave={() => setHover(0)}>
          {[1, 2, 3, 4, 5].map((n) => (
            <button
              key={n}
              type="button"
              disabled={!open}
              onMouseEnter={() => open && setHover(n)}
              onClick={() => void rate(n)}
              aria-label={`${n} ${n === 1 ? 'estrella' : 'estrellas'}`}
              className={`p-0.5 ${open ? 'cursor-pointer' : 'cursor-default'}`}
            >
              <Star className={`w-5 h-5 ${n <= shown ? 'fill-yellow-400 text-yellow-400' : 'text-muted/50'}`} />
            </button>
          ))}
        </div>
        <span className="text-xs text-muted">
          {data.count > 0 ? `${data.avg.toFixed(1)} · ${data.count} ${data.count === 1 ? 'calificación' : 'calificaciones'}` : 'Sin calificaciones todavía'}
        </span>
        {isAuthenticated ? (
          <button type="button" onClick={() => setOpen((v) => !v)} className="text-xs text-primary underline">
            {open ? 'Cerrar' : data.mine ? 'Cambiar mi calificación' : 'Calificar'}
          </button>
        ) : (
          <Link to="/login" className="text-xs text-primary underline">Inicia sesión para calificar</Link>
        )}
      </div>
      {/* En la ficha del producto se muestra desde la primera venta real (en las tarjetas, desde MIN_SALES_SHOWN). */}
      {sold >= 1 && (
        <p className="mt-2.5 inline-flex items-center gap-1.5 rounded-full border border-primary/30 bg-primary/10 px-3 py-1 text-sm font-semibold text-primary">
          🔥 {salesText(sold)}
        </p>
      )}
      {msg && <p className={`text-xs mt-1 ${msg.ok ? 'text-primary' : 'text-danger'}`}>{msg.text}</p>}
    </div>
  )
}
