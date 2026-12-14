/** Reglas de validación del lado del cliente. Cada una devuelve el mensaje de error o null. */

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function requerido(valor, mensaje) {
  return valor.trim() ? null : mensaje;
}

export function email(valor) {
  if (!valor.trim()) return 'Ingresá tu email.';
  if (/\s/.test(valor.trim())) return 'El email no puede tener espacios.';
  return EMAIL_RE.test(valor.trim()) ? null : 'El email no tiene un formato válido (ej.: nombre@correo.com).';
}

export function password(valor) {
  if (!valor) return 'Ingresá una contraseña.';
  if (valor.length < 8) return 'La contraseña debe tener al menos 8 caracteres.';
  return /\d/.test(valor) && /[a-zA-Z]/.test(valor) ? null : 'La contraseña debe combinar letras y números.';
}

/** Deja solo dígitos: se usa en el onChange de los campos numéricos para que no se puedan tipear ni pegar otros caracteres. */
export function soloDigitos(valor, max) {
  const digitos = valor.replace(/\D/g, '');
  return max ? digitos.slice(0, max) : digitos;
}

/*
 * Caracteres permitidos por tipo de campo. Son las mismas reglas que Patrones.java en missl-api:
 * el front descarta al tipear o pegar lo que no corresponde (filtrar.*) y al enviar vuelve a validar
 * con un mensaje claro (por si el valor llegó por autocompletado). Las contraseñas no se restringen:
 * los símbolos las hacen más seguras.
 */
