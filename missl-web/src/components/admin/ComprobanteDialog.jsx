import { useEffect, useState } from 'react';
import { API_BASE_URL, ERROR_CONEXION } from '../../config';
import { MEDIOS_PAGO } from '../../constants/negocio';
import { useAuthStore } from '../../store/authStore';
import { useToastStore } from '../../store/toastStore';
import { ESTADOS_COMPROBANTE } from '../../util/estadoVenta';
import { formatPrecio } from '../../util/precio';
import { Modal } from '../ui/Modal';
import { filtrar } from '../../util/validacion';
import styles from './ComprobanteDialog.module.scss';

const MAX_MOTIVO = 255;

/**
 * Comprobante de transferencia de una venta:
 * - GET /admin/ventas/{id}/comprobante (con el JWT, por eso se baja con fetch y se muestra como blob URL);
 * - PATCH /admin/ventas/{id}/comprobante { estado: APROBADO | RECHAZADO | PENDIENTE, motivo? }.
 * `onRevisado(ventaActualizada)` recibe la VentaAdminDTO que devuelve el backend.
 */
export function ComprobanteDialog({ venta, onCerrar, onRevisado }) {
  const token = useAuthStore((s) => s.token);
  const salir = useAuthStore((s) => s.salir);
  const mostrarAviso = useToastStore((s) => s.mostrar);

  // Archivo: { url, tipo, nombre } una vez descargado.
  const [archivo, setArchivo] = useState(null);
  const [errorArchivo, setErrorArchivo] = useState(null);

  const [rechazando, setRechazando] = useState(false);
  const [motivo, setMotivo] = useState('');
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    let url = null;
    let cancelado = false;
    fetch(`${API_BASE_URL}/admin/ventas/${venta.id}/comprobante`, { headers: { Authorization: `Bearer ${token}` } })
      .then(async (res) => {
        if (!res.ok) {
          const datos = await res.json().catch(() => null);
          throw new Error(datos?.mensajes?.join(' ') || 'No pudimos descargar el comprobante.');
        }
        const disposicion = res.headers.get('Content-Disposition') ?? '';
        const nombre = /filename="?([^";]+)"?/i.exec(disposicion)?.[1] ?? `comprobante-${venta.codigo}`;
        const blob = await res.blob();
        if (cancelado) return;
        url = URL.createObjectURL(blob);
        setArchivo({ url, tipo: blob.type, nombre });
      })
      .catch((err) => {
        if (cancelado) return;
        console.error('Fallo al descargar el comprobante:', err);
        setErrorArchivo(err instanceof TypeError ? ERROR_CONEXION : err.message);
      });
    return () => {
      cancelado = true;
      if (url) URL.revokeObjectURL(url);
    };
  }, [venta.id, venta.codigo, token]);

  const revisar = async (estado, cerrar) => {
    if (estado === 'RECHAZADO' && !motivo.trim()) {
      setError('Indicá el motivo del rechazo: el cliente lo va a ver en "Mis compras".');
      return;
    }
    setGuardando(true);
    setError(null);
    try {
      const res = await fetch(`${API_BASE_URL}/admin/ventas/${venta.id}/comprobante`, {
        method: 'PATCH',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ estado, motivo: estado === 'RECHAZADO' ? motivo.trim() : null }),
      });
      if (res.status === 401) {
        salir();
        mostrarAviso('Tu sesión expiró. Volvé a ingresar para continuar.');
        return;
      }
      const datos = await res.json().catch(() => null);
      if (!res.ok) throw new Error(datos?.mensajes?.join(' ') || 'No se pudo actualizar el comprobante.');

      const textos = { APROBADO: 'aprobado', RECHAZADO: 'rechazado', PENDIENTE: 'vuelto a revisión' };
      mostrarAviso(`Comprobante de ${venta.codigo} ${textos[estado]}`);
      onRevisado(datos);
      cerrar();
    } catch (err) {
      setError(err instanceof TypeError ? ERROR_CONEXION : err.message);
      setGuardando(false);
    }
  };

  const esPdf = archivo?.tipo === 'application/pdf';
  const estado = venta.comprobanteEstado;

  return (
    <Modal tituloId="dlg-comprobante-titulo" onCerrar={onCerrar} bloqueado={guardando} className={styles.dialogo}>
      {(cerrar) => (
        <form
          aria-busy={guardando}
          onSubmit={(e) => {
            e.preventDefault();
            revisar('RECHAZADO', cerrar);
          }}
        >
          <h2 id="dlg-comprobante-titulo">Comprobante de transferencia</h2>

          <dl className={`${styles.datos} num`}>
            <dt>Pedido</dt>
            <dd>{venta.codigo}</dd>
            <dt>Cliente</dt>
            <dd>{venta.clienteNombre} · {venta.clienteEmail}</dd>
            <dt>Importe a acreditar</dt>
            <dd><strong>{formatPrecio(venta.total)}</strong> ({MEDIOS_PAGO[venta.medioPago]?.label ?? venta.medioPago})</dd>
            <dt>Revisión</dt>
            <dd>
              <span className={estado === 'APROBADO' ? 'badge solid' : 'badge'}>{ESTADOS_COMPROBANTE[estado] ?? estado}</span>
              {estado === 'RECHAZADO' && venta.comprobanteMotivo && <small> Motivo: {venta.comprobanteMotivo}</small>}
            </dd>
          </dl>

          <figure className={styles.visor} aria-busy={!archivo && !errorArchivo}>
            {errorArchivo ? (
              <p className="form-error" role="alert">{errorArchivo}</p>
            ) : !archivo ? (
              <p role="status" className="note">Descargando comprobante…</p>
            ) : esPdf ? (
              <iframe src={archivo.url} title={`Comprobante ${venta.codigo}`} />
            ) : (
              <img src={archivo.url} alt={`Comprobante de transferencia del pedido ${venta.codigo}`} />
            )}
            {archivo && (
              <figcaption className="note">
                {archivo.nombre} ·{' '}
                <a href={archivo.url} target="_blank" rel="noopener noreferrer">Abrir en otra pestaña</a> ·{' '}
                <a href={archivo.url} download={archivo.nombre}>Descargar</a>
              </figcaption>
            )}
          </figure>

          {rechazando && (
            <p className="field">
              <label htmlFor="comprobante-motivo">Motivo del rechazo</label>
              <textarea
                id="comprobante-motivo"
                rows={3}
                maxLength={MAX_MOTIVO}
                value={motivo}
                onChange={(e) => setMotivo(filtrar.texto(e.target.value))}
                aria-describedby="comprobante-motivo-msg"
                placeholder="Ej.: el importe no coincide con el total del pedido."
                autoFocus
                required
              />
              <small id="comprobante-motivo-msg" className="field-msg">
                El cliente lo ve en “Mis compras”. {motivo.length}/{MAX_MOTIVO}
              </small>
            </p>
          )}

          {venta.estado === 'ENTREGADO' && (
            <p className="note">La venta ya fue entregada: para cambiar la revisión, primero volvela a pendiente.</p>
          )}
          {error && <p className="form-error" role="alert">{error}</p>}

          <menu className="dlg-actions">
            <li>
              <button type="button" className="btn ghost" onClick={cerrar} disabled={guardando}>Cerrar</button>
            </li>
            {rechazando ? (
              <>
                <li>
                  <button type="button" className="btn ghost" onClick={() => setRechazando(false)} disabled={guardando}>
                    Volver
                  </button>
                </li>
                <li>
                  <button type="submit" className="btn danger" disabled={guardando} aria-busy={guardando}>
                    {guardando ? 'Guardando…' : 'Confirmar rechazo'}
                  </button>
                </li>
              </>
            ) : (
              venta.estado !== 'ENTREGADO' && (
                <>
                  {estado !== 'PENDIENTE' && (
                    <li>
                      <button type="button" className="btn ghost" onClick={() => revisar('PENDIENTE', cerrar)} disabled={guardando}>
                        Volver a revisión
                      </button>
                    </li>
                  )}
                  {estado !== 'RECHAZADO' && (
                    <li>
                      <button type="button" className="btn danger" onClick={() => setRechazando(true)} disabled={guardando}>
                        Rechazar
                      </button>
                    </li>
                  )}
                  {estado !== 'APROBADO' && (
                    <li>
                      <button
                        type="button"
                        className="btn"
                        onClick={() => revisar('APROBADO', cerrar)}
                        disabled={guardando || !archivo}
                        aria-busy={guardando}
                      >
                        {guardando ? 'Guardando…' : 'Aprobar pago'}
                      </button>
                    </li>
                  )}
                </>
              )
            )}
          </menu>
        </form>
      )}
    </Modal>
  );
}
