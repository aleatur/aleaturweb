import { whatsappUrl } from "../site.js";

const steps = [
  ["Elegí tus productos", "Explorá el catálogo y mandanos tu selección por WhatsApp. Te confirmamos el precio, la disponibilidad y las opciones de entrega antes de que confirmes el pedido."],
  ["Coordiná el envío", "Enviamos por correo a todo el país. Si estás en CABA, La Plata o el conurbano sur, podemos coordinar una motomensajería u otra opción según la zona. El costo depende de cada envío y te lo informamos al coordinar. No ofrecemos retiro en persona."],
  ["Confirmá y pagá", "Aceptamos todos los medios de pago. El pago se realiza al confirmar el pedido."],
];

export function PurchaseGuidePage() {
  return (
    <article className="editorial-page purchase-guide shell section" aria-labelledby="purchase-guide-title">
      <nav className="editorial-nav" aria-label="Ubicación"><a href="/">Inicio</a> / <a href="/catalogo">Catálogo</a></nav>
      <h1 id="purchase-guide-title">Cómo comprar</h1>
      <ol className="purchase-guide-steps">
        {steps.map(([title, description]) => <li key={title}><h2>{title}</h2><p>{description}</p></li>)}
      </ol>
      <section aria-labelledby="purchase-issue">
        <h2 id="purchase-issue">¿Tuviste un problema con el pedido?</h2>
        <p>Si algo llegó dañado o no coincide con lo que pediste, escribinos por WhatsApp. Revisamos cada caso y te indicamos cómo seguir.</p>
      </section>
      <a className="button button-primary" href={whatsappUrl} data-whatsapp-surface="contacto" target="_blank" rel="noreferrer">Consultar por WhatsApp</a>
    </article>
  );
}
