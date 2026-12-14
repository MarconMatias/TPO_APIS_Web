import styles from './ImagePlaceholder.module.scss';

/**
 * Foto del producto, o un lugar reservado con rayas mientras el backend no tenga imagen cargada.
 * - `decorativa`: true cuando la imagen repite información que ya está en texto (ej.: dentro de una tarjeta).
 * - `imagenUrl`: imagenUrl del producto (missl-api). Si es null se muestra el lugar reservado con el texto.
 * - `cubrir`: true para que la foto llene el recuadro recortando bordes (fotos editoriales). Por defecto la foto
 *   se muestra entera sobre blanco, como corresponde a las fotos de producto.
 * - `prioritaria`: true para la imagen principal de la página (se carga sin esperar al scroll).
 */
export function ImagePlaceholder({ texto, className = '', decorativa = false, imagenUrl, cubrir = false, prioritaria = false, children }) {
  const clases = [styles.ph, imagenUrl && styles.conImagen, cubrir && styles.cubrir, className].filter(Boolean).join(' ');
  return (
    <figure className={clases} aria-hidden={decorativa || undefined}>
      {imagenUrl ? (
        <img src={imagenUrl} alt={decorativa ? '' : texto} loading={prioritaria ? 'eager' : 'lazy'} className={styles.img} />
      ) : (
        <figcaption>{texto}</figcaption>
      )}
      {children}
    </figure>
  );
}
