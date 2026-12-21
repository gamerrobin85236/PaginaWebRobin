import { Info } from 'lucide-react'

/** Aviso para las secciones cuyos juegos se entregan como cuentas (videojuegos digitales y combos). */
export default function AccountsNotice({ center = false }: { center?: boolean }) {
  return (
    <div
      role="note"
      className={`mt-3 flex items-start gap-2.5 rounded-xl border border-primary/40 bg-primary/5 px-3.5 py-2.5 sm:items-center ${
        center ? 'max-w-xl mx-auto' : ''
      }`}
    >
      <Info className="w-5 h-5 text-primary shrink-0 mt-0.5 sm:mt-0" aria-hidden />
      <p className="text-sm leading-snug">
        <span className="font-display font-bold uppercase tracking-wide text-primary">Apreciado cliente: </span>
        <span className="text-ink/90">
          todos nuestros juegos vienen en <strong className="underline underline-offset-2">CUENTAS</strong> y no en códigos.
        </span>
      </p>
    </div>
  )
}
