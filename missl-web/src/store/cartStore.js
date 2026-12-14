import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { maximoPermitido } from '../util/stock';
import { storageSeguro } from '../util/storage';

const conCantidad = (items, index, cantidad) =>
  items.map((item, n) => (n === index ? { ...item, cantidad: Math.max(1, cantidad) } : item));

/**
 * Carrito del lado del cliente (no hay endpoint de carrito en missl-api): guarda solo
 * { productoId, talle, cantidad }; precios, descuentos y stock se toman siempre de la API.
 * Las acciones que suman unidades reciben el máximo permitido (ver util/stock.js) y devuelven
 * false si no se pudo, para que la vista avise al usuario.
 */
export const useCartStore = create()(
  persist(
    (set, get) => ({
      items: [],

      /** Suma una unidad de producto + talle si no supera `maximo`. */
      agregar: (productoId, talle, maximo) => {
        const items = get().items;
        const index = items.findIndex((i) => i.productoId === productoId && i.talle === talle);
        const actual = index >= 0 ? items[index].cantidad : 0;
        if (actual + 1 > maximo) return false;
        set({ items: index >= 0 ? conCantidad(items, index, actual + 1) : [...items, { productoId, talle, cantidad: 1 }] });
        return true;
      },
      incrementar: (index, maximo) => {
        const item = get().items[index];
        if (!item || item.cantidad + 1 > maximo) return false;
        set({ items: conCantidad(get().items, index, item.cantidad + 1) });
        return true;
      },
      decrementar: (index) => set({ items: conCantidad(get().items, index, get().items[index].cantidad - 1) }),
      quitar: (index) => set({ items: get().items.filter((_, n) => n !== index) }),
      /** Saca del carrito los productos que ya no están publicados (baja en el backend). */
      conservarSolo: (idsVigentes) => {
        const items = get().items;
        const filtrados = items.filter((i) => idsVigentes.includes(i.productoId));
        if (filtrados.length !== items.length) set({ items: filtrados });
      },
      /**
       * Ajusta el carrito al stock vigente (resultado de consultarStock): baja las cantidades que superan
       * lo disponible y quita las líneas sin unidades. Devuelve las líneas que cambiaron.
       */
      ajustarAStock: (stock) => {
        const cambios = [];
        const items = get().items.flatMap((item) => {
          const maximo = maximoPermitido(stock, item.productoId, item.talle);
          if (item.cantidad <= maximo) return [item];
          cambios.push({ ...item, maximo });
          return maximo > 0 ? [{ ...item, cantidad: maximo }] : [];
        });
        if (cambios.length > 0) set({ items });
        return cambios;
      },
      vaciar: () => set({ items: [] }),
    }),
    { name: 'missl_carrito_v2', storage: createJSONStorage(() => storageSeguro('local')) },
  ),
);

/** Selector de la cantidad total de unidades (para el contador del header). */
export const selectCantidadTotal = (s) => s.items.reduce((acc, i) => acc + i.cantidad, 0);
