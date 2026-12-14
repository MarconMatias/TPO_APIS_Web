import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { CuentaRegresiva } from '../components/product/CuentaRegresiva';
import { Precios } from '../components/product/Precios';
import { ProductGrid } from '../components/product/ProductGrid';
import { TablaTalles } from '../components/product/TablaTalles';
import { Cargando, ErrorDeCarga } from '../components/ui/Carga';
import { EmptyState } from '../components/ui/EmptyState';
import { ImagePlaceholder } from '../components/ui/ImagePlaceholder';
import { Seccion } from '../components/ui/Seccion';
import { API_BASE_URL } from '../config';
import { CATEGORIAS } from '../constants/negocio';
import { useDocumentTitle } from '../hooks/useDocumentTitle';
import { useAuthStore } from '../store/authStore';
import { useCartStore } from '../store/cartStore';
import { useToastStore } from '../store/toastStore';
import { consultarStock, maximoPermitido } from '../util/stock';
import styles from './ProductDetail.module.scss';

/** /producto/:id → GET /productos/{id} ({ producto, descripcion, imagenes, talles, sugeridos }). */
export function ProductDetail() {
  const { id: param } = useParams();
  const id = Number(param);
  const idValido = Number.isInteger(id) && id > 0;

  const [detalle, setDetalle] = useState(null);
  const [noEncontrado, setNoEncontrado] = useState(false);
  const [error, setError] = useState(false);
  const [recarga, setRecarga] = useState(0);

  useEffect(() => {
    if (!idValido) return;
    // Si se pasa a otro producto antes de que responda, la respuesta vieja se descarta.
    let vigente = true;
    // Mientras llega el producto nuevo (al tocar un sugerido) no se muestra el anterior.
    // oxlint-disable-next-line react/set-state-in-effect
    setDetalle(null);
    setNoEncontrado(false);
    setError(false);
    fetch(`${API_BASE_URL}/productos/${id}`)
      .then((res) => {
        if (res.status === 404 || res.status === 400) {
          if (vigente) setNoEncontrado(true);
          return null;
        }
        if (!res.ok) throw new Error('Error HTTP ' + res.status);
        return res.json();
      })
      .then((datos) => {
        if (vigente) setDetalle(datos);
      })
      .catch((err) => {
        console.error('Fallo al cargar el producto:', err);
        if (vigente) setError(true);
      });
    return () => {
      vigente = false;
    };
  }, [id, idValido, recarga]);

  useDocumentTitle(detalle ? `${detalle.producto.marca} ${detalle.producto.nombre}` : 'Producto');

  if (!idValido || noEncontrado) {
    return (
      <EmptyState nivel="h1" titulo="No encontramos este producto" texto="Puede que se haya dado de baja o que el enlace esté incompleto.">
        <Link to="/catalogo" className="btn">Ver catálogo</Link>
      </EmptyState>
    );
  }
  if (error) return <ErrorDeCarga onReintentar={() => setRecarga((n) => n + 1)} titulo="No pudimos cargar el producto" />;
  if (!detalle) return <Cargando texto="Cargando producto…" />;

  // key: al pasar a otro producto se reinicia el talle y la foto elegidos.
  return <FichaProducto key={detalle.producto.id} detalle={detalle} />;
}

