import { useState } from 'react'
import { PlayCircle } from 'lucide-react'
import { STORE_CONFIG } from '../config/store'

/** Convierte un enlace de YouTube en la dirección para incrustarlo. */
function embedUrl(url: string): string | null {
  const m = url.match(/(?:youtu\.be\/|youtube\.com\/(?:watch\?v=|embed\/|shorts\/))([\w-]{11})/)
  return m ? `https://www.youtube-nocookie.com/embed/${m[1]}` : null
}

/** Botón "Ver cómo registrarte" con el video tutorial. No aparece si no hay enlace configurado. */
export default function RegisterVideo() {
  const [open, setOpen] = useState(false)
  const url = STORE_CONFIG.registerVideoUrl.trim()
  if (!url) return null
  const embed = embedUrl(url)
  return (
    <div className="mt-5">
      {open && embed ? (
        <div className="aspect-video w-full overflow-hidden rounded-xl border border-line bg-black">
          <iframe
            src={embed}
            title="Cómo registrarte"
            className="w-full h-full"
            allow="accelerometer; encrypted-media; picture-in-picture"
            allowFullScreen
            loading="lazy"
          />
        </div>
      ) : (
        <a
          href={url}
          target={embed ? undefined : '_blank'}
          rel="noopener noreferrer"
          onClick={(e) => {
            if (embed) {
              e.preventDefault()
              setOpen(true)
            }
          }}
          className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-primary/50 px-4 py-2.5 text-sm font-semibold text-primary hover:bg-primary/10"
        >
          <PlayCircle className="w-4 h-4" />
          Ver cómo registrarte (video)
        </a>
      )}
    </div>
  )
}
