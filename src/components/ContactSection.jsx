import { ArrowRight } from "@phosphor-icons/react";
import { whatsappUrl } from "../site.js";
import { DEFAULT_HOME } from "../data/admin-content.js";

export function ContactSection({ content = DEFAULT_HOME.contact } = {}) {
  return (
    <section className="contact section" id="contacto" aria-labelledby="contact-title">
      <div className="shell contact-panel">
        <div className="contact-copy">
          <h2 id="contact-title">{content.title}</h2>
          <p>{content.description}</p>
        </div>
        <a className="button button-primary contact-button" href={whatsappUrl} data-whatsapp-surface="contacto" target="_blank" rel="noreferrer">
          {content.buttonLabel}
          <ArrowRight size={22} aria-hidden="true" />
        </a>
      </div>
    </section>
  );
}
