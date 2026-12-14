import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { storageSeguro } from '../util/storage';

/**
 * Datos del paso "Envío" que necesita el paso "Pago": { direccion, localidad, telefono, medioPago }.
 * Nunca guarda datos de tarjeta ni el comprobante (esos viven solo en el formulario del paso de pago).
 */
export const useCheckoutStore = create()(
  persist(
    (set) => ({
      envio: null,
      guardarEnvio: (envio) => set({ envio }),
      limpiar: () => set({ envio: null }),
    }),
    // sessionStorage: sobrevive a un F5 en el paso de pago, no queda guardado entre sesiones.
    { name: 'missl_checkout', storage: createJSONStorage(() => storageSeguro('session')) },
  ),
);
