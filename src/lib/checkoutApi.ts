import type { AccountType } from './types'
import type { CartItem } from '../hooks/useCart'
import { supabase } from './supabase'

export interface Shipping {
  document: string
  department: string
  city: string
  address: string
  notes: string
}

/** Los productos físicos y consolas (los únicos con cantidad) se envían: hay que pedir la dirección. */
export const needsShipping = (items: CartItem[]): boolean => items.some((i) => i.product.stock !== undefined)

export interface Customer {
  name: string
  email: string
  emailConfirm: string
  phone: string
  shipping?: Shipping
}

async function readJson(res: Response): Promise<Record<string, unknown>> {
  try {
    return (await res.json()) as Record<string, unknown>
  } catch {
    return {}
  }
}

/** Crea el pedido en el servidor y devuelve la dirección de pago de Wompi. */
export async function createCheckout(
  items: CartItem[],
  customer: Customer,
  coupon?: string,
  useWallet = false,
): Promise<{ checkoutUrl: string } | { orderUrl: string } | { error: string }> {
  try {
    const headers: Record<string, string> = { 'content-type': 'application/json' }
    // Con sesión iniciada se envía siempre: así la compra suma cashback.
    const { data: s } = (await supabase?.auth.getSession()) ?? { data: { session: null } }
    if (s.session) headers.Authorization = `Bearer ${s.session.access_token}`
    else if (useWallet) return { error: 'Tu sesión venció. Entra de nuevo.' }
    const res = await fetch('/api/checkout', {
      method: 'POST',
      headers,
      body: JSON.stringify({
        useWallet: useWallet || undefined,
        customer,
        coupon: coupon || undefined,
        items: items.map((i) => ({
          productId: i.product.id,
          accountType: i.accountType,
          optionLabel: i.option?.label,
          quantity: i.quantity,
        })),
      }),
    })
    const data = await readJson(res)
    if (res.ok && typeof data.checkoutUrl === 'string') return { checkoutUrl: data.checkoutUrl }
    if (res.ok && typeof data.orderUrl === 'string') return { orderUrl: data.orderUrl }
    return { error: typeof data.error === 'string' ? data.error : 'No pudimos iniciar el pago. Intenta de nuevo.' }
  } catch {
    return { error: 'No hay conexión. Revisa tu internet e intenta de nuevo.' }
  }
}

export interface DeliveredAccount {
  type: AccountType
  login: string
  secret: string
  code: string
  notes: string
}

export interface OrderView {
  reference: string
  status: 'pendiente' | 'pagado' | 'enviado' | 'entregado' | 'cancelado' | 'requiere_atencion'
  total: number
  shipping?: { city: string; tracking: string }
  items: {
    id: string
    name: string
    option?: string
    accountType?: AccountType
    quantity: number
    fulfillment: 'auto' | 'manual'
    accounts: DeliveredAccount[]
  }[]
}

export async function fetchOrder(ref: string, token: string): Promise<{ order: OrderView } | { error: string }> {
  try {
    const res = await fetch(`/api/order?ref=${encodeURIComponent(ref)}&t=${encodeURIComponent(token)}`)
    const data = await readJson(res)
    if (res.ok) return { order: data as unknown as OrderView }
    return { error: typeof data.error === 'string' ? data.error : 'No encontramos este pedido.' }
  } catch {
    return { error: 'No hay conexión. Revisa tu internet.' }
  }
}

export interface AppliedCoupon {
  code: string
  discount: number
  kind: 'percent' | 'fixed'
  value: number
}

/** Pregunta al servidor si el código sirve para este carrito y cuánto descuenta. */
export async function checkCoupon(items: CartItem[], code: string): Promise<AppliedCoupon | { error: string }> {
  try {
    const res = await fetch('/api/coupon', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        code,
        items: items.map((i) => ({
          productId: i.product.id,
          accountType: i.accountType,
          optionLabel: i.option?.label,
          quantity: i.quantity,
        })),
      }),
    })
    const data = await readJson(res)
    if (res.ok && typeof data.code === 'string') {
      return {
        code: data.code,
        discount: Number(data.discount) || 0,
        kind: data.kind === 'fixed' ? 'fixed' : 'percent',
        value: Number(data.value) || 0,
      }
    }
    return { error: typeof data.error === 'string' ? data.error : 'No pudimos revisar el código. Intenta de nuevo.' }
  } catch {
    return { error: 'No hay conexión. Revisa tu internet e intenta de nuevo.' }
  }
}
