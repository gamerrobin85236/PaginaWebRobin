import { useState, type FormEvent } from 'react'
import type { BuyMode, Fulfillment, OptionGroup, PriceOption, Product, Section } from '../../lib/types'
import { addAccounts, saveProduct, saveProductWithId, type ProductInput } from '../../lib/adminApi'
import AccountRowsEditor, { emptyAccount, readAccounts, type AccountDraft } from './AccountRowsEditor'
import { PHYSICAL_CATEGORIES, PLATFORMS } from '../../lib/kinds'
import { uploadImage } from '../../lib/storage'
import { comboGames, onlySecondary } from '../../utils/pricing'
import { slugify } from '../../utils/slugify'
import ImageField from './ImageField'
import Modal from './Modal'
import OptionsEditor, { type OptionDraft } from './OptionsEditor'
import VariantsEditor, { combinations, LABEL_SEP } from './VariantsEditor'

const inputCls =
  'w-full rounded-xl bg-bg border border-line px-3 py-2.5 text-sm focus:outline-none focus:border-primary'

const SUBSCRIPTION_PRESETS = ['1 mes', '3 meses', '6 meses', '12 meses']
const STREAMING_PRESETS = ['Perfil 1 mes', 'Cuenta completa 1 mes']
// Servicios que se pueden juntar en un combo (el nombre del combo se arma solo: "Netflix + Prime Video").
// Gift cards: plataformas y saldos de ejemplo (Robin puede escribir los que quiera).
const GIFT_PLATFORMS = ['PlayStation', 'Xbox', 'Nintendo']
const GIFT_PRESETS = ['Saldo $10 USD', 'Saldo $20 USD', 'Saldo $25 USD', 'Saldo $50 USD', 'Saldo $100 USD']
const COMBO_SERVICES = ['Netflix', 'Prime Video', 'Disney+', 'Max', 'Paramount+', 'Crunchyroll', 'Vix', 'Spotify', 'YouTube Premium', 'Apple TV+']

type SaleMode = 'auto' | 'online-manual' | 'whatsapp'

interface Props {
  product: Product | null
  section: Section
  onDone: () => void
  onClose: () => void
}

