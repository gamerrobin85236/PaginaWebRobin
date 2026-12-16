import { Suspense, useLayoutEffect } from 'react'
import { Routes, Route, useLocation, useNavigationType } from 'react-router-dom'
import ErrorBoundary from './components/ErrorBoundary'
import { lazyRetry } from './lib/lazyRetry'
import Layout from './components/Layout'
import Home from './pages/Home'
import SectionPage from './pages/SectionPage'
import ProductPage from './pages/ProductPage'
import SearchPage from './pages/SearchPage'
import OrderPage from './pages/OrderPage'
import NotFound from './pages/NotFound'

// El panel y el login se descargan solo cuando alguien entra a ellos: los clientes no los cargan.
const LoginPage = lazyRetry(() => import('./pages/LoginPage'))
const AccountPage = lazyRetry(() => import('./pages/AccountPage'))
const AdminPage = lazyRetry(() => import('./pages/AdminPage'))

const fallback = <p className="text-sm text-muted">Cargando...</p>

export default function App() {
  const { pathname } = useLocation()
  const navType = useNavigationType()
  // Al entrar a otra pantalla se empieza desde arriba. Se repite un par de veces porque en el celular
  // el contenido termina de cargar después y el navegador puede volver a mover la pantalla.
  useLayoutEffect(() => {
    if (navType === 'POP') return
    const top = () => {
      window.scrollTo(0, 0)
      document.documentElement.scrollTop = 0
      document.body.scrollTop = 0
    }
    top()
    const raf = requestAnimationFrame(top)
    const t1 = window.setTimeout(top, 120)
    const t2 = window.setTimeout(top, 400)
    return () => {
      cancelAnimationFrame(raf)
      window.clearTimeout(t1)
      window.clearTimeout(t2)
    }
  }, [pathname, navType])

  // El aviso de error se reinicia al cambiar de pantalla.
  return (
    <ErrorBoundary key={pathname}>
    <Routes>
      <Route element={<Layout />}>
        <Route path="/" element={<Home />} />
        <Route path="/seccion/:slug" element={<SectionPage />} />
        <Route path="/producto/:slug" element={<ProductPage />} />
        <Route path="/buscar" element={<SearchPage />} />
        <Route path="/pedido/:ref" element={<OrderPage />} />
        <Route path="/login" element={<Suspense fallback={fallback}><LoginPage /></Suspense>} />
        <Route path="/cuenta" element={<Suspense fallback={fallback}><AccountPage /></Suspense>} />
        <Route path="/admin" element={<Suspense fallback={fallback}><AdminPage /></Suspense>} />
        <Route path="*" element={<NotFound />} />
      </Route>
    </Routes>
    </ErrorBoundary>
  )
}
