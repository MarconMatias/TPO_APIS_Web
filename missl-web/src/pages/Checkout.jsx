import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { PasosCompra } from '../components/cart/PasosCompra';
import { ResumenPedido } from '../components/cart/ResumenPedido';
import { Cargando, ErrorDeCarga } from '../components/ui/Carga';
import { EmptyState } from '../components/ui/EmptyState';
import { Field } from '../components/ui/Field';
import { FormAlert } from '../components/ui/FormAlert';
import { PageHeader } from '../components/ui/PageHeader';
import { API_BASE_URL, ERROR_CONEXION } from '../config';
import { MEDIOS_PAGO } from '../constants/negocio';
import { useDocumentTitle } from '../hooks/useDocumentTitle';
import { describirCambios, useStockCarrito } from '../hooks/useStockCarrito';
import { useAuthStore } from '../store/authStore';
import { useCartStore } from '../store/cartStore';
import { useCheckoutStore } from '../store/checkoutStore';
import { armarLineas, calcularTotales } from '../util/precio';
import * as v from '../util/validacion';
import styles from './Checkout.module.scss';

const LISTA_MEDIOS = Object.keys(MEDIOS_PAGO);

/**
 * Paso 2 de la compra: datos de envío y elección del medio de pago. Ruta protegida por RequireAuth.
 * Al continuar se vuelve a validar el stock contra la base y se pasa a /checkout/pago, que pide
 * lo propio de cada medio (tarjeta, comprobante de transferencia…).
 */
