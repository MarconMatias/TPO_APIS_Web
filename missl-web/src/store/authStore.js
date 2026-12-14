import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { storageSeguro } from '../util/storage';

/**
 * Sesión única (clientes y administradores comparten la tabla de usuarios en missl-api).
 * - token: JWT. Rol CLIENTE para cuentas comunes; rol ADMIN si la cuenta es admin y completó el 2FA
 *   (ese token también sirve para comprar).
 * - cliente: datos de la cuenta { nombre, email, descuentoDisponible, admin }.
 *   `admin` decide si se muestra el acceso al panel; la autorización real la hace el backend.
 */
export const useAuthStore = create()(
  persist(
    (set) => ({
      token: null,
      cliente: null,

      /** Después de POST /auth/registro, POST /auth/login (cuenta común) o POST /auth/2fa (administrador). */
      iniciarSesion: (token, cliente) => set({ token, cliente }),

      /** Después de GET /auth/me (ej.: para saber si ya usó el 5% de bienvenida o si sigue siendo admin). */
      actualizarCliente: (cliente) => set({ cliente }),

      salir: () => set({ token: null, cliente: null }),
    }),
    // v3: la cuenta ahora incluye `admin` (login unificado); una sesión con el formato viejo se descarta.
    { name: 'missl_sesion_v3', storage: createJSONStorage(() => storageSeguro('local')) },
  ),
);

/** true si la cuenta logueada tiene acceso al panel de administración. */
export const selectEsAdmin = (s) => Boolean(s.token && s.cliente?.admin);
