import { type EditableContent, localStorageAdapter, type StorageAdapter } from "./storage.js";

export type ErrorInfo = { type: "load" } | { type: "save"; id: string; value: unknown };

export type InitOptions = {
  password?: string;
  storageKey?: string;
  sessionKey?: string;
  storageAdapter?: StorageAdapter;
  authorize?: (password: string) => Promise<boolean> | boolean;
  /** Called after a value was persisted by the storage adapter. */
  onSave?: (id: string, value: unknown) => void;
  /** Called when loading or saving fails. Defaults to console.error. */
  onError?: (error: unknown, info: ErrorInfo) => void;
};

type Listener = () => void;

type MountedRoot = {
  root: ParentNode;
  clickHandler: (e: Event) => void;
};

const isBrowser = () => typeof window !== "undefined";

const toList = (raw: string) =>
  raw
    .split("\n")
    .map((x) => x.trim())
    .filter(Boolean);

export type EditableInstance = {
  init: (options: InitOptions) => void;
  subscribe: (listener: Listener) => () => void;
  isEditing: () => boolean;
  toggleEdit: () => void;
  getValue: <T>(id: string, defaultValue: T) => T;
  saveValue: <T>(id: string, next: T) => Promise<void>;
  mount: (root?: ParentNode) => () => void;
  load: () => Promise<void>;
};

