import { Navigate, createBrowserRouter } from 'react-router-dom';
import { App } from './App';
import { About } from './pages/About';
import { AdminPanel } from './pages/admin/AdminPanel';
import { Auth } from './pages/Auth';
import { Cart } from './pages/Cart';
import { Catalog } from './pages/Catalog';
import { Checkout } from './pages/Checkout';
import { Confirmation } from './pages/Confirmation';
import { Home } from './pages/Home';
import { NotFound } from './pages/NotFound';
import { Pago } from './pages/Pago';
import { ProductDetail } from './pages/ProductDetail';
import { Terms } from './pages/Terms';
import { AdminProtectedRoute } from './routes/AdminProtectedRoute';
import { RequireAuth } from './routes/RequireAuth';

export const router = createBrowserRouter([
  {
    path: '/',
    element: <App />,
    children: [
      { index: true, element: <Home /> },
      { path: 'catalogo', element: <Catalog /> },
      { path: 'catalogo/:categoria', element: <Catalog /> },
      { path: 'entrega-inmediata', element: <Catalog soloStock /> },
      { path: 'producto/:id', element: <ProductDetail /> },
      { path: 'carrito', element: <Cart /> },
      // Login único: clientes y administradores ingresan por acá (los admins con un paso extra de 2FA).
      { path: 'cuenta', element: <Auth /> },
      // Sin checkout invitado: comprar exige sesión. Paso 2 (envío y medio) → paso 3 (pago según el medio).
      { path: 'checkout', element: <RequireAuth><Checkout /></RequireAuth> },
      { path: 'checkout/pago', element: <RequireAuth><Pago /></RequireAuth> },
      { path: 'confirmacion', element: <Confirmation /> },
      // Panel: solo cuentas con permisos de administrador.
      { path: 'admin', element: <AdminProtectedRoute><AdminPanel /></AdminProtectedRoute> },
      { path: 'admin/panel', element: <Navigate to="/admin" replace /> },
      { path: 'nosotros', element: <About /> },
      { path: 'terminos', element: <Terms /> },
      { path: '*', element: <NotFound /> },
    ],
  },
]);
