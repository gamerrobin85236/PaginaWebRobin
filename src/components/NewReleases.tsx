import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useCatalog } from '../hooks/CatalogContext'
import { formatPrice } from '../utils/formatPrice'
import ProductImage from './ProductImage'

const SLIDES = 6
const EVERY_MS = 4000

/** Estrenos del menú: las últimas portadas subidas, que van pasando solas con un fundido suave. */
export default function NewReleases({ onNavigate }: { onNavigate: () => void }) {
  const { products } = useCatalog()
  const [index, setIndex] = useState(0)
  const [paused, setPaused] = useState(false)

  const slides = useMemo(
    () =>
      products
        .filter((p) => p.imageUrl && p.createdAt)
        .sort((a, b) => (b.createdAt ?? '').localeCompare(a.createdAt ?? ''))
        .slice(0, SLIDES),
    [products],
  )

  useEffect(() => {
    if (slides.length < 2 || paused) return
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return
    const id = window.setInterval(() => {
      if (!document.hidden) setIndex((i) => (i + 1) % slides.length)
    }, EVERY_MS)
    return () => window.clearInterval(id)
  }, [slides.length, paused])

  if (slides.length === 0) return null
  const current = slides[Math.min(index, slides.length - 1)]

  return (
    <section
      aria-label="Últimos estrenos"
      className="px-3 pb-4 pt-2"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onTouchStart={() => setPaused(true)}
      onTouchEnd={() => setPaused(false)}
    >
      <p className="px-3 pb-2 text-xs uppercase tracking-wider text-muted">Últimos estrenos</p>

      <Link
        to={`/producto/${current.slug}`}
        onClick={onNavigate}
        className="relative block aspect-[4/3] overflow-hidden rounded-xl border border-line bg-surface2"
      >
        {slides.map((p, n) => (
          <ProductImage
            key={p.id}
            url={p.imageUrl}
            alt={n === index ? p.name : ''}
            eager={n === 0}
            className={`absolute inset-0 h-full w-full object-cover transition-opacity duration-700 ${
              n === index ? 'opacity-100' : 'opacity-0'
            }`}
          />
        ))}
        <span className="absolute left-2 top-2 rounded-md bg-primary px-2 py-0.5 text-[10px] font-bold text-primary-ink">
          NUEVO
        </span>
        <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 via-black/50 to-transparent px-3 pb-2.5 pt-8">
          <p className="truncate text-sm font-semibold text-white">{current.name}</p>
          <p className="text-xs font-bold text-primary">{formatPrice(current.price)}</p>
        </div>
      </Link>

      {slides.length > 1 && (
        <div className="mt-2.5 flex justify-center gap-1.5">
          {slides.map((p, n) => (
            <button
              key={p.id}
              onClick={() => setIndex(n)}
              aria-label={`Ver estreno ${n + 1}`}
              className={`h-1.5 rounded-full transition-all ${n === index ? 'w-5 bg-primary' : 'w-1.5 bg-line'}`}
            />
          ))}
        </div>
      )}
    </section>
  )
}
