import { Link } from 'react-router-dom'
import { ArrowRight } from 'lucide-react'
import type { Section } from '../lib/types'

interface SectionCardProps {
  section: Section
  productCount: number
  /** tall: tarjeta alta (fila de arriba). wide: tarjeta ancha (fila de abajo). */
  variant?: 'tall' | 'wide'
}

// Imagen de portada por tipo de categoría (en gris + capa verde, para mantener el tono de la tienda).
const BANNERS: Partial<Record<Section['kind'], { src: string; w: number; h: number; pos: string; whole?: 'sm' | 'all' }>> = {
  digital: { src: '/banners/consolas.webp', w: 1088, h: 606, pos: 'object-center' },
  subscription: { src: '/banners/suscripciones.webp', w: 1200, h: 480, pos: 'object-center', whole: 'sm' },
  physical: { src: '/banners/controles.webp', w: 1000, h: 571, pos: 'object-center' },
}

// Por nombre de categoría (tiene prioridad sobre el tipo): "Combos streaming" usa su propia imagen.
const BANNERS_BY_SLUG: Record<string, NonNullable<(typeof BANNERS)[Section['kind']]>> = {
  'gift-cards': { src: '/banners/giftcards.webp', w: 1348, h: 546, pos: 'object-center', whole: 'all' },
  'combos-streaming': { src: '/banners/streaming.webp', w: 1200, h: 675, pos: 'object-center', whole: 'all' },
}

// Posición (en % de la imagen) del botón "Explorar" dibujado en la portada; se tapa con un botón 3D real.
interface Cover {
  src: string
  w: number
  h: number
  btn: { l: number; t: number; w: number; h: number; fs: number }
}

// Portadas ilustradas completas (ya traen título y botón "Explorar"). Por nombre de categoría primero, luego por tipo.
const COVERS_BY_SLUG: Record<string, Cover> = {
  'combos-streaming': { src: '/portadas/streaming.webp', w: 741, h: 347, btn: { l: 26.4, t: 86.7, w: 24.2, h: 13.3, fs: 2.7 } },
  'gift-cards': { src: '/portadas/giftcards.webp', w: 743, h: 347, btn: { l: 23.9, t: 82.0, w: 25.4, h: 14.0, fs: 2.8 } },
}
const COVERS_BY_KIND: Partial<Record<Section['kind'], Cover>> = {
  digital: { src: '/portadas/digitales.webp', w: 496, h: 416, btn: { l: 34.8, t: 88.6, w: 34.0, h: 10.4, fs: 3.4 } },
  physical: { src: '/portadas/fisicos.webp', w: 473, h: 416, btn: { l: 31.9, t: 88.4, w: 35.4, h: 10.6, fs: 3.7 } },
  subscription: { src: '/portadas/psplus-gamepass.webp', w: 496, h: 416, btn: { l: 34.4, t: 87.4, w: 34.0, h: 10.6, fs: 3.4 } },
}