const NO_PERMITIDOS = {
  /** Nombre y apellido, titular de tarjeta: letras (con acentos y ñ), espacios, apóstrofo y guion. */
  nombre: /[^\p{L} '-]/gu,
  /** Dirección: letras, números, espacios y . , º ° # / - */
  direccion: /[^\p{L}\p{N} .,º°#/-]/gu,
  /** Localidad y provincia: letras, espacios, punto, coma y guion. */
  localidad: /[^\p{L} .,-]/gu,
  /** Nombre y marca de producto: letras, números, espacios y . , ' & / + ( ) - */
  producto: /[^\p{L}\p{N} .,'&/+()-]/gu,
  /** Texto libre (descripción): puntuación común; sin < > { } [ ] \ ^ ` | ~ $ * = @ _ */
  texto: /[^\p{L}\p{N}\s.,;:!?¡¿'"()%&+/#°º·-]/gu,
  /** Búsquedas: letras, números, espacios y guion. */
  busqueda: /[^\p{L}\p{N} -]/gu,
  /** Email: todo menos espacios (el formato lo valida `email`). */
  email: /\s/gu,
};

/** Filtros para el onChange: devuelven el valor sin los caracteres no permitidos para ese tipo de campo. */
export const filtrar = Object.fromEntries(
  Object.entries(NO_PERMITIDOS).map(([tipo, re]) => [tipo, (valor) => valor.replace(re, '')]),
);

/** true si el valor tiene algún carácter fuera de lo permitido para `tipo`. */
function tieneNoPermitidos(tipo, valor) {
  const re = NO_PERMITIDOS[tipo];
  re.lastIndex = 0;
  const hay = re.test(valor);
  re.lastIndex = 0;
  return hay;
}

/** Validación de caracteres al enviar: `mensaje` si hay alguno no permitido. */
export function caracteresPermitidos(tipo, valor, mensaje) {
  return tieneNoPermitidos(tipo, valor) ? mensaje : null;
}

export const MSJ_CARACTERES = {
  nombre: 'Solo se admiten letras, espacios, apóstrofo (\') y guion (-).',
  direccion: 'Solo se admiten letras, números, espacios y los signos . , º ° # / -',
  localidad: 'Solo se admiten letras, espacios, punto, coma y guion.',
  producto: "Solo se admiten letras, números, espacios y los signos . , ' & / + ( ) -",
  texto: 'No se admiten los caracteres < > { } [ ] \\ ^ ` | ~ $ * = @ _',
};

/** Nombre y apellido (registro). */
export function nombrePersona(valor) {
  const limpio = valor.trim();
  if (!limpio) return 'Ingresá tu nombre y apellido.';
  if (!/^\p{L}/u.test(limpio)) return 'El nombre tiene que empezar con una letra.';
  return caracteresPermitidos('nombre', limpio, `Nombre inválido. ${MSJ_CARACTERES.nombre}`);
}

export const MAX_DIGITOS_TELEFONO = 15;

export function telefono(valor) {
  if (!valor) return 'Ingresá un teléfono de contacto.';
  // Misma regla que VentaRequest en missl-api: solo números, entre 8 y 15.
  if (!/^\d+$/.test(valor)) return 'El teléfono solo puede tener números.';
  return valor.length >= 8 && valor.length <= MAX_DIGITOS_TELEFONO
    ? null
    : `El teléfono debe tener entre 8 y ${MAX_DIGITOS_TELEFONO} números (código de área sin 0 y número sin 15).`;
}

/** Dígito verificador de las tarjetas (algoritmo de Luhn). Mismo criterio que ValidadorTarjeta en missl-api. */
function luhnValido(numero) {
  let suma = 0;
  let duplicar = false;
  for (let i = numero.length - 1; i >= 0; i--) {
    let digito = Number(numero[i]);
    if (duplicar) {
      digito *= 2;
      if (digito > 9) digito -= 9;
    }
    suma += digito;
    duplicar = !duplicar;
  }
  return suma % 10 === 0;
}

export function numeroTarjeta(valor) {
  if (!valor) return 'Ingresá el número de la tarjeta.';
  if (valor.length < 13 || valor.length > 19) return 'El número de tarjeta tiene entre 13 y 19 dígitos.';
  return luhnValido(valor) ? null : 'El número de tarjeta no es válido. Revisalo.';
}

export function titularTarjeta(valor) {
  if (!valor.trim()) return 'Ingresá el nombre como figura en la tarjeta.';
  const limpio = valor.trim();
  if (!/^\p{L}/u.test(limpio)) return 'El nombre del titular tiene que empezar con una letra.';
  return caracteresPermitidos('nombre', limpio, `Nombre del titular inválido. ${MSJ_CARACTERES.nombre}`);
}

/** "MM/AA", vigente hasta el último día de ese mes. */
export function vencimientoTarjeta(valor, hoy = new Date()) {
  if (!valor) return 'Ingresá el vencimiento.';
  const match = /^(0[1-9]|1[0-2])\/(\d{2})$/.exec(valor);
  if (!match) return 'Usá el formato MM/AA (ej.: 08/29).';
  const mes = Number(match[1]);
  const anio = 2000 + Number(match[2]);
  const vencida = anio < hoy.getFullYear() || (anio === hoy.getFullYear() && mes < hoy.getMonth() + 1);
  return vencida ? 'La tarjeta está vencida.' : null;
}

export function cvv(valor) {
  if (!valor) return 'Ingresá el código de seguridad.';
  return /^\d{3,4}$/.test(valor) ? null : 'El código de seguridad tiene 3 o 4 dígitos.';
}

export function largoMinimo(valor, min, mensaje) {
  return valor.trim().length >= min ? null : mensaje;
}

export function enteroEnRango(valor, min, max, campo) {
  if (valor.trim() === '') return `Ingresá ${campo}.`;
  const n = Number(valor);
  if (!Number.isInteger(n)) return `${capitalizar(campo)} debe ser un número entero.`;
  if (n < min || n > max) return `${capitalizar(campo)} debe estar entre ${min.toLocaleString('es-AR')} y ${max.toLocaleString('es-AR')}.`;
  return null;
}

function capitalizar(texto) {
  const limpio = texto.replace(/^(el|la|un|una) /, '');
  return limpio.charAt(0).toUpperCase() + limpio.slice(1);
}

/** Quita las claves sin error para que `Object.keys` refleje solo los campos inválidos. */
export function limpiarErrores(errores) {
  const resultado = {};
  for (const clave in errores) {
    const mensaje = errores[clave];
    if (mensaje) resultado[clave] = mensaje;
  }
  return resultado;
}

/**
 * Al enviar un formulario con errores, lleva el foco al primer campo inválido
 * (navegación por teclado / lectores de pantalla). Los ids de los campos son `${prefijo}-${campo}`.
 */
export function enfocarPrimerError(prefijo, errores) {
  const [primero] = Object.keys(errores);
  if (primero) document.getElementById(`${prefijo}-${primero}`)?.focus();
}
