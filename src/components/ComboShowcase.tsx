import { useMemo, useRef, useState } from 'react'
import { Check, ChevronLeft, ChevronRight, Gamepad2, ShoppingCart } from 'lucide-react'
import type { Product } from '../lib/types'
import { catKey, PLATFORM_ORDER } from '../lib/kinds'
import { formatPrice } from '../utils/formatPrice'
import { comboGames, isSoldOut } from '../utils/pricing'
import { MIN_SALES_SHOWN, salesText, useSales } from '../hooks/useSales'
import { platformLabel, platformLogo } from './PlatformPicker'
import ProductImage from './ProductImage'

interface Props {
  combos: Product[]
  onBuy: (p: Product) => void
}

/**
 * Combos de juegos: el cliente elige su plataforma y ve UN combo a la vez
 * (nombre, precio, lista de juegos y botón de compra); con las flechas o deslizando pasa al siguiente.
 */
export default function ComboShowcase({ combos, onBuy }: Props) {
  const sales = useSales()
  const [chosen, setChosen] = useState<string | null>(null)
  const [index, setIndex] = useState(0)
  const touchX = useRef<number | null>(null)

  // Plataformas que tienen combos, en el orden de la tienda (sin repetir "Ps4"/"PS4").
  const platforms = useMemo(() => {
    const seen = new Map<string, { name: string; count: number }>()
    for (const c of combos) {
      const v = c.platform?.trim()
      if (!v) continue
      const cur = seen.get(catKey(v))
      seen.set(catKey(v), { name: cur?.name ?? v, count: (cur?.count ?? 0) + 1 })
    }
    const order = PLATFORM_ORDER.map(catKey)
    return [...seen.entries()]
      .sort(([a], [b]) => (order.indexOf(a) < 0 ? 99 : order.indexOf(a)) - (order.indexOf(b) < 0 ? 99 : order.indexOf(b)))
      .map(([, v]) => v)
  }, [combos])

  if (platforms.length === 0) {
    return (
      <p className="mt-8 rounded-2xl border border-line bg-surface p-6 text-center text-sm text-muted">
        Muy pronto publicaremos combos de juegos. ¡Vuelve a visitarnos!
      </p>
    )
  }

  const active = platforms.find((p) => chosen && catKey(p.name) === catKey(chosen)) ?? platforms[0]
  const list = combos.filter((c) => catKey(c.platform ?? '') === catKey(active.name))
  const i = Math.min(index, list.length - 1)
  const combo = list[i]
  const games = comboGames(combo)
  const soldOut = isSoldOut(combo)
  const sold = sales[combo.id] ?? 0
  const many = list.length > 1
  const go = (step: number) => setIndex((cur) => (Math.min(cur, list.length - 1) + step + list.length) % list.length)

  const pick = (name: string) => {
    setChosen(name)
    setIndex(0)
  }

  return (
    <div className="mt-5 max-w-xl mx-auto">
      {/* Plataformas */}
      <div className="flex flex-wrap justify-center gap-2" role="tablist" aria-label="Plataforma">
        {platforms.map((p) => {
          const on = catKey(p.name) === catKey(active.name)
          const logo = platformLogo(p.name)
          return (
            <button
              key={p.name}
              role="tab"
              aria-selected={on}
              onClick={() => pick(p.name)}
              className={`flex items-center gap-2 rounded-full border pl-1.5 pr-3.5 py-1.5 text-sm font-semibold transition-colors ${
                on ? 'border-primary bg-primary/10 text-primary' : 'border-line bg-surface text-muted hover:text-ink'
              }`}
            >
              <span className="grid place-items-center w-7 h-7 rounded-full overflow-hidden bg-surface2">
                {logo ? <img src={logo} alt="" width={28} height={28} loading="lazy" className="w-full h-full object-cover" /> : <Gamepad2 className="w-4 h-4" />}
              </span>
              {platformLabel(p.name)}
              <span className="text-xs font-normal opacity-70">{p.count}</span>
            </button>
          )
        })}
      </div>

      {/* Combo actual, con flechas a los lados */}
      <div className="mt-5 flex items-center gap-1.5 sm:gap-3">
        <button
          onClick={() => go(-1)}
          disabled={!many}
          aria-label="Combo anterior"
          className="shrink-0 w-10 h-10 sm:w-11 sm:h-11 rounded-full border border-line bg-surface grid place-items-center text-ink hover:border-primary hover:text-primary active:scale-95 transition disabled:opacity-25 disabled:pointer-events-none"
        >
          <ChevronLeft className="w-5 h-5" />
        </button>

        <article
          key={combo.id}
          onTouchStart={(e) => (touchX.current = e.touches[0].clientX)}
          onTouchEnd={(e) => {
            const start = touchX.current
            touchX.current = null
            if (start === null || !many) return
            const dx = e.changedTouches[0].clientX - start
            if (Math.abs(dx) > 50) go(dx < 0 ? 1 : -1)
          }}
          className="min-w-0 flex-1 rounded-2xl border border-line bg-surface overflow-hidden shadow-[0_14px_34px_-18px_rgb(var(--color-primary)/0.45)]"
        >
          <header className="px-4 pt-4 pb-3 text-center bg-gradient-to-b from-primary/10 to-transparent">
            <span className="inline-block rounded-md bg-primary px-2 py-0.5 text-[11px] font-bold text-primary-ink">
              COMBO · {platformLabel(active.name)}
            </span>
            <h2 className="font-display font-bold text-xl sm:text-2xl leading-tight mt-2">{combo.name}</h2>
            <p className="font-display font-bold text-3xl text-primary mt-1">{formatPrice(combo.price)}</p>
            {sold >= MIN_SALES_SHOWN && <p className="text-[11px] text-primary mt-0.5">🔥 {salesText(sold)}</p>}
          </header>

          {combo.imageUrl && (
            <div className="h-36 bg-surface2 flex items-center justify-center overflow-hidden">
              <ProductImage url={combo.imageUrl} alt={combo.name} width={480} height={144} className="w-full h-full object-contain" />
            </div>
          )}

          <div className="px-4 py-3 border-t border-line">
            <p className="text-xs uppercase tracking-wider text-muted mb-2">Incluye {games.length} juegos</p>
            <ul className="flex flex-col gap-1.5 max-h-72 overflow-y-auto pr-1">
              {games.map((g, n) => (
                <li key={`${g}-${n}`} className="flex items-start gap-2 text-sm font-medium leading-snug">
                  <Check className="w-4 h-4 text-primary shrink-0 mt-0.5" />
                  <span>{g}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="p-4 pt-1">
            {soldOut ? (
              <p className="w-full rounded-xl bg-surface2 border border-line py-3 text-center text-sm font-bold text-danger">
                Agotado por ahora
              </p>
            ) : (
              <button
                onClick={() => onBuy(combo)}
                className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-primary text-primary-ink py-3 text-sm font-bold hover:brightness-110 active:scale-[0.98] transition"
              >
                <ShoppingCart className="w-4 h-4" />
                Comprar combo
              </button>
            )}
          </div>
        </article>

        <button
          onClick={() => go(1)}
          disabled={!many}
          aria-label="Combo siguiente"
          className="shrink-0 w-10 h-10 sm:w-11 sm:h-11 rounded-full border border-line bg-surface grid place-items-center text-ink hover:border-primary hover:text-primary active:scale-95 transition disabled:opacity-25 disabled:pointer-events-none"
        >
          <ChevronRight className="w-5 h-5" />
        </button>
      </div>

      {many && (
        <div className="mt-3 flex flex-col items-center gap-2">
          <div className="flex gap-1.5">
            {list.map((c, n) => (
              <button
                key={c.id}
                onClick={() => setIndex(n)}
                aria-label={`Ver combo ${n + 1}`}
                className={`h-2 rounded-full transition-all ${n === i ? 'w-6 bg-primary' : 'w-2 bg-line hover:bg-muted'}`}
              />
            ))}
          </div>
          <p className="text-xs text-muted">
            Combo {i + 1} de {list.length} · desliza o usa las flechas
          </p>
        </div>
      )}
    </div>
  )
}
