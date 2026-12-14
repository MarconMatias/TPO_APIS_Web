import { useEffect, useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { PasosCompra } from '../components/cart/PasosCompra';
import { ResumenPedido } from '../components/cart/ResumenPedido';
import { Cargando, ErrorDeCarga } from '../components/ui/Carga';
import { EmptyState } from '../components/ui/EmptyState';
import { Field } from '../components/ui/Field';
import { FormAlert } from '../components/ui/FormAlert';
import { PageHeader } from '../components/ui/PageHeader';
import { API_BASE_URL, ERROR_CONEXION, ERROR_INESPERADO } from '../config';
import { MEDIOS_PAGO } from '../constants/negocio';
import { useDocumentTitle } from '../hooks/useDocumentTitle';
import { describirCambios, useStockCarrito } from '../hooks/useStockCarrito';
import { useAuthStore } from '../store/authStore';
import { useCartStore } from '../store/cartStore';
import { useCheckoutStore } from '../store/checkoutStore';
import { useOrderStore } from '../store/orderStore';
import { useToastStore } from '../store/toastStore';
import { armarLineas, calcularTotales, formatPrecio } from '../util/precio';
import * as v from '../util/validacion';
import checkoutStyles from './Checkout.module.scss';
import styles from './Pago.module.scss';

/** Comprobante: mismos tipos y tamaño que acepta VentaService en missl-api. */
const TIPOS_COMPROBANTE = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'];
const MAX_MB_COMPROBANTE = 5;

const TITULOS = {
  DEBITO: 'Pagá con tu tarjeta de débito',
  TRANSFERENCIA: 'Pagá por transferencia',
  MERCADOPAGO: 'Pagá con Mercado Pago',
};

/**
 * Paso 3 de la compra (/checkout/pago): pide lo propio del medio elegido en el paso de envío.
 * - Débito: formulario de tarjeta (número, titular, vencimiento y código).
 * - Transferencia: CBU y alias de MISSL + comprobante adjunto (POST /ventas multipart).
 * - Mercado Pago: confirmación directa.
 * Justo antes de enviar se vuelve a validar el stock contra la base.
 */
export function Pago() {
  const navigate = useNavigate();
  const envio = useCheckoutStore((s) => s.envio);
  const limpiarCheckout = useCheckoutStore((s) => s.limpiar);
  const items = useCartStore((s) => s.items);
  const conservarSolo = useCartStore((s) => s.conservarSolo);
  const vaciarCarrito = useCartStore((s) => s.vaciar);
  const token = useAuthStore((s) => s.token);
  const cliente = useAuthStore((s) => s.cliente);
  const actualizarCliente = useAuthStore((s) => s.actualizarCliente);
  const salir = useAuthStore((s) => s.salir);
  const guardarPedido = useOrderStore((s) => s.guardarPedido);
  const mostrarAviso = useToastStore((s) => s.mostrar);
  useDocumentTitle(envio ? TITULOS[envio.medioPago] : 'Pago');

  const [productos, setProductos] = useState(null);
  const [errorCarga, setErrorCarga] = useState(false);
  const [recarga, setRecarga] = useState(0);
  const { verificar } = useStockCarrito(productos);

  const [enviando, setEnviando] = useState(false);
  const [errorGeneral, setErrorGeneral] = useState(null);
  // Tras una compra exitosa se vacían el carrito y el envío: esto evita que la vista redirija o muestre
  // "carrito vacío" en el instante previo a llegar a /confirmacion.
  const [completado, setCompletado] = useState(false);

  useEffect(() => {
    fetch(`${API_BASE_URL}/productos`)
      .then((res) => {
        if (!res.ok) throw new Error('Error HTTP ' + res.status);
        return res.json();
      })
      .then((datos) => {
        setProductos(datos);
        conservarSolo(datos.map((p) => p.id));
      })
      .catch((err) => {
        console.error('Fallo al cargar el pedido:', err);
        setErrorCarga(true);
      });
  }, [conservarSolo, recarga]);

  if (completado) return null;
  // Sin los datos de envío (entrada directa por URL) se vuelve al paso anterior.
  if (!envio) return <Navigate to="/checkout" replace />;
  if (items.length === 0 || !cliente) {
    return (
      <EmptyState nivel="h1" titulo="No hay productos para pagar" texto="Tu carrito está vacío. Agregá productos para iniciar la compra.">
        <Link to="/catalogo" className="btn">Ver catálogo</Link>
      </EmptyState>
    );
  }

  const lineas = armarLineas(items, productos ?? []);
  const totales = calcularTotales(lineas, cliente);
  const domicilio = `${envio.direccion}, ${envio.localidad}`;

  /** POST /ventas. `extra`: { tarjeta } para débito o { comprobante: File } para transferencia. */
  const confirmar = async ({ tarjeta, comprobante } = {}) => {
    if (enviando) return;
    setEnviando(true);
    setErrorGeneral(null);
    try {
      // Última validación de stock antes de cobrar: si cambió, se ajusta el carrito y no se envía el pago.
      const cambios = await verificar();
      if (cambios.length > 0) {
        setErrorGeneral(`${describirCambios(cambios, productos)} No se realizó ningún cobro: revisá el resumen y confirmá de nuevo.`);
        return;
      }

      const venta = {
        items: lineas.map((l) => ({ productoId: l.productoId, talle: l.talle, cantidad: l.cantidad })),
        medioPago: envio.medioPago,
        domicilio,
        telefono: envio.telefono,
        ...(tarjeta ? { tarjeta } : {}),
      };

      let peticion;
      if (comprobante) {
        // Transferencia: multipart con la parte "venta" (JSON) y el archivo "comprobante".
        const form = new FormData();
        form.append('venta', new Blob([JSON.stringify(venta)], { type: 'application/json' }));
        form.append('comprobante', comprobante);
        peticion = { method: 'POST', headers: { Authorization: `Bearer ${token}` }, body: form };
      } else {
        peticion = {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
          body: JSON.stringify(venta),
        };
      }

      const res = await fetch(`${API_BASE_URL}/ventas`, peticion);
      const datos = await res.json().catch(() => null);

      if (res.status === 401) {
        salir();
        mostrarAviso('Tu sesión expiró. Volvé a ingresar para continuar.');
        return;
      }
      if (!res.ok) throw new Error(datos?.mensajes?.join(' ') || ERROR_INESPERADO);

      // La confirmación no devuelve los ítems: se guardan tal como se vieron en el checkout.
      guardarPedido({
        confirmacion: datos,
        lineas: lineas.map((l) => ({ nombre: l.producto.nombre, talle: l.talle, cantidad: l.cantidad })),
        domicilio,
      });
      setCompletado(true);
      vaciarCarrito();
      limpiarCheckout();
      navigate('/confirmacion', { replace: true });

      // El backend marcó el descuento de bienvenida como usado: se actualiza la cuenta en segundo plano.
      fetch(`${API_BASE_URL}/auth/me`, { headers: { Authorization: `Bearer ${token}` } })
        .then((r) => (r.ok ? r.json() : null))
        .then((perfil) => perfil && actualizarCliente(perfil))
        .catch(() => {});
    } catch (err) {
      setErrorGeneral(err instanceof TypeError ? ERROR_CONEXION : err.message);
    } finally {
      setEnviando(false);
    }
  };

  const formulario = () => {
    const comun = { total: totales.total, enviando, errorGeneral, onConfirmar: confirmar };
    if (envio.medioPago === 'DEBITO') return <FormTarjeta {...comun} />;
    if (envio.medioPago === 'TRANSFERENCIA') return <FormTransferencia {...comun} token={token} />;
    return <FormMercadoPago {...comun} />;
  };

  return (
    <>
      <PageHeader id="h-pago" eyebrow={`MISSL · ${MEDIOS_PAGO[envio.medioPago].label}`} titulo={TITULOS[envio.medioPago]}>
        <PasosCompra actual="pago" />
      </PageHeader>

      {errorCarga ? (
        <ErrorDeCarga
          onReintentar={() => {
            setErrorCarga(false);
            setRecarga((n) => n + 1);
          }}
          titulo="No pudimos cargar tu pedido" />
      ) : !productos ? (
        <Cargando texto="Preparando tu pedido…" />
      ) : (
        <section className={`${checkoutStyles.layout} band`} aria-label="Pago de la compra">
          <section className={checkoutStyles.form} aria-label="Datos del pago">
            {formulario()}
            <p className="note">
              Enviamos a {domicilio} · Tel. {envio.telefono} ·{' '}
              <Link to="/checkout">Cambiar envío o medio de pago</Link>
            </p>
            <p className="note">
              El importe final lo confirma el sistema al procesar el pago. Al confirmar aceptás los{' '}
              <Link to="/terminos" target="_blank">
                términos y condiciones<span className="sr-only"> (abre en otra pestaña)</span>
              </Link>
              .
            </p>
          </section>

          <ResumenPedido lineas={lineas} totales={totales} cliente={cliente} conItems />
        </section>
      )}
    </>
  );
}

/** Número agrupado de a 4 para leerlo mejor (el estado guarda solo dígitos). */
const agrupar = (digitos) => digitos.replace(/(\d{4})(?=\d)/g, '$1 ');

function FormTarjeta({ total, enviando, errorGeneral, onConfirmar }) {
  const [numero, setNumero] = useState('');
  const [titular, setTitular] = useState('');
  const [vencimiento, setVencimiento] = useState('');
  const [codigo, setCodigo] = useState('');
  const [intentoEnvio, setIntentoEnvio] = useState(false);

  const errores = v.limpiarErrores({
    numero: v.numeroTarjeta(numero),
    titular: v.titularTarjeta(titular),
    vencimiento: v.vencimientoTarjeta(vencimiento),
    codigo: v.cvv(codigo),
  });
  const visibles = intentoEnvio ? errores : {};

  const cambiarVencimiento = (valor) => {
    // Se tipean solo números; la barra se agrega sola (MM/AA).
    const d = v.soloDigitos(valor, 4);
    setVencimiento(d.length > 2 ? `${d.slice(0, 2)}/${d.slice(2)}` : d);
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    setIntentoEnvio(true);
    if (Object.keys(errores).length > 0) {
      v.enfocarPrimerError('tarjeta', errores);
      return;
    }
    onConfirmar({ tarjeta: { numero, titular: titular.trim(), vencimiento, cvv: codigo } });
  };

  return (
    <form onSubmit={handleSubmit} noValidate aria-busy={enviando} className={styles.form}>
      <fieldset disabled={enviando}>
        <legend>Datos de la tarjeta</legend>
        <Field id="tarjeta-numero" label="Número de la tarjeta" error={visibles.numero}>
          <input
            id="tarjeta-numero"
            name="numero"
            value={agrupar(numero)}
            onChange={(e) => setNumero(v.soloDigitos(e.target.value, 19))}
            aria-invalid={visibles.numero ? true : undefined}
            aria-describedby="tarjeta-numero-msg"
            inputMode="numeric"
            autoComplete="cc-number"
            placeholder="4509 9535 6623 3704"
            maxLength={23}
            required
          />
        </Field>
        <Field id="tarjeta-titular" label="Nombre del titular" error={visibles.titular} ayuda="Como figura en la tarjeta.">
          <input
            id="tarjeta-titular"
            name="titular"
            value={titular}
            onChange={(e) => setTitular(v.filtrar.nombre(e.target.value).toUpperCase())}
            aria-invalid={visibles.titular ? true : undefined}
            aria-describedby="tarjeta-titular-msg"
            autoComplete="cc-name"
            placeholder="CAMILA DUARTE"
            maxLength={80}
            required
          />
        </Field>
        <div className={styles.fila}>
          <Field id="tarjeta-vencimiento" label="Vencimiento" error={visibles.vencimiento}>
            <input
              id="tarjeta-vencimiento"
              name="vencimiento"
              value={vencimiento}
              onChange={(e) => cambiarVencimiento(e.target.value)}
              aria-invalid={visibles.vencimiento ? true : undefined}
              aria-describedby="tarjeta-vencimiento-msg"
              inputMode="numeric"
              autoComplete="cc-exp"
              placeholder="MM/AA"
              maxLength={5}
              required
            />
          </Field>
          <Field id="tarjeta-codigo" label="Código de seguridad" error={visibles.codigo} ayuda="3 o 4 dígitos al dorso.">
            <input
              id="tarjeta-codigo"
              name="codigo"
              value={codigo}
              onChange={(e) => setCodigo(v.soloDigitos(e.target.value, 4))}
              aria-invalid={visibles.codigo ? true : undefined}
              aria-describedby="tarjeta-codigo-msg"
              type="password"
              inputMode="numeric"
              autoComplete="cc-csc"
              maxLength={4}
              required
            />
          </Field>
        </div>
      </fieldset>

      <p className="note">
        Pago simulado. Tarjeta de prueba aprobada: 4509 9535 6623 3704 · rechazada: 4000 0000 0000 0002 (cualquier
        vencimiento futuro y código). No guardamos el número ni el código: solo los últimos 4 dígitos.
      </p>

      <FormAlert cantidadErrores={Object.keys(visibles).length} errorGeneral={errorGeneral} />

      <button type="submit" className="btn block" disabled={enviando} aria-busy={enviando}>
        {enviando ? 'Procesando pago…' : `Pagar ${formatPrecio(total)}`}
      </button>
    </form>
  );
}

function FormTransferencia({ total, enviando, errorGeneral, onConfirmar, token }) {
  const mostrarAviso = useToastStore((s) => s.mostrar);
  const [cuenta, setCuenta] = useState(null);
  const [errorCuenta, setErrorCuenta] = useState(false);
  const [recarga, setRecarga] = useState(0);
  const [archivo, setArchivo] = useState(null);
  const [intentoEnvio, setIntentoEnvio] = useState(false);

  // GET /ventas/datos-transferencia: CBU y alias de MISSL.
  useEffect(() => {
    fetch(`${API_BASE_URL}/ventas/datos-transferencia`, { headers: { Authorization: `Bearer ${token}` } })
      .then((res) => {
        if (!res.ok) throw new Error('Error HTTP ' + res.status);
        return res.json();
      })
      .then(setCuenta)
      .catch((err) => {
        console.error('Fallo al cargar los datos de transferencia:', err);
        setErrorCuenta(true);
      });
  }, [token, recarga]);

  const errorArchivo = !archivo
    ? 'Adjuntá el comprobante de la transferencia.'
    : !TIPOS_COMPROBANTE.includes(archivo.type)
      ? 'El comprobante tiene que ser una imagen (JPG, PNG o WEBP) o un PDF.'
      : archivo.size > MAX_MB_COMPROBANTE * 1024 * 1024
        ? `El comprobante no puede superar los ${MAX_MB_COMPROBANTE} MB.`
        : null;
  const visibles = intentoEnvio && errorArchivo ? { comprobante: errorArchivo } : {};

  const copiar = async (texto, que) => {
    try {
      await navigator.clipboard.writeText(texto);
      mostrarAviso(`${que} copiado`);
    } catch {
      mostrarAviso(`No pudimos copiar el ${que.toLowerCase()}. Seleccionalo y copialo a mano.`);
    }
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    setIntentoEnvio(true);
    if (errorArchivo) {
      document.getElementById('transferencia-comprobante')?.focus();
      return;
    }
    onConfirmar({ comprobante: archivo });
  };

  if (errorCuenta) {
    return (
      <ErrorDeCarga
        onReintentar={() => {
          setErrorCuenta(false);
          setRecarga((n) => n + 1);
        }}
        titulo="No pudimos cargar los datos para transferir" />
    );
  }
  if (!cuenta) return <Cargando texto="Cargando los datos de la cuenta…" />;

  return (
    <form onSubmit={handleSubmit} noValidate aria-busy={enviando} className={styles.form}>
      <fieldset disabled={enviando}>
        <legend>1. Transferí el importe exacto</legend>
        <dl className={`${styles.cuenta} num`}>
          <dt>Importe</dt>
          <dd><strong>{formatPrecio(total)}</strong></dd>
          <dt>CBU</dt>
          <dd>
            <span>{cuenta.cbu}</span>
            <button type="button" className="link-btn" onClick={() => copiar(cuenta.cbu, 'CBU')}>
              Copiar<span className="sr-only"> CBU</span>
            </button>
          </dd>
          <dt>Alias</dt>
          <dd>
            <span>{cuenta.alias}</span>
            <button type="button" className="link-btn" onClick={() => copiar(cuenta.alias, 'Alias')}>
              Copiar<span className="sr-only"> alias</span>
            </button>
          </dd>
          <dt>Titular</dt>
          <dd>{cuenta.titular}</dd>
          <dt>CUIT</dt>
          <dd>{cuenta.cuit}</dd>
          <dt>Banco</dt>
          <dd>{cuenta.banco}</dd>
        </dl>
      </fieldset>

      <fieldset disabled={enviando}>
        <legend>2. Adjuntá el comprobante</legend>
        <Field
          id="transferencia-comprobante"
          label="Comprobante de la transferencia"
          error={visibles.comprobante}
          ayuda={archivo ? `Archivo elegido: ${archivo.name}` : `Imagen (JPG, PNG, WEBP) o PDF de hasta ${MAX_MB_COMPROBANTE} MB.`}
        >
          <input
            id="transferencia-comprobante"
            name="comprobante"
            type="file"
            accept={TIPOS_COMPROBANTE.join(',')}
            onChange={(e) => setArchivo(e.target.files?.[0] ?? null)}
            aria-invalid={visibles.comprobante ? true : undefined}
            aria-describedby="transferencia-comprobante-msg"
            required
          />
        </Field>
        <p className="note">Verificamos la acreditación en hasta 24 h hábiles y te avisamos por email.</p>
      </fieldset>

      <FormAlert cantidadErrores={Object.keys(visibles).length} errorGeneral={errorGeneral} />

      <button type="submit" className="btn block" disabled={enviando} aria-busy={enviando}>
        {enviando ? 'Enviando comprobante…' : 'Enviar comprobante y confirmar compra'}
      </button>
    </form>
  );
}

function FormMercadoPago({ total, enviando, errorGeneral, onConfirmar }) {
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        onConfirmar();
      }}
      aria-busy={enviando}
      className={styles.form}
    >
      <fieldset disabled={enviando}>
        <legend>Mercado Pago</legend>
        <p>
          El cobro se hace con el dinero en cuenta o el débito vinculado a tu cuenta de Mercado Pago y se acredita en el
          momento (pago simulado).
        </p>
      </fieldset>

      <FormAlert cantidadErrores={0} errorGeneral={errorGeneral} />

      <button type="submit" className="btn block" disabled={enviando} aria-busy={enviando}>
        {enviando ? 'Procesando pago…' : `Pagar ${formatPrecio(total)} con Mercado Pago`}
      </button>
    </form>
  );
}
