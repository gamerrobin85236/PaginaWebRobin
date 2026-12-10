import { useMemo, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { ArrowLeft, Search } from 'lucide-react'
import { useCatalog } from '../hooks/CatalogContext'
import { useCartContext } from '../hooks/CartContext'
import ProductGrid from '../components/ProductGrid'
import { sectionIcon } from '../lib/icons'
import PlatformPicker, { platformLabel } from '../components/PlatformPicker'
import NotFound from './NotFound'
import { PHYSICAL_CATEGORIES, catKey } from '../lib/kinds'

const DIGITAL_ORDER = ['PS5', 'PS4', 'Nintendo Switch', 'Xbox']

export default function SectionPage() {
  const { slug } = useParams<{ slug: string }>()
  const { sections, products, loading } = useCatalog()
  const { addItem, setOpen } = useCartContext()
  const [platform, setPlatform] = useState<string | null>(null)
  const [query, setQuery] = useState('')

  const section = sections.find((s) => s.slug === slug)
  const sectionProducts = useMemo(
    () => products.filter((p) => p.sectionId === section?.id),
    [products, section],
  )
  // Botones de filtro: sin repetir "Ps4"/"PS4"; en físicos, primero los apartados fijos en su orden.
  const platforms = useMemo(() => {
    const seen = new Map<string, string>()
    for (const p of sectionProducts) {
      const v = p.platform?.trim()
      if (v && !seen.has(catKey(v))) seen.set(catKey(v), v)
    }
    const order = (section?.kind === 'digital' ? DIGITAL_ORDER : PHYSICAL_CATEGORIES).map(catKey)
    return [...seen.entries()]
      .sort(([a], [b]) => {
        const ia = order.indexOf(a)
        const ib = order.indexOf(b)
        return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib)
      })
      .map(([, label]) => label)
  }, [sectionProducts, section?.kind])

  if (loading) return <p className="text-sm text-muted">Cargando...</p>
  if (!section) return <NotFound />

  const SectionIcon = sectionIcon(section.icon)
  const isDigital = section.kind === 'digital' || section.kind === 'physical'
  const q = query.trim().toLowerCase()
  const byQuery = q ? sectionProducts.filter((p) => p.name.toLowerCase().includes(q)) : sectionProducts
  const counts = platforms.map((n) => ({
    name: n,
    count: byQuery.filter((p) => catKey(p.platform ?? '') === catKey(n)).length,
  }))
  const visible = platform ? sectionProducts.filter((p) => catKey(p.platform ?? '') === catKey(platform)) : sectionProducts

  return (
    <div>
      <Link to="/" className="inline-flex items-center gap-1.5 text-sm text-muted hover:text-primary">
        <ArrowLeft className="w-4 h-4" />
        Volver al inicio
      </Link>

      {/* Panel de la sección: fondo oscuro con brillo verde y cuadrícula suave */}
      <div className="relative mt-4 overflow-hidden rounded-3xl border border-primary/25 bg-surface isolate">
        <div
          className="absolute inset-0 -z-10 opacity-[0.35]"
          style={{
            backgroundImage:
              'linear-gradient(rgb(var(--color-primary)/0.10) 1px,transparent 1px),linear-gradient(90deg,rgb(var(--color-primary)/0.10) 1px,transparent 1px)',
            backgroundSize: '28px 28px',
            maskImage: 'radial-gradient(ellipse at 85% 0%, #000 0%, transparent 70%)',
            WebkitMaskImage: 'radial-gradient(ellipse at 85% 0%, #000 0%, transparent 70%)',
          }}
        />
        <div className="absolute -top-24 -right-16 -z-10 h-64 w-64 rounded-full bg-primary/25 blur-3xl" />
        <div className="absolute -bottom-28 -left-10 -z-10 h-56 w-56 rounded-full bg-primary/10 blur-3xl" />
        <div className="flex items-center gap-4 p-5 sm:p-7">
          <span className="shrink-0 grid place-items-center w-14 h-14 sm:w-16 sm:h-16 rounded-2xl bg-gradient-to-br from-primary to-primary/60 text-primary-ink shadow-[0_8px_20px_-6px_rgb(var(--color-primary)/0.7),inset_0_1px_0_rgba(255,255,255,0.35)]">
            <SectionIcon className="w-7 h-7 sm:w-8 sm:h-8" />
          </span>
          <div className="min-w-0">
            <h1 className="font-display font-bold text-2xl sm:text-4xl leading-tight">{section.name}</h1>
            {section.description && <p className="text-muted mt-1 text-sm sm:text-base line-clamp-3">{section.description}</p>}
            <span className="mt-2.5 inline-flex items-center gap-1.5 rounded-full border border-primary/30 bg-primary/10 px-2.5 py-0.5 text-xs font-medium text-primary">
              <span className="w-1.5 h-1.5 rounded-full bg-primary animate-pulse" />
              {sectionProducts.length} producto{sectionProducts.length === 1 ? '' : 's'}
            </span>
          </div>
        </div>
      </div>

      {isDigital && platforms.length > 0 && (
        <>
          <PlatformPicker platforms={counts} total={byQuery.length} active={platform} unit={section.kind === 'digital' ? ['juego', 'juegos'] : ['producto', 'productos']} onChange={setPlatform} />
          <div className="relative mt-3">
            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-muted" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={`Buscar en ${section.name.toLowerCase()}...`}
              className="w-full rounded-xl bg-surface border border-line pl-10 pr-3 py-2.5 text-base sm:text-sm focus:outline-none focus:border-primary"
            />
          </div>
        </>
      )}

      {!isDigital && platforms.length > 1 && (
        <div className="flex flex-wrap gap-2 mt-5">
          <button
            onClick={() => setPlatform(null)}
            className={`rounded-full px-4 py-1.5 text-sm border transition-colors ${
              platform === null
                ? 'bg-primary text-primary-ink border-primary'
                : 'border-line text-muted hover:text-ink'
            }`}
          >
            Todos
          </button>
          {platforms.map((p) => (
            <button
              key={p}
              onClick={() => setPlatform(platform !== null && catKey(platform) === catKey(p) ? null : p)}
              className={`rounded-full px-4 py-1.5 text-sm border transition-colors ${
                platform !== null && catKey(platform) === catKey(p)
                  ? 'bg-primary text-primary-ink border-primary'
                  : 'border-line text-muted hover:text-ink'
              }`}
            >
              {p}
            </button>
          ))}
        </div>
      )}

      <div className="mt-6">
        {isDigital && platform === null && platforms.length > 1 && !q ? (
          // "Todos" en digitales: un bloque por plataforma, con su encabezado y botón para verlo completo.
          <div className="flex flex-col gap-9">
            {platforms.map((n) => {
              const list = byQuery.filter((p) => catKey(p.platform ?? '') === catKey(n))
              if (list.length === 0) return null
              return (
                <section key={n}>
                  <div className="flex items-end justify-between mb-3">
                    <h2 className="font-display font-bold text-xl">
                      {platformLabel(n)} <span className="text-sm font-normal text-muted">· {list.length}</span>
                    </h2>
                    <button onClick={() => setPlatform(n)} className="text-sm text-primary hover:underline">
                      Ver todo {platformLabel(n)} →
                    </button>
                  </div>
                  <ProductGrid
                    products={list.slice(0, 8)}
                    onAdd={(p) => {
                      addItem(p)
                      setOpen(true)
                    }}
                  />
                </section>
              )
            })}
          </div>
        ) : (
          <ProductGrid
            products={visible}
            emptyMessage={q ? 'No encontramos juegos con ese nombre.' : 'Todavía no hay productos en esta sección.'}
            onAdd={(p) => {
              addItem(p)
              setOpen(true)
            }}
          />
        )}
      </div>
    </div>
  )
}
