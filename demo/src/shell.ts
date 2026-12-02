import "@fontsource-variable/schibsted-grotesk";
import "click2edit/styles.css";
import "./styles.css";
import { editor, onContent, resetDemo } from "./editor";

// Wires the parts both demo pages share: the edit toggle, the inspector,
// the reset and copy buttons.
export const setupShell = () => {
  const isMac = /Mac|iPhone|iPad/.test(navigator.platform);
  for (const kbd of document.querySelectorAll("[data-mod]")) kbd.textContent = isMac ? "⌘" : "Ctrl";

  const toggles = document.querySelectorAll<HTMLButtonElement>("[data-toggle-edit]");
  const syncMode = () => {
    const editing = editor.isEditing();
    document.body.toggleAttribute("data-editing", editing);
    for (const button of toggles) {
      button.textContent = editing ? "Stop editing" : "Start editing";
      button.setAttribute("aria-pressed", String(editing));
    }
  };
  editor.subscribe(syncMode);
  syncMode();
  for (const button of toggles) button.addEventListener("click", () => void editor.toggleEdit());

  const saved = document.querySelector<HTMLElement>("[data-saved-content]");
  onContent((content) => {
    if (!saved) return;
    saved.textContent = Object.keys(content).length
      ? JSON.stringify(content, null, 2)
      : "Nothing saved yet. Your first edit appears here.";
  });

  for (const button of document.querySelectorAll("[data-reset]")) button.addEventListener("click", resetDemo);

  for (const button of document.querySelectorAll<HTMLButtonElement>("[data-copy]")) {
    button.addEventListener("click", async () => {
      await navigator.clipboard.writeText(button.dataset.copy || "");
      button.textContent = "Copied";
      window.setTimeout(() => {
        button.textContent = "Copy";
      }, 1600);
    });
  }
};

export const FIELDS = "[data-editable], [data-editable-list]";

// The data-editable-* attributes that only mark a field; every other one is a limit.
const MARKERS = new Set(["data-editable", "data-editable-list", "data-editable-default", "data-editable-multiline"]);

// Writes a field's opening tag with its data-editable attributes into out.
// Limit attributes are wrapped in <mark>, so they stand out from the markers.
export const renderMarkup = (out: HTMLElement, field: HTMLElement) => {
  const lines: Node[] = [document.createTextNode(`<${field.tagName.toLowerCase()}`)];
  for (const { name, value } of field.attributes) {
    if (!name.startsWith("data-editable")) continue;
    const text = value === "" && !MARKERS.has(name) ? name : `${name}="${value}"`;
    const attr = MARKERS.has(name) ? document.createTextNode(text) : document.createElement("mark");
    attr.textContent = text;
    lines.push(document.createTextNode("\n  "), attr);
  }
  lines.push(document.createTextNode(">"));
  out.replaceChildren(...lines);
};

// Shows the markup of the field under the pointer or keyboard focus.
export const setupFieldInspector = () => {
  const out = document.querySelector<HTMLElement>("[data-field-markup]");
  if (!out) return;
  const show = (event: Event) => {
    if (!(event.target instanceof Element)) return;
    const field = event.target.closest<HTMLElement>(FIELDS);
    if (field) renderMarkup(out, field);
  };
  document.addEventListener("pointerover", show);
  document.addEventListener("focusin", show);
};
