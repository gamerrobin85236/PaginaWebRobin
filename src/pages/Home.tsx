import StoreComments from '../components/StoreComments'
import { useMemo } from 'react'
import { useCatalog } from '../hooks/CatalogContext'
import { useCartContext } from '../hooks/CartContext'
import SectionCard from '../components/SectionCard'
import ProductCard from '../components/ProductCard'

export default function Home() {
  const { sections, products, loading, error } = useCatalog()
  const { addItem, setOpen } = useCartContext()

  const featured = useMemo(() => products.filter((p) => p.featured), [products])
  // Los últimos productos publicados (los más nuevos primero).
  const recent = useMemo(
    () =>
      products
        .filter((p) => p.createdAt)
        .sort((a, b) => (b.createdAt ?? '').localeCompare(a.createdAt ?? ''))
        .slice(0, 10),
    [products],
  )
  const counts = useMemo(() => {
    const map = new Map<string, number>()
    for (const p of products) map.set(p.sectionId, (map.get(p.sectionId) ?? 0) + 1)
    return map
  }, [products])

  return (
    <div className="flex flex-col gap-12">
      <section>
        <h1 className="font-display font-bold text-3xl">¡Bienvenido! 👋</h1>
        <p className="text-muted mt-1">Elige la categoría que deseas explorar.</p>

        {loading && <p className="mt-8 text-sm text-muted">Cargando tienda...</p>}
        {error && (
          <p className="mt-8 rounded-xl border border-line bg-surface p-4 text-sm text-muted">
            No pudimos cargar el catálogo en este momento. Intenta recargar la página en unos minutos.
          </p>
        )}
        {!loading && !error && sections.length === 0 && (
          <p className="mt-8 text-sm text-muted">Todavía no hay secciones publicadas.</p>
        )}

        {/* Todas las tarjetas del mismo tamaño; la última fila queda centrada. 2 columnas en celular, 3 en computador. */}
        <div className="mt-6 flex flex-wrap justify-center gap-3 sm:gap-5">
          {sections.map((section) => (
            <div
              key={section.id}
              className="w-[calc(50%-0.375rem)] sm:w-[calc(50%-0.625rem)] lg:w-[calc(33.333%-0.84rem)]"
            >
              <SectionCard section={section} productCount={counts.get(section.id) ?? 0} />
            </div>
          ))}
        </div>
      </section>

      {recent.length > 0 && (
        <section>
          <h2 className="font-display font-bold text-2xl">Agregados recientemente</h2>
          <p className="text-muted text-sm mt-1">Lo último que llegó a la tienda.</p>

          <div className="scroll-row mt-5 flex gap-4 overflow-x-auto pb-3 -mx-4 px-4 sm:mx-0 sm:px-0 snap-x">
            {recent.map((product) => (
              <ProductCard
                key={product.id}
                product={product}
                className="w-48 sm:w-52 shrink-0 snap-start"
                onAdd={(p) => {
                  addItem(p)
                  setOpen(true)
                }}
              />
            ))}
          </div>
        </section>
      )}

      {featured.length > 0 && (
        <section>
          <h2 className="font-display font-bold text-2xl">Más vendidos</h2>
          <p className="text-muted text-sm mt-1">Selección destacada por el equipo.</p>

          <div className="scroll-row mt-5 flex gap-4 overflow-x-auto pb-3 -mx-4 px-4 sm:mx-0 sm:px-0 snap-x">
            {featured.map((product) => (
              <ProductCard
                key={product.id}
                product={product}
                className="w-48 sm:w-52 shrink-0 snap-start"
                onAdd={(p) => {
                  addItem(p)
                  setOpen(true)
                }}
              />
            ))}
          </div>
        </section>
      )}

      <StoreComments />
    </div>
  )
}
