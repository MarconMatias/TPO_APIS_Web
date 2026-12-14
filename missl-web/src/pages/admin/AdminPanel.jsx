import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { EliminarDialog } from '../../components/admin/EliminarDialog';
import { ProductoDialog } from '../../components/admin/ProductoDialog';
import { PromocionDialog } from '../../components/admin/PromocionDialog';
import { VentasAdmin } from '../../components/admin/VentasAdmin';
import { Cargando, ErrorDeCarga } from '../../components/ui/Carga';
import { PageHeader } from '../../components/ui/PageHeader';
import { API_BASE_URL } from '../../config';
import { CATEGORIAS } from '../../constants/negocio';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { useAuthStore } from '../../store/authStore';
import { useToastStore } from '../../store/toastStore';
import { formatPrecio } from '../../util/precio';
import { filtrar } from '../../util/validacion';
import styles from './AdminPanel.module.scss';

const SECCIONES = {
  productos: {
    titulo: 'Productos',
    bajada: 'Consultá el detalle, cargá, modificá, promocioná o eliminá los productos publicados en el catálogo.',
  },
  ventas: {
    titulo: 'Ventas',
    bajada: 'Revisá los comprobantes de transferencia, aprobá o rechazá los pagos y marcá las entregas.',
  },
};