export default function SectionCard({ section, productCount, variant = 'tall' }: SectionCardProps) {
  const cover = COVERS_BY_SLUG[section.slug] ?? COVERS_BY_KIND[section.kind]
  if (cover && !section.coverUrl) {
    return (
      <Link
        to={`/seccion/${section.slug}`}
        aria-label={`Explorar ${section.name}`}
        className="group block overflow-hidden rounded-2xl shadow-[0_10px_30px_-12px_rgb(var(--color-primary)/0.45)] hover:shadow-[0_14px_38px_-10px_rgb(var(--color-primary)/0.7)] hover:-translate-y-1 transition-all duration-300 [transform-style:preserve-3d]"
      >
        <div className="relative [container-type:inline-size]" style={{ aspectRatio: `${cover.w} / ${cover.h}` }}>
          <img
            src={cover.src}
            alt={section.name}
            width={cover.w}
            height={cover.h}
            loading="lazy"
            decoding="async"
            className="absolute inset-0 w-full h-full object-cover"
          />
          {/* Botón 3D real encima del dibujado: relieve, brillo que pasa y se "hunde" al tocar */}
          <span
            className="explore-3d absolute flex items-center justify-center gap-[0.5em] rounded-full font-display font-bold text-primary-ink"
            style={{
              left: `${cover.btn.l}%`,
              top: `${cover.btn.t}%`,
              width: `${cover.btn.w}%`,
              height: `${cover.btn.h}%`,
              fontSize: `${cover.btn.fs}cqw`,
            }}
          >
            <span className="relative z-10">Explorar</span>
            <ArrowRight className="relative z-10 h-[1.1em] w-[1.1em] transition-transform duration-300 group-hover:translate-x-1" />
          </span>
        </div>
      </Link>
    )
  }
  const banner = BANNERS_BY_SLUG[section.slug] ?? BANNERS[section.kind]
  const words = section.name.trim().split(/\s+/)
  const last = words.length > 1 ? words.pop() : ''
  const first = words.join(' ')
  const title = last ? first : section.name

  return (
    <Link
      to={`/seccion/${section.slug}`}
      className={`group relative isolate flex flex-col justify-end overflow-hidden rounded-2xl border border-primary/40 bg-surface shadow-[0_0_0_1px_rgb(var(--color-primary)/0.15),0_10px_30px_-12px_rgb(var(--color-primary)/0.45)] hover:border-primary hover:shadow-[0_0_0_1px_rgb(var(--color-primary)/0.5),0_14px_38px_-10px_rgb(var(--color-primary)/0.6)] transition-all duration-300 hover:-translate-y-1 ${
        variant === 'tall' ? 'h-[320px] sm:h-[420px]' : 'h-[260px] sm:h-[300px]'
      }`}
    >
      {/* Imagen de fondo (verde de la tienda) */}
      <div className="absolute inset-0 -z-10 bg-gradient-to-br from-primary/30 via-surface2 to-surface">
        {section.coverUrl ? (
          <img
            src={section.coverUrl}
            alt=""
            aria-hidden="true"
            loading="lazy"
            className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-700"
          />
        ) : banner ? (
          <>
            <img
              src={banner.src}
              alt=""
              aria-hidden="true"
              width={banner.w}
              height={banner.h}
              loading="lazy"
              decoding="async"
              className={`absolute inset-0 w-full h-full object-cover ${banner.pos} grayscale contrast-110 brightness-110 group-hover:scale-105 transition-transform duration-700`}
            />
            <div className="absolute inset-0 bg-primary/70 mix-blend-color" />
            <div className="absolute inset-0 bg-primary/10 mix-blend-soft-light" />
          </>
        ) : null}
        {/* Sombra para que el texto siempre se lea */}
        <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/40 to-transparent" />
      </div>

      <span className="absolute top-3 right-3 rounded-full bg-bg/70 backdrop-blur px-2.5 py-1 text-[11px] font-medium text-white/90">
        {productCount} producto{productCount === 1 ? '' : 's'}
      </span>

      <div className={`p-5 sm:p-6 ${variant === 'wide' ? 'sm:max-w-[70%]' : ''}`}>
        <h3 className="font-display font-bold italic uppercase leading-[0.95] drop-shadow-[0_2px_8px_rgba(0,0,0,0.7)] text-3xl sm:text-4xl">
          <span className="block text-white">{title}</span>
          {last && <span className="block text-primary text-4xl sm:text-5xl">{last}</span>}
        </h3>
        {section.description && (
          <p className="mt-2 text-sm text-white/85 italic line-clamp-2 drop-shadow">{section.description}</p>
        )}
        <span className="mt-3 inline-flex items-center gap-2 rounded-full bg-primary text-primary-ink px-5 py-1.5 text-sm font-bold group-hover:gap-3 transition-all">
          Explorar
          <ArrowRight className="w-4 h-4" />
        </span>
      </div>
    </Link>
  )
}
