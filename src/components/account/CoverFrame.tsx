import { Package } from 'lucide-react'
import ProductImage from '../ProductImage'

/** Portada con tamaño fijo: cualquier imagen queda completa y centrada, con su propio fondo difuminado. */
export default function CoverFrame({ url, alt, className = 'aspect-[4/3]' }: { url?: string | null; alt: string; className?: string }) {
  return (
    <div className={`relative overflow-hidden bg-surface2 flex items-center justify-center ${className}`}>
      {url ? (
        <>
          <ProductImage url={url} alt="" className="absolute inset-0 h-full w-full scale-125 object-cover opacity-60 blur-xl" />
          <div className="absolute inset-0 bg-black/25" />
          <ProductImage url={url} alt={alt} className="relative h-full w-full object-contain p-2 drop-shadow-xl" />
        </>
      ) : (
        <Package className="w-10 h-10 text-muted/40" />
      )}
    </div>
  )
}
