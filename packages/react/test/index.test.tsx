import { createEditable, type EditableContent, type StorageAdapter } from "click2edit";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Editable, EditableList, EditableProvider } from "../src/index";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const memoryAdapter = (initial: EditableContent = {}) => {
  let data: EditableContent = { ...initial };
  const save = vi.fn(async (next: EditableContent) => {
    data = { ...next };
  });
  const adapter: StorageAdapter = { load: async () => ({ ...data }), save };
  return { adapter, save, data: () => data };
};

const type = (el: HTMLInputElement | HTMLTextAreaElement, value: string) => {
  const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(proto, "value")!.set!.call(el, value);
  el.dispatchEvent(new Event("input", { bubbles: true }));
};
const key = (el: Element, k: string) => el.dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true }));
const blur = (el: Element) => el.dispatchEvent(new FocusEvent("focusout", { bubbles: true }));

let root: Root;
let container: HTMLElement;

const defaultTree = (
  <>
    <h1>
      <Editable id="title" defaultValue="Hello" />
    </h1>
    <EditableList id="features" defaultValue={["A", "B"]} />
  </>
);

const setup = async (tree: React.ReactNode = defaultTree) => {
  sessionStorage.setItem("__editable_session__", "1");
  const store = memoryAdapter();
  const editor = createEditable();
  editor.init({ storageAdapter: store.adapter });
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  await act(async () => {
    root.render(<EditableProvider editor={editor}>{tree}</EditableProvider>);
  });
  return { store, editor };
};

beforeEach(() => sessionStorage.clear());
afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

describe("<Editable>", () => {
  it("saves once when Enter is followed by blur", async () => {
    const { store } = await setup();
    await act(async () => container.querySelector<HTMLElement>("h1 > span")!.click());
    const input = container.querySelector("input")!;
    await act(async () => {
      type(input, "Once");
      key(input, "Enter");
      blur(input);
    });
    expect(store.save).toHaveBeenCalledTimes(1);
    expect(store.data()).toEqual({ title: "Once" });
    expect(container.querySelector("input")).toBeNull();
  });

  it("cancels on Escape without saving, even if blur follows", async () => {
    const { store } = await setup();
    await act(async () => container.querySelector<HTMLElement>("h1 > span")!.click());
    const input = container.querySelector("input")!;
    await act(async () => {
      type(input, "Discard");
      key(input, "Escape");
      blur(input);
    });
    expect(store.save).not.toHaveBeenCalled();
    expect(container.querySelector("h1")!.textContent).toContain("Hello");
  });

  it("does not save when left unchanged", async () => {
    const { store } = await setup();
    await act(async () => container.querySelector<HTMLElement>("h1 > span")!.click());
    await act(async () => blur(container.querySelector("input")!));
    expect(store.save).not.toHaveBeenCalled();
    expect(container.querySelector("input")).toBeNull();
  });
});

describe("<EditableList>", () => {
  it("cancels on Escape without saving, even if blur follows", async () => {
    const { store } = await setup();
    await act(async () => container.querySelector<HTMLElement>("ul")!.click());
    const textarea = container.querySelector("textarea")!;
    await act(async () => {
      type(textarea, "Discard");
      key(textarea, "Escape");
      blur(textarea);
    });
    expect(store.save).not.toHaveBeenCalled();
  });

  it("saves trimmed, non-empty lines on blur", async () => {
    const { store } = await setup();
    await act(async () => container.querySelector<HTMLElement>("ul")!.click());
    const textarea = container.querySelector("textarea")!;
    await act(async () => {
      type(textarea, " One \n\nTwo ");
      blur(textarea);
    });
    expect(store.data()).toEqual({ features: ["One", "Two"] });
  });
});

describe("limits", () => {
  const limitedTree = (
    <>
      <p>
        <Editable id="price" defaultValue="$12" pattern=".*\d.*" maxLength={12} required />
      </p>
      <EditableList id="tags" defaultValue={["A"]} maxItems={2} maxLength={5} />
    </>
  );
  const openPrice = async () => {
    await act(async () => container.querySelector<HTMLElement>("p > span")!.click());
    return container.querySelector("input")!;
  };

  it("passes limits to the input", async () => {
    await setup(limitedTree);
    const input = await openPrice();
    expect(input.getAttribute("pattern")).toBe(".*\\d.*");
    expect(input.maxLength).toBe(12);
    expect(input.required).toBe(true);
  });

  it("keeps an invalid value open on Enter and blur, marks it and does not save", async () => {
    const { store } = await setup(limitedTree);
    const input = await openPrice();
    const report = vi.spyOn(input, "reportValidity");
    await act(async () => {
      type(input, "free");
      key(input, "Enter");
    });
    expect(report).toHaveBeenCalledTimes(1);
    await act(async () => blur(input));
    expect(report).toHaveBeenCalledTimes(1);

    expect(store.save).not.toHaveBeenCalled();
    expect(container.querySelector("input")).toBe(input);
    expect(input.value).toBe("free");
    expect(input.getAttribute("aria-invalid")).toBe("true");
    expect(input.hasAttribute("data-c2e-invalid")).toBe(true);
  });

  it("clears the invalid mark once the value is fixed, then saves", async () => {
    const { store } = await setup(limitedTree);
    const input = await openPrice();
    await act(async () => {
      type(input, "free");
      key(input, "Enter");
    });
    await act(async () => type(input, "$15"));
    expect(input.hasAttribute("aria-invalid")).toBe(false);
    await act(async () => key(input, "Enter"));
    expect(store.data()).toEqual({ price: "$15" });
  });

  it("limits list items and characters per item", async () => {
    const { store } = await setup(limitedTree);
    await act(async () => container.querySelector<HTMLElement>("ul")!.click());
    const textarea = container.querySelector("textarea")!;
    await act(async () => {
      type(textarea, "A\nB\nC");
      blur(textarea);
    });
    expect(textarea.validationMessage).toBe("Max 2 items");
    await act(async () => {
      type(textarea, "A\nToo long");
      blur(textarea);
    });
    expect(textarea.validationMessage).toBe("Max 5 characters per item");
    expect(store.save).not.toHaveBeenCalled();

    await act(async () => {
      type(textarea, "A\nB");
      blur(textarea);
    });
    expect(store.data()).toEqual({ tags: ["A", "B"] });
  });
});

describe("keyboard access", () => {
  it("opens with Enter and returns focus to the trigger after Escape", async () => {
    const { store } = await setup();
    const trigger = container.querySelector<HTMLElement>("h1 > [role=button]")!;
    expect(trigger.tabIndex).toBe(0);
    await act(async () => key(trigger, "Enter"));
    const input = container.querySelector("input")!;
    await act(async () => key(input, "Escape"));
    expect(store.save).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(container.querySelector("h1 > [role=button]"));
  });
});

describe("styling hooks", () => {
  it("renders triggers with data-c2e-editing and inputs with c2e-input, no inline styles", async () => {
    await setup();
    const trigger = container.querySelector<HTMLElement>("h1 > [role=button]")!;
    expect(trigger.hasAttribute("data-c2e-editing")).toBe(true);
    expect(container.querySelector("[style]")).toBeNull();
    await act(async () => trigger.click());
    expect(container.querySelector("input")!.className).toBe("c2e-input");
  });
});
