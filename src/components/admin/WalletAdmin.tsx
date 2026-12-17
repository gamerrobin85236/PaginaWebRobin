import { useState, type FormEvent } from 'react'
import { adjustWallet } from '../../lib/walletApi'
import { formatPrice } from '../../utils/formatPrice'

const inputCls = 'w-full rounded-xl bg-bg border border-line px-3 py-2.5 text-sm focus:outline-none focus:border-primary'

/** Sumar o restar saldo a un cliente a mano (por ejemplo, un reembolso o una recarga por transferencia). */
export default function WalletAdmin() {
  const [email, setEmail] = useState('')
  const [amount, setAmount] = useState('')
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)

  async function apply(sign: 1 | -1, e: FormEvent) {
    e.preventDefault()
    const value = Number(amount.replace(/\D/g, ''))
    if (!email.trim() || !value) return setMsg({ ok: false, text: 'Escribe el correo del cliente y el monto.' })
    const verb = sign > 0 ? 'SUMAR' : 'RESTAR'
    if (!window.confirm(`¿${verb} ${formatPrice(value)} de saldo a ${email.trim()}?`)) return
    setBusy(true)
    setMsg(null)
    const err = await adjustWallet(email.trim(), sign * value, note.trim())
    setBusy(false)
    if (err) return setMsg({ ok: false, text: err })
    setMsg({ ok: true, text: `Listo: ${sign > 0 ? 'se sumaron' : 'se restaron'} ${formatPrice(value)} a ${email.trim()}.` })
    setAmount('')
    setNote('')
  }

  return (
    <div className="max-w-lg">
      <h2 className="font-display font-bold text-xl">Saldo de clientes</h2>
      <p className="text-sm text-muted mt-1">
        Los clientes recargan solos desde “Mi cuenta”. Aquí puedes ajustar a mano: por ejemplo un reembolso o una recarga que pagaron por transferencia. Queda registrado en sus movimientos.
      </p>
      <form className="mt-4 flex flex-col gap-3" onSubmit={(e) => e.preventDefault()}>
        <input className={inputCls} type="email" placeholder="Correo de la cuenta del cliente" value={email} onChange={(e) => setEmail(e.target.value)} maxLength={254} />
        <input className={inputCls} inputMode="numeric" placeholder="Monto (ej. 50000)" value={amount} onChange={(e) => setAmount(e.target.value.replace(/\D/g, '').slice(0, 7))} />
        <input className={inputCls} placeholder="Motivo (ej. Reembolso pedido GR-...)" value={note} onChange={(e) => setNote(e.target.value)} maxLength={200} />
        <div className="grid grid-cols-2 gap-2">
          <button disabled={busy} onClick={(e) => void apply(1, e)} className="rounded-xl bg-primary text-primary-ink px-4 py-2.5 text-sm font-semibold disabled:opacity-50">Sumar saldo</button>
          <button disabled={busy} onClick={(e) => void apply(-1, e)} className="rounded-xl border border-line px-4 py-2.5 text-sm hover:border-danger hover:text-danger disabled:opacity-50">Restar saldo</button>
        </div>
        {msg && <p className={`text-sm ${msg.ok ? 'text-primary' : 'text-danger'}`}>{msg.text}</p>}
      </form>
    </div>
  )
}
