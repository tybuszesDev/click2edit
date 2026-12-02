import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createEditable, type EditableContent, type StorageAdapter } from "../src/index";

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

const memoryAdapter = (initial: EditableContent = {}) => {
  let data: EditableContent = { ...initial };
  const save = vi.fn(async (next: EditableContent) => {
    data = { ...next };
  });
  const adapter: StorageAdapter = { load: async () => ({ ...data }), save };
  return { adapter, save, data: () => data };
};

const key = (target: EventTarget, k: string, init: KeyboardEventInit = {}) =>
  target.dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true, ...init }));

const html = `
  <h1 data-editable="title" data-editable-default="Hello">Hello</h1>
  <p data-editable="bio" data-editable-multiline="true">Bio</p>
  <ul data-editable-list="features" data-editable-default="A|B"><li>A</li><li>B</li></ul>
`;

const cleanups: Array<() => void> = [];

// Every editor made in a test is destroyed afterwards so hotkeys do not leak.
const make = (options?: Parameters<typeof createEditable>[0]) => {
  const editor = createEditable(options);
  cleanups.push(editor.destroy);
  return editor;
};

const setup = async (initial: EditableContent = {}, { editing = true, markup = html } = {}) => {
  document.body.innerHTML = markup;
  if (editing) sessionStorage.setItem("__editable_session__", "1");
  const store = memoryAdapter(initial);
  const editor = make();
  editor.init({ storageAdapter: store.adapter });
  const unmount = editor.mount(document.body);
  await flush();
  const $ = <T extends Element = HTMLElement>(selector: string) => document.querySelector(selector) as T;
  return { editor, store, unmount, $ };
};

beforeEach(() => {
  sessionStorage.clear();
  localStorage.clear();
});

afterEach(() => {
  for (const cleanup of cleanups.splice(0)) cleanup();
  document.body.innerHTML = "";
});

describe("rendering", () => {
  it("renders defaults when storage is empty", async () => {
    const { $ } = await setup();
    expect($("h1").textContent).toBe("Hello");
    expect(Array.from(document.querySelectorAll("li"), (li) => li.textContent)).toEqual(["A", "B"]);
  });

  it("renders stored values", async () => {
    const { $ } = await setup({ title: "Stored", features: ["X"] });
    expect($("h1").textContent).toBe("Stored");
    expect(Array.from(document.querySelectorAll("li"), (li) => li.textContent)).toEqual(["X"]);
  });

  it("renders content as text, never as HTML", async () => {
    const { $ } = await setup({ title: '<img src=x onerror="alert(1)">' });
    expect($("h1").querySelector("img")).toBeNull();
    expect($("h1").textContent).toBe('<img src=x onerror="alert(1)">');
  });
});

