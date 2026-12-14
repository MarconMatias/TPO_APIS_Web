import { Link } from 'react-router-dom';
import styles from '../../pages/Checkout.module.scss';

const PASOS = [
  { id: 'carrito', label: 'Carrito', to: '/carrito' },
  { id: 'envio', label: 'Envío', to: '/checkout' },
  { id: 'pago', label: 'Pago' },
  { id: 'confirmacion', label: 'Confirmación' },
];

/** Migas del proceso de compra. Los pasos anteriores al actual son enlaces para volver. */
export function PasosCompra({ actual }) {
  const indiceActual = PASOS.findIndex((p) => p.id === actual);
  return (
    <ol className={styles.steps} aria-label="Pasos de la compra">
      {PASOS.map((paso, i) => (
        <li key={paso.id} aria-current={i === indiceActual ? 'step' : undefined}>
          {i < indiceActual && paso.to ? <Link to={paso.to}>{paso.label}</Link> : paso.label}
        </li>
      ))}
    </ol>
  );
}
