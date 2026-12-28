import { useCallback, useEffect, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Wallet } from 'lucide-react'
import { fetchWallet, startTopup, type WalletMovement } from '../lib/walletApi'
import { formatPrice } from '../utils/formatPrice'

const PRESETS = [20_000, 50_000, 100_000, 200_000]
const KIND: Record<WalletMovement['kind'], string> = { recarga: 'Recarga', compra: 'Compra', ajuste: 'Ajuste', cashback: 'Cashback 🎁', reembolso: 'Saldo devuelto' }

/** Saldo del cliente: ver, recargar con Wompi y consultar sus movimientos. El saldo solo se usa para comprar en la tienda. */
export default function WalletCard() {
  const [params, setParams] = useSearchParams()
  const [balance, setBalance] = useState<number | null>(null)
  const [moves, setMoves] = useState<WalletMovement[]>([])
  const [error, setError] = useState<string | null>(null)
  const [amount, setAmount] = useState<number>(50_000)
  const [custom, setCustom] = useState('')
  const [busy, setBusy] = useState(false)
  const [waiting, setWaiting] = useState(params.has('recarga'))
  const tries = useRef(0)

  const load = useCallback(async () => {
    const r = await fetchWallet()
    if ('error' in r) return setError(r.error)
    setError(null)
    setBalance(r.balance)
    setMoves(r.movements)
    return r.balance
  }, [])
  useEffect(() => {
    void load()
  }, [load])

  // Al volver de Wompi, el saldo se acredita cuando llega la confirmación: se revisa unos segundos.
  useEffect(() => {
    if (!waiting) return
    const start = balance
    const t = window.setInterval(async () => {
      tries.current += 1
      const now = await load()
      if ((now !== undefined && start !== null && now > start) || tries.current >= 12) {
        window.clearInterval(t)
        setWaiting(false)
        const next = new URLSearchParams(params)
        next.delete('recarga')
        setParams(next, { replace: true })
      }
    }, 4000)
    return () => window.clearInterval(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [waiting])

  async function topup() {
    const value = custom ? Number(custom.replace(/\D/g, '')) : amount
    if (!Number.isInteger(value) || value < 10_000 || value > 1_000_000) return setError('Puedes recargar entre $10.000 y $1.000.000.')
    setBusy(true)
    setError(null)
    const r = await startTopup(value)
    if ('error' in r) {
      setBusy(false)
      return setError(r.error)
    }
    window.location.href = r.checkoutUrl
  }

  return (
    <section className="rounded-2xl border border-line bg-surface p-5">
      <div className="flex items-center justify-between gap-3">
        <h2 className="font-display font-bold text-xl flex items-center gap-2">
          <Wallet className="w-5 h-5 text-primary" /> Mi saldo
        </h2>
        <p className="font-display font-bold text-2xl text-primary">{balance === null ? '...' : formatPrice(balance)}</p>
      </div>
      <p className="text-xs text-muted mt-1">Ganas 0,5% de cashback en cada compra con tu sesión iniciada. Úsalo al pagar (completo o como descuento) y recarga para pagar al instante. El saldo se usa solo para comprar en RobinGames Shop.</p>

      {waiting && <p className="mt-3 rounded-xl border border-primary/50 bg-primary/10 p-3 text-sm text-primary">Estamos confirmando tu recarga con el banco. Tu saldo se actualiza solo en unos segundos...</p>}
      {error && <p className="mt-3 text-sm text-danger">{error}</p>}

      {balance !== null && (
        <div className="mt-4">
          <p className="text-sm font-semibold mb-2">Recargar</p>
          <div className="flex flex-wrap gap-2">
            {PRESETS.map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => {
                  setAmount(p)
                  setCustom('')
                }}
                className={`rounded-full border px-4 py-2 text-sm ${!custom && amount === p ? 'border-primary bg-primary/10 text-primary font-semibold' : 'border-line text-muted'}`}
              >
                {formatPrice(p)}
              </button>
            ))}
          </div>
          <input
            inputMode="numeric"
            value={custom}
            onChange={(e) => setCustom(e.target.value.replace(/\D/g, '').slice(0, 7))}
            placeholder="Otro valor (de $10.000 a $1.000.000)"
            className="mt-3 w-full rounded-xl bg-surface2 border border-line px-3 py-2.5 text-sm focus:outline-none focus:border-primary/60"
          />
          <button onClick={() => void topup()} disabled={busy} className="mt-3 w-full rounded-full bg-primary text-primary-ink font-semibold py-3 text-sm disabled:opacity-60">
            {busy ? 'Conectando con el pago...' : `Recargar ${formatPrice(custom ? Number(custom) || 0 : amount)}`}
          </button>
          <p className="text-[11px] text-muted mt-2 text-center">Pagas en la pantalla segura de Wompi con Nequi, PSE o tarjeta.</p>
        </div>
      )}

      {moves.length > 0 && (
        <div className="mt-5">
          <p className="text-sm font-semibold mb-2">Movimientos</p>
          <ul className="divide-y divide-line text-sm">
            {moves.map((m, i) => (
              <li key={i} className="py-2 flex items-center justify-between gap-3">
                <span className="min-w-0">
                  {KIND[m.kind]}
                  <span className="block text-[11px] text-muted truncate">
                    {new Date(m.createdAt).toLocaleDateString('es-CO', { day: 'numeric', month: 'short', year: 'numeric' })}
                    {m.note ? ` · ${m.note}` : ''}
                  </span>
                </span>
                <span className={`shrink-0 font-semibold ${m.amount > 0 ? 'text-primary' : ''}`}>
                  {m.amount > 0 ? '+' : '−'}
                  {formatPrice(Math.abs(m.amount))}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  )
}