describe("inline editor", () => {
  it("does nothing on click when edit mode is off", async () => {
    const { $ } = await setup({}, { editing: false });
    $("h1").click();
    expect($("h1").querySelector("input")).toBeNull();
  });

  it("opens an input on click and saves on Enter", async () => {
    const { $, store } = await setup();
    $("h1").click();
    const input = $<HTMLInputElement>("h1 input");
    expect(input.value).toBe("Hello");

    input.value = "New title";
    key(input, "Enter");
    await flush();

    expect(store.save).toHaveBeenCalledTimes(1);
    expect(store.data()).toEqual({ title: "New title" });
    expect($("h1").textContent).toBe("New title");
  });

  it("saves on blur", async () => {
    const { $, store } = await setup();
    $("h1").click();
    const input = $<HTMLInputElement>("h1 input");
    input.value = "Blurred";
    input.dispatchEvent(new Event("blur"));
    await flush();

    expect(store.save).toHaveBeenCalledTimes(1);
    expect($("h1").textContent).toBe("Blurred");
  });

  it("saves once when Enter is followed by blur", async () => {
    const { $, store } = await setup();
    $("h1").click();
    const input = $<HTMLInputElement>("h1 input");
    input.value = "Once";
    key(input, "Enter");
    // Browsers may fire blur when the focused input is removed on re-render.
    input.dispatchEvent(new Event("blur"));
    await flush();

    expect(store.save).toHaveBeenCalledTimes(1);
    expect($("h1").textContent).toBe("Once");
  });

  it("cancels on Escape without saving, even if blur follows", async () => {
    const { $, store } = await setup();
    $("h1").click();
    const input = $<HTMLInputElement>("h1 input");
    input.value = "Discard me";
    key(input, "Escape");
    input.dispatchEvent(new Event("blur"));
    await flush();

    expect(store.save).not.toHaveBeenCalled();
    expect($("h1").textContent).toBe("Hello");
  });

  it("keeps the input open when clicking inside it", async () => {
    const { $ } = await setup();
    $("h1").click();
    const input = $<HTMLInputElement>("h1 input");
    input.click();
    expect($("h1 input")).toBe(input);
  });

  it("does not close a newly opened editor when the previous one finishes saving", async () => {
    const { $ } = await setup();
    $("h1").click();
    const input = $<HTMLInputElement>("h1 input");
    input.value = "First";
    input.dispatchEvent(new Event("blur"));
    $("p").click();
    await flush();

    expect($("h1").textContent).toBe("First");
    expect($("p textarea")).not.toBeNull();
  });

  it("does not save a field that was opened and left unchanged", async () => {
    const { $, store } = await setup();
    $("h1").click();
    $<HTMLInputElement>("h1 input").dispatchEvent(new Event("blur"));
    await flush();

    expect(store.save).not.toHaveBeenCalled();
    expect($("h1").textContent).toBe("Hello");
  });

  it("uses page text without source indentation as the default", async () => {
    document.body.innerHTML = `
      <p data-editable="intro">
        Fresh bread
        every morning.
      </p>`;
    sessionStorage.setItem("__editable_session__", "1");
    const store = memoryAdapter();
    make({ storageAdapter: store.adapter }).mount(document.body);
    await flush();
    const p = document.querySelector("p") as HTMLElement;
    expect(p.textContent).toBe("Fresh bread every morning.");

    p.click();
    const input = p.querySelector("input") as HTMLInputElement;
    expect(input.value).toBe("Fresh bread every morning.");
    key(input, "Escape");
    await flush();
    expect(p.textContent).toBe("Fresh bread every morning.");
    expect(store.save).not.toHaveBeenCalled();
  });

  it("uses a textarea for multiline fields and does not commit on Enter", async () => {
    const { $, store } = await setup();
    $("p").click();
    const textarea = $<HTMLTextAreaElement>("p textarea");
    expect(textarea).not.toBeNull();
    key(textarea, "Enter");
    await flush();
    expect(store.save).not.toHaveBeenCalled();
  });
});

describe("list editor", () => {
  it("edits one item per line, trimming and dropping empty lines", async () => {
    const { $, store } = await setup();
    $("ul").click();
    const textarea = $<HTMLTextAreaElement>("ul textarea");
    expect(textarea.value).toBe("A\nB");

    textarea.value = "  One \n\nTwo\n  ";
    textarea.dispatchEvent(new Event("blur"));
    await flush();

    expect(store.data()).toEqual({ features: ["One", "Two"] });
    expect(Array.from(document.querySelectorAll("li"), (li) => li.textContent)).toEqual(["One", "Two"]);
  });
});

describe("list editor (cancel)", () => {
  it("cancels on Escape without saving, even if blur follows", async () => {
    const { $, store } = await setup();
    $("ul").click();
    const textarea = $<HTMLTextAreaElement>("ul textarea");
    textarea.value = "Discard";
    key(textarea, "Escape");
    textarea.dispatchEvent(new Event("blur"));
    await flush();

    expect(store.save).not.toHaveBeenCalled();
    expect(Array.from(document.querySelectorAll("li"), (li) => li.textContent)).toEqual(["A", "B"]);
  });
});

