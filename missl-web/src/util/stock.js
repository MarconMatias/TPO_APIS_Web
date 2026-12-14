import { API_BASE_URL } from '../config';

/**
 * GET /productos/stock?ids=… → Map(productoId → { enStock, talles: Map(talle → unidades) }).
 * Los productos dados de baja no vuelven en la respuesta.
 */
export async function consultarStock(productoIds) {
  const ids = [...new Set(productoIds)];
  if (ids.length === 0) return new Map();
  const res = await fetch(`${API_BASE_URL}/productos/stock?ids=${ids.join(',')}`);
  if (!res.ok) throw new Error('Error HTTP ' + res.status);
  const datos = await res.json();
  return new Map(
    datos.map((p) => [p.productoId, { enStock: p.enStock, talles: new Map(p.talles.map((t) => [t.talle, t.stockUnidades])) }]),
  );
}

/**
 * Unidades que se pueden pedir de un producto y talle:
 * - entrega inmediata: exactamente las que hay en la base para ese talle (si hay 42, el límite es 42);
 * - por encargo: sin límite (no tiene stock, se pide al proveedor);
 * - producto o talle inexistente: 0.
 */
export function maximoPermitido(stock, productoId, talle) {
  const producto = stock?.get(productoId);
  if (!producto || !producto.talles.has(talle)) return 0;
  if (!producto.enStock) return Infinity;
  return Math.max(0, producto.talles.get(talle));
}
