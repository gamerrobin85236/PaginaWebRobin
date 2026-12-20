/** Videos con los pasos de instalación. Solo para cuentas PRINCIPALES de juegos de PS5 y PS4. */
const GUIDE_PS5 = 'https://youtu.be/_pYcSaiqano'
const GUIDE_PS4 = 'https://youtu.be/NNPse6vdqLs'

/** Link del video de instalación según la plataforma del juego ("Nombre (PS5)") y el tipo de cuenta; undefined si no aplica. */
export function installGuideUrl(productName: string, accountType?: string | null): string | undefined {
  if (accountType !== 'principal') return undefined
  const m = /\((PS5|PS4)\)\s*$/i.exec(productName.trim())
  if (!m) return undefined
  return m[1].toUpperCase() === 'PS5' ? GUIDE_PS5 : GUIDE_PS4
}