export function Checkout() {
  useDocumentTitle('Envío');
  const navigate = useNavigate();
  const items = useCartStore((s) => s.items);
  const conservarSolo = useCartStore((s) => s.conservarSolo);
  const cliente = useAuthStore((s) => s.cliente);
  const envioGuardado = useCheckoutStore((s) => s.envio);
  const guardarEnvio = useCheckoutStore((s) => s.guardarEnvio);

  // Catálogo vigente para mostrar precios y promociones actualizados.
  const [productos, setProductos] = useState(null);
  const [errorCarga, setErrorCarga] = useState(false);
  const [recarga, setRecarga] = useState(0);
  const { verificar } = useStockCarrito(productos);

  // Campos del formulario (si vuelve desde el paso de pago, se completan con lo que ya había cargado).
  const [direccion, setDireccion] = useState(envioGuardado?.direccion ?? '');
  const [localidad, setLocalidad] = useState(envioGuardado?.localidad ?? '');
  const [telefono, setTelefono] = useState(envioGuardado?.telefono ?? '');
  const [pago, setPago] = useState(envioGuardado?.medioPago ?? 'MERCADOPAGO');

  // Estado del envío.
  const [intentoEnvio, setIntentoEnvio] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [errorGeneral, setErrorGeneral] = useState(null);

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

  const lineas = armarLineas(items, productos ?? []);
  const totales = calcularTotales(lineas, cliente);

  const errores = v.limpiarErrores({
    direccion:
      v.largoMinimo(direccion, 5, 'Ingresá la dirección de entrega (calle, número y piso).') ??
      v.caracteresPermitidos('direccion', direccion, `Dirección inválida. ${v.MSJ_CARACTERES.direccion}`),
    localidad:
      v.requerido(localidad, 'Ingresá la localidad y la provincia.') ??
      v.caracteresPermitidos('localidad', localidad, `Localidad inválida. ${v.MSJ_CARACTERES.localidad}`),
    telefono: v.telefono(telefono),
  });
  // Los errores se muestran recién después del primer intento de envío.
  const visibles = intentoEnvio ? errores : {};

  if (items.length === 0 || !cliente) {
    return (
      <EmptyState nivel="h1" titulo="No hay productos para pagar" texto="Tu carrito está vacío. Agregá productos para iniciar la compra.">
        <Link to="/catalogo" className="btn">Ver catálogo</Link>
      </EmptyState>
    );
  }

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (enviando) return;
    setIntentoEnvio(true);
    if (Object.keys(errores).length > 0) {
      v.enfocarPrimerError('checkout', errores);
      return;
    }

    setEnviando(true);
    setErrorGeneral(null);
    try {
      // Antes de pedir los datos de pago se confirma que todo el carrito sigue teniendo stock.
      const cambios = await verificar();
      if (cambios.length > 0) {
        setErrorGeneral(`${describirCambios(cambios, productos)} Revisá el resumen antes de continuar.`);
        return;
      }
      guardarEnvio({ direccion: direccion.trim(), localidad: localidad.trim(), telefono, medioPago: pago });
      navigate('/checkout/pago');
    } catch (err) {
      console.error('Fallo al validar el stock:', err);
      setErrorGeneral(ERROR_CONEXION);
    } finally {
      setEnviando(false);
    }
  };

  return (
    <>
      <PageHeader id="h-checkout" eyebrow="MISSL · Tu compra" titulo="Envío">
        <PasosCompra actual="envio" />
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
        <section className={`${styles.layout} band`} aria-label="Datos de la compra">
          <form className={styles.form} onSubmit={handleSubmit} noValidate aria-busy={enviando}>
            <fieldset disabled={enviando}>
              <legend>Datos de envío</legend>
              <Field id="checkout-direccion" label="Dirección" error={visibles.direccion}>
                <input
                  id="checkout-direccion"
                  name="direccion"
                  value={direccion}
                  onChange={(e) => setDireccion(v.filtrar.direccion(e.target.value))}
                  aria-invalid={visibles.direccion ? true : undefined}
                  aria-describedby="checkout-direccion-msg"
                  autoComplete="street-address"
                  placeholder="Av. Corrientes 1234, 5° B"
                  required
                />
              </Field>
              <Field id="checkout-localidad" label="Localidad y provincia" error={visibles.localidad}>
                <input
                  id="checkout-localidad"
                  name="localidad"
                  value={localidad}
                  onChange={(e) => setLocalidad(v.filtrar.localidad(e.target.value))}
                  aria-invalid={visibles.localidad ? true : undefined}
                  aria-describedby="checkout-localidad-msg"
                  autoComplete="address-level2"
                  placeholder="CABA, Buenos Aires"
                  required
                />
              </Field>
              <Field
                id="checkout-telefono"
                label="Teléfono"
                error={visibles.telefono}
                ayuda="Solo números, con código de área (ej.: 1155551234). Te escribimos por WhatsApp para coordinar la entrega."
              >
                <input
                  id="checkout-telefono"
                  name="telefono"
                  value={telefono}
                  // Solo dígitos: letras, espacios y símbolos se descartan al tipear o pegar.
                  onChange={(e) => setTelefono(v.soloDigitos(e.target.value, v.MAX_DIGITOS_TELEFONO))}
                  aria-invalid={visibles.telefono ? true : undefined}
                  aria-describedby="checkout-telefono-msg"
                  type="tel"
                  autoComplete="tel-national"
                  inputMode="numeric"
                  pattern="[0-9]*"
                  maxLength={v.MAX_DIGITOS_TELEFONO}
                  placeholder="1155551234"
                  required
                />
              </Field>
            </fieldset>

            <fieldset disabled={enviando}>
              <legend>Medio de pago</legend>
              {LISTA_MEDIOS.map((medio) => (
                <label key={medio} className={styles.payOpt}>
                  <input type="radio" name="pago" value={medio} checked={pago === medio} onChange={() => setPago(medio)} />
                  <span>
                    <strong>{MEDIOS_PAGO[medio].label}</strong>
                    <small>{MEDIOS_PAGO[medio].ayuda}</small>
                  </span>
                </label>
              ))}
              <p className="note">No operamos con tarjetas de crédito ni cuotas.</p>
            </fieldset>

            <FormAlert cantidadErrores={Object.keys(visibles).length} errorGeneral={errorGeneral} />

            <button type="submit" className="btn block" disabled={enviando} aria-busy={enviando}>
              {enviando ? 'Verificando stock…' : `Continuar con ${MEDIOS_PAGO[pago].label}`}
            </button>
          </form>

          <ResumenPedido lineas={lineas} totales={totales} cliente={cliente} conItems />
        </section>
      )}
    </>
  );
}