/** /admin (solo cuentas admin): ABM de productos y promociones, y gestión de ventas y comprobantes. */
export function AdminPanel() {
  const [seccion, setSeccion] = useState('productos');
  useDocumentTitle(`Administración de ${SECCIONES[seccion].titulo.toLowerCase()}`);
  const navigate = useNavigate();
  const token = useAuthStore((s) => s.token);
  const email = useAuthStore((s) => s.cliente?.email);
  const salir = useAuthStore((s) => s.salir);
  const mostrarAviso = useToastStore((s) => s.mostrar);

  // Cada fila: { producto, promocion } (ProductoAdminDTO + su PromocionAdminDTO, dos endpoints del backend).
  const [filas, setFilas] = useState(null);
  const [error, setError] = useState(false);
  const [recarga, setRecarga] = useState(0);
  const recargar = () => {
    setError(false);
    setRecarga((n) => n + 1);
  };

  const [busqueda, setBusqueda] = useState('');
  // Producto en edición: un ProductoAdmin, 'nuevo' (alta) o null (cerrado).
  const [editando, setEditando] = useState(null);
  const [promocionando, setPromocionando] = useState(null);
  const [borrando, setBorrando] = useState(null);

  useEffect(() => {
    const headers = { Authorization: `Bearer ${token}` };
    const pedir = (path) =>
      fetch(`${API_BASE_URL}${path}`, { headers }).then((res) => {
        if (!res.ok) {
          const error = new Error('Error HTTP ' + res.status);
          error.status = res.status;
          throw error;
        }
        return res.json();
      });

    // GET /admin/productos y GET /admin/productos/promociones en paralelo.
    Promise.all([pedir('/admin/productos'), pedir('/admin/productos/promociones')])
      .then(([productos, promociones]) =>
        setFilas(
          productos.map((producto) => ({
            producto,
            promocion: promociones.find((p) => p.id === producto.id) ?? null,
          })),
        ),
      )
      .catch((err) => {
        // 401: el JWT de administrador venció (15 minutos). Al cerrar la sesión, la ruta protegida vuelve al login.
        if (err.status === 401) {
          salir();
          mostrarAviso('Tu sesión expiró. Volvé a ingresar para continuar.');
          return;
        }
        console.error('Fallo al cargar los productos:', err);
        setError(true);
      });
  }, [token, salir, mostrarAviso, recarga]);

  const todas = filas ?? [];
  const texto = busqueda.trim().toLowerCase();
  const filtradas = texto
    ? todas.filter(({ producto: p }) => `${p.nombre} ${p.marca} ${p.sku}`.toLowerCase().includes(texto))
    : todas;

  const cerrarSesion = () => {
    salir();
    mostrarAviso('Cerraste sesión');
    navigate('/');
  };

  return (
    <>
      <PageHeader
        id="h-admin"
        eyebrow="MISSL · Administración"
        titulo={SECCIONES[seccion].titulo}
        bajada={SECCIONES[seccion].bajada}
      >
        <p className={styles.sesion}>
          Sesión: <strong>{email}</strong>
          <button type="button" className="link-btn" onClick={cerrarSesion}>Cerrar sesión</button>
        </p>
        <nav className={styles.tabs} aria-label="Secciones del panel">
          {Object.entries(SECCIONES).map(([clave, { titulo }]) => (
            <button key={clave} type="button" aria-pressed={seccion === clave} onClick={() => setSeccion(clave)}>
              {titulo}
            </button>
          ))}
        </nav>
      </PageHeader>

      {seccion === 'ventas' ? (
        <VentasAdmin />
      ) : error ? (
        <ErrorDeCarga onReintentar={recargar} titulo="No pudimos cargar los productos" />
      ) : !filas ? (
        <Cargando texto="Cargando productos…" />
      ) : (
        <section className={`${styles.admin} band`} aria-label="Listado de productos">
          <header className={styles.bar}>
            <form role="search" className={styles.buscar} onSubmit={(e) => e.preventDefault()}>
              <label htmlFor="admin-buscar" className="sr-only">Buscar productos</label>
              <input
                id="admin-buscar"
                type="search"
                className="select"
                placeholder="Buscar por nombre, marca o código"
                value={busqueda}
                onChange={(e) => setBusqueda(filtrar.busqueda(e.target.value))}
                maxLength={80}
              />
            </form>
            <output className="num" aria-live="polite">
              {busqueda
                ? `${filtradas.length} de ${todas.length} productos`
                : `${todas.length} ${todas.length === 1 ? 'producto publicado' : 'productos publicados'}`}
            </output>
            <button type="button" className="btn" onClick={() => setEditando('nuevo')}>Nuevo producto</button>
          </header>

          <figure className="table-scroll">
            <table className={`${styles.tabla} num`}>
              <caption className="sr-only">Productos publicados en el catálogo</caption>
              <thead>
                <tr>
                  <th scope="col">Producto</th>
                  <th scope="col">Categoría</th>
                  <th scope="col">Precio</th>
                  <th scope="col">Disponibilidad</th>
                  <th scope="col">Promoción</th>
                  <th scope="col"><span className="sr-only">Acciones</span></th>
                </tr>
              </thead>
              <tbody>
                {filtradas.map(({ producto: p, promocion }) => (
                  <tr key={p.id}>
                    <th scope="row">
                      {p.nombre}
                      <small>{p.marca} · {p.sku}</small>
                    </th>
                    <td>{CATEGORIAS[p.categoria].label}</td>
                    <td>{formatPrecio(p.precio)}</td>
                    <td>
                      <span className={p.enStock ? 'badge solid' : 'badge'}>{p.enStock ? 'En stock' : 'Por encargo'}</span>
                    </td>
                    <td>
                      {promocion?.restanteMs != null ? `−${promocion.descuentoPct}%` : 'Sin descuento'}
                      <small>{p.esTendencia ? 'En tendencia' : '—'}</small>
                    </td>
                    <td className={styles.acciones}>
                      <Link to={`/producto/${p.id}`} className="mini-btn">
                        Ver<span className="sr-only"> detalle de {p.nombre}</span>
                      </Link>
                      <button type="button" className="mini-btn" onClick={() => setEditando(p)}>
                        Modificar<span className="sr-only"> {p.nombre}</span>
                      </button>
                      {promocion && (
                        <button type="button" className="mini-btn" onClick={() => setPromocionando(promocion)}>
                          Promoción<span className="sr-only"> de {p.nombre}</span>
                        </button>
                      )}
                      <button type="button" className="mini-btn danger" onClick={() => setBorrando(p)}>
                        Eliminar<span className="sr-only"> {p.nombre}</span>
                      </button>
                    </td>
                  </tr>
                ))}
                {filtradas.length === 0 && (
                  <tr>
                    <td colSpan={6} className={styles.vacio}>
                      {todas.length === 0 ? 'No hay productos publicados.' : `Ningún producto coincide con "${busqueda}".`}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </figure>
        </section>
      )}

      {editando && (
        <ProductoDialog
          producto={editando === 'nuevo' ? null : editando}
          existentes={todas.map((f) => f.producto)}
          onCerrar={() => setEditando(null)}
          onGuardado={recargar}
        />
      )}
      {promocionando && (
        <PromocionDialog promocion={promocionando} onCerrar={() => setPromocionando(null)} onGuardado={recargar} />
      )}
      {borrando && <EliminarDialog producto={borrando} onCerrar={() => setBorrando(null)} onEliminado={recargar} />}
    </>
  );
}
