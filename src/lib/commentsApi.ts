import { supabase } from './supabase'

export interface Comment {
  id: string
  userId: string
  author: string
  body: string
  createdAt: string
}

export async function fetchComments(productId: string): Promise<Comment[]> {
  if (!supabase) return []
  const { data, error } = await supabase
    .from('comments')
    .select('id, user_id, author_name, body, created_at')
    .eq('product_id', productId)
    .order('created_at', { ascending: false })
    .limit(50)
  if (error) return []
  return (data as { id: string; user_id: string; author_name: string; body: string; created_at: string }[]).map((c) => ({
    id: c.id,
    userId: c.user_id,
    author: c.author_name,
    body: c.body,
    createdAt: c.created_at,
  }))
}

/** El servidor valida la sesión, el correo confirmado y el anti-spam. */
export async function postComment(productId: string, text: string): Promise<string | null> {
  const { data } = (await supabase?.auth.getSession()) ?? { data: { session: null } }
  const token = data.session?.access_token
  if (!token) return 'Tu sesión venció. Entra de nuevo.'
  try {
    const res = await fetch('/api/comment', {
      method: 'POST',
      headers: { 'content-type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ productId, text }),
    })
    if (res.ok) return null
    const body = (await res.json().catch(() => ({}))) as { error?: string }
    return body.error ?? 'No se pudo publicar tu comentario.'
  } catch {
    return 'No hay conexión. Revisa tu internet.'
  }
}

/** Borra un comentario (lo puede hacer el administrador o el dueño del comentario). */
export async function deleteComment(id: string): Promise<string | null> {
  if (!supabase) return 'Sin conexión a la base de datos.'
  const { error } = await supabase.from('comments').delete().eq('id', id)
  return error ? 'No se pudo eliminar el comentario.' : null
}
