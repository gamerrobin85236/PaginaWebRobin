import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { ArrowLeft, MessageCircle, Minus, Plus, ShoppingCart, Package } from 'lucide-react'
import { useCatalog } from '../hooks/CatalogContext'
import { useCartContext } from '../hooks/CartContext'
import { isOnlineOnly, type AccountType } from '../lib/types'
import { isCombo, onlySecondary, accountOut, isSoldOut } from '../utils/pricing'
import { formatPrice } from '../utils/formatPrice'
import { buildProductWhatsAppMessage, buildWhatsAppLink } from '../utils/whatsapp'
import ProductImage from '../components/ProductImage'
import AccountTypesInfo from '../components/AccountTypesInfo'
import ProductRating from '../components/ProductRating'
import TrustBar from '../components/TrustBar'
import NotFound from './NotFound'

export default function ProductPage() {
  const { slug } = useParams<{ slug: string }>()
  const { products, sections, loading } = useCatalog()
  const { addItem, setOpen } = useCartContext()
  const [acctSel, setAccountType] = useState<AccountType>('principal')
  const [quantity, setQuantity] = useState(1)
  const [optionIdx, setOptionIdx] = useState(0)
  const [sel, setSel] = useState<string[]>([])

  const product = products.find((p) => p.slug === slug)
  if (loading) return <p className="text-sm text-muted">Cargando...</p>
  if (!product) return <NotFound />

  const section = sections.find((s) => s.id === product.sectionId)
  const options = product.options ?? []
  const groups = product.optionGroups ?? []
  const grouped = groups.length > 0 && options.length > 0
  const partsOf = (o: { label: string }) => o.label.split(' · ')
  // Variantes: se parte de la combinación más barata y cada clic ajusta lo demás para que siempre exista un precio.
  const cheapest = options.reduce((a, b) => (b.price < a.price ? b : a), options[0])
  const cur = sel.length === groups.length && grouped ? sel : cheapest ? partsOf(cheapest) : []
  const option = grouped ? options.find((o) => o.label === cur.join(' · ')) : (options[optionIdx] ?? options[0])
  const choose = (gi: number, v: string) => {
    const next = cur.map((x, i) => (i === gi ? v : x))
    const exact = options.find((o) => o.label === next.join(' · '))
    const fallback = exact ?? options.find((o) => partsOf(o)[gi] === v)
    if (fallback) setSel(partsOf(fallback))
  }
  const comboExists = (gi: number, v: string) => options.some((o) => o.label === cur.map((x, i) => (i === gi ? v : x)).join(' · '))
  const outOf = (t: AccountType) => accountOut(product, t)
  // Si la cuenta elegida se agotó pero hay de la otra, se pasa a la otra automáticamente.
  const other: AccountType = acctSel === 'principal' ? 'secundaria' : 'principal'
  const solo = onlySecondary(product) && options.length === 0
  const type: AccountType = solo
    ? 'secundaria'
    : outOf(acctSel) && Boolean(product.priceSecondary) && !outOf(other) ? other : acctSel
  const soldOut = isSoldOut(product) || (options.length === 0 && outOf(type)) || (grouped && !option)
  const maxQty = Math.min(product.stock ?? Infinity, product.accountStock?.[type] ?? Infinity)
  const hasSecondary = Boolean(product.priceSecondary) && options.length === 0 && !solo
  const unitPrice = option
    ? option.price
    : type === 'secundaria' && product.priceSecondary
      ? product.priceSecondary
      : product.price

  const optionClass = (selected: boolean) =>
    `flex-1 text-left border rounded-xl px-4 py-3 transition-colors disabled:opacity-40 disabled:pointer-events-none ${
      selected ? 'border-primary bg-primary/10' : 'border-line hover:border-muted'
    }`

  return (
    <div>
      <Link
        to={section ? `/seccion/${section.slug}` : '/'}
        className="inline-flex items-center gap-1.5 text-sm text-muted hover:text-primary"
      >
        <ArrowLeft className="w-4 h-4" />
        Volver{section ? ` a ${section.name}` : ''}
      </Link>

      <div className="mt-5 grid gap-8 md:grid-cols-2">
        {/* Marco de tamaño fijo: cualquier imagen (vertical, horizontal o pequeña) queda completa y centrada,
            con su propio fondo difuminado. En computador se queda a la vista mientras se lee la descripción. */}
        <div className="md:sticky md:top-20 md:self-start">
          <div className="relative h-[420px] sm:h-[480px] md:h-[540px] overflow-hidden rounded-2xl border border-line bg-surface2 flex items-center justify-center">
            {product.imageUrl ? (
              <>
                <ProductImage
                  url={product.imageUrl}
                  alt=""
                  eager
                  className="absolute inset-0 h-full w-full scale-125 object-cover opacity-60 blur-2xl"
                />
                <div className="absolute inset-0 bg-black/25" />
                <ProductImage
                  url={product.imageUrl}
                  alt={product.name}
                  thumb={false}
                  eager
                  className="relative h-full w-full object-contain p-4 drop-shadow-2xl"
                />
              </>
            ) : (
              <Package className="w-20 h-20 text-muted/40" />
            )}
          </div>
        </div>

        <div className="flex flex-col">
          {isCombo(product) && (
            <span className="self-start rounded-md bg-primary px-2 py-0.5 text-[11px] font-bold text-primary-ink">COMBO</span>
          )}
          {product.platform && (
            <span className="text-sm font-semibold text-primary">{product.platform}</span>
          )}
          <h1 className="font-display font-bold text-3xl leading-tight mt-1">{product.name}</h1>
          <ProductRating productId={product.id} />
          <p className="text-muted text-sm mt-4 whitespace-pre-line">
            {product.description || 'Sin descripción disponible.'}
          </p>

          {solo && (
            <p className="mt-4 inline-flex self-start rounded-full border border-primary/40 bg-primary/10 px-3 py-1 text-xs font-semibold text-primary">
              Cuenta secundaria
            </p>
          )}

          {hasSecondary && (
            <div className="mt-6">
              <span className="text-xs text-muted">Tipo de cuenta</span>
              <div className="flex flex-col sm:flex-row gap-3 mt-2">
                <button onClick={() => setAccountType('principal')} disabled={outOf('principal')} className={optionClass(type === 'principal')}>
                  <p className="text-sm font-medium">Cuenta principal{outOf('principal') ? ' · Agotada' : ''}</p>
                  <p className="text-base font-semibold mt-2">{formatPrice(product.price)}</p>
                </button>
                <button onClick={() => setAccountType('secundaria')} disabled={outOf('secundaria')} className={optionClass(type === 'secundaria')}>
                  <p className="text-sm font-medium">Cuenta secundaria{outOf('secundaria') ? ' · Agotada' : ''}</p>
                  <p className="text-base font-semibold mt-2">{formatPrice(product.priceSecondary ?? 0)}</p>
                </button>
              </div>
            </div>
          )}

          {grouped && (
            <div className="mt-6 flex flex-col gap-4">
              {groups.map((g, gi) => {
                const shown = g.values.filter((v) => options.some((o) => partsOf(o)[gi] === v))
                return (
                  <div key={g.title}>
                    <span className="text-xs text-muted">{g.title}</span>
                    <div className="flex flex-wrap gap-2 mt-2">
                      {shown.map((v) => (
                        <button
                          key={v}
                          onClick={() => choose(gi, v)}
                          className={`rounded-xl border px-4 py-2.5 text-sm font-medium transition-colors ${
                            cur[gi] === v
                              ? 'border-primary bg-primary/10 text-primary'
                              : comboExists(gi, v)
                                ? 'border-line hover:border-muted'
                                : 'border-line text-muted opacity-60 hover:border-muted'
                          }`}
                        >
                          {v}
                        </button>
                      ))}
                    </div>
                  </div>
                )
              })}
              <p className="text-xs text-muted">Elegiste: {cur.join(' · ')}</p>
            </div>
          )}

          {!grouped && options.length > 0 && (
            <div className="mt-6">
              <span className="text-xs text-muted">Elige tu opción</span>
              <div className="grid gap-3 sm:grid-cols-2 mt-2">
                {options.map((o, i) => (
                  <button
                    key={`${o.label}-${i}`}
                    onClick={() => setOptionIdx(i)}
                    className={optionClass(options[optionIdx] === o || (!options[optionIdx] && i === 0))}
                  >
                    <p className="text-sm font-medium">{o.label}</p>
                    <p className="text-base font-semibold mt-2">{formatPrice(o.price)}</p>
                  </button>
                ))}
              </div>
            </div>
          )}

          <p className="text-3xl font-display font-bold mt-6">{formatPrice(unitPrice * quantity)}</p>

          <div className="flex items-center gap-4 mt-4">
            <span className="text-xs text-muted">Cantidad</span>
            <div className="flex items-center gap-3 bg-surface border border-line rounded-full px-2 py-1">
              <button
                onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                aria-label="Restar"
                className="p-2.5 hover:text-primary"
              >
                <Minus className="w-4 h-4" />
              </button>
              <span className="w-6 text-center text-sm">{quantity}</span>
              <button
                onClick={() => setQuantity((q) => Math.min(maxQty, q + 1))}
                aria-label="Sumar"
                className="p-2.5 hover:text-primary"
              >
                <Plus className="w-4 h-4" />
              </button>
            </div>
          </div>

          {soldOut ? (
            <p className="mt-4 text-sm font-semibold text-danger">Agotado por ahora</p>
          ) : (
            product.stock !== undefined && (
              <p className="mt-3 text-xs text-muted">
                {product.stock <= 3 ? `¡Últimas ${product.stock} unidades!` : `${product.stock} unidades disponibles`}
              </p>
            )
          )}

          <div className="flex flex-col sm:flex-row gap-3 mt-6">
            <button
              disabled={soldOut}
              onClick={() => {
                addItem(product, type, quantity, option)
                setOpen(true)
              }}
              className={`flex-1 flex items-center justify-center gap-2 rounded-xl font-semibold py-3 text-sm transition disabled:opacity-40 disabled:pointer-events-none ${
                isOnlineOnly(product) ? 'bg-primary text-primary-ink hover:brightness-110' : 'border border-primary text-primary hover:bg-primary/10'
              }`}
            >
              <ShoppingCart className="w-4 h-4" />
              Agregar al carrito
            </button>
            {!isOnlineOnly(product) && (
            <a
              href={buildWhatsAppLink(buildProductWhatsAppMessage(product, type, quantity, option))}
              target="_blank"
              rel="noopener noreferrer"
              className={`flex-1 flex items-center justify-center gap-2 rounded-xl bg-primary text-primary-ink font-semibold py-3 text-sm hover:brightness-110 transition ${
                soldOut ? 'opacity-40 pointer-events-none' : ''
              }`}
            >
              <MessageCircle className="w-4 h-4" />
              Comprar por WhatsApp
            </a>
            )}
          </div>

          {section?.kind === 'digital' && <AccountTypesInfo product={product} selected={type} />}

          {product.buyMode === 'online' && (
            <p className="text-xs text-muted mt-3">
              Pago seguro en línea con Nequi, PSE o tarjeta: agrégalo al carrito y paga ahí.
              {isOnlineOnly(product) ? '' : ' También puedes comprarlo por WhatsApp.'}
            </p>
          )}
        </div>
      </div>

      <div className="mt-10">
        <TrustBar />
      </div>
    </div>
  )
}