export function createEditable(): EditableInstance {
  const config = {
    password: "",
    storageKey: "__editable_content__",
    sessionKey: "__editable_session__",
    storageAdapter: undefined as StorageAdapter | undefined,
    authorize: undefined as InitOptions["authorize"],
    onSave: undefined as InitOptions["onSave"],
    onError: undefined as InitOptions["onError"],
  };
  let content: EditableContent = {};
  let loaded = false;
  let loadingPromise: Promise<void> | null = null;
  let editing = false;
  const listeners = new Set<Listener>();
  const mountedRoots = new Set<MountedRoot>();
  const openNodes = new Set<HTMLElement>();

  const adapter = () => config.storageAdapter ?? localStorageAdapter(config.storageKey);
  const notify = () => {
    for (const listener of listeners) listener();
  };

  const reportError = (error: unknown, info: ErrorInfo) => {
    if (config.onError) config.onError(error, info);
    else console.error(`[click2edit] ${info.type} failed`, error);
  };

  // Never rejects: failures go to onError and leave `loaded` false, so the
  // next load() retries and saveValue() refuses to overwrite unknown content.
  const load = async () => {
    if (loaded) return;
    if (loadingPromise) return loadingPromise;
    loadingPromise = Promise.resolve()
      .then(() => adapter().load())
      .then((next) => {
        content = next || {};
        loaded = true;
      })
      .catch((error) => reportError(error, { type: "load" }))
      .finally(() => {
        loadingPromise = null;
        notify();
      });
    return loadingPromise;
  };

  const persistSession = () => {
    if (!isBrowser()) return;
    if (editing) sessionStorage.setItem(config.sessionKey, "1");
    else sessionStorage.removeItem(config.sessionKey);
  };

  // Optimistic: the new value renders immediately and is rolled back if the
  // adapter rejects. Rejects with the adapter error after reporting it.
  const saveValue = async <T>(id: string, next: T) => {
    await load();
    if (!loaded) {
      const error = new Error("Content failed to load; refusing to save over it");
      reportError(error, { type: "save", id, value: next });
      throw error;
    }
    const hadPrevious = Object.hasOwn(content, id);
    const previous = content[id];
    content = { ...content, [id]: next };
    notify();
    try {
      await adapter().save(content);
    } catch (error) {
      if (content[id] === next) {
        const { [id]: _, ...rest } = content;
        content = hadPrevious ? { ...rest, [id]: previous } : rest;
        notify();
      }
      reportError(error, { type: "save", id, value: next });
      throw error;
    }
    config.onSave?.(id, next);
  };

  const getValue = <T>(id: string, defaultValue: T): T => (content[id] as T | undefined) ?? defaultValue;

  const applyInlineStyles = (node: HTMLElement) => {
    node.style.cursor = editing ? "text" : "";
    node.style.border = editing ? "1px solid rgba(59,130,246,0.35)" : "";
    node.style.borderRadius = editing ? "8px" : "";
    node.style.padding = editing ? "2px 6px" : "";
    node.style.background = editing ? "rgba(59,130,246,0.07)" : "";
    node.style.transition = "all 160ms ease";
  };

  const applyListStyles = (node: HTMLElement) => {
    node.style.cursor = editing ? "text" : "";
    node.style.border = editing ? "1px solid rgba(59,130,246,0.35)" : "";
    node.style.borderRadius = editing ? "10px" : "";
    node.style.padding = editing ? "10px 12px" : "";
    node.style.background = editing ? "rgba(59,130,246,0.07)" : "";
    node.style.transition = "all 160ms ease";
  };

  const setFocusable = (node: HTMLElement) => {
    if (editing) node.tabIndex = 0;
    else node.removeAttribute("tabindex");
  };

  // Every editor finishes exactly once: Enter + blur must not save twice,
  // and Escape must not save through the blur fired when the input is removed.
  const bindEditor = (
    node: HTMLElement,
    field: HTMLInputElement | HTMLTextAreaElement,
    commitOnEnter: boolean,
    save: (raw: string) => Promise<void>,
  ) => {
    let done = false;
    openNodes.add(node);
    // Keyboard exits return focus to the field so keyboard users keep their place.
    const finish = async (commit: boolean, refocus = false) => {
      if (done) return;
      done = true;
      try {
        if (commit) await save(field.value);
      } catch {
        // Already reported through onError by saveValue.
      } finally {
        openNodes.delete(node);
        renderMountedRoots();
        if (refocus) node.focus();
      }
    };
    field.addEventListener("blur", () => void finish(true));
    field.addEventListener("keydown", (e) => {
      const event = e as KeyboardEvent;
      if (event.key === "Escape") void finish(false, true);
      else if (event.key === "Enter" && commitOnEnter && !event.isComposing) {
        event.preventDefault();
        void finish(true, true);
      }
    });
  };

  const openInlineEditor = (node: HTMLElement, id: string, multiline: boolean) => {
    const initial = getValue<string>(id, node.dataset.editableValue || node.textContent || "");
    const input = document.createElement(multiline ? "textarea" : "input");
    input.value = initial;
    input.style.width = "100%";
    input.style.font = "inherit";
    input.style.borderRadius = "10px";
    input.style.border = "1px solid #93c5fd";
    input.style.padding = "8px 10px";
    input.style.outline = "none";
    input.style.boxShadow = "0 0 0 3px rgba(59,130,246,0.12)";
    if (input instanceof HTMLTextAreaElement) input.style.minHeight = "88px";

    bindEditor(node, input, !multiline, (raw) => saveValue(id, raw));

    node.replaceChildren(input);
    input.focus();
    input.select();
  };

  const openListEditor = (node: HTMLElement, id: string) => {
    const items = getValue<string[]>(id, []);
    const draft = items.length
      ? items.join("\n")
      : Array.from(node.querySelectorAll("li"))
          .map((x) => x.textContent || "")
          .join("\n");
    const textarea = document.createElement("textarea");
    textarea.value = draft;
    textarea.style.width = "100%";
    textarea.style.minHeight = "110px";
    textarea.style.font = "inherit";
    textarea.style.borderRadius = "10px";
    textarea.style.border = "1px solid #93c5fd";
    textarea.style.padding = "8px 10px";
    textarea.style.outline = "none";
    textarea.style.boxShadow = "0 0 0 3px rgba(59,130,246,0.12)";

    bindEditor(node, textarea, false, (raw) => saveValue(id, toList(raw)));

    node.replaceChildren(textarea);
    textarea.focus();
  };

  const renderMountedRoots = () => {
    mountedRoots.forEach(({ root }) => {
      root.querySelectorAll<HTMLElement>("[data-editable]").forEach((node) => {
        if (openNodes.has(node)) return;
        const id = node.dataset.editable || "";
        const fallback = node.dataset.editableDefault || node.textContent || "";
        const value = getValue<string>(id, fallback);
        node.textContent = value;
        applyInlineStyles(node);
        setFocusable(node);
      });

      root.querySelectorAll<HTMLElement>("[data-editable-list]").forEach((node) => {
        if (openNodes.has(node)) return;
        const id = node.dataset.editableList || "";
        const fallback = (node.dataset.editableDefault || "")
          .split("|")
          .map((x) => x.trim())
          .filter(Boolean);
        const items = getValue<string[]>(id, fallback);
        node.replaceChildren(
          ...items.map((item) => {
            const li = document.createElement("li");
            li.textContent = item;
            return li;
          }),
        );
        applyListStyles(node);
        setFocusable(node);
      });
    });
  };

  const mount = (root: ParentNode = document) => {
    const open = (event: Event, target: HTMLElement) => {
      const field = target.closest<HTMLElement>("[data-editable]");
      const list = target.closest<HTMLElement>("[data-editable-list]");
      if ((field && openNodes.has(field)) || (list && openNodes.has(list))) return;
      if (field) {
        event.preventDefault();
        openInlineEditor(field, field.dataset.editable || "", field.dataset.editableMultiline === "true");
      } else if (list) {
        event.preventDefault();
        openListEditor(list, list.dataset.editableList || "");
      }
    };
    const clickHandler = (event: Event) => {
      if (editing && event.target instanceof HTMLElement) open(event, event.target);
    };
    // Enter on a focused field (not on an open input inside it) opens the editor.
    const keyHandler = (event: Event) => {
      const { key, target } = event as KeyboardEvent;
      if (!editing || key !== "Enter" || !(target instanceof HTMLElement)) return;
      if (target.matches("[data-editable], [data-editable-list]")) open(event, target);
    };

    const mounted = { root, clickHandler };
    mountedRoots.add(mounted);
    root.addEventListener("click", clickHandler);
    root.addEventListener("keydown", keyHandler);
    void load().then(renderMountedRoots);
    const unsub = subscribe(renderMountedRoots);

    return () => {
      unsub();
      mountedRoots.delete(mounted);
      root.removeEventListener("click", clickHandler);
      root.removeEventListener("keydown", keyHandler);
    };
  };

  const subscribe = (listener: Listener) => {
    listeners.add(listener);
    return () => listeners.delete(listener);
  };

  const toggleEdit = () => {
    if (!isBrowser()) return;
    if (!editing) {
      const attemptEnable = async () => {
        const entered = window.prompt("Editable password:") || "";
        if (!entered) return;
        if (config.authorize) {
          const ok = await Promise.resolve(config.authorize(entered)).catch(() => false);
          if (!ok) return;
        } else {
          const ok = !config.password || entered === config.password;
          if (!ok) return;
        }
        editing = true;
        persistSession();
        notify();
      };
      void attemptEnable();
      return;
    }
    editing = !editing;
    persistSession();
    notify();
  };

  const init = (options: InitOptions) => {
    Object.assign(config, options);
    if (isBrowser()) editing = sessionStorage.getItem(config.sessionKey) === "1";
    loaded = false;
    void load();
    notify();
  };

  if (isBrowser()) {
    window.addEventListener("keydown", (e) => {
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === "e") {
        e.preventDefault();
        toggleEdit();
      }
    });
  }

  return {
    init,
    subscribe,
    isEditing: () => editing,
    toggleEdit,
    getValue,
    saveValue,
    mount,
    load,
  };
}

export const editable = createEditable();
