import "@fontsource/young-serif";
import "@fontsource/instrument-serif/400.css";
import "@fontsource/instrument-serif/400-italic.css";
import "@fontsource-variable/unbounded";
import { editor } from "./editor";
import { setupLimits } from "./limits";
import { setupFieldInspector, setupShell } from "./shell";

setupShell();
setupFieldInspector();
const limits = setupLimits();
editor.mount(document);

// Example tabs. The selected example is kept in the URL hash, so links can point at one.
const tabs = Array.from(document.querySelectorAll<HTMLButtonElement>("[role=tab]"));
const select = (name: string, focus = false) => {
  const target = tabs.find((tab) => tab.dataset.tab === name) ?? tabs[0];
  for (const tab of tabs) {
    const selected = tab === target;
    tab.setAttribute("aria-selected", String(selected));
    tab.tabIndex = selected ? 0 : -1;
    const panel = document.getElementById(tab.getAttribute("aria-controls") || "");
    if (panel) panel.hidden = !selected;
  }
  if (focus) target.focus();
  history.replaceState(null, "", `#${target.dataset.tab}`);
  limits.refresh();
};

for (const tab of tabs) {
  tab.addEventListener("click", () => select(tab.dataset.tab || ""));
  tab.addEventListener("keydown", (event) => {
    const step = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
    if (!step) return;
    const next = tabs[(tabs.indexOf(tab) + step + tabs.length) % tabs.length];
    select(next.dataset.tab || "", true);
  });
}

select(location.hash.slice(1));

window.addEventListener("hashchange", () => select(location.hash.slice(1)));
