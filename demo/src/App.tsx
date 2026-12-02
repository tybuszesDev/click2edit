import { Editable, EditableList, EditableProvider, useEditableMode } from "click2edit-react";
import { editor, resetDemo } from "./editor";

const defaultFeatures = ["SEO on-page", "Hosting setup", "1 runda poprawek"];

export function App() {
  return (
    <EditableProvider editor={editor}>
      <DemoContent />
    </EditableProvider>
  );
}

function DemoContent() {
  const { editing } = useEditableMode();

  return (
    <>
      <div className="status-row">
        <div className="status-chip">{editing ? "Edit mode: ON" : "Edit mode: OFF"}</div>
        <div className="status-chip subtle">Storage: API or localStorage</div>
        <button type="button" className="button button-secondary" onClick={() => editor.toggleEdit()}>
          Toggle edit mode
        </button>
        <a className="status-chip subtle" href="vanilla.html">
          Vanilla JS version →
        </a>
      </div>
      <main className="page">
        <header className="hero">
          <div className="badge">Click2edit Demo</div>
          <h1 className="hero-title">
            <Editable id="hero.title" defaultValue="Modern websites that you can edit in seconds" />
          </h1>
          <p className="hero-copy">
            <Editable
              id="hero.description"
              multiline
              defaultValue="No CMS panel. No extra dashboard. Just click content, edit, and save instantly."
            />
          </p>
          <div className="hero-actions">
            <button type="button" className="button button-primary">
              Get started
            </button>
            <button type="button" className="button button-secondary">
              Book a call
            </button>
          </div>
        </header>

        <section className="grid">
          <article className="card card-price">
            <h2>Starter package</h2>
            <p className="muted">Perfect for local business landing pages</p>
            <p className="price">
              <span>from</span> <Editable id="pricing.basic" defaultValue="199 zl" />
            </p>
            <EditableList id="pricing.features" defaultValue={defaultFeatures} />
          </article>

          <article className="card card-panel">
            <h3>How to edit</h3>
            <ol>
              <li>Press Cmd/Ctrl + Shift + E</li>
              <li>Enter the password (any password works in the static demo)</li>
              <li>Click any highlighted text to edit</li>
              <li>Enter or click away to save, Esc to cancel</li>
            </ol>
            <button type="button" className="button button-ghost" onClick={resetDemo}>
              Reset local/session storage
            </button>
          </article>
        </section>
      </main>
    </>
  );
}
