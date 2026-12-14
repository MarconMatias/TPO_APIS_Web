/**
 * Textos de estado de una venta y del comprobante de transferencia, compartidos por "Mis compras"
 * (cliente) y el panel de administración.
 * - venta.estado: PENDIENTE | ENTREGADO
 * - venta.comprobanteEstado: PENDIENTE | APROBADO | RECHAZADO (null si la venta no tiene comprobante)
 */

export const ESTADOS_COMPROBANTE = {
  PENDIENTE: 'Por revisar',
  APROBADO: 'Aprobado',
  RECHAZADO: 'Rechazado',
};

/** Estado de la compra tal como lo lee el cliente. `tono`: 'ok' | 'alerta' | 'error' | null. */
export function estadoParaCliente(venta) {
  if (venta.estado === 'ENTREGADO') return { texto: 'Entregado', tono: 'ok' };
  switch (venta.comprobanteEstado) {
    case 'PENDIENTE':
      return { texto: 'Pago en revisión', tono: 'alerta' };
    case 'RECHAZADO':
      return { texto: 'Pago rechazado', tono: 'error' };
    case 'APROBADO':
      return { texto: 'Pago aprobado · preparando envío', tono: null };
    default:
      return { texto: 'Pendiente de entrega', tono: null };
  }
}

/** Una venta por transferencia con comprobante solo puede entregarse si el comprobante está aprobado. */
export function puedeEntregarse(venta) {
  return !venta.tieneComprobante || venta.comprobanteEstado === 'APROBADO';
}
