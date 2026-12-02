import "@fontsource-variable/unbounded";
import { Editable, EditableList, EditableProvider } from "click2edit-react";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { editor } from "./editor";
import { setupShell } from "./shell";

// Same Ledgerly page as the plain HTML version, with the same content ids.
function ProductSite() {
  return (
    <article className="site site-product">
      <header className="product-header">
        <span className="product-logo">Ledgerly</span>
        <span className="product-nav">
          Features<span>Pricing</span>
          <span>Sign in</span>
        </span>
      </header>
      <h2 className="product-headline">
        <Editable id="product.headline" defaultValue="Send an invoice in under a minute." />
      </h2>
      <p className="product-sub">
        <Editable
          id="product.subhead"
          multiline
          defaultValue="Ledgerly fills in your client details, tracks who has paid and sends polite reminders, so you can get back to the actual work."
        />
      </p>
      <span className="product-cta">
        <Editable id="product.cta" defaultValue="Start a free trial" />
      </span>
      <div className="product-plans">
        <section className="plan">
          <h3>Solo</h3>
          <p className="plan-price">
            <Editable id="product.solo.price" defaultValue="$0" />
          </p>
          <EditableList
            id="product.solo.features"
            defaultValue={["5 invoices a month", "Payment reminders", "PDF export"]}
          />
        </section>
        <section className="plan plan-featured">
          <h3>Studio</h3>
          <p className="plan-price">
            <Editable id="product.studio.price" defaultValue="$12 / month" />
          </p>
          <EditableList
            id="product.studio.features"
            defaultValue={["Unlimited invoices", "Recurring billing", "Your logo and colors", "Priority support"]}
          />
        </section>
      </div>
    </article>
  );
}

setupShell();

const root = document.getElementById("root");
if (!root) throw new Error("#root not found");

createRoot(root).render(
  <StrictMode>
    <EditableProvider editor={editor}>
      <ProductSite />
    </EditableProvider>
  </StrictMode>,
);
