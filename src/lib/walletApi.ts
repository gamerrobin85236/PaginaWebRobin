import { supabase } from './supabase'

export interface WalletMovement {
  amount: number
  kind: 'recarga' | 'compra' | 'ajuste' | 'cashback' | 'reembolso'
  note: string
  createdAt: string
}

async function token(): Promise<string | null> {
  const { data } = (await supabase?.auth.getSession()) ?? { data: { session: null } }
  return data.session?.access_token ?? null
}

async function call(path: string, init: RequestInit = {}): Promise<{ ok: boolean; data: Record<string, unknown> }> {
  const t = await token()
  if (!t) return { ok: false, data: { error: 'Tu sesión venció. Entra de nuevo.' } }
  try {
    const res = await fetch(path, { ...init, headers: { 'content-type': 'application/json', Authorization: `Bearer ${t}` } })
    const data = (await res.json().catch(() => ({}))) as Record<string, unknown>
    return { ok: res.ok, data }
  } catch {
    return { ok: false, data: { error: 'No hay conexión. Revisa tu internet.' } }
  }
}

const errText = (d: Record<string, unknown>, fallback: string) => (typeof d.error === 'string' ? d.error : fallback)

export async function fetchWallet(): Promise<{ balance: number; movements: WalletMovement[] } | { error: string }> {
  const r = await call('/api/wallet')
  if (r.ok && typeof r.data.balance === 'number') return { balance: r.data.balance, movements: (r.data.movements as WalletMovement[]) ?? [] }
  return { error: errText(r.data, 'No pudimos cargar tu saldo.') }
}

/** Devuelve la dirección de pago de Wompi para recargar. */
export async function startTopup(amount: number): Promise<{ checkoutUrl: string } | { error: string }> {
  const r = await call('/api/wallet-topup', { method: 'POST', body: JSON.stringify({ amount }) })
  if (r.ok && typeof r.data.checkoutUrl === 'string') return { checkoutUrl: r.data.checkoutUrl }
  return { error: errText(r.data, 'No pudimos iniciar la recarga.') }
}

/** Solo administradores: suma (positivo) o resta (negativo) saldo a un cliente por su correo. */
export async function adjustWallet(email: string, amount: number, note: string): Promise<string | null> {
  const r = await call('/api/wallet-adjust', { method: 'POST', body: JSON.stringify({ email, amount, note }) })
  return r.ok ? null : errText(r.data, 'No se pudo aplicar el ajuste.')
}
