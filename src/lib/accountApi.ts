import { supabase } from './supabase'

export interface MyOrder {
  ref: string
  token: string
  status: 'pendiente' | 'pagado' | 'enviado' | 'entregado' | 'cancelado' | 'requiere_atencion'
  total: number
  createdAt: string
  items: { id: string; name: string; option: string | null; quantity: number; image: string | null; platform: string | null; slug: string | null }[]
}

/** Compras del cliente que inició sesión (el servidor valida su sesión y su correo confirmado). */
export async function fetchMyOrders(): Promise<{ orders: MyOrder[] } | { error: string; unconfirmed?: boolean }> {
  const { data } = (await supabase?.auth.getSession()) ?? { data: { session: null } }
  const token = data.session?.access_token
  if (!token) return { error: 'Tu sesión venció. Entra de nuevo.' }
  try {
    const res = await fetch('/api/my-orders', { headers: { Authorization: `Bearer ${token}` } })
    const body = (await res.json().catch(() => ({}))) as { orders?: MyOrder[]; error?: string; unconfirmed?: boolean }
    if (res.ok && body.orders) return { orders: body.orders }
    return { error: body.error ?? 'No pudimos cargar tus compras.', unconfirmed: body.unconfirmed }
  } catch {
    return { error: 'No hay conexión. Revisa tu internet.' }
  }
}
