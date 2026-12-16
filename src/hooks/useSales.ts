import { useEffect, useState } from 'react'

/** Desde cuántas ventas se muestra el contador (con 1 o 2 ventas todavía no luce). */
export const MIN_SALES_SHOWN = 3

let cache: Record<string, number> | null = null
let pending: Promise<Record<string, number>> | null = null

function load(): Promise<Record<string, number>> {
  if (cache) return Promise.resolve(cache)
  pending ??= fetch('/api/sales')
    .then((r) => (r.ok ? (r.json() as Promise<Record<string, number>>) : {}))
    .catch(() => ({}))
    .then((d) => (cache = d))
  return pending
}

/** Unidades vendidas de cada producto (una sola consulta para toda la página). */
export function useSales(): Record<string, number> {
  const [sales, setSales] = useState<Record<string, number>>(cache ?? {})
  useEffect(() => {
    let off = false
    load().then((d) => !off && setSales(d))
    return () => {
      off = true
    }
  }, [])
  return sales
}

export const salesText = (n: number): string => `Vendido ${n} ${n === 1 ? 'vez' : 'veces'}`
