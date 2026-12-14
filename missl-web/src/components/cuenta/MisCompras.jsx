import { useEffect, useState } from 'react';
import { API_BASE_URL } from '../../config';
import { MEDIOS_PAGO } from '../../constants/negocio';
import { estadoParaCliente } from '../../util/estadoVenta';
import { formatPrecio } from '../../util/precio';
import styles from './MisCompras.module.scss';

const formatFecha = (iso) =>
  new Date(iso).toLocaleDateString('es-AR', { day: 'numeric', month: 'long', year: 'numeric' });

const unidades = (items) => items.reduce((total, item) => total + item.cantidad, 0);

/**
 * Historial del cliente (GET /ventas/mias): una tarjeta por compra con fecha, estado, productos
 * (nombre, talle y cantidad), medio de pago y total. El código del pedido queda como dato secundario,
 * para citarlo si el cliente se comunica con MISSL.
 */
export function MisCompras({ token }) {
  const [ventas, setVentas] = useState(null);
  const [error, setError] = useState(false);
  const [recarga, setRecarga] = useState(0);

  useEffect(() => {
    fetch(`${API_BASE_URL}/ventas/mias`, { headers: { Authorization: `Bearer ${token}` } })
      .then((res) => {
        if (!res.ok) throw new Error('Error HTTP ' + res.status);
        return res.json();
      })
      .then((datos) => setVentas(datos))
      .catch((err) => {
        console.error('Fallo al cargar las compras:', err);
        setError(true);
      });
  }, [token, recarga]);

  return (
    <section className={styles.compras} aria-labelledby="mis-compras-titulo">
      <h2 id="mis-compras-titulo">Mis compras</h2>
      {error ? (
        <p className="form-error" role="alert">
          No pudimos cargar tus compras.{' '}
          <button
            type="button"
            className="link-btn"
            onClick={() => {
              setError(false);
              setRecarga((n) => n + 1);
            }}
          >
            Reintentar
          </button>
        </p>
      ) : !ventas ? (
        <p role="status" className="note">Cargando tus compras…</p>
      ) : ventas.length === 0 ? (
        <p className="note">Todavía no hiciste ninguna compra.</p>
      ) : (
        <ol className={styles.lista}>
          {ventas.map((venta) => (
            <Compra key={venta.codigo} venta={venta} />
          ))}
        </ol>
      )}
    </section>
  );
}

function Compra({ venta }) {
  const estado = estadoParaCliente(venta);
  const items = venta.items ?? [];
  const cantidad = unidades(items);
  const idTitulo = `compra-${venta.codigo.replace(/\W/g, '')}`;

  return (
    <li>
      <article className={styles.compra} aria-labelledby={idTitulo}>
        <header className={styles.cabecera}>
          <h3 id={idTitulo}>
            <time dateTime={venta.fecha}>{formatFecha(venta.fecha)}</time>
          </h3>
          <span className={`${styles.estado} ${estado.tono ? styles[estado.tono] : ''}`}>{estado.texto}</span>
        </header>

        {venta.comprobanteEstado === 'RECHAZADO' && (
          <p className={styles.aviso} role="note">
            Rechazamos el comprobante de la transferencia
            {venta.comprobanteMotivo ? `: ${venta.comprobanteMotivo}` : '.'} Escribinos para resolverlo.
          </p>
        )}

        <ul className={styles.items}>
          {items.map((item, i) => (
            <li key={`${item.producto}-${item.talle}-${i}`}>
              <span>
                <strong>{item.producto}</strong>
                <small>
                  {item.marca} · Talle {item.talle}
                </small>
              </span>
              <span className="num">× {item.cantidad}</span>
            </li>
          ))}
        </ul>

        <dl className={`${styles.resumen} num`}>
          <div>
            <dt>Medio de pago</dt>
            <dd>{MEDIOS_PAGO[venta.medioPago]?.label ?? venta.medioPago}</dd>
          </div>
          <div>
            <dt>Productos</dt>
            <dd>
              {cantidad} {cantidad === 1 ? 'unidad' : 'unidades'}
            </dd>
          </div>
          {venta.descuento > 0 && (
            <div>
              <dt>Descuento</dt>
              <dd>− {formatPrecio(venta.descuento)}</dd>
            </div>
          )}
          <div>
            <dt>Total</dt>
            <dd className={styles.total}>{formatPrecio(venta.total)}</dd>
          </div>
        </dl>

        <p className="note">Pedido {venta.codigo}</p>
      </article>
    </li>
  );
}
