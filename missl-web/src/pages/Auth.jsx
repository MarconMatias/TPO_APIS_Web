import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { MisCompras } from '../components/cuenta/MisCompras';
import { Field } from '../components/ui/Field';
import { FormAlert } from '../components/ui/FormAlert';
import { API_BASE_URL, ERROR_CONEXION, ERROR_INESPERADO } from '../config';
import { DESCUENTO_REGISTRO_PCT } from '../constants/negocio';
import { useDocumentTitle } from '../hooks/useDocumentTitle';
import { useAuthStore } from '../store/authStore';
import { useCartStore } from '../store/cartStore';
import { useToastStore } from '../store/toastStore';
import * as v from '../util/validacion';
import styles from './Auth.module.scss';

/** /cuenta: registro (POST /auth/registro) e ingreso (POST /auth/login); con sesión muestra la cuenta. */
export function Auth() {
  const cliente = useAuthStore((s) => s.cliente);
  return cliente ? <MiCuenta cliente={cliente} /> : <Acceso />;
}

function Acceso() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const iniciarSesion = useAuthStore((s) => s.iniciarSesion);
  const hayItems = useCartStore((s) => s.items.length > 0);
  const mostrarAviso = useToastStore((s) => s.mostrar);

  // 'registro' o 'ingreso'.
  const [modo, setModo] = useState(params.get('modo') === 'ingreso' ? 'ingreso' : 'registro');
  const [verPassword, setVerPassword] = useState(false);
  const esRegistro = modo === 'registro';
  useDocumentTitle(esRegistro ? 'Crear cuenta' : 'Ingresar');

  // Campos del formulario.
  const [nombre, setNombre] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmar, setConfirmar] = useState('');

  // Estado del envío.
  const [intentoEnvio, setIntentoEnvio] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [errorGeneral, setErrorGeneral] = useState(null);
  // challengeId del paso 2 cuando la cuenta es de administrador (no se persiste: vence a los 5 minutos).
  const [desafio, setDesafio] = useState(null);

  // Mismas reglas que las anotaciones de RegistroRequest en missl-api (el backend vuelve a validar).
  const errores = v.limpiarErrores({
    nombre: esRegistro
      ? (v.nombrePersona(nombre) ?? v.largoMinimo(nombre, 3, 'Ingresá tu nombre y apellido.'))
      : null,
    email: v.email(email),
    password: esRegistro ? v.password(password) : v.requerido(password, 'Ingresá tu contraseña.'),
    confirmar: !esRegistro
      ? null
      : !confirmar
        ? 'Repetí la contraseña.'
        : confirmar !== password
          ? 'Las contraseñas no coinciden.'
          : null,
  });
  // Los errores se muestran recién después del primer intento de envío.
  const visibles = intentoEnvio ? errores : {};

  const cambiarModo = (nuevo) => {
    setModo(nuevo);
    setIntentoEnvio(false);
    setErrorGeneral(null);
  };

  // Solo rutas internas: evita redirigir a otro sitio con ?volver=//dominio-ajeno.
  const volver = params.get('volver');
  const destino = volver?.startsWith('/') && !volver.startsWith('//') ? volver : hayItems ? '/carrito' : '/';

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (enviando) return;
    setIntentoEnvio(true);
    if (Object.keys(errores).length > 0) {
      v.enfocarPrimerError('auth', errores);
      return;
    }

    setEnviando(true);
    setErrorGeneral(null);
    try {
      // POST /auth/registro (201, 409 si el email ya tiene cuenta) o POST /auth/login (401 si no coincide).
      const res = await fetch(`${API_BASE_URL}/auth/${esRegistro ? 'registro' : 'login'}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(
          esRegistro ? { nombre: nombre.trim(), email: email.trim(), password } : { email: email.trim(), password },
        ),
      });
      const datos = await res.json().catch(() => null);
      if (!res.ok) throw new Error(datos?.mensajes?.join(' ') || ERROR_INESPERADO);

      // Cuenta de administrador: falta el código de la app autenticadora (POST /auth/2fa).
      if (datos.requiere2fa) {
        setDesafio(datos.challengeId);
        return;
      }

      // Cuenta común: la respuesta trae el JWT y los datos de la cuenta.
      iniciarSesion(datos.token, datos.usuario);
      mostrarAviso(
        esRegistro
          ? `Cuenta creada · ${DESCUENTO_REGISTRO_PCT}% de descuento en tu primera compra`
          : `Hola de nuevo, ${datos.usuario.nombre.split(' ')[0]}`,
      );
      navigate(destino);
    } catch (err) {
      setErrorGeneral(err instanceof TypeError ? ERROR_CONEXION : err.message);
    } finally {
      setEnviando(false);
    }
  };

  if (desafio) {
    return (
      <SegundoFactor
        challengeId={desafio}
        // Sin ?volver=, el administrador entra directo al panel.
        destino={volver ? destino : '/admin'}
        onVolver={() => {
          setDesafio(null);
          setPassword('');
          setIntentoEnvio(false);
        }}
      />
    );
  }

  return (
    <section className={`${styles.auth} band`} aria-labelledby="auth-titulo">
      <hgroup>
        <p className="eyebrow">Cuenta MISSL</p>
        <h1 id="auth-titulo">{esRegistro ? 'Creá tu cuenta' : 'Ingresá a tu cuenta'}</h1>
      </hgroup>

      <menu className={styles.tabs} aria-label="Elegí cómo continuar">
        <li>
          <button type="button" className={styles.tab} aria-pressed={esRegistro} onClick={() => cambiarModo('registro')}>
            Registrarme
          </button>
        </li>
        <li>
          <button type="button" className={styles.tab} aria-pressed={!esRegistro} onClick={() => cambiarModo('ingreso')}>
            Ingresar
          </button>
        </li>
      </menu>

      <p className={styles.perk}>
        {esRegistro ? (
          <>
            Para comprar necesitás una cuenta. Al registrarte se aplica un{' '}
            <strong>{DESCUENTO_REGISTRO_PCT}% de descuento</strong> en tu primera compra.
          </>
        ) : (
          'Ingresá con el email y la contraseña de tu cuenta MISSL.'
        )}
      </p>

      <form onSubmit={handleSubmit} noValidate aria-busy={enviando}>
        {esRegistro && (
          <Field id="auth-nombre" label="Nombre y apellido" error={visibles.nombre}>
            <input
              id="auth-nombre"
              name="nombre"
              value={nombre}
              // Solo letras, espacios, apóstrofo y guion: el resto se descarta al tipear o pegar.
              onChange={(e) => setNombre(v.filtrar.nombre(e.target.value))}
              aria-invalid={visibles.nombre ? true : undefined}
              aria-describedby="auth-nombre-msg"
              autoComplete="name"
              placeholder="Camila Duarte"
              required
            />
          </Field>
        )}
        <Field id="auth-email" label="Email" error={visibles.email}>
          <input
            id="auth-email"
            name="email"
            value={email}
            onChange={(e) => setEmail(v.filtrar.email(e.target.value))}
            aria-invalid={visibles.email ? true : undefined}
            aria-describedby="auth-email-msg"
            type="email"
            autoComplete="email"
            placeholder="camila.duarte@gmail.com"
            required
          />
        </Field>
        <Field
          id="auth-password"
          label="Contraseña"
          error={visibles.password}
          ayuda={esRegistro ? 'Mínimo 8 caracteres, con letras y números.' : undefined}
        >
          <span className={styles.password}>
            <input
              id="auth-password"
              name="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              aria-invalid={visibles.password ? true : undefined}
              aria-describedby="auth-password-msg"
              type={verPassword ? 'text' : 'password'}
              autoComplete={esRegistro ? 'new-password' : 'current-password'}
              required
            />
            <button type="button" className={styles.ver} aria-pressed={verPassword} onClick={() => setVerPassword((x) => !x)}>
              {verPassword ? 'Ocultar' : 'Mostrar'}
              <span className="sr-only"> contraseña</span>
            </button>
          </span>
        </Field>
        {esRegistro && (
          <Field id="auth-confirmar" label="Repetí la contraseña" error={visibles.confirmar}>
            <input
              id="auth-confirmar"
              name="confirmar"
              value={confirmar}
              onChange={(e) => setConfirmar(e.target.value)}
              aria-invalid={visibles.confirmar ? true : undefined}
              aria-describedby="auth-confirmar-msg"
              type={verPassword ? 'text' : 'password'}
              autoComplete="new-password"
              required
            />
          </Field>
        )}

        <FormAlert cantidadErrores={Object.keys(visibles).length} errorGeneral={errorGeneral} />

        <button className="btn block" type="submit" disabled={enviando} aria-busy={enviando}>
          {enviando
            ? esRegistro ? 'Creando cuenta…' : 'Ingresando…'
            : esRegistro ? `Registrarme y obtener ${DESCUENTO_REGISTRO_PCT}%` : 'Ingresar'}
        </button>
      </form>
    </section>
  );
}

/** Paso 2 del login, solo para cuentas de administrador: código TOTP de 6 dígitos (POST /auth/2fa). */
function SegundoFactor({ challengeId, destino, onVolver }) {
  useDocumentTitle('Verificación en dos pasos');
  const navigate = useNavigate();
  const iniciarSesion = useAuthStore((s) => s.iniciarSesion);
  const mostrarAviso = useToastStore((s) => s.mostrar);

  const [codigo, setCodigo] = useState('');
  const [intentoEnvio, setIntentoEnvio] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [errorGeneral, setErrorGeneral] = useState(null);
  // El backend admite 5 códigos por desafío y 5 minutos: si se agota o vence, hay que volver a la contraseña.
  const [desafioConsumido, setDesafioConsumido] = useState(false);

  const errores = /^\d{6}$/.test(codigo) ? {} : { codigo: 'El código tiene exactamente 6 dígitos.' };
  const visibles = intentoEnvio ? errores : {};

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (enviando || desafioConsumido) return;
    setIntentoEnvio(true);
    if (errores.codigo) {
      document.getElementById('auth-codigo')?.focus();
      return;
    }

    setEnviando(true);
    setErrorGeneral(null);
    try {
      const res = await fetch(`${API_BASE_URL}/auth/2fa`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ challengeId, codigo }),
      });
      const datos = await res.json().catch(() => null);
      if (!res.ok) {
        const mensaje = datos?.mensajes?.join(' ') || ERROR_INESPERADO;
        if (/iniciar sesion/i.test(mensaje)) setDesafioConsumido(true);
        throw new Error(mensaje);
      }

      iniciarSesion(datos.token, datos.usuario);
      mostrarAviso(`Hola de nuevo, ${datos.usuario.nombre.split(' ')[0]} · sesión de administrador`);
      navigate(destino, { replace: true });
    } catch (err) {
      setErrorGeneral(err instanceof TypeError ? ERROR_CONEXION : err.message);
    } finally {
      setEnviando(false);
    }
  };

  return (
    <section className={`${styles.auth} band`} aria-labelledby="auth-2fa-titulo">
      <hgroup>
        <p className="eyebrow">Cuenta MISSL · Administrador</p>
        <h1 id="auth-2fa-titulo">Verificación en dos pasos</h1>
      </hgroup>
      <p className={styles.perk}>
        Tu cuenta tiene permisos de administrador. Abrí tu app autenticadora (Google Authenticator, Authy…) e ingresá
        el código de MISSL. Tenés 5 intentos y 5 minutos.
      </p>

      <form onSubmit={handleSubmit} noValidate aria-busy={enviando}>
        <Field id="auth-codigo" label="Código de 6 dígitos" error={visibles.codigo}>
          <input
            id="auth-codigo"
            name="codigo"
            value={codigo}
            // Solo dígitos: cualquier otro carácter se descarta al tipear o pegar.
            onChange={(e) => setCodigo(e.target.value.replace(/\D/g, '').slice(0, 6))}
            aria-invalid={visibles.codigo ? true : undefined}
            aria-describedby="auth-codigo-msg"
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={6}
            className={styles.codigo}
            disabled={desafioConsumido}
            autoFocus
            required
          />
        </Field>

        <FormAlert cantidadErrores={Object.keys(visibles).length} errorGeneral={errorGeneral} />

        {!desafioConsumido && (
          <button type="submit" className="btn block" disabled={enviando} aria-busy={enviando}>
            {enviando ? 'Verificando…' : 'Verificar e ingresar'}
          </button>
        )}
        <button type="button" className={desafioConsumido ? 'btn block' : 'btn ghost block'} onClick={onVolver}>
          Volver a ingresar la contraseña
        </button>
      </form>
    </section>
  );
}

function MiCuenta({ cliente }) {
  useDocumentTitle('Mi cuenta');
  const navigate = useNavigate();
  const token = useAuthStore((s) => s.token);
  const actualizarCliente = useAuthStore((s) => s.actualizarCliente);
  const salir = useAuthStore((s) => s.salir);
  const mostrarAviso = useToastStore((s) => s.mostrar);

  // GET /auth/me: trae el estado actualizado de la cuenta (ej.: si ya usó el descuento).
  useEffect(() => {
    fetch(`${API_BASE_URL}/auth/me`, { headers: { Authorization: `Bearer ${token}` } })
      .then((res) => {
        if (res.status === 401) {
          salir();
          mostrarAviso('Tu sesión expiró. Volvé a ingresar para continuar.');
          return null;
        }
        if (!res.ok) throw new Error('Error HTTP ' + res.status);
        return res.json();
      })
      .then((perfil) => perfil && actualizarCliente(perfil))
      .catch((err) => console.error('Fallo al actualizar la cuenta:', err));
  }, [token, actualizarCliente, salir, mostrarAviso]);

  const cerrarSesion = () => {
    salir();
    mostrarAviso('Cerraste sesión');
    navigate('/');
  };

  return (
    <section className={`${styles.auth} band`} aria-labelledby="cuenta-titulo">
      <hgroup>
        <p className="eyebrow">Cuenta MISSL</p>
        <h1 id="cuenta-titulo">Hola, {cliente.nombre.split(' ')[0]}</h1>
      </hgroup>
      <dl className={styles.datos}>
        <dt>Nombre</dt>
        <dd>{cliente.nombre}</dd>
        <dt>Email</dt>
        <dd>{cliente.email}</dd>
        <dt>Descuento de bienvenida</dt>
        <dd>
          {cliente.descuentoDisponible
            ? `${DESCUENTO_REGISTRO_PCT}% disponible para tu primera compra`
            : 'Ya usado en tu primera compra'}
        </dd>
        {cliente.admin && (
          <>
            <dt>Permisos</dt>
            <dd>Administrador</dd>
          </>
        )}
      </dl>
      <p className={styles.acciones}>
        {cliente.admin && <Link to="/admin" className="btn">Ir al panel</Link>}
        <Link to="/catalogo" className={cliente.admin ? 'btn ghost' : 'btn'}>Seguir comprando</Link>
        <button type="button" className="btn ghost" onClick={cerrarSesion}>Cerrar sesión</button>
      </p>

      <MisCompras token={token} />
    </section>
  );
}
