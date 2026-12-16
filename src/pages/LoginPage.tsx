import { useEffect, useState, type FormEvent } from 'react'
import RegisterVideo from '../components/RegisterVideo'
import { checkIsAdmin } from '../lib/adminApi'
import { Navigate } from 'react-router-dom'
import { Lock, Mail, User } from 'lucide-react'
import { useAuth } from '../hooks/useAuth'
import { supabaseConfigured } from '../lib/supabase'
import { lockedSeconds, registerFailure, registerSuccess } from '../lib/loginGuard'

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

/** Con la sesión ya iniciada: el administrador va a su panel y los clientes a "Mi cuenta". */
function RedirectByRole({ userId }: { userId: string }) {
  const [to, setTo] = useState<string | null>(null)
  useEffect(() => {
    let off = false
    checkIsAdmin(userId)
      .catch(() => false)
      .then((ok) => !off && setTo(ok ? '/admin' : '/cuenta'))
    return () => {
      off = true
    }
  }, [userId])
  return to ? <Navigate to={to} replace /> : <p className="text-muted text-sm py-10 text-center">Entrando...</p>
}

export default function LoginPage() {
  const { signIn, signUp, resetPassword, session, isAuthenticated, loading } = useAuth()
  const [mode, setMode] = useState<'login' | 'register'>('login')
  const [name, setName] = useState('')
  const [info, setInfo] = useState<string | null>(null)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [locked, setLocked] = useState(lockedSeconds)

  // Cuenta regresiva mientras el formulario está bloqueado por intentos fallidos.
  useEffect(() => {
    if (locked <= 0) return
    const timer = setInterval(() => setLocked(lockedSeconds()), 1000)
    return () => clearInterval(timer)
  }, [locked])

  if (!loading && isAuthenticated && session) return <RedirectByRole userId={session.user.id} />

  async function handleRegister(e: FormEvent) {
    e.preventDefault()
    const cleanEmail = email.trim().toLowerCase()
    const cleanName = name.trim()
    if (cleanName.length < 2 || cleanName.length > 80) return setError('Escribe tu nombre.')
    if (cleanEmail.length > 254 || !EMAIL_RE.test(cleanEmail)) return setError('El correo no es válido.')
    if (password.length < 8 || password.length > 128) return setError('La contraseña debe tener mínimo 8 caracteres.')
    setSubmitting(true)
    setError(null)
    const result = await signUp(cleanName, cleanEmail, password)
    setSubmitting(false)
    if (result.error) return setError(result.error)
    setPassword('')
    setInfo(`Te enviamos un correo a ${cleanEmail}. Ábrelo y toca el enlace para confirmar tu cuenta (revisa también el spam). Luego inicia sesión.`)
    setMode('login')
  }

  async function handleReset() {
    const cleanEmail = email.trim().toLowerCase()
    if (!EMAIL_RE.test(cleanEmail)) return setError('Escribe tu correo arriba y vuelve a tocar "Olvidé mi contraseña".')
    setError(null)
    await resetPassword(cleanEmail)
    setInfo('Si ese correo tiene una cuenta, te enviamos un enlace para crear una contraseña nueva.')
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    if (lockedSeconds() > 0) return setLocked(lockedSeconds())
    const cleanEmail = email.trim().toLowerCase()
    if (cleanEmail.length > 254 || !EMAIL_RE.test(cleanEmail) || password.length === 0 || password.length > 128) {
      setError('Correo o contraseña incorrectos.')
      return
    }
    setSubmitting(true)
    setError(null)
    const result = await signIn(cleanEmail, password)
    setSubmitting(false)
    if (result.error && /internet|conexión|tardó/i.test(result.error)) {
      setError(result.error) // problema de red: no cuenta como intento fallido
      return
    }
    if (result.error) {
      registerFailure()
      setLocked(lockedSeconds())
      // Mensaje igual para "correo no existe" y "contraseña mala": no revela qué correos son válidos.
      setError('Correo o contraseña incorrectos.')
      setPassword('')
      return
    }
    registerSuccess() // al iniciar sesión, la página lleva a cada quien a su lugar
  }

  const inputClass =
    'w-full rounded-xl bg-surface2 border border-line py-2.5 pl-10 pr-4 text-sm focus:outline-none focus:border-primary/60'

  return (
    <div className="max-w-sm mx-auto py-10">
      <h1 className="font-display font-bold text-3xl">{mode === 'login' ? 'Iniciar sesión' : 'Crear cuenta'}</h1>
      <p className="text-muted text-sm mt-1">
        {mode === 'login' ? 'Entra para ver tus compras y tus datos.' : 'Regístrate para ver tus compras y tus datos en un solo lugar.'}
      </p>

      {!supabaseConfigured && (
        <p className="mt-5 rounded-xl border border-line bg-surface p-4 text-sm text-muted">
          La base de datos todavía no está conectada, por eso el acceso aún no funciona.
        </p>
      )}

      {info && <p className="mt-5 rounded-xl border border-primary/50 bg-primary/10 p-3 text-sm text-primary">{info}</p>}

      <form onSubmit={mode === 'login' ? handleSubmit : handleRegister} className="mt-6 flex flex-col gap-4">
        {mode === 'register' && (
          <div className="relative">
            <User className="w-4 h-4 text-muted absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              required
              maxLength={80}
              autoComplete="name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Tu nombre"
              className={inputClass}
            />
          </div>
        )}
        <div className="relative">
          <Mail className="w-4 h-4 text-muted absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="email"
            required
            maxLength={254}
            spellCheck={false}
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="Correo"
            className={inputClass}
          />
        </div>
        <div className="relative">
          <Lock className="w-4 h-4 text-muted absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="password"
            required
            maxLength={128}
            autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder={mode === 'login' ? 'Contraseña' : 'Contraseña (mínimo 8 caracteres)'}
            className={inputClass}
          />
        </div>
        {error && <p className="text-sm text-danger">{error}</p>}
        {locked > 0 && (
          <p className="text-sm text-muted">
            Demasiados intentos. Por seguridad, espera {locked >= 60 ? `${Math.ceil(locked / 60)} min` : `${locked} s`} para volver a intentar.
          </p>
        )}
        <button
          type="submit"
          disabled={submitting || locked > 0 || !supabaseConfigured}
          className="rounded-xl bg-primary text-primary-ink font-semibold py-3 text-sm hover:brightness-110 disabled:opacity-50 transition"
        >
          {mode === 'login' ? (submitting ? 'Entrando...' : 'Entrar') : submitting ? 'Creando...' : 'Crear mi cuenta'}
        </button>
        {mode === 'login' && (
          <button type="button" onClick={handleReset} className="text-xs text-muted underline self-start">
            Olvidé mi contraseña
          </button>
        )}
      </form>

      <p className="mt-6 text-sm text-center text-muted">
        {mode === 'login' ? '¿Aún no tienes cuenta? ' : '¿Ya tienes cuenta? '}
        <button
          type="button"
          onClick={() => {
            setMode(mode === 'login' ? 'register' : 'login')
            setError(null)
            setInfo(null)
          }}
          className="text-primary font-semibold underline"
        >
          {mode === 'login' ? 'Crear cuenta' : 'Iniciar sesión'}
        </button>
      </p>
      <RegisterVideo />
    </div>
  )
}
