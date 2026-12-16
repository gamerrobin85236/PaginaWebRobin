import { supabase } from './supabase'

export interface Comment {
  id: string
  userId: string
  author: string
  body: string
  createdAt: string
}

export async function fetchComments(): Promise<Comment[]> {
  if (!supabase) return []
  const { data, error } = await supabase
    .from('comments')
    .select('id, user_id, author_name, body, created_at')
    .is('product_id', null)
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
export async function postComment(text: string): Promise<string | null> {
  const { data } = (await supabase?.auth.getSession()) ?? { data: { session: null } }
  const token = data.session?.access_token
  if (!token) return 'Tu sesión venció. Entra de nuevo.'
  try {
    const res = await fetch('/api/comment', {
      method: 'POST',
      headers: { 'content-type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ text }),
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

/** Promedio y cantidad de estrellas de un producto, y la calificación de la persona que inició sesión. */
export async function fetchRating(productId: string, userId?: string): Promise<{ avg: number; count: number; mine: number }> {
  if (!supabase) return { avg: 0, count: 0, mine: 0 }
  const { data, error } = await supabase.from('ratings').select('user_id, stars').eq('product_id', productId).limit(1000)
  if (error || !data) return { avg: 0, count: 0, mine: 0 }
  const rows = data as { user_id: string; stars: number }[]
  const sum = rows.reduce((a, r) => a + r.stars, 0)
  return { avg: rows.length ? sum / rows.length : 0, count: rows.length, mine: rows.find((r) => r.user_id === userId)?.stars ?? 0 }
}

export async function postRating(productId: string, stars: number): Promise<string | null> {
  const { data } = (await supabase?.auth.getSession()) ?? { data: { session: null } }
  const token = data.session?.access_token
  if (!token) return 'Tu sesión venció. Entra de nuevo.'
  try {
    const res = await fetch('/api/rate', {
      method: 'POST',
      headers: { 'content-type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ productId, stars }),
    })
    if (res.ok) return null
    const body = (await res.json().catch(() => ({}))) as { error?: string }
    return body.error ?? 'No se pudo guardar tu calificación.'
  } catch {
    return 'No hay conexión. Revisa tu internet.'
  }
}
