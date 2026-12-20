import type { SectionKind } from './types'

export const KIND_LABEL: Record<SectionKind, string> = {
  digital: 'Videojuegos digitales',
  physical: 'Físicos y consolas (con cantidad)',
  streaming: 'Streaming (Netflix, Disney...)',
  subscription: 'Suscripciones por tiempo',
  combo: 'Combos de juegos (por plataforma)',
  generic: 'General',
}

export const KIND_SHORT: Record<SectionKind, string> = {
  digital: 'Digitales',
  physical: 'Con cantidad',
  streaming: 'Streaming',
  subscription: 'Suscripciones',
  combo: 'Combos',
  generic: 'General',
}

export const KIND_HELP: Record<SectionKind, string> = {
  digital: 'Cada juego se sube para una o varias plataformas, con precio de cuenta principal y secundaria.',
  physical: 'Cada producto lleva su precio y cuántas unidades hay. Al llegar a 0 se muestra "Agotado".',
  streaming: 'Cada servicio tiene sus opciones con precio (por ejemplo perfil o cuenta completa).',
  subscription: 'Cada suscripción tiene sus planes por tiempo y el cliente elige uno; el precio sale solo.',
  combo: 'Cada combo es una lista de juegos con un precio, para una plataforma. Puedes marcarlo como disponible, agotado u oculto.',
  generic: 'Productos con un precio simple.',
}

export const PLATFORMS = ['PS4', 'PS5', 'Nintendo Switch', 'Nintendo Switch 2', 'Xbox'] as const

/** Orden en que se muestran las plataformas en la tienda. */
export const PLATFORM_ORDER = ['PS5', 'PS4', 'Nintendo Switch', 'Nintendo Switch 2', 'Xbox']

/** Apartados de "Físicos y consolas". El orden de esta lista es el orden de los botones en la página. */
export const PHYSICAL_CATEGORIES = [
  'Juegos PS5',
  'Juegos PS4',
  'Juegos PS3',
  'Consolas',
  'Accesorios',
] as const

/** Compara apartados sin importar mayúsculas ni espacios (así "Ps4" y "PS4" son el mismo). */
export const catKey = (s: string): string => s.trim().toLowerCase().replace(/\s+/g, ' ')

/** Las gift cards se guardan como una categoría de tipo streaming, pero se muestran con sus propios textos. */
export const isGiftSection = (s: { slug: string; name: string }): boolean => /gift/i.test(s.slug) || /gift/i.test(s.name)
export const GIFT_LABEL = 'SALDO PSN · Xbox · Nintendo 🇺🇲'
export const GIFT_SHORT = 'Saldo 🇺🇲'
export const GIFT_HELP = 'Cada gift card tiene su plataforma, su imagen y sus saldos con precio (por ejemplo $10, $25 o $50 USD).'