export default function ProductForm({ product, section, onDone, onClose }: Props) {
  const kind = section.kind
  const withOptions = kind === 'streaming' || kind === 'subscription'
  const isComboSection = kind === 'combo'
  const isGift = /gift/i.test(section.slug) || /gift/i.test(section.name)

  // Suscripciones con variantes (consola, plan, duración): el cliente elige y el precio sale de la combinación.
  const [useVariants, setUseVariants] = useState(Boolean(product?.optionGroups?.length))
  const [groups, setGroups] = useState<OptionGroup[]>(product?.optionGroups ?? [])
  const [variantPrices, setVariantPrices] = useState<Record<string, string>>(
    Object.fromEntries((product?.options ?? []).map((o) => [o.label, String(o.price)])),
  )
  const [name, setName] = useState(product?.name ?? '')
  const [description, setDescription] = useState(product?.description ?? '')
  const [price, setPrice] = useState(product ? String(product.price) : '')
  const [priceSecondary, setPriceSecondary] = useState(
    product?.priceSecondary != null ? String(product.priceSecondary) : '',
  )
  // Juego digital que solo tiene cuenta secundaria (se guarda con el mismo precio en principal y secundaria).
  const [onlySec, setOnlySec] = useState(product ? onlySecondary(product) : false)
  const [platform, setPlatform] = useState(product?.platform ?? (kind === 'digital' ? PLATFORMS[0] : ''))
  // Combos: disponible, agotado (se ve pero no se compra) u oculto.
  const [comboState, setComboState] = useState<'disponible' | 'agotado' | 'oculto'>(
    product ? (!product.available ? 'oculto' : product.stock === 0 ? 'agotado' : 'disponible') : 'disponible',
  )
  const [platforms, setPlatforms] = useState<string[]>([]) // solo al crear un digital
  const [stock, setStock] = useState(product?.stock != null ? String(product.stock) : '1')
  const [options, setOptions] = useState<OptionDraft[]>(
    (product?.options ?? []).map((o) => ({ label: o.label, price: String(o.price) })),
  )
  // Juego digital: UNA sola elección que define la forma de venta y la entrega.
  const [saleMode, setSaleMode] = useState<SaleMode | ''>(
    !product ? '' : product.fulfillment === 'auto' ? 'auto' : product.buyMode === 'online' ? 'online-manual' : 'whatsapp',
  )
  const [buyModeOther, setBuyModeOther] = useState<BuyMode>(product?.buyMode ?? (kind === 'combo' ? 'online' : 'whatsapp')) // otros tipos de sección
  const [onlineOnly, setOnlineOnly] = useState(product ? product.allowWhatsapp === false : false)
  const fulfillment: Fulfillment = kind === 'digital' && saleMode === 'auto' ? 'auto' : 'manual'
  const buyMode: BuyMode = kind === 'digital' ? (saleMode === 'whatsapp' ? 'whatsapp' : 'online') : buyModeOther
  const [featured, setFeatured] = useState(product?.featured ?? false)
  const [available, setAvailable] = useState(product?.available ?? true)
  const [position, setPosition] = useState(product?.position ?? 0)
  const [file, setFile] = useState<File | null>(null)
  const [accDrafts, setAccDrafts] = useState<AccountDraft[]>([emptyAccount()]) // cuentas a cargar al crear (digital nuevo, entrega automática)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const fail = (msg: string) => {
    setError(msg)
    setSaving(false)
  }

  async function submit(e: FormEvent) {
    e.preventDefault()
    setError(null)
    if (!name.trim()) return setError('Escribe el nombre.')

    // --- Validación según el tipo de sección ---
    let basePrice = 0
    let secondary: number | undefined
    let stockNum: number | undefined
    let parsedOptions: PriceOption[] = []

    if (kind === 'subscription' && useVariants) {
      if (groups.length === 0) return setError('Elige una plantilla de variantes o cambia a "Planes simples".')
      if (groups.some((g) => !g.title.trim() || g.values.length === 0)) {
        return setError('Cada grupo necesita un nombre y al menos un valor.')
      }
      for (const c of combinations(groups)) {
        const label = c.join(LABEL_SEP)
        const raw = variantPrices[label]
        if (raw === undefined || raw === '') continue
        const p = Number(raw)
        if (Number.isNaN(p) || p <= 0) return setError(`El precio de "${label}" no es válido.`)
        parsedOptions.push({ label, price: p })
      }
      if (parsedOptions.length === 0) return setError('Escribe el precio de al menos una combinación.')
      basePrice = Math.min(...parsedOptions.map((o) => o.price))
    } else if (withOptions) {
      if (options.length === 0) return setError('Agrega al menos una opción con precio.')
      for (const o of options) {
        const p = Number(o.price)
        if (!o.label.trim() || !o.price || Number.isNaN(p) || p < 0)
          return setError('Cada opción necesita un nombre y un precio válido.')
        parsedOptions.push({ label: o.label.trim(), price: p })
      }
      basePrice = Math.min(...parsedOptions.map((o) => o.price))
    } else {
      const raw = kind === 'digital' && onlySec ? priceSecondary : price
      basePrice = Number(raw)
      if (!raw || Number.isNaN(basePrice) || basePrice <= 0) return setError('Escribe un precio válido.')
      parsedOptions = []
    }
    if (kind === 'digital') {
      if (!saleMode) return setError('Elige cómo vas a vender este juego (ver "¿Cómo lo vendes?").')
      if (onlySec) {
        secondary = basePrice
      } else if (priceSecondary) {
        secondary = Number(priceSecondary)
        if (Number.isNaN(secondary) || secondary < 0) return setError('El precio de la cuenta secundaria no es válido.')
      }
      if (!product && platforms.length === 0) return setError('Elige al menos una plataforma.')
      if (!product && fulfillment === 'auto') {
        const read = readAccounts(accDrafts)
        if ('error' in read) return setError(read.error)
        if (read.rows.length > 0 && platforms.length !== 1) {
          return setError('Para cargar cuentas aquí elige una sola plataforma (cada plataforma tiene sus propias cuentas).')
        }
      }
    }
    if (kind === 'combo') {
      if (!platform) return setError('Elige para qué plataforma es el combo.')
      if (comboGames({ description }).length < 2) return setError('Escribe al menos 2 juegos, uno por línea.')
      if (comboState === 'agotado') stockNum = 0
    }
    if (kind === 'physical') {
      stockNum = Number(stock)
      if (stock === '' || !Number.isInteger(stockNum) || stockNum < 0)
        return setError('La cantidad debe ser un número entero (0 o más).')
    }

    setSaving(true)
    const baseSlug = slugify(name)
    let imageUrl = product?.imageUrl
    if (file) {
      const up = await uploadImage(file, baseSlug || 'producto')
      if (up.error) return fail(`No se pudo subir la imagen: ${up.error}`)
      imageUrl = up.url ?? undefined
    }

    const common: Omit<ProductInput, 'slug' | 'platform'> = {
      sectionId: section.id,
      name: name.trim(),
      description: description.trim(),
      imageUrl,
      price: basePrice,
      priceSecondary: secondary,
      stock: stockNum,
      options: parsedOptions,
      optionGroups: kind === 'subscription' && useVariants ? groups : product?.optionGroups?.length ? [] : undefined,
      fulfillment,
      featured,
      available: kind === 'combo' ? comboState !== 'oculto' : available,
      buyMode,
      allowWhatsapp: !onlineOnly,
      position,
    }

    // --- Digital nuevo: un producto por cada plataforma elegida ---
    if (kind === 'digital' && !product) {
      const errors: string[] = []
      let saved = 0
      for (const plat of platforms) {
        const res = await saveProductWithId({ ...common, platform: plat, slug: slugify(`${name} ${plat}`) })
        if (res.error) {
          errors.push(`${plat}: ${res.error}`)
          continue
        }
        saved++
        const toLoad = fulfillment === 'auto' && platforms.length === 1 && res.id ? readAccounts(accDrafts) : null
        if (toLoad && 'rows' in toLoad && toLoad.rows.length > 0 && res.id) {
          const accErr = await addAccounts(res.id, toLoad.rows, '')
          if (accErr) errors.push(`El juego se guardó, pero las cuentas no: ${accErr}. Cárgalas con el botón "Cuentas".`)
        }
      }
      if (errors.length > 0) {
        return fail(`${saved > 0 ? `Se guardaron ${saved}, pero falló: ` : 'No se guardó: '}${errors.join(' · ')}`)
      }
      setSaving(false)
      return onDone()
    }

    const plat = platform.trim() || undefined
    const slug = product?.slug ?? slugify(plat ? `${name} ${plat}` : name)
    const err = await saveProduct({ ...common, platform: plat, slug }, product?.id)
    setSaving(false)
    if (err) return setError(err)
    onDone()
  }

  const pickGiftPlatform = (p: string) => {
    setPlatform(p)
    if (!name.trim() || /^gift card/i.test(name)) setName(`Gift Card ${p}`)
  }

  const comboParts = name.split(' + ').map((x) => x.trim()).filter(Boolean)
  const toggleService = (s: string) => {
    const next = comboParts.includes(s) ? comboParts.filter((x) => x !== s) : [...comboParts, s]
    setName(next.join(' + '))
    if (!description.trim() || description.startsWith('Incluye: ')) {
      setDescription(next.length > 1 ? `Incluye: ${next.join(' + ')} en un solo paquete.` : '')
    }
  }

  const togglePlatform = (p: string) =>
    setPlatforms((cur) => (cur.includes(p) ? cur.filter((x) => x !== p) : [...cur, p]))

  const nameLabel =
    isComboSection ? 'Nombre del combo (ej. Combo Aventura)' : isGift ? 'Nombre (ej. Gift Card Xbox)' : kind === 'streaming' ? 'Servicio (ej. Netflix)' : kind === 'subscription' ? 'Suscripción (ej. PS Plus Extra)' : 'Nombre'

  return (
    <Modal
      title={`${product ? 'Editar' : 'Nuevo'} · ${section.name}`}
      onClose={onClose}
      formId="product-form"
      submitLabel={kind === 'digital' && !product && platforms.length > 1 ? `Guardar en ${platforms.length} plataformas` : 'Guardar'}
      saving={saving}
    >
      <form id="product-form" onSubmit={submit} className="flex flex-col gap-4">
        <div>
          <label className="text-xs text-muted">{nameLabel}</label>
          <input className={inputCls} value={name} onChange={(e) => setName(e.target.value)} />
        </div>

        {isGift && (
          <div className="rounded-xl border border-line p-3 flex flex-col gap-2">
            <div>
              <p className="text-sm font-semibold">¿De qué plataforma es la gift card?</p>
              <p className="text-xs text-muted">Toca una. El nombre se arma solo (ej. Gift Card Xbox).</p>
            </div>
            <div className="flex flex-wrap gap-2">
              {GIFT_PLATFORMS.map((p) => (
                <button
                  type="button"
                  key={p}
                  onClick={() => pickGiftPlatform(p)}
                  aria-pressed={platform === p}
                  className={`rounded-full border px-3.5 py-2 text-xs ${platform === p ? 'border-primary bg-primary/10 text-primary font-semibold' : 'border-line text-muted'}`}
                >
                  {p}
                </button>
              ))}
            </div>
          </div>
        )}

        {isComboSection && (
          <div>
            <label className="text-xs text-muted">¿Para qué plataforma es el combo?</label>
            <div className="flex flex-wrap gap-2 mt-1">
              {PLATFORMS.map((p) => (
                <button
                  type="button"
                  key={p}
                  onClick={() => setPlatform(p)}
                  aria-pressed={platform === p}
                  className={`rounded-full border px-4 py-1.5 text-sm ${
                    platform === p ? 'border-primary bg-primary/10 text-primary font-semibold' : 'border-line text-muted'
                  }`}
                >
                  {p}
                </button>
              ))}
            </div>
            <p className="text-xs text-muted mt-1.5">El cliente solo ve los combos de la plataforma que elija.</p>
          </div>
        )}

        {kind === 'streaming' && !isGift && (
          <div className="rounded-xl border border-line p-3 flex flex-col gap-2">
            <div>
              <p className="text-sm font-semibold">¿Es un combo? Toca los servicios que incluye</p>
              <p className="text-xs text-muted">Con dos o más se arma el nombre solo (ej. Netflix + Prime Video) y en la tienda sale con la etiqueta COMBO. El precio lo pones abajo en las opciones.</p>
            </div>
            <div className="flex flex-wrap gap-2">
              {COMBO_SERVICES.map((s) => (
                <button
                  type="button"
                  key={s}
                  onClick={() => toggleService(s)}
                  aria-pressed={comboParts.includes(s)}
                  className={`rounded-full border px-3.5 py-2 text-xs ${comboParts.includes(s) ? 'border-primary bg-primary/10 text-primary font-semibold' : 'border-line text-muted'}`}
                >
                  {s}
                </button>
              ))}
            </div>
          </div>
        )}

        {kind === 'digital' && !product && (
          <div>
            <label className="text-xs text-muted">Plataformas donde está disponible</label>
            <div className="flex flex-wrap gap-2 mt-1">
              {PLATFORMS.map((p) => (
                <button
                  type="button"
                  key={p}
                  onClick={() => togglePlatform(p)}
                  className={`rounded-full border px-4 py-1.5 text-sm ${
                    platforms.includes(p) ? 'border-primary bg-primary/10 text-primary' : 'border-line text-muted'
                  }`}
                >
                  {p}
                </button>
              ))}
            </div>
            <p className="text-xs text-muted mt-1.5">Se crea un producto por cada plataforma, con los mismos precios.</p>
          </div>
        )}

        {kind === 'digital' && product && (
          <div>
            <label className="text-xs text-muted">Plataforma</label>
            <select className={inputCls} value={platform} onChange={(e) => setPlatform(e.target.value)}>
              {[...new Set([...PLATFORMS, platform].filter(Boolean))].map((p) => (
                <option key={p}>{p}</option>
              ))}
            </select>
          </div>
        )}

        {kind === 'physical' && (
          <div>
            <label className="text-xs text-muted">Apartado donde aparece</label>
            <div className="flex flex-wrap gap-2 mt-1">
              {[...new Set([...PHYSICAL_CATEGORIES, ...(platform && !PHYSICAL_CATEGORIES.some((c) => c === platform) ? [platform] : [])])].map((c) => (
                <button
                  type="button"
                  key={c}
                  onClick={() => setPlatform(c)}
                  className={`rounded-full border px-4 py-1.5 text-sm ${
                    platform === c ? 'border-primary bg-primary/10 text-primary' : 'border-line text-muted'
                  }`}
                >
                  {c}
                </button>
              ))}
            </div>
            <p className="text-xs text-muted mt-1.5">El cliente filtra por estos apartados en la sección.</p>
          </div>
        )}

        {kind === 'digital' && (
          <div>
            <label className="text-xs text-muted">¿Cómo lo vendes?</label>
            <div className="grid gap-2 mt-1">
              {(
                [
                  ['auto', 'Automático', 'El cliente paga en la página y recibe la cuenta al instante (en pantalla y por correo). Usa las cuentas que cargues.'],
                  ['online-manual', 'Pago en línea, yo entrego', 'El cliente paga en la página y tú le envías la cuenta por WhatsApp. Útil si la compras a un proveedor.'],
                  ['whatsapp', 'Todo por WhatsApp', 'El cliente te escribe y coordinan el pago y la entrega.'],
                ] as [SaleMode, string, string][]
              ).map(([value, title, help]) => (
                <button
                  type="button"
                  key={value}
                  onClick={() => {
                    setSaleMode(value)
                    if (!product) setOnlineOnly(value === 'auto') // la entrega automática se vende solo en la página
                  }}
                  className={`text-left rounded-xl border px-3 py-2.5 ${
                    saleMode === value ? 'border-primary bg-primary/10' : 'border-line'
                  }`}
                >
                  <p className="text-sm font-semibold">{title}</p>
                  <p className="text-xs text-muted mt-0.5">{help}</p>
                </button>
              ))}
            </div>
          </div>
        )}

        {kind === 'digital' && !product && fulfillment === 'auto' && (
          <div className="rounded-xl border border-primary/40 bg-primary/5 p-3 flex flex-col gap-3">
            <div>
              <p className="text-sm font-semibold">Cuentas para entregar automáticamente</p>
              <p className="text-xs text-muted mt-1">
                Escribe cada cuenta que tengas de este juego y márcala como principal o secundaria. Cuando alguien pague, la
                página le entrega una y se la envía por correo. La tienda cuenta sola cuántas quedan de cada tipo.
              </p>
            </div>
            {platforms.length > 1 ? (
              <p className="text-xs text-amber-400">
                Elegiste varias plataformas: guarda primero y luego carga las cuentas de cada una con el botón "Cuentas".
              </p>
            ) : (
              <AccountRowsEditor drafts={accDrafts} onChange={setAccDrafts} />
            )}
          </div>
        )}

        {isComboSection ? (
          <div>
            <label className="text-xs text-muted">Juegos del combo (uno por línea)</label>
            <textarea
              rows={7}
              className={inputCls}
              placeholder={'EA Sports FC 26\nMortal Kombat 1\nMinecraft'}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
            <p className="text-xs text-muted mt-1">{comboGames({ description }).length} juegos en la lista.</p>
          </div>
        ) : (
          <div>
            <label className="text-xs text-muted">Descripción</label>
            <textarea rows={3} className={inputCls} value={description} onChange={(e) => setDescription(e.target.value)} />
          </div>
        )}

        <ImageField
          label={withOptions ? 'Logo o imagen' : isComboSection ? 'Imagen del combo (opcional)' : 'Imagen'}
          currentUrl={product?.imageUrl}
          file={file}
          onFile={setFile}
        />

        {withOptions ? (
          kind === 'subscription' ? (
            <div className="rounded-xl border border-line p-3 flex flex-col gap-3">
              <div>
                <p className="text-sm font-semibold">Planes y precios</p>
                <p className="text-xs text-muted">El cliente elige y el precio sale automático.</p>
              </div>
              <div className="grid grid-cols-2 gap-2">
                {(
                  [
                    [false, 'Planes simples', 'Una lista de opciones con precio (ej. 1 mes, 3 meses).'],
                    [true, 'Con variantes', 'Consola, plan y duración (PlayStation Plus, Game Pass).'],
                  ] as [boolean, string, string][]
                ).map(([value, title, help]) => (
                  <button
                    type="button"
                    key={title}
                    onClick={() => setUseVariants(value)}
                    className={`text-left rounded-xl border px-3 py-2 ${useVariants === value ? 'border-primary bg-primary/10' : 'border-line'}`}
                  >
                    <p className="text-sm font-semibold">{title}</p>
                    <p className="text-[11px] text-muted mt-0.5">{help}</p>
                  </button>
                ))}
              </div>
              {useVariants ? (
                <VariantsEditor groups={groups} onGroups={setGroups} prices={variantPrices} onPrices={setVariantPrices} />
              ) : (
                <OptionsEditor
                  title="Planes"
                  help="Por ejemplo 1 mes, 3 meses, 12 meses, cada uno con su precio."
                  presets={SUBSCRIPTION_PRESETS}
                  value={options}
                  onChange={setOptions}
                />
              )}
            </div>
          ) : (
            <OptionsEditor
              title={isGift ? 'Saldos y precios' : 'Opciones y precios'}
              help={isGift ? 'Escribe el saldo de la tarjeta (ej. Saldo $10 USD) y el precio al que la vendes. Puedes agregar varios saldos.' : 'Por ejemplo perfil o cuenta completa, cada una con su precio.'}
              presets={isGift ? GIFT_PRESETS : STREAMING_PRESETS}
              value={options}
              onChange={setOptions}
            />
          )
        ) : (
          <div className="grid grid-cols-1 min-[420px]:grid-cols-2 gap-4">
            {kind === 'digital' && (
              <label className="min-[420px]:col-span-2 flex items-start gap-3 rounded-xl border border-line p-3 cursor-pointer">
                <input
                  type="checkbox"
                  className="mt-1"
                  checked={onlySec}
                  onChange={(e) => {
                    setOnlySec(e.target.checked)
                    if (e.target.checked) setAccDrafts((d) => d.map((x) => ({ ...x, type: 'secundaria' })))
                  }}
                />
                <span>
                  <span className="block text-sm font-semibold">Este juego solo tiene cuenta secundaria</span>
                  <span className="block text-xs text-muted">El cliente solo verá la cuenta secundaria, con un solo precio.</span>
                </span>
              </label>
            )}
            {!(kind === 'digital' && onlySec) && (
              <div>
                <label className="text-xs text-muted">{kind === 'digital' ? 'Precio cuenta principal' : 'Precio'}</label>
                <input type="number" inputMode="numeric" className={inputCls} value={price} onChange={(e) => setPrice(e.target.value)} />
              </div>
            )}
            {kind === 'digital' && (
              <div>
                <label className="text-xs text-muted">{onlySec ? 'Precio cuenta secundaria' : 'Precio cuenta secundaria (opcional)'}</label>
                <input
                  type="number"
                  inputMode="numeric"
                  className={inputCls}
                  value={priceSecondary}
                  onChange={(e) => setPriceSecondary(e.target.value)}
                />
              </div>
            )}
            {kind === 'physical' && (
              <div>
                <label className="text-xs text-muted">Unidades disponibles</label>
                <input type="number" inputMode="numeric" className={inputCls} value={stock} onChange={(e) => setStock(e.target.value)} />
              </div>
            )}
          </div>
        )}

        {kind !== 'digital' && (
        <div>
          <label className="text-xs text-muted">Forma de venta</label>
          <div className="grid gap-2 sm:grid-cols-2 mt-1">
            {(
              [
                [
                  'whatsapp',
                  'Por WhatsApp',
                  kind === 'physical'
                    ? 'El cliente te escribe y coordinan el pago y el envío.'
                    : 'El cliente te escribe y coordinan el pago.',
                ],
                [
                  'online',
                  'Pago en línea (automático)',
                  kind === 'physical'
                    ? 'El cliente paga en la página (Nequi, PSE, tarjeta) y deja sus datos de envío. Las unidades bajan solas.'
                    : 'El cliente paga en la página (Nequi, PSE, tarjeta).',
                ],
              ] as [BuyMode, string, string][]
            ).map(([value, title, help]) => (
              <button
                type="button"
                key={value}
                onClick={() => setBuyModeOther(value)}
                className={`text-left rounded-xl border px-3 py-2.5 ${
                  buyModeOther === value ? 'border-primary bg-primary/10' : 'border-line'
                }`}
              >
                <p className="text-sm font-semibold">{title}</p>
                <p className="text-xs text-muted mt-0.5">{help}</p>
              </button>
            ))}
          </div>
        </div>
        )}


        {buyMode === 'online' && (
          <label className="flex items-start gap-3 rounded-xl border border-line px-3 py-2.5 text-sm cursor-pointer">
            <input type="checkbox" className="mt-1" checked={onlineOnly} onChange={(e) => setOnlineOnly(e.target.checked)} />
            <span>
              <span className="font-semibold">Solo se compra en la página</span>
              <span className="block text-xs text-muted mt-0.5">
                Se oculta la opción de comprar por WhatsApp. Si lo desmarcas, el cliente puede elegir entre pagar en la
                página o escribirte.
              </span>
            </span>
          </label>
        )}

        {isComboSection && (
          <div>
            <label className="text-xs text-muted">Estado del combo</label>
            <div className="grid gap-2 sm:grid-cols-3 mt-1">
              {(
                [
                  ['disponible', 'Disponible', 'Se puede comprar.'],
                  ['agotado', 'Agotado', 'Se ve, pero no se puede comprar.'],
                  ['oculto', 'Oculto', 'No aparece en la tienda.'],
                ] as ['disponible' | 'agotado' | 'oculto', string, string][]
              ).map(([value, title, help]) => (
                <button
                  type="button"
                  key={value}
                  onClick={() => setComboState(value)}
                  aria-pressed={comboState === value}
                  className={`text-left rounded-xl border px-3 py-2 ${comboState === value ? 'border-primary bg-primary/10' : 'border-line'}`}
                >
                  <p className="text-sm font-semibold">{title}</p>
                  <p className="text-[11px] text-muted mt-0.5">{help}</p>
                </button>
              ))}
            </div>
          </div>
        )}

        <div className="flex flex-wrap items-end gap-5 text-sm">
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={featured} onChange={(e) => setFeatured(e.target.checked)} />
            Más vendido (sale en la portada)
          </label>
          {!isComboSection && (
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={available} onChange={(e) => setAvailable(e.target.checked)} />
              Visible en la tienda
            </label>
          )}
          <label className="flex items-center gap-2">
            Orden
            <input
              type="number"
              className="w-20 rounded-xl bg-bg border border-line px-2 py-1.5 text-sm"
              value={position}
              onChange={(e) => setPosition(Number(e.target.value))}
            />
          </label>
        </div>

        {error && <p className="text-sm text-red-400">{error}</p>}
      </form>
    </Modal>
  )
}