describe("limits", () => {
  const limited = `
    <p data-editable="price" data-editable-pattern=".*\\d.*" data-editable-maxlength="12" data-editable-required>$12</p>
    <p data-editable="count" data-editable-type="number" data-editable-min="0">3</p>
    <ul data-editable-list="tags" data-editable-maxitems="2" data-editable-maxlength="5"><li>A</li></ul>
  `;
  const limitedSetup = (initial: EditableContent = {}) => setup(initial, { markup: limited });
  const type = (field: HTMLInputElement | HTMLTextAreaElement, value: string) => {
    field.value = value;
    field.dispatchEvent(new Event("input"));
  };

  it("copies data-editable-* limits onto the input", async () => {
    const { $ } = await limitedSetup();
    $("[data-editable=price]").click();
    const input = $<HTMLInputElement>("[data-editable=price] input");
    expect(input.getAttribute("pattern")).toBe(".*\\d.*");
    expect(input.maxLength).toBe(12);
    expect(input.required).toBe(true);

    $("[data-editable=count]").click();
    const number = $<HTMLInputElement>("[data-editable=count] input");
    expect(number.type).toBe("number");
    expect(number.min).toBe("0");
    expect(number.value).toBe("3");
  });

  it("keeps an invalid value open on Enter, shows the browser message and does not save", async () => {
    const { $, store } = await limitedSetup();
    const field = $("[data-editable=price]");
    field.click();
    const input = $<HTMLInputElement>("[data-editable=price] input");
    const report = vi.spyOn(input, "reportValidity");
    input.value = "free";
    key(input, "Enter");
    await flush();

    expect(store.save).not.toHaveBeenCalled();
    expect(report).toHaveBeenCalledTimes(1);
    expect(field.querySelector("input")).toBe(input);
    expect(input.value).toBe("free");
    expect(field.hasAttribute("data-c2e-invalid")).toBe(true);
    expect(input.getAttribute("aria-invalid")).toBe("true");
  });

  it("keeps an invalid value open on blur without pulling focus back, and Escape cancels", async () => {
    const { $, store } = await limitedSetup();
    const field = $("[data-editable=price]");
    field.click();
    const input = $<HTMLInputElement>("[data-editable=price] input");
    const report = vi.spyOn(input, "reportValidity");
    input.value = "";
    input.dispatchEvent(new Event("blur"));
    await flush();

    expect(report).not.toHaveBeenCalled();
    expect(field.querySelector("input")).toBe(input);
    expect(field.hasAttribute("data-c2e-invalid")).toBe(true);

    key(input, "Escape");
    await flush();
    expect(store.save).not.toHaveBeenCalled();
    expect(field.textContent).toBe("$12");
    expect(field.hasAttribute("data-c2e-invalid")).toBe(false);
  });

  it("clears the invalid mark once the value is fixed, then saves", async () => {
    const { $, store } = await limitedSetup();
    const field = $("[data-editable=price]");
    field.click();
    const input = $<HTMLInputElement>("[data-editable=price] input");
    input.value = "free";
    key(input, "Enter");
    type(input, "$15");

    expect(field.hasAttribute("data-c2e-invalid")).toBe(false);
    expect(input.getAttribute("aria-invalid")).toBe("false");

    key(input, "Enter");
    await flush();
    expect(store.data()).toEqual({ price: "$15" });
  });

  it("limits list items and characters per item", async () => {
    const { $, store } = await limitedSetup();
    const list = $("ul");
    list.click();
    const textarea = $<HTMLTextAreaElement>("ul textarea");
    // On lists, maxlength is per item: it is not copied onto the textarea.
    expect(textarea.hasAttribute("maxlength")).toBe(false);

    type(textarea, "A\nB\nC");
    textarea.dispatchEvent(new Event("blur"));
    await flush();
    expect(store.save).not.toHaveBeenCalled();
    expect(textarea.validationMessage).toBe("Max 2 items");

    type(textarea, "A\nToo long");
    textarea.dispatchEvent(new Event("blur"));
    await flush();
    expect(store.save).not.toHaveBeenCalled();
    expect(textarea.validationMessage).toBe("Max 5 characters per item");

    type(textarea, "A\nB");
    textarea.dispatchEvent(new Event("blur"));
    await flush();
    expect(store.data()).toEqual({ tags: ["A", "B"] });
  });

  it("saves a valid open editor when edit mode is turned off", async () => {
    const { $, editor, store } = await limitedSetup();
    $("[data-editable=price]").click();
    $<HTMLInputElement>("[data-editable=price] input").value = "$20";
    await editor.toggleEdit();
    await flush();

    expect(store.data()).toEqual({ price: "$20" });
    expect($("[data-editable=price]").querySelector("input")).toBeNull();
  });

  it("drops an invalid open editor when edit mode is turned off", async () => {
    const { $, editor, store } = await limitedSetup();
    const field = $("[data-editable=price]");
    field.click();
    const input = $<HTMLInputElement>("[data-editable=price] input");
    input.value = "free";
    key(input, "Enter");
    await editor.toggleEdit();
    await flush();

    expect(store.save).not.toHaveBeenCalled();
    expect(field.textContent).toBe("$12");
    expect(field.hasAttribute("data-c2e-invalid")).toBe(false);
  });
});