function FichaProducto({ detalle }) {
  const { producto, descripcion, talles, sugeridos } = detalle;
  // Galería: portada ("Frente") + vistas extra cargadas en la base (Detalle, Perfil, Caja…).
  // Sin imágenes queda el lugar reservado con el nombre del producto.
  const imagenes = detalle.imagenes?.length > 0 ? detalle.imagenes : [{ vista: 'Frente', url: producto.imagenUrl }];
  const navigate = useNavigate();
  const agregar = useCartStore((s) => s.agregar);
  const cliente = useAuthStore((s) => s.cliente);
  const mostrarAviso = useToastStore((s) => s.mostrar);

  /** Un talle sin unidades solo se bloquea si el producto es de entrega inmediata (por encargo se pide al proveedor). */
  const disponible = (stockUnidades) => !producto.enStock || stockUnidades > 0;
  const tallesDisponibles = talles.filter((t) => disponible(t.stockUnidades));

  const [talle, setTalle] = useState(talles.length === 1 && tallesDisponibles.length === 1 ? talles[0].talle : null);
  const [faltaTalle, setFaltaTalle] = useState(false);
  const [vista, setVista] = useState(imagenes[0].vista);
  const actual = imagenes.find((img) => img.vista === vista) ?? imagenes[0];
  const primerTalleRef = useRef(null);

  const [verificando, setVerificando] = useState(false);

  /**
   * Consulta el stock vigente en la base (GET /productos/stock) y suma una unidad solo si alcanza,
   * teniendo en cuenta lo que ya hay en el carrito. Devuelve false (y avisa) si no se pudo.
   */
  const agregarAlCarrito = async () => {
    if (!talle) {
      setFaltaTalle(true);
      primerTalleRef.current?.focus();
      return false;
    }
    setVerificando(true);
    try {
      const stock = await consultarStock([producto.id]);
      const maximo = maximoPermitido(stock, producto.id, talle);
      if (agregar(producto.id, talle, maximo)) return true;
      const enCarrito = useCartStore.getState().items.find((i) => i.productoId === producto.id && i.talle === talle)?.cantidad ?? 0;
      mostrarAviso(
        maximo === 0
          ? `El talle ${talle} se quedó sin stock.`
          : `${maximo === 1 ? 'Solo queda 1 unidad' : `Solo quedan ${maximo} unidades`} del talle ${talle} y ya tenés ${enCarrito} en el carrito.`,
        { label: 'Ver carrito', to: '/carrito' },
      );
      return false;
    } catch (err) {
      console.error('Fallo al verificar el stock:', err);
      mostrarAviso('No pudimos verificar el stock. Probá de nuevo.');
      return false;
    } finally {
      setVerificando(false);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (verificando) return;
    if (await agregarAlCarrito()) {
      mostrarAviso(`${producto.nombre} · talle ${talle} agregado al carrito`, { label: 'Ver carrito', to: '/carrito' });
    }
  };

  const comprarAhora = async () => {
    if (verificando || !(await agregarAlCarrito())) return;
    if (cliente) {
      navigate('/checkout');
    } else {
      mostrarAviso('Creá tu cuenta o ingresá para finalizar la compra');
      navigate('/cuenta?volver=/checkout');
    }
  };

  const mensajeTalle = talle
    ? `Talle ${talle} seleccionado`
    : tallesDisponibles.length === 0
      ? 'Sin stock por el momento'
      : faltaTalle
        ? 'Elegí un talle para agregar al carrito'
        : 'Elegí un talle para continuar';

  return (
    <>
      <nav className="band" aria-label="Ruta de navegación">
        <ol className={styles.crumb}>
          <li><Link to="/">Inicio</Link></li>
          <li><Link to={`/catalogo/${CATEGORIAS[producto.categoria].slug}`}>{CATEGORIAS[producto.categoria].label}</Link></li>
          <li aria-current="page">{producto.nombre}</li>
        </ol>
      </nav>

      <article className={`${styles.pdp} band`} aria-labelledby="pdp-nombre">
        <section className={styles.gallery} aria-label="Fotos del producto">
          <ImagePlaceholder
            texto={`Foto ${actual.vista.toLowerCase()} · ${producto.nombre}`}
            className={styles.principal}
            imagenUrl={actual.url}
          />
          {imagenes.length > 1 && (
            <ul className={styles.thumbs}>
              {imagenes.map((img) => (
                <li key={img.vista}>
                  <button
                    type="button"
                    className={styles.thumb}
                    aria-pressed={actual.vista === img.vista}
                    onClick={() => setVista(img.vista)}
                  >
                    {img.url && <img src={img.url} alt="" loading="lazy" />}
                    <span aria-hidden="true">{img.vista}</span>
                    <span className="sr-only">Ver foto: {img.vista.toLowerCase()}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className={styles.info} aria-label="Detalle del producto">
          <header>
            <hgroup>
              <p className="eyebrow">{producto.marca} · {producto.sku}</p>
              <h1 id="pdp-nombre">{producto.nombre}</h1>
            </hgroup>
            <Precios producto={producto} conBadge className={styles.precios} />
          </header>

          {producto.promoActiva && producto.promoRestanteMs !== null && (
            <p className={styles.promo}>
              <span>La promoción termina en</span> <CuentaRegresiva restanteMs={producto.promoRestanteMs} />
            </p>
          )}

          <p className={styles.delivery}>
            <span className={producto.enStock ? `${styles.dot} ${styles.ok}` : styles.dot} aria-hidden="true" />
            {producto.enStock ? (
              <span><strong>Entrega inmediata.</strong> Despacho en 24 a 72 h desde Buenos Aires.</span>
            ) : (
              <span><strong>Por encargo.</strong> Lo traemos para vos en 3 semanas.</span>
            )}
          </p>

          <form className={styles.buy} onSubmit={handleSubmit} noValidate>
            <fieldset>
              <legend className={styles.labelRow}>
                <span>Talle</span>
                <output className={faltaTalle && !talle ? styles.error : undefined}>{mensajeTalle}</output>
              </legend>
              <p className={styles.sizes}>
                {talles.map((t) => {
                  const hay = disponible(t.stockUnidades);
                  const esPrimero = t.talle === tallesDisponibles[0]?.talle;
                  return (
                    <button
                      key={t.talle}
                      ref={esPrimero ? primerTalleRef : undefined}
                      type="button"
                      className={styles.size}
                      aria-pressed={talle === t.talle}
                      disabled={!hay}
                      onClick={() => {
                        setTalle(t.talle);
                        setFaltaTalle(false);
                      }}
                    >
                      {t.talle}
                      {!hay && <span className="sr-only"> (sin stock)</span>}
                    </button>
                  );
                })}
              </p>
            </fieldset>
            <p className={styles.buyBtns}>
              <button type="submit" className="btn block" disabled={tallesDisponibles.length === 0} aria-busy={verificando}>
                {verificando ? 'Verificando stock…' : 'Agregar al carrito'}
              </button>
              <button type="button" className="btn ghost block" onClick={comprarAhora} disabled={tallesDisponibles.length === 0}>
                Comprar ahora
              </button>
            </p>
            <p className="note">Pagás con Mercado Pago, tarjeta de débito o transferencia. No aceptamos tarjetas de crédito.</p>
          </form>

          <p className={styles.desc}>{descripcion || 'Este producto todavía no tiene descripción.'}</p>

          <details className={styles.guia} open>
            <summary>Guía de talles</summary>
            <TablaTalles categoria={producto.categoria} />
          </details>
        </section>
      </article>

      {sugeridos.length > 0 && (
        <Seccion id="h-relacionados" titulo="También te puede gustar">
          <ProductGrid productos={sugeridos} />
        </Seccion>
      )}
    </>
  );
}
