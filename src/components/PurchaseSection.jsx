import { ChatCircleText, Compass, ShoppingBagOpen } from "@phosphor-icons/react";
import { DEFAULT_HOME } from "../data/admin-content.js";

export function PurchaseSection({ content = DEFAULT_HOME.purchase } = {}) {
  const icons = [Compass, ChatCircleText, ShoppingBagOpen];
  return (
    <section className="purchase section" id="como-comprar" aria-labelledby="purchase-title">
      <div className="shell purchase-grid">
        <div className="purchase-heading">
          <h2 id="purchase-title">{content.title}</h2>
          <a className="text-link" href="/como-comprar">Ver envíos y formas de pago</a>
        </div>

        <ol className="purchase-steps">
          {content.steps.map((step, index) => {
            const Icon = icons[index];
            return (
              <li key={index}>
                <Icon size={30} weight="thin" aria-hidden="true" />
                <div><h3>{step.title}</h3><p>{step.description}</p></div>
              </li>
            );
          })}
        </ol>
      </div>
    </section>
  );
}
