import { Gamepad2, Headphones, LayoutGrid, Tv } from 'lucide-react'
import { catKey } from '../lib/kinds'

/** Colores de cada plataforma (solo decorativos). */
const STYLE: Record<string, { label: string; from: string; to: string }> = {
  ps5: { label: 'PlayStation 5', from: '#2f6bff', to: '#1237a8' },
  ps4: { label: 'PlayStation 4', from: '#3b82f6', to: '#1e3a8a' },
  'nintendo switch': { label: 'Nintendo Switch', from: '#ff4d5e', to: '#a1111f' },
  'nintendo switch 2': { label: 'Nintendo Switch 2', from: '#ff4d5e', to: '#a1111f' },
  'juegos ps5': { label: 'Juegos PS5', from: '#2f6bff', to: '#1237a8' },
  'juegos ps4': { label: 'Juegos PS4', from: '#3b82f6', to: '#1e3a8a' },
  'juegos ps3': { label: 'Juegos PS3', from: '#6366f1', to: '#312e81' },
  consolas: { label: 'Consolas', from: '#22d36d', to: '#0a6b32' },
  accesorios: { label: 'Accesorios', from: '#16c75a', to: '#08522a' },
  xbox: { label: 'Xbox', from: '#34d058', to: '#0b6b2a' },
}

/** Logo de cada plataforma de videojuegos digitales. */
const LOGO: Record<string, string> = {
  ps5: '/plataformas/ps5.webp',
  ps4: '/plataformas/ps4.webp',
  xbox: '/plataformas/xbox.webp',
  'nintendo switch': '/plataformas/nintendo-switch.webp',
  'nintendo switch 2': '/plataformas/nintendo-switch-2.webp',
  'juegos ps5': '/plataformas/ps5.webp',
  'juegos ps4': '/plataformas/ps4.webp',
  'juegos ps3': '/plataformas/ps3.webp',
  consolas: '/plataformas/consolas.webp',
  accesorios: '/plataformas/accesorios.webp',
}

export const platformLogo = (p: string): string | undefined => LOGO[catKey(p)]

export const platformLabel = (p: string): string => STYLE[catKey(p)]?.label ?? p

interface Props {
  platforms: { name: string; count: number }[]
  total: number
  active: string | null
  unit?: [string, string] // singular y plural
  onChange: (p: string | null) => void
}

const iconFor = (name: string) => {
  const k = catKey(name)
  if (k === 'consolas') return <Tv className="w-5 h-5" />
  if (k === 'accesorios') return <Headphones className="w-5 h-5" />
  return <Gamepad2 className="w-5 h-5" />
}

/** Selector de plataforma en tarjetas grandes (con conteo) en lugar de simples etiquetas. */
export default function PlatformPicker({ platforms, total, active, onChange, unit = ['juego', 'juegos'] }: Props) {
  const tile = (key: string | null, title: string, count: number, bg: string, icon: React.ReactNode, logo?: string) => {
    const on = active === key || (key !== null && active !== null && catKey(active) === catKey(key))
    return (
      <button
        key={key ?? 'todos'}
        type="button"
        onClick={() => onChange(on && key !== null ? null : key)}
        aria-pressed={on}
        className={`group relative flex items-center gap-3 rounded-2xl border p-3 text-left transition-all duration-200 active:scale-[0.97] ${
          on
            ? 'border-primary bg-primary/10 shadow-[0_0_0_1px_rgb(var(--color-primary)),0_8px_24px_-8px_rgb(var(--color-primary)/0.5)]'
            : 'border-line bg-surface hover:border-primary/50 hover:-translate-y-0.5'
        }`}
      >
        <span
          className="shrink-0 grid place-items-center w-14 h-14 rounded-xl text-white shadow-inner overflow-hidden"
          style={{ background: bg }}
        >
          {logo ? <img src={logo} alt="" width={56} height={56} loading="lazy" className="w-full h-full object-cover" /> : icon}
        </span>
        <span className="min-w-0">
          <span className="block font-display font-bold text-[15px] leading-tight truncate">{title}</span>
          <span className="block text-xs text-muted">
            {count} {count === 1 ? unit[0] : unit[1]}
          </span>
        </span>
      </button>
    )
  }

  return (
    <div className="mt-5 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5">
      {tile(null, 'Todos', total, 'linear-gradient(135deg,#475569,#1e293b)', <LayoutGrid className="w-5 h-5" />)}
      {platforms.map((p) => {
        const s = STYLE[catKey(p.name)]
        return tile(
          p.name,
          s?.label ?? p.name,
          p.count,
          s ? `linear-gradient(135deg,${s.from},${s.to})` : 'linear-gradient(135deg,#64748b,#334155)',
          iconFor(p.name),
          LOGO[catKey(p.name)],
        )
      })}
    </div>
  )
}
