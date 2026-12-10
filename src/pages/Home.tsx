import { useMemo } from 'react'
import { useCatalog } from '../hooks/CatalogContext'
import { useCartContext } from '../hooks/CartContext'
import SectionCard from '../components/SectionCard'
import ProductCard from '../components/ProductCard'

export default function Home() {
  const { sections, products, loading, error } = useCatalog()
  const { addItem, setOpen } = useCartContext()

  const featured = useMemo(() => products.filter((p) => p.featured), [products])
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

        <div className="mt-6 grid gap-3 grid-cols-2 md:grid-cols-6 max-w-md md:max-w-3xl">
          {sections.map((section, i) => {
            // Fila de arriba: 3 tarjetas altas. Resto: tarjetas anchas de a dos (la última sola ocupa todo el ancho).
            const tall = i < 3
            const rest = sections.length - 3
            const lastAlone = !tall && rest % 2 === 1 && i === sections.length - 1
            // Celular: 2 columnas (la tercera alta va centrada); las anchas ocupan todo el ancho. Computador: 6 columnas.
            const span = tall
              ? i === 2
                ? 'col-span-2 w-1/2 justify-self-center md:w-auto md:justify-self-auto md:col-span-2'
                : 'col-span-1 md:col-span-2'
              : lastAlone
                ? 'col-span-2 md:col-span-6'
                : 'col-span-2 md:col-span-3'
            return (
              <div key={section.id} className={span}>
                <SectionCard
                  variant={tall ? 'tall' : 'wide'}
                  section={section}
                  productCount={counts.get(section.id) ?? 0}
                />
              </div>
            )
          })}
        </div>
      </section>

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
    </div>
  )
}
