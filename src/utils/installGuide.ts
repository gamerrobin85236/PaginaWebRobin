/** Videos con los pasos de instalación, por plataforma (PS5 / PS4) y tipo de cuenta (principal / secundaria). */
const GUIDES = {
  PS5: { principal: 'https://youtu.be/_pYcSaiqano', secundaria: 'https://youtu.be/dWvCzf5oocE' },
  PS4: { principal: 'https://youtu.be/NNPse6vdqLs', secundaria: 'https://youtu.be/s7AZvw9nNZw' },
} as const

/** Link del video de instalación según la plataforma del juego ("Nombre (PS5)") y el tipo de cuenta; undefined si no aplica. */
export function installGuideUrl(productName: string, accountType?: string | null): string | undefined {
  if (accountType !== 'principal' && accountType !== 'secundaria') return undefined
  const m = /\((PS5|PS4)\)\s*$/i.exec(productName.trim())
  if (!m) return undefined
  return GUIDES[m[1].toUpperCase() as 'PS5' | 'PS4'][accountType]
}
