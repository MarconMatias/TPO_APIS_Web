import { Navigate } from 'react-router-dom';
import { NotFound } from '../pages/NotFound';
import { selectEsAdmin, useAuthStore } from '../store/authStore';

/**
 * El panel exige una cuenta con permisos de administrador (JWT de rol ADMIN, obtenido con contraseña + 2FA).
 * - Sin sesión: al login, y después vuelve al panel.
 * - Con sesión pero sin permisos: se responde como si la ruta no existiera.
 */
export function AdminProtectedRoute({ children }) {
  const token = useAuthStore((s) => s.token);
  const esAdmin = useAuthStore(selectEsAdmin);
  if (!token) return <Navigate to="/cuenta?modo=ingreso&volver=/admin" replace />;
  if (!esAdmin) return <NotFound />;
  return children;
}
