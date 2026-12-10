import { Link } from 'react-router-dom'
import { ArrowRight } from 'lucide-react'
import type { Section } from '../lib/types'
import { sectionIcon } from '../lib/icons'

interface SectionCardProps {
  section: Section
  productCount: number
}

// Imagen de cada categoría (1200x750, ya recortada y ajustada). Por nombre de categoría primero, luego por tipo.
const COVER_BY_SLUG: Record<string, string> = {
  'gift-cards': '/categorias/giftcards.webp',
  'combos-streaming': '/categorias/streaming.webp',
}
const COVER_BY_KIND: Partial<Record<Section['kind'], string>> = {
  digital: '/categorias/digitales.webp',
  physical: '/categorias/fisicos.webp',
  subscription: '/categorias/psplus-gamepass.webp',
}

/** Tarjeta de categoría: todas del mismo tamaño (imagen arriba, datos y botón abajo). */
export default function SectionCard({ section, productCount }: SectionCardProps) {
  const Icon = sectionIcon(section.icon)
  const cover = section.coverUrl || COVER_BY_SLUG[section.slug] || COVER_BY_KIND[section.kind]

  return (
    <Link
      to={`/seccion/${section.slug}`}
      className="group flex h-full flex-col overflow-hidden rounded-2xl border border-line bg-surface transition-all duration-300 hover:-translate-y-1 hover:border-primary/60 hover:shadow-[0_14px_34px_-14px_rgb(var(--color-primary)/0.55)]"
    >
      <div className="relative isolate aspect-[16/10] overflow-hidden bg-gradient-to-br from-primary/25 via-surface2 to-surface">
        {cover ? (
          <img
            src={cover}
            alt={section.name}
            width={1200}
            height={750}
            loading="lazy"
            decoding="async"
            className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center">
            <Icon className="h-14 w-14 text-primary/70 transition-transform duration-300 group-hover:scale-110" />
          </div>
        )}
        <div className="absolute inset-x-0 bottom-0 h-1/4 bg-gradient-to-t from-surface/80 to-transparent" />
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
