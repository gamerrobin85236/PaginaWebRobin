import { Award, ShieldCheck, Zap } from 'lucide-react'

const FOUNDED = 2021

const ITEMS = [
  {
    icon: Zap,
    title: 'Entrega inmediata',
    text: 'Paga y recibe tus datos de acceso en minutos, directo a tu correo y en tu cuenta.',
  },
  {
    icon: ShieldCheck,
    title: 'Compra segura',
    text: 'Pagos protegidos con Wompi (Nequi, PSE y tarjeta). Productos originales con garantía y soporte.',
  },
  {
    icon: Award,
    title: `Empresa desde ${FOUNDED}`,
    text: 'Años vendiendo juegos y servicios digitales, con atención personalizada por WhatsApp.',
  },
]

/** Tres razones para confiar en la tienda, en el estilo de la página. */
export default function TrustBar() {
  return (
    <section aria-label="Por qué comprar en RobinGames Shop" className="grid gap-3 sm:grid-cols-3 sm:gap-5">
      {ITEMS.map(({ icon: Icon, title, text }) => (
        <div
          key={title}
          className="flex items-start gap-4 rounded-2xl border border-line bg-surface p-4 sm:flex-col sm:items-center sm:p-6 sm:text-center"
        >
          <span className="grid h-12 w-12 shrink-0 place-items-center rounded-xl bg-primary/15 text-primary ring-1 ring-primary/30">
            <Icon className="h-6 w-6" />
          </span>
          <div className="min-w-0">
            <h3 className="font-display font-bold text-base sm:text-lg">{title}</h3>
            <p className="mt-1 text-sm leading-relaxed text-muted">{text}</p>
          </div>
        </div>
      ))}
    </section>
  )
}
