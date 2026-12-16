import { useEffect, useState } from 'react'
import type { Session } from '@supabase/supabase-js'
import { supabase } from '../lib/supabase'

export function useAuth() {
  const [session, setSession] = useState<Session | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    if (!supabase) {
      setLoading(false)
      return
    }
    // Pase lo que pase (error o demora), la pantalla no se queda esperando para siempre.
    const giveUp = window.setTimeout(() => setLoading(false), 6000)
    supabase.auth
      .getSession()
      .then(({ data }) => setSession(data.session))
      .catch(() => setSession(null))
      .finally(() => {
        window.clearTimeout(giveUp)
        setLoading(false)
      })
    const { data: listener } = supabase.auth.onAuthStateChange((_event, newSession) => {
      setSession(newSession)
    })
    return () => {
      window.clearTimeout(giveUp)
      listener.subscription.unsubscribe()
    }
  }, [])

  async function signIn(email: string, password: string) {
    if (!supabase) return { error: 'La base de datos todavía no está configurada.' }
    try {
      const attempt = supabase.auth.signInWithPassword({ email, password })
      const timeout = new Promise<'timeout'>((r) => setTimeout(() => r('timeout'), 15000))
      const result = await Promise.race([attempt, timeout])
      if (result === 'timeout') return { error: 'Tardó demasiado. Revisa tu internet e intenta de nuevo.' }
      return { error: result.error?.message ?? null }
    } catch {
      return { error: 'No hay conexión. Revisa tu internet e intenta de nuevo.' }
    }
  }

  async function signUp(name: string, email: string, password: string) {
    if (!supabase) return { error: 'La base de datos todavía no está configurada.' }
    try {
      const { error } = await supabase.auth.signUp({
        email,
        password,
        options: { data: { name }, emailRedirectTo: `${window.location.origin}/cuenta` },
      })
      if (error && /signups? (not allowed|are disabled)|disabled/i.test(error.message)) return { error: 'El registro no está disponible por ahora.' }
      if (error && /rate limit|too many|security purposes/i.test(error.message)) return { error: 'Demasiados intentos. Espera unos minutos e intenta de nuevo.' }
      if (error && /password/i.test(error.message)) return { error: 'La contraseña es muy débil. Usa mínimo 8 caracteres con letras y números.' }
      // Si el correo ya existe, Supabase no lo dice (por seguridad): el mensaje de éxito es el mismo.
      return { error: error ? 'No pudimos crear la cuenta. Intenta de nuevo.' : null }
    } catch {
      return { error: 'No hay conexión. Revisa tu internet e intenta de nuevo.' }
    }
  }

  async function resetPassword(email: string) {
    if (!supabase) return
    try {
      await supabase.auth.resetPasswordForEmail(email, { redirectTo: `${window.location.origin}/cuenta` })
    } catch {
      /* se muestra el mismo mensaje siempre */
    }
  }

  async function changePassword(password: string) {
    if (!supabase) return 'La base de datos todavía no está configurada.'
    const { error } = await supabase.auth.updateUser({ password })
    return error ? 'No se pudo cambiar la contraseña. Intenta de nuevo.' : null
  }

  async function signOut() {
    await supabase?.auth.signOut()
  }

  return { session, isAuthenticated: !!session, loading, signIn, signUp, resetPassword, changePassword, signOut }
}
