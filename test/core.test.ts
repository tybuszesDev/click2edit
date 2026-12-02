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

const setup = async (initial: EditableContent = {}, { editing = true } = {}) => {
  document.body.innerHTML = html;
  if (editing) sessionStorage.setItem("__editable_session__", "1");
  const store = memoryAdapter(initial);
  const editor = createEditable();
  editor.init({ storageAdapter: store.adapter });
  const unmount = editor.mount(document.body);
  cleanups.push(unmount);
  await flush();
  const $ = <T extends Element = HTMLElement>(selector: string) => document.querySelector(selector) as T;
  return { editor, store, unmount, $ };
};

beforeEach(() => {
  sessionStorage.clear();
  localStorage.clear();
});

afterEach(() => {
  cleanups.splice(0).forEach((fn) => fn());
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

describe("edit mode", () => {
  it("asks for a password and enables edit mode on match", async () => {
    const editor = createEditable();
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
    const editor = createEditable();
    editor.init({ authorize, storageAdapter: memoryAdapter().adapter });
    vi.stubGlobal("prompt", vi.fn(() => "server-secret"));

    editor.toggleEdit();
    await flush();
    expect(authorize).toHaveBeenCalledWith("server-secret");
    expect(editor.isEditing()).toBe(true);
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
