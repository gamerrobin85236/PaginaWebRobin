import { Link } from 'react-router-dom'
import { ArrowRight } from 'lucide-react'
import type { Section } from '../lib/types'
import { sectionIcon } from '../lib/icons'

interface SectionCardProps {
  section: Section
  productCount: number
}

// Imagen de portada por tipo de categoría (en gris + capa verde, para mantener el tono de la tienda).
const BANNERS: Partial<Record<Section['kind'], { src: string; w: number; h: number }>> = {
  digital: { src: '/banners/consolas.webp', w: 1088, h: 606 },
  subscription: { src: '/banners/suscripciones.webp', w: 1200, h: 480 },
  physical: { src: '/banners/controles.webp', w: 1000, h: 571 },
}

// Por nombre de categoría (tiene prioridad sobre el tipo).
const BANNERS_BY_SLUG: Record<string, { src: string; w: number; h: number }> = {
  'gift-cards': { src: '/banners/giftcards.webp', w: 1348, h: 546 },
  'combos-streaming': { src: '/banners/streaming.webp', w: 1200, h: 675 },
}

/** Tarjeta de categoría: todas del mismo tamaño (imagen arriba, datos y botón abajo). */
export default function SectionCard({ section, productCount }: SectionCardProps) {
  const Icon = sectionIcon(section.icon)
  const banner = BANNERS_BY_SLUG[section.slug] ?? BANNERS[section.kind]

  return (
    <Link
      to={`/seccion/${section.slug}`}
      className="group flex h-full flex-col overflow-hidden rounded-2xl border border-line bg-surface transition-all duration-300 hover:-translate-y-1 hover:border-primary/60 hover:shadow-[0_14px_34px_-14px_rgb(var(--color-primary)/0.55)]"
    >
      <div className="relative isolate aspect-[4/3] sm:aspect-[16/10] overflow-hidden bg-gradient-to-br from-primary/25 via-surface2 to-surface">
        {section.coverUrl ? (
          <img
            src={section.coverUrl}
            alt=""
            aria-hidden="true"
            loading="lazy"
            className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
          />
        ) : banner ? (
          <>
            {/* Se muestra la imagen completa sobre su propio fondo difuminado, para que no se corte */}
            <img
              src={banner.src}
              alt=""
              aria-hidden="true"
              loading="lazy"
              decoding="async"
              className="absolute inset-0 h-full w-full scale-125 object-cover blur-xl grayscale opacity-80"
            />
            <img
              src={banner.src}
              alt=""
              aria-hidden="true"
              width={banner.w}
              height={banner.h}
              loading="lazy"
              decoding="async"
              className="absolute inset-0 h-full w-full object-cover grayscale contrast-110 brightness-110 transition-transform duration-500 group-hover:scale-105"
            />
            <div className="absolute inset-0 bg-primary/70 mix-blend-color" />
            <div className="absolute inset-0 bg-primary/10 mix-blend-soft-light" />
          </>
        ) : (
          <div className="flex h-full w-full items-center justify-center">
            <Icon className="h-14 w-14 text-primary/70 transition-transform duration-300 group-hover:scale-110" />
          </div>
        )}
        <div className="absolute inset-x-0 bottom-0 h-1/2 bg-gradient-to-t from-surface to-transparent" />
        <span className="absolute left-2.5 top-2.5 grid h-8 w-8 place-items-center rounded-full bg-bg/70 backdrop-blur sm:left-3 sm:top-3 sm:h-9 sm:w-9">
          <Icon className="h-4 w-4 text-primary" />
        </span>
        <span className="absolute right-2.5 top-2.5 rounded-full bg-bg/70 px-2.5 py-1 text-[11px] font-medium text-ink/90 backdrop-blur sm:right-3 sm:top-3">
          {productCount} producto{productCount === 1 ? '' : 's'}
        </span>
      </div>

      <div className="flex flex-1 flex-col gap-3 p-3.5 sm:p-5">
        <div>
          <h3 className="font-display text-lg font-bold leading-tight sm:text-2xl">{section.name}</h3>
          {section.description && (
            <p className="mt-1 line-clamp-2 text-xs text-muted sm:text-sm">{section.description}</p>
          )}
        </div>
        <span className="btn-3d mt-auto">
          Explorar
          <ArrowRight className="h-4 w-4 transition-transform duration-300 group-hover:translate-x-1" />
        </span>
      </div>
    </Link>
  )
}
