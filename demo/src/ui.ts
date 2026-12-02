// Small DOM helpers shared by both demo pages. Each page includes the
// password dialog and the toast element in its HTML.

const dialog = () => document.querySelector<HTMLDialogElement>("[data-password-dialog]");

// Used as click2edit's `promptPassword`: resolves with the password, or null when cancelled.
export const askPassword = () =>
  new Promise<string | null>((resolve) => {
    const el = dialog();
    if (!el) return resolve(window.prompt("Password"));
    const form = el.querySelector("form");
    const input = el.querySelector<HTMLInputElement>("input");
    const cancel = el.querySelector<HTMLButtonElement>("[data-cancel]");
    if (!form || !input) return resolve(null);

    input.value = "";
    const finish = (value: string | null) => {
      form.removeEventListener("submit", onSubmit);
      cancel?.removeEventListener("click", onCancel);
      el.removeEventListener("cancel", onCancel);
      el.close();
      resolve(value);
    };
    const onSubmit = (event: Event) => {
      event.preventDefault();
      finish(input.value);
    };
    const onCancel = (event: Event) => {
      event.preventDefault();
      finish(null);
    };
    form.addEventListener("submit", onSubmit);
    cancel?.addEventListener("click", onCancel);
    el.addEventListener("cancel", onCancel);
    el.showModal();
    input.focus();
  });

let toastTimer: number | undefined;

export const toast = (message: string, tone: "saved" | "error" = "saved") => {
  const el = document.querySelector<HTMLElement>("[data-toast]");
  if (!el) return;
  el.textContent = message;
  el.dataset.tone = tone;
  el.hidden = false;
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => {
    el.hidden = true;
  }, 2400);
};
