import type { AccountType, Product } from '../lib/types'

/** Un producto es un combo cuando su nombre junta varios servicios ("Netflix + Prime Video"). */
export const isCombo = (p: { name: string; stock?: number; platform?: string }): boolean =>
  p.stock === undefined && !p.platform && p.name.includes(' + ')

/** Juegos de un combo: una línea de la descripción por juego (se ignoran viñetas y líneas vacías). */
export const comboGames = (p: { description: string }): string[] =>
  p.description
    .split('\n')
    .map((l) => l.replace(/^[\s\-•*·]+/, '').trim())
    .filter(Boolean)

export const hasOptions = (p: Product): boolean => (p.options?.length ?? 0) > 0

/** Juego que solo se vende como cuenta secundaria: se guarda con el mismo precio en principal y secundaria. */
export const onlySecondary = (p: Product): boolean => p.priceSecondary != null && p.priceSecondary === p.price

/** ¿Se acabaron las cuentas de este tipo? (solo aplica a entrega automática) */
export const accountOut = (p: Product, type: AccountType): boolean =>
  p.accountStock !== undefined && p.accountStock[type] === 0

/** Agotado: sin unidades (físicos) o sin cuentas de ningún tipo en venta (entrega automática). */
export function isSoldOut(p: Product): boolean {
  if (p.stock === 0) return true
  if (p.accountStock) {
    if (onlySecondary(p)) return accountOut(p, 'secundaria')
    return accountOut(p, 'principal') && (!p.priceSecondary || accountOut(p, 'secundaria'))
  }
  return false
}
