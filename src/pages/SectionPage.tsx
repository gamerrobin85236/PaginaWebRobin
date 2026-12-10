import { useMemo, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { ArrowLeft, Search } from 'lucide-react'
import { useCatalog } from '../hooks/CatalogContext'
import { useCartContext } from '../hooks/CartContext'
import ProductGrid from '../components/ProductGrid'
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

      {section.kind === 'digital' ? (
        // Banner suave: la imagen queda difuminada y se funde con el fondo para que el título se lea bien.
        <div className="relative mt-4 overflow-hidden rounded-2xl border border-line isolate">
          <img
            src="/banners/consolas.webp"
            alt=""
            aria-hidden="true"
            width={1088}
            height={606}
            decoding="async"
            className="absolute inset-0 -z-10 w-full h-full object-cover scale-110 blur-[3px] opacity-60"
          />
          <div className="absolute inset-0 -z-10 bg-gradient-to-r from-bg/90 via-bg/55 to-bg/20" />
          <div className="absolute inset-x-0 bottom-0 -z-10 h-1/2 bg-gradient-to-t from-bg to-transparent" />
          <div className="px-5 py-8 sm:px-8 sm:py-12 max-w-xl">
            <h1 className="font-display font-bold text-3xl sm:text-4xl leading-tight">{section.name}</h1>
            <p className="text-ink/80 mt-2 text-sm sm:text-base">{section.description}</p>
          </div>
        </div>
      ) : (
        <>
          <h1 className="font-display font-bold text-3xl mt-4">{section.name}</h1>
          <p className="text-muted mt-1">{section.description}</p>
        </>
      )}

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
