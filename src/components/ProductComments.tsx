import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { MessageSquare, Trash2 } from 'lucide-react'
import { useAuth } from '../hooks/useAuth'
import { checkIsAdmin } from '../lib/adminApi'
import { deleteComment, fetchComments, postComment, type Comment } from '../lib/commentsApi'

const MAX = 500

/** Comentarios de un producto. Solo los clientes con cuenta pueden escribir; el administrador puede borrar cualquiera. */
export default function ProductComments({ productId }: { productId: string }) {
  const { session, isAuthenticated } = useAuth()
  const userId = session?.user.id
  const [comments, setComments] = useState<Comment[] | null>(null)
  const [isAdmin, setIsAdmin] = useState(false)
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)

  const load = useCallback(() => {
    fetchComments(productId).then(setComments)
  }, [productId])
  useEffect(load, [load])

  useEffect(() => {
    if (!userId) {
      setIsAdmin(false)
      return
    }
    let off = false
    checkIsAdmin(userId)
      .catch(() => false)
      .then((ok) => !off && setIsAdmin(ok))
    return () => {
      off = true
    }
  }, [userId])

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (busy) return
    setBusy(true)
    setMsg(null)
    const err = await postComment(productId, text)
    setBusy(false)
    if (err) return setMsg({ ok: false, text: err })
    setText('')
    setMsg({ ok: true, text: '¡Gracias por tu comentario!' })
    load()
  }

  async function remove(id: string) {
    if (!window.confirm('¿Eliminar este comentario?')) return
    const err = await deleteComment(id)
    if (err) setMsg({ ok: false, text: err })
    else load()
  }

  return (
    <section className="mt-10 border-t border-line pt-6 max-w-2xl">
      <h2 className="font-display font-bold text-xl flex items-center gap-2">
        <MessageSquare className="w-5 h-5 text-primary" /> Comentarios{comments && comments.length > 0 ? ` (${comments.length})` : ''}
      </h2>

      {isAuthenticated ? (
        <form onSubmit={submit} className="mt-4 flex flex-col gap-2">
          <textarea
            value={text}
            onChange={(e) => setText(e.target.value.slice(0, MAX))}
            rows={3}
            maxLength={MAX}
            placeholder="Cuéntanos tu experiencia con este producto..."
            className="w-full rounded-xl bg-surface2 border border-line p-3 text-sm focus:outline-none focus:border-primary/60"
          />
          <div className="flex items-center justify-between gap-3">
            <span className="text-[11px] text-muted">
              {text.length}/{MAX} · sin enlaces ni teléfonos
            </span>
            <button
              disabled={busy || text.trim().length < 3}
              className="rounded-xl bg-primary text-primary-ink px-5 py-2.5 text-sm font-semibold disabled:opacity-50"
            >
              {busy ? 'Publicando...' : 'Comentar'}
            </button>
          </div>
          {msg && <p className={`text-xs ${msg.ok ? 'text-primary' : 'text-danger'}`}>{msg.text}</p>}
        </form>
      ) : (
        <p className="mt-4 rounded-xl border border-line bg-surface p-4 text-sm text-muted">
          Para comentar necesitas una cuenta. <Link to="/login" className="text-primary font-semibold underline">Inicia sesión o crea tu cuenta</Link> (es gratis).
        </p>
      )}

      <ul className="mt-5 flex flex-col gap-3">
        {comments === null && <li className="text-sm text-muted">Cargando comentarios...</li>}
        {comments?.length === 0 && <li className="text-sm text-muted">Aún no hay comentarios. ¡Sé la primera persona en comentar!</li>}
        {comments?.map((c) => (
          <li key={c.id} className="rounded-xl border border-line bg-surface p-3">
            <div className="flex items-start justify-between gap-3">
              <p className="text-sm font-semibold">
                {c.author}
                <span className="ml-2 text-[11px] font-normal text-muted">
                  {new Date(c.createdAt).toLocaleDateString('es-CO', { day: 'numeric', month: 'short', year: 'numeric' })}
                </span>
              </p>
              {(isAdmin || c.userId === userId) && (
                <button onClick={() => void remove(c.id)} aria-label="Eliminar comentario" className="shrink-0 p-1.5 text-muted hover:text-danger">
                  <Trash2 className="w-4 h-4" />
                </button>
              )}
            </div>
            <p className="text-sm mt-1 whitespace-pre-line break-words">{c.body}</p>
          </li>
        ))}
      </ul>
    </section>
  )
}
