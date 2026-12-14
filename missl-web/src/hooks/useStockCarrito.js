import { useCallback, useEffect, useRef, useState } from 'react';
import { useCartStore } from '../store/cartStore';
import { useToastStore } from '../store/toastStore';
import { consultarStock } from '../util/stock';

const INTERVALO_MS = 30_000;

/** Texto para avisar qué líneas se ajustaron. `productos` (opcional) aporta los nombres. */
export function describirCambios(cambios, productos = []) {
  const nombre = (id) => productos.find((p) => p.id === id)?.nombre ?? 'Un producto';
  return cambios
    .map((c) =>
      c.maximo === 0
        ? `${nombre(c.productoId)} (talle ${c.talle}) se quedó sin stock y lo quitamos del carrito.`
        : `De ${nombre(c.productoId)} (talle ${c.talle}) quedan ${c.maximo}: ajustamos la cantidad.`,
    )
    .join(' ');
}

/**
 * Validación continua del carrito contra el stock de missl-api (GET /productos/stock):
 * al montar, cada 30 s y cada vez que la pestaña vuelve a estar visible. Si alguna línea pide más de
 * lo que hay, se ajusta el carrito y se avisa. Devuelve { stock, error, verificar }:
 * - stock: Map de consultarStock (null mientras carga) para limitar los botones de cantidad;
 * - verificar(): consulta en el momento y devuelve los cambios aplicados (se usa justo antes de pagar).
 */
export function useStockCarrito(productos) {
  const ajustarAStock = useCartStore((s) => s.ajustarAStock);
  const mostrarAviso = useToastStore((s) => s.mostrar);
  const [stock, setStock] = useState(null);
  const [error, setError] = useState(false);
  // Los nombres solo se usan para el aviso: una ref evita reiniciar el intervalo cuando llegan los productos.
  const productosRef = useRef(productos);
  useEffect(() => {
    productosRef.current = productos;
  }, [productos]);

  const verificar = useCallback(async () => {
    const ids = useCartStore.getState().items.map((i) => i.productoId);
    const vigente = await consultarStock(ids);
    setStock(vigente);
    setError(false);
    const cambios = ajustarAStock(vigente);
    if (cambios.length > 0) mostrarAviso(describirCambios(cambios, productosRef.current));
    return cambios;
  }, [ajustarAStock, mostrarAviso]);

  useEffect(() => {
    const revisar = () =>
      verificar().catch((err) => {
        console.error('Fallo al validar el stock del carrito:', err);
        setError(true);
      });
    revisar();
    const intervalo = setInterval(revisar, INTERVALO_MS);
    const alVolver = () => document.visibilityState === 'visible' && revisar();
    document.addEventListener('visibilitychange', alVolver);
    return () => {
      clearInterval(intervalo);
      document.removeEventListener('visibilitychange', alVolver);
    };
  }, [verificar]);

  return { stock, error, verificar };
}
