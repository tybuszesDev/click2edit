import "click2edit/styles.css";
import { editor, resetDemo } from "./editor";

editor.mount(document);

const modeChip = document.getElementById("mode-chip");
const updateModeChip = () => {
  if (!modeChip) return;
  modeChip.textContent = editor.isEditing() ? "Edit mode: ON" : "Edit mode: OFF";
};

editor.subscribe(updateModeChip);
updateModeChip();

document.getElementById("toggle-edit")?.addEventListener("click", () => {
  editor.toggleEdit();
});

document.getElementById("reset-storage")?.addEventListener("click", resetDemo);
