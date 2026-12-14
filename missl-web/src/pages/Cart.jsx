import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ResumenPedido } from '../components/cart/ResumenPedido';
import { Cargando, ErrorDeCarga } from '../components/ui/Carga';
import { EmptyState } from '../components/ui/EmptyState';
import { ImagePlaceholder } from '../components/ui/ImagePlaceholder';
import { PageHeader } from '../components/ui/PageHeader';
import { API_BASE_URL } from '../config';
import { useDocumentTitle } from '../hooks/useDocumentTitle';
import { useStockCarrito } from '../hooks/useStockCarrito';
import { maximoPermitido } from '../util/stock';
import { useAuthStore } from '../store/authStore';
import { useCartStore } from '../store/cartStore';
import { useToastStore } from '../store/toastStore';
import { armarLineas, calcularTotales, entregaCorta, formatPrecio } from '../util/precio';
import styles from './Cart.module.scss';

export function Cart() {
  useDocumentTitle('Carrito');
  const navigate = useNavigate();
  const mostrarAviso = useToastStore((s) => s.mostrar);
  const items = useCartStore((s) => s.items);
  const conservarSolo = useCartStore((s) => s.conservarSolo);
  const cliente = useAuthStore((s) => s.cliente);

  const [productos, setProductos] = useState(null);
  const [error, setError] = useState(false);
  const [recarga, setRecarga] = useState(0);

  // GET /productos: los ítems guardados (id + talle) se combinan con los precios y promociones vigentes.
  useEffect(() => {
    fetch(`${API_BASE_URL}/productos`)
      .then((res) => {
        if (!res.ok) throw new Error('Error HTTP ' + res.status);
        return res.json();
      })
      .then((datos) => {
        setProductos(datos);
        // Los productos dados de baja se quitan del carrito.
        conservarSolo(datos.map((p) => p.id));
      })
      .catch((err) => {
        console.error('Fallo al actualizar los precios del carrito:', err);
        setError(true);
      });
  }, [conservarSolo, recarga]);

  // Validación continua contra el stock de la base: ajusta cantidades y limita los botones "+".
  const { stock, error: errorStock } = useStockCarrito(productos);

  const lineas = armarLineas(items, productos ?? []);
  const totales = calcularTotales(lineas, cliente);

  const iniciarCompra = () => {
    if (!stock) {
      mostrarAviso('Estamos verificando el stock, probá de nuevo en un instante');
      return;
    }
    if (!cliente) {
      mostrarAviso('Necesitás una cuenta antes de iniciar la compra');
      navigate('/cuenta?volver=/checkout');
      return;
    }
    navigate('/checkout');
  };

  const contenido = () => {
    if (items.length === 0) {
      return (
        <EmptyState titulo="Tu carrito está vacío." texto="Explorá el catálogo o mirá lo que tenemos para entrega inmediata.">
          <Link to="/catalogo" className="btn">Ver catálogo</Link>
          <Link to="/entrega-inmediata" className="btn ghost">Entrega inmediata</Link>
        </EmptyState>
      );
    }
    if (error) {
      return (
        <ErrorDeCarga
          onReintentar={() => {
            setError(false);
            setRecarga((n) => n + 1);
          }}
          titulo="No pudimos actualizar los precios del carrito" />
      );
    }
    if (!productos) return <Cargando texto="Actualizando precios…" />;

    return (
      <section className={`${styles.layout} band`} aria-label="Detalle de la compra">
        <section aria-labelledby="h-items">
          <h2 id="h-items" className="sr-only">Productos en el carrito</h2>
          <ul>
            {lineas.map((linea) => (
              <li key={`${linea.productoId}-${linea.talle}`}>
                <LineaItem linea={linea} maximo={stock ? maximoPermitido(stock, linea.productoId, linea.talle) : null} />
              </li>
            ))}
          </ul>
          {errorStock && (
            <p className="form-error" role="alert">
              No pudimos verificar el stock en este momento. Lo volvemos a validar antes de pagar.
            </p>
          )}
        </section>

        <ResumenPedido lineas={lineas} totales={totales} cliente={cliente}>
          <button type="button" className="btn block" onClick={iniciarCompra} aria-disabled={!stock}>
            {cliente ? 'Continuar al pago' : 'Iniciar compra'}
          </button>
        </ResumenPedido>
      </section>
    );
  };

  return (
    <>
      <PageHeader id="h-carrito" eyebrow="MISSL · Tu compra" titulo="Carrito" />
      {contenido()}
    </>
  );
}

/** `maximo`: unidades permitidas según el stock vigente (null mientras se consulta). */
function LineaItem({ linea, maximo }) {
  const incrementar = useCartStore((s) => s.incrementar);
  const decrementar = useCartStore((s) => s.decrementar);
  const quitar = useCartStore((s) => s.quitar);
  const mostrarAviso = useToastStore((s) => s.mostrar);
  const { producto, cantidad, talle, index } = linea;
  const enMinimo = cantidad <= 1;
  const enMaximo = maximo === null || cantidad >= maximo;

  const sumar = () => {
    if (maximo === null) return;
    if (!incrementar(index, maximo)) {
      mostrarAviso(
        `No hay más stock de ${producto.nombre} talle ${talle}: ${maximo === 1 ? 'queda 1 unidad' : `quedan ${maximo} unidades`}.`,
      );
    }
  };

  return (
    <article className={styles.line}>
      <ImagePlaceholder texto="Foto" decorativa className={styles.foto} imagenUrl={producto.imagenUrl} />
      <hgroup>
        <p className={`eyebrow ${styles.marca}`}>{producto.marca}</p>
        <h3>
          <Link to={`/producto/${producto.id}`}>{producto.nombre}</Link>
        </h3>
        <p className={styles.sub}>
          Talle {talle} · {entregaCorta(producto)}
        </p>
        {maximo !== null && cantidad >= maximo && (
          <p className={styles.sub} role="status">
            {`Máximo disponible: ${maximo}`}
          </p>
        )}
      </hgroup>

      <p className={styles.qty} role="group" aria-label={`Cantidad de ${producto.nombre}`}>
        {/* aria-disabled (no disabled) para que el foco no se pierda al llegar a 1. */}
        <button
          type="button"
          aria-label={`Restar una unidad de ${producto.nombre}`}
          aria-disabled={enMinimo}
          onClick={() => !enMinimo && decrementar(index)}
        >
          −
        </button>
        <output className="num" aria-live="polite">{cantidad}</output>
        <button type="button" aria-label={`Sumar una unidad de ${producto.nombre}`} aria-disabled={enMaximo} onClick={sumar}>
          +
        </button>
      </p>

      <p className={styles.precio}>
        <data className="num" value={Math.round(linea.subtotal)}>{formatPrecio(linea.subtotal)}</data>
        <button
          type="button"
          className="link-btn"
          onClick={() => {
            quitar(index);
            mostrarAviso(`${producto.nombre} (talle ${talle}) se quitó del carrito`);
          }}
        >
          Quitar<span className="sr-only"> {producto.nombre} talle {talle}</span>
        </button>
      </p>
    </article>
  );
}
