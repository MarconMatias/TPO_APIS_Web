import { useEffect, useState } from 'react';
import { API_BASE_URL, ERROR_CONEXION } from '../../config';
import { MEDIOS_PAGO } from '../../constants/negocio';
import { useAuthStore } from '../../store/authStore';
import { useToastStore } from '../../store/toastStore';
import { ESTADOS_COMPROBANTE, puedeEntregarse } from '../../util/estadoVenta';
import { formatPrecio } from '../../util/precio';
import { Cargando, ErrorDeCarga } from '../ui/Carga';
import { ComprobanteDialog } from './ComprobanteDialog';
import styles from '../../pages/admin/AdminPanel.module.scss';

const FILTROS = {
  TODAS: { label: 'Todas', aplica: () => true },
  REVISAR: { label: 'Comprobantes por revisar', aplica: (v) => v.comprobanteEstado === 'PENDIENTE' },
  PENDIENTE: { label: 'Pendientes de entrega', aplica: (v) => v.estado === 'PENDIENTE' },
  ENTREGADO: { label: 'Entregadas', aplica: (v) => v.estado === 'ENTREGADO' },
};

const formatFecha = (iso) =>
  new Date(iso).toLocaleString('es-AR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });

/**
 * Ventas del panel: GET /admin/ventas, revisión del comprobante de transferencia (ComprobanteDialog)
 * y cambio de estado con PATCH /admin/ventas/{id}/estado. Una transferencia con comprobante solo se
 * puede marcar como entregada cuando el comprobante está aprobado (el backend también lo valida).
 */
export function VentasAdmin() {
  const token = useAuthStore((s) => s.token);
  const salir = useAuthStore((s) => s.salir);
  const mostrarAviso = useToastStore((s) => s.mostrar);

  const [ventas, setVentas] = useState(null);
  const [errorCarga, setErrorCarga] = useState(false);
  const [recarga, setRecarga] = useState(0);
  const [filtro, setFiltro] = useState('TODAS');
  const [revisando, setRevisando] = useState(null);
  // Id de la venta cuyo estado se está guardando y último error del backend.
  const [guardando, setGuardando] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    fetch(`${API_BASE_URL}/admin/ventas`, { headers: { Authorization: `Bearer ${token}` } })
      .then((res) => {
        if (res.status === 401) {
          salir();
          mostrarAviso('Tu sesión expiró. Volvé a ingresar para continuar.');
          return null;
        }
        if (!res.ok) throw new Error('Error HTTP ' + res.status);
        return res.json();
      })
      .then((datos) => datos && setVentas(datos))
      .catch((err) => {
        console.error('Fallo al cargar las ventas:', err);
        setErrorCarga(true);
      });
  }, [token, salir, mostrarAviso, recarga]);

  const reemplazar = (actualizada) => setVentas((lista) => lista.map((v) => (v.id === actualizada.id ? actualizada : v)));

  const cambiarEstado = async (venta, estado) => {
    setGuardando(venta.id);
    setError(null);
    try {
      const res = await fetch(`${API_BASE_URL}/admin/ventas/${venta.id}/estado`, {
        method: 'PATCH',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ estado }),
      });
      if (res.status === 401) {
        salir();
        mostrarAviso('Tu sesión expiró. Volvé a ingresar para continuar.');
        return;
      }
      const datos = await res.json().catch(() => null);
      if (!res.ok) throw new Error(datos?.mensajes?.join(' ') || 'No se pudo cambiar el estado de la venta.');
      reemplazar(datos);
      mostrarAviso(`${venta.codigo} ${estado === 'ENTREGADO' ? 'marcada como entregada' : 'volvió a pendiente'}`);
    } catch (err) {
      setError(err instanceof TypeError ? ERROR_CONEXION : err.message);
    } finally {
      setGuardando(null);
    }
  };

  if (errorCarga) {
    return (
      <ErrorDeCarga
        titulo="No pudimos cargar las ventas"
        onReintentar={() => {
          setErrorCarga(false);
          setRecarga((n) => n + 1);
        }}
      />
    );
  }
  if (!ventas) return <Cargando texto="Cargando ventas…" />;

  const filtradas = ventas.filter(FILTROS[filtro].aplica);
  const porRevisar = ventas.filter(FILTROS.REVISAR.aplica).length;

  return (
    <section className={`${styles.admin} band`} aria-label="Listado de ventas">
      <header className={styles.bar}>
        <p className={styles.filtro}>
          <label htmlFor="ventas-filtro" className="sr-only">Filtrar ventas</label>
          <select id="ventas-filtro" className="select" value={filtro} onChange={(e) => setFiltro(e.target.value)}>
            {Object.entries(FILTROS).map(([clave, f]) => (
              <option key={clave} value={clave}>
                {f.label}
                {clave === 'REVISAR' && porRevisar > 0 ? ` (${porRevisar})` : ''}
              </option>
            ))}
          </select>
        </p>
        <output className="num" aria-live="polite">
          {filtradas.length} de {ventas.length} ventas
        </output>
      </header>

      {error && <p className="form-error" role="alert">{error}</p>}

      <figure className="table-scroll">
        <table className={`${styles.tabla} num`}>
          <caption className="sr-only">Ventas realizadas</caption>
          <thead>
            <tr>
              <th scope="col">Pedido</th>
              <th scope="col">Cliente</th>
              <th scope="col">Pago</th>
              <th scope="col">Total</th>
              <th scope="col">Estado</th>
              <th scope="col"><span className="sr-only">Acciones</span></th>
            </tr>
          </thead>
          <tbody>
            {filtradas.map((v) => {
              const bloqueada = v.estado === 'PENDIENTE' && !puedeEntregarse(v);
              return (
                <tr key={v.id}>
                  <th scope="row">
                    {v.codigo}
                    <small><time dateTime={v.fecha}>{formatFecha(v.fecha)}</time></small>
                  </th>
                  <td>
                    {v.clienteNombre}
                    <small>{v.clienteEmail}</small>
                  </td>
                  <td>
                    {MEDIOS_PAGO[v.medioPago]?.label ?? v.medioPago}
                    {v.tieneComprobante && (
                      <small>
                        Comprobante:{' '}
                        <span className={v.comprobanteEstado === 'RECHAZADO' ? styles.rechazado : undefined}>
                          {ESTADOS_COMPROBANTE[v.comprobanteEstado] ?? v.comprobanteEstado}
                        </span>
                      </small>
                    )}
                  </td>
                  <td>{formatPrecio(v.total)}</td>
                  <td>
                    <span className={v.estado === 'ENTREGADO' ? 'badge solid' : 'badge'}>
                      {v.estado === 'ENTREGADO' ? 'Entregado' : 'Pendiente'}
                    </span>
                    {bloqueada && <small>Aprobá el comprobante para entregarla</small>}
                  </td>
                  <td className={styles.acciones}>
                    {v.tieneComprobante && (
                      <button type="button" className="mini-btn" onClick={() => setRevisando(v)}>
                        Comprobante<span className="sr-only"> de {v.codigo}</span>
                      </button>
                    )}
                    {v.estado === 'PENDIENTE' ? (
                      <button
                        type="button"
                        className="mini-btn"
                        onClick={() => cambiarEstado(v, 'ENTREGADO')}
                        disabled={bloqueada || guardando === v.id}
                        aria-busy={guardando === v.id}
                      >
                        Marcar entregada<span className="sr-only"> {v.codigo}</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        className="mini-btn"
                        onClick={() => cambiarEstado(v, 'PENDIENTE')}
                        disabled={guardando === v.id}
                        aria-busy={guardando === v.id}
                      >
                        Volver a pendiente<span className="sr-only"> {v.codigo}</span>
                      </button>
                    )}
                  </td>
                </tr>
              );
            })}
            {filtradas.length === 0 && (
              <tr>
                <td colSpan={6} className={styles.vacio}>
                  {ventas.length === 0 ? 'Todavía no hay ventas.' : 'Ninguna venta coincide con el filtro.'}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </figure>

      {revisando && (
        <ComprobanteDialog
          venta={revisando}
          onCerrar={() => setRevisando(null)}
          onRevisado={(actualizada) => {
            setError(null);
            reemplazar(actualizada);
          }}
        />
      )}
    </section>
  );
}
