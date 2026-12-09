import { ChatCircleText, Compass, ShoppingBagOpen } from "@phosphor-icons/react";
import { DEFAULT_HOME } from "../data/admin-content.js";

export function PurchaseSection({ content = DEFAULT_HOME.purchase } = {}) {
  const icons = [Compass, ChatCircleText, ShoppingBagOpen];
  return (
    <section className="purchase section" aria-labelledby="purchase-title">
      <div className="shell purchase-grid">
        <div className="purchase-heading">
          <h1 id="purchase-title">{content.title}</h1>
          <a className="text-link" href="#envios-y-pagos">Ver envíos y formas de pago</a>
        </div>

        <ol className="purchase-steps">
          {content.steps.map((step, index) => {
            const Icon = icons[index];
            return (
              <li key={index}>
                <Icon size={30} weight="thin" aria-hidden="true" />
                <div><h2>{step.title}</h2><p>{step.description}</p></div>
              </li>
            );
          })}
        </ol>
      </div>
    </section>
  );
}