describe("edit mode", () => {
  it("asks for a password and enables edit mode on match", async () => {
    const editor = make();
    editor.init({ password: "secret", storageAdapter: memoryAdapter().adapter });
    const prompt = vi.fn().mockReturnValueOnce("wrong").mockReturnValueOnce("secret");
    vi.stubGlobal("prompt", prompt);

    editor.toggleEdit();
    await flush();
    expect(editor.isEditing()).toBe(false);

    editor.toggleEdit();
    await flush();
    expect(editor.isEditing()).toBe(true);
    expect(sessionStorage.getItem("__editable_session__")).toBe("1");
    expect(prompt).toHaveBeenCalledTimes(2);

    editor.toggleEdit();
    expect(editor.isEditing()).toBe(false);
    expect(sessionStorage.getItem("__editable_session__")).toBeNull();
  });

  it("uses authorize() instead of the local password when given", async () => {
    const authorize = vi.fn(async (pw: string) => pw === "server-secret");
    const editor = make();
    editor.init({ authorize, storageAdapter: memoryAdapter().adapter });
    vi.stubGlobal(
      "prompt",
      vi.fn(() => "server-secret"),
    );

    editor.toggleEdit();
    await flush();
    expect(authorize).toHaveBeenCalledWith("server-secret");
    expect(editor.isEditing()).toBe(true);
  });

  it("uses promptPassword instead of window.prompt", async () => {
    const prompt = vi.fn();
    vi.stubGlobal("prompt", prompt);
    const promptPassword = vi.fn(async () => "secret");
    const editor = make({ password: "secret", promptPassword, storageAdapter: memoryAdapter().adapter });

    await expect(editor.toggleEdit()).resolves.toBe(true);
    expect(promptPassword).toHaveBeenCalledTimes(1);
    expect(prompt).not.toHaveBeenCalled();
  });

  it("stays off when the prompt is cancelled", async () => {
    const editor = make({ promptPassword: () => null, storageAdapter: memoryAdapter().adapter });
    await expect(editor.toggleEdit()).resolves.toBe(false);
    expect(editor.isEditing()).toBe(false);
  });

  it("shares one prompt between concurrent toggles", async () => {
    const promptPassword = vi.fn(async () => "pw");
    const editor = make({ promptPassword, storageAdapter: memoryAdapter().adapter });
    await Promise.all([editor.toggleEdit(), editor.toggleEdit()]);
    expect(promptPassword).toHaveBeenCalledTimes(1);
    expect(editor.isEditing()).toBe(true);
  });

  it("reports authorize() failures as auth errors", async () => {
    const onError = vi.fn();
    const failure = new Error("network");
    const editor = make({
      promptPassword: () => "pw",
      authorize: () => Promise.reject(failure),
      onError,
      storageAdapter: memoryAdapter().adapter,
    });
    await expect(editor.toggleEdit()).resolves.toBe(false);
    expect(onError).toHaveBeenCalledWith(failure, { type: "auth" });
  });

  it("restores edit mode from sessionStorage", async () => {
    const { editor } = await setup();
    expect(editor.isEditing()).toBe(true);
  });
});

describe("mount", () => {
  it("unmount stops handling clicks", async () => {
    const { $, unmount } = await setup();
    unmount();
    $("h1").click();
    expect($("h1").querySelector("input")).toBeNull();
  });
});

describe("errors", () => {
  const failingSetup = async (adapter: StorageAdapter) => {
    document.body.innerHTML = html;
    sessionStorage.setItem("__editable_session__", "1");
    const editor = make();
    const onSave = vi.fn();
    const onError = vi.fn();
    editor.init({ storageAdapter: adapter, onSave, onError });
    editor.mount(document.body);
    await flush();
    return { editor, onSave, onError, $: (selector: string) => document.querySelector(selector) as HTMLElement };
  };

  it("calls onSave after a successful save", async () => {
    const { editor, onSave } = await failingSetup(memoryAdapter().adapter);
    await editor.saveValue("title", "Saved");
    expect(onSave).toHaveBeenCalledWith("title", "Saved");
  });

  it("rolls back, reports and rejects when the adapter fails to save", async () => {
    const failure = new Error("offline");
    const adapter: StorageAdapter = { load: () => ({ title: "Stored" }), save: () => Promise.reject(failure) };
    const { editor, onSave, onError, $ } = await failingSetup(adapter);

    await expect(editor.saveValue("title", "Lost")).rejects.toBe(failure);
    expect(onError).toHaveBeenCalledWith(failure, { type: "save", id: "title", value: "Lost" });
    expect(onSave).not.toHaveBeenCalled();
    expect(editor.getValue("title", "")).toBe("Stored");
    expect($("h1").textContent).toBe("Stored");
  });

  it("rolls back a field that had no stored value to its default", async () => {
    const adapter: StorageAdapter = { load: () => ({}), save: () => Promise.reject(new Error("offline")) };
    const { $ } = await failingSetup(adapter);
    $("h1").click();
    const input = $("h1 input") as HTMLInputElement;
    input.value = "Lost";
    key(input, "Enter");
    await flush();
    expect($("h1").textContent).toBe("Hello");
  });

  it("refuses to save when content failed to load, so remote data is not overwritten", async () => {
    const save = vi.fn();
    const adapter: StorageAdapter = { load: () => Promise.reject(new Error("500")), save };
    const { editor, onError } = await failingSetup(adapter);

    expect(onError).toHaveBeenCalledWith(expect.any(Error), { type: "load" });
    await expect(editor.saveValue("title", "X")).rejects.toThrow(/failed to load/);
    expect(save).not.toHaveBeenCalled();
  });

  it("logs to console.error when no onError is given", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const editor = make();
    editor.init({ storageAdapter: { load: () => Promise.reject(new Error("boom")), save: () => {} } });
    await flush();
    expect(log).toHaveBeenCalledWith("[click2edit] load failed", expect.any(Error));
  });
});

