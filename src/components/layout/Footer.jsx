import { FacebookLogo, InstagramLogo } from "@phosphor-icons/react";
import { Brand } from "../Brand.jsx";
import { editorialPages, editorialRoutes } from "../../data/editorial-pages.js";
import { facebookPageUrl, instagramUrl, whatsappUrl } from "../../site.js";
import vntLogo from "../../assets/vnt/logo-signature-white.svg";

export function Footer() {
  return (
    <footer className="site-footer">
      <div className="shell footer-grid">
        <a className="brand-link" href="/" aria-label="Aleatur, volver al inicio"><Brand /></a>
        <div className="footer-links">
          <a href={whatsappUrl} data-whatsapp-surface="contacto" target="_blank" rel="noopener noreferrer" aria-label="Escribinos por WhatsApp al 11 4030-2499">11 4030-2499</a>
          <a
            className="social-link"
            href={instagramUrl}
            target="_blank"
            rel="noreferrer"
            aria-label="Aleatur en Instagram"
          >
            <InstagramLogo size={23} aria-hidden="true" />
            @aleatur.perfumeria
          </a>
          <a className="social-link" href={facebookPageUrl} target="_blank" rel="noopener noreferrer" aria-label="Página oficial de Aleatur en Facebook">
            <FacebookLogo size={23} aria-hidden="true" />
            Facebook
          </a>
        </div>
        <a
          className="vnt-signature"
          href="https://vntagencia.com/r/aleatur"
          data-vnt-signature="aleatur"
          target="_blank"
          rel="noopener noreferrer"
          aria-label="Sitio web de VNT Agencia (abre en una nueva pestaña)"
        >
          <span lang="en">created by</span>
          <img src={vntLogo} alt="" width="2150" height="589" loading="lazy" decoding="async" />
        </a>
        <nav className="footer-info" aria-label="Información de Aleatur">
          {editorialRoutes.map((route) => <a key={route} href={route}>{editorialPages[route].heading}</a>)}
          <a href="/como-comprar">Cómo comprar</a>
          <a href="/privacidad">Política de privacidad</a>
        </nav>
      </div>
    </footer>
  );
}
