import { suggestLimits } from "click2edit/suggest";
import { editor } from "./editor";
import { FIELDS, renderMarkup } from "./shell";

// The "View as" switch. Site owners edit text; developers pick a field and set
// its limits, which are data-editable-* attributes in the page's HTML. The two
// roles never overlap: developer view turns edit mode off, and turning edit
// mode on switches back to the site owner.

type Role = "owner" | "developer";

const LIMITS = ["type", "maxlength", "minlength", "pattern", "min", "max", "step", "required", "title", "maxitems"];
const NUMBER = /^-?\d+(\.\d+)?$/;

const idOf = (field: HTMLElement) => field.dataset.editable ?? field.dataset.editableList ?? "";
const isList = (field: HTMLElement) => field.hasAttribute("data-editable-list");
const pageText = (field: HTMLElement) => (field.textContent || "").replace(/\s+/g, " ").trim();
// Fields of the example on screen; the other examples sit in hidden panels.
const visibleFields = () =>
  Array.from(document.querySelectorAll<HTMLElement>(FIELDS)).filter((field) => !field.closest("[hidden]"));

export const setupLimits = () => {
  const $ = <T extends Element = HTMLElement>(selector: string) => document.querySelector<T>(selector);
  const panels = document.querySelectorAll<HTMLElement>("[data-role-panel]");
  const switches = document.querySelectorAll<HTMLButtonElement>("[data-set-role]");
  const picker = $<HTMLSelectElement>("[data-limit-field]");
  const form = $<HTMLFormElement>("[data-limits-form]");
  const markup = $("[data-limit-markup]");
  const reason = $("[data-suggest-reason]");
  if (!picker || !form || !markup || !reason) return { refresh: () => {} };

  let role: Role = "owner";
  let selected: HTMLElement | null = null;

  const blocks = (name: string) => form.querySelectorAll<HTMLElement>(`[data-show="${name}"]`);
  const show = (name: string, visible: boolean) => {
    for (const block of blocks(name)) block.hidden = !visible;
  };
  // The controls of the blocks that are showing; hidden ones keep stale values.
  const controls = () =>
    Array.from(form.querySelectorAll<HTMLInputElement | HTMLSelectElement>("[data-attr]")).filter(
      (control) => !control.closest("[hidden]"),
    );

  // Reads the selected field's attributes into the form and its markup.
  const sync = () => {
    if (!selected) return;
    const list = isList(selected);
    const multiline = selected.dataset.editableMultiline === "true";
    const type = selected.dataset.editableType ?? "";
    show("text", !list);
    show("list", list);
    show("single-line", !list && !multiline);
    show("multiline", !list && multiline);
    show("number", !list && !multiline && type === "number");
    show("not-a-number", !list && !multiline && type === "number" && !NUMBER.test(pageText(selected)));
    for (const control of controls()) {
      const name = `data-editable-${control.dataset.attr}`;
      if (control instanceof HTMLInputElement && control.type === "checkbox")
        control.checked = selected.hasAttribute(name);
      else control.value = selected.getAttribute(name) ?? "";
    }
    renderMarkup(markup, selected);
  };

  const pick = (field: HTMLElement | undefined) => {
    selected?.removeAttribute("data-dev-selected");
    selected = field ?? null;
    form.hidden = !selected;
    reason.textContent = "";
    if (!selected) {
      markup.textContent = "Pick a field to see its markup.";
      return;
    }
    selected.setAttribute("data-dev-selected", "");
    picker.value = idOf(selected);
    sync();
  };

  // Lists the fields of the example on screen and keeps the selection if it is still there.
  const refresh = () => {
    if (role !== "developer") return;
    const fields = visibleFields();
    picker.replaceChildren(
      ...fields.map((field) => {
        const option = document.createElement("option");
        option.value = idOf(field);
        option.textContent = idOf(field);
        return option;
      }),
    );
    pick(selected && fields.includes(selected) ? selected : fields[0]);
  };

  const setRole = (next: Role) => {
    role = next;
    document.body.dataset.role = next;
    for (const panel of panels) panel.hidden = panel.dataset.rolePanel !== next;
    for (const button of switches) {
      if (button.closest("[data-role-switch]"))
        button.setAttribute("aria-pressed", String(button.dataset.setRole === next));
    }
    if (next === "developer") {
      // Closes open editors: valid changes are saved, invalid ones dropped.
      if (editor.isEditing()) void editor.toggleEdit();
      refresh();
    } else {
      selected?.removeAttribute("data-dev-selected");
    }
  };

  for (const button of switches) button.addEventListener("click", () => setRole(button.dataset.setRole as Role));
  editor.subscribe(() => {
    if (editor.isEditing() && role === "developer") setRole("owner");
  });

  // In developer view a click on the page picks a field instead of following links.
  document.addEventListener("click", (event) => {
    if (role !== "developer" || !(event.target instanceof Element)) return;
    const field = event.target.closest<HTMLElement>(FIELDS);
    if (!field) return;
    event.preventDefault();
    pick(field);
  });
  picker.addEventListener("change", () => pick(visibleFields().find((field) => idOf(field) === picker.value)));

  // Every change in the form is written straight to the field's attributes.
  form.addEventListener("input", (event) => {
    const control = event.target;
    if (!selected || !(control instanceof HTMLInputElement || control instanceof HTMLSelectElement)) return;
    const name = `data-editable-${control.dataset.attr}`;
    if (control instanceof HTMLInputElement && control.type === "checkbox")
      selected.toggleAttribute(name, control.checked);
    else if (control.value) selected.setAttribute(name, control.value);
    else selected.removeAttribute(name);
    reason.textContent = "";
    sync();
  });
  form.addEventListener("submit", (event) => event.preventDefault());

  const clear = () => {
    for (const name of LIMITS) selected?.removeAttribute(`data-editable-${name}`);
  };
  $("[data-clear-limits]")?.addEventListener("click", () => {
    clear();
    sync();
  });
  $("[data-suggest-limits]")?.addEventListener("click", () => {
    if (!selected) return;
    clear();
    const [suggestion] = suggestLimits(selected, { apply: true });
    sync();
    reason.textContent = suggestion
      ? `Suggested from the field's text: ${suggestion.reason}.`
      : "No suggestion: the field is empty.";
  });

  // Hands the field to the site owner: edit mode on, its editor open.
  $("[data-try-limits]")?.addEventListener("click", async () => {
    const field = selected;
    setRole("owner");
    if (!field || !(editor.isEditing() || (await editor.toggleEdit()))) return;
    field.scrollIntoView({ block: "center", behavior: "smooth" });
    field.click();
  });

  setRole("owner");
  return { refresh };
};
