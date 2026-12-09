import { ContactSection } from "../components/ContactSection.jsx";
import { PurchaseSection } from "../components/PurchaseSection.jsx";
import { validateHome } from "../data/admin-content.js";
import home from "../data/home.generated.json";

export function PurchaseGuidePage({ config = home } = {}) {
  const { purchase, contact } = validateHome(config);
  return (
    <article className="purchase-guide" aria-labelledby="purchase-title">
      <PurchaseSection content={purchase} />
      <ContactSection content={contact} />
      <section className="purchase-details shell section" id="envios-y-pagos" aria-labelledby="purchase-details-title">
        <h2 id="purchase-details-title">Envíos y formas de pago</h2>
        <div className="purchase-details-grid">
          <div>
            <h3>Envíos</h3>
            <p>Enviamos por correo a todo el país. Si estás en CABA, La Plata o el conurbano sur, podemos coordinar una motomensajería u otra opción según la zona. El costo depende de cada envío y te lo informamos al coordinar. No ofrecemos retiro en persona.</p>
          </div>
          <div>
            <h3>Pagos</h3>
            <p>Aceptamos todos los medios de pago. El pago se realiza al confirmar el pedido, una vez que te informamos el precio, la disponibilidad y las opciones de entrega.</p>
          </div>
          <div>
            <h3>¿Tuviste un problema con el pedido?</h3>
            <p>Si algo llegó dañado o no coincide con lo que pediste, <a href="#contacto">escribinos por WhatsApp</a>. Revisamos cada caso y te indicamos cómo seguir.</p>
          </div>
        </div>
      </section>
    </article>
  );
}