describe("styling hooks", () => {
  it("marks fields with data-c2e-editing only in edit mode and sets no inline styles", async () => {
    const { $, editor } = await setup();
    expect($("h1").hasAttribute("data-c2e-editing")).toBe(true);
    expect($("ul").hasAttribute("data-c2e-editing")).toBe(true);
    expect($("h1").getAttribute("style")).toBeNull();
    await editor.toggleEdit();
    expect($("h1").hasAttribute("data-c2e-editing")).toBe(false);
  });

  it("gives editors the c2e-input class and marks the field while saving", async () => {
    let release: () => void = () => {};
    const adapter: StorageAdapter = {
      load: () => ({}),
      save: () =>
        new Promise<void>((resolve) => {
          release = resolve;
        }),
    };
    document.body.innerHTML = html;
    sessionStorage.setItem("__editable_session__", "1");
    make({ storageAdapter: adapter }).mount(document.body);
    await flush();
    const $ = (selector: string) => document.querySelector(selector) as HTMLElement;

    $("h1").click();
    const input = $("h1 input") as HTMLInputElement;
    expect(input.className).toBe("c2e-input");
    input.value = "Changed";
    key(input, "Enter");
    await flush();
    expect($("h1").hasAttribute("data-c2e-saving")).toBe(true);
    release();
    await flush();
    expect($("h1").hasAttribute("data-c2e-saving")).toBe(false);
  });
});

describe("keyboard access", () => {
  it("makes fields focusable only in edit mode", async () => {
    const { $, editor } = await setup();
    expect($("h1").tabIndex).toBe(0);
    await editor.toggleEdit();
    expect($("h1").hasAttribute("tabindex")).toBe(false);
  });

  it("opens the editor with Enter and returns focus after Escape", async () => {
    const { $, store } = await setup();
    $("h1").focus();
    key($("h1"), "Enter");
    const input = $<HTMLInputElement>("h1 input");
    expect(input).not.toBeNull();
    key(input, "Escape");
    await flush();
    expect(store.save).not.toHaveBeenCalled();
    expect(document.activeElement).toBe($("h1"));
  });
});

describe("lifecycle", () => {
  const hotkey = () =>
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "E", ctrlKey: true, shiftKey: true, bubbles: true }));

  it("adds no global listeners on import or creation", async () => {
    vi.resetModules();
    const spy = vi.spyOn(window, "addEventListener");
    const mod = await import("../src/index");
    mod.createEditable();
    expect(spy).not.toHaveBeenCalled();
  });

  it("toggles edit mode with Ctrl+Shift+E after init", async () => {
    vi.stubGlobal(
      "prompt",
      vi.fn(() => "pw"),
    );
    const editor = make({ storageAdapter: memoryAdapter().adapter });
    hotkey();
    await flush();
    expect(editor.isEditing()).toBe(true);
  });

  it("respects hotkey: false", async () => {
    const prompt = vi.fn(() => "pw");
    vi.stubGlobal("prompt", prompt);
    make({ storageAdapter: memoryAdapter().adapter, hotkey: false });
    hotkey();
    await flush();
    expect(prompt).not.toHaveBeenCalled();
  });

  it("destroy() removes the hotkey, unmounts roots and drops subscribers", async () => {
    const prompt = vi.fn(() => "pw");
    vi.stubGlobal("prompt", prompt);
    const { editor, $ } = await setup();
    const listener = vi.fn();
    editor.subscribe(listener);

    editor.destroy();
    hotkey();
    $("h1").click();
    await editor.saveValue("title", "x");

    expect(prompt).not.toHaveBeenCalled();
    expect($("h1").querySelector("input")).toBeNull();
    expect(listener).not.toHaveBeenCalled();
  });
});
