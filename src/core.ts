import { type EditableContent, localStorageAdapter, type StorageAdapter } from "./storage.js";

export type ErrorInfo = { type: "load" } | { type: "auth" } | { type: "save"; id: string; value: unknown };

export type InitOptions = {
  password?: string;
  storageKey?: string;
  sessionKey?: string;
  storageAdapter?: StorageAdapter;
  authorize?: (password: string) => Promise<boolean> | boolean;
  /**
   * Asks for the password when edit mode is turned on, e.g. with your own modal.
   * Return null or "" to cancel. Default: window.prompt.
   */
  promptPassword?: () => Promise<string | null | undefined> | string | null | undefined;
  /** Called after a value was persisted by the storage adapter. */
  onSave?: (id: string, value: unknown) => void;
  /** Called when loading or saving fails. Defaults to console.error. */
  onError?: (error: unknown, info: ErrorInfo) => void;
  /** Toggle edit mode with Ctrl/Cmd + Shift + E. Default: true. */
  hotkey?: boolean;
};

type Listener = () => void;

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
  /** Resolves to the new edit state; turning it on asks for the password. */
  toggleEdit: () => Promise<boolean>;
  getValue: <T>(id: string, defaultValue: T) => T;
  saveValue: <T>(id: string, next: T) => Promise<void>;
  mount: (root?: ParentNode) => () => void;
  load: () => Promise<void>;
  /** Unmounts all roots, removes the hotkey listener and drops subscribers. */
  destroy: () => void;
};

/**
 * Creates an independent editor. Nothing touches the DOM or global listeners
 * until init() or mount() is called.
 */
export function createEditable(options?: InitOptions): EditableInstance {
  const config = {
    password: "",
    storageKey: "__editable_content__",
    sessionKey: "__editable_session__",
    storageAdapter: undefined as StorageAdapter | undefined,
    authorize: undefined as InitOptions["authorize"],
    promptPassword: undefined as InitOptions["promptPassword"],
    onSave: undefined as InitOptions["onSave"],
    onError: undefined as InitOptions["onError"],
    hotkey: true,
  };
  let content: EditableContent = {};
  let loaded = false;
  let loadingPromise: Promise<void> | null = null;
  let editing = false;
  const listeners = new Set<Listener>();
  const mountedRoots = new Set<ParentNode>();
  const unmounts = new Set<() => void>();
  const openNodes = new Set<HTMLElement>();
  let removeHotkey: (() => void) | null = null;
  let authorizing: Promise<boolean> | null = null;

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
    mountedRoots.forEach((root) => {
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

    syncHotkey();
    mountedRoots.add(root);
    root.addEventListener("click", clickHandler);
    root.addEventListener("keydown", keyHandler);
    void load().then(renderMountedRoots);
    const unsub = subscribe(renderMountedRoots);

    const unmount = () => {
      unsub();
      unmounts.delete(unmount);
      mountedRoots.delete(root);
      root.removeEventListener("click", clickHandler);
      root.removeEventListener("keydown", keyHandler);
    };
    unmounts.add(unmount);
    return unmount;
  };

  const subscribe = (listener: Listener) => {
    listeners.add(listener);
    return () => listeners.delete(listener);
  };

  const setEditing = (next: boolean) => {
    editing = next;
    persistSession();
    notify();
  };

  const enableEditing = async () => {
    const ask = config.promptPassword ?? (() => window.prompt("Editable password:"));
    try {
      const entered = (await ask()) || "";
      if (!entered) return false;
      const { authorize, password } = config;
      const ok = authorize ? await authorize(entered) : !password || entered === password;
      if (ok) setEditing(true);
      return ok;
    } catch (error) {
      reportError(error, { type: "auth" });
      return false;
    }
  };

  // Concurrent calls while the password prompt is open share one attempt.
  const toggleEdit = async () => {
    if (!isBrowser()) return false;
    if (editing) {
      setEditing(false);
      return false;
    }
    authorizing ??= enableEditing().finally(() => {
      authorizing = null;
    });
    return authorizing;
  };

  // Attached lazily by init()/mount() and removed by destroy(), so importing
  // or creating an editor never adds global listeners.
  const syncHotkey = () => {
    if (!isBrowser()) return;
    if (!config.hotkey) {
      removeHotkey?.();
      removeHotkey = null;
      return;
    }
    if (removeHotkey) return;
    const onKeydown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === "e") {
        e.preventDefault();
        toggleEdit();
      }
    };
    window.addEventListener("keydown", onKeydown);
    removeHotkey = () => window.removeEventListener("keydown", onKeydown);
  };

  const init = (options: InitOptions) => {
    Object.assign(config, options);
    if (isBrowser()) editing = sessionStorage.getItem(config.sessionKey) === "1";
    syncHotkey();
    loaded = false;
    void load();
    notify();
  };

  const destroy = () => {
    for (const unmount of [...unmounts]) unmount();
    removeHotkey?.();
    removeHotkey = null;
    listeners.clear();
  };

  const instance: EditableInstance = {
    init,
    subscribe,
    isEditing: () => editing,
    toggleEdit,
    getValue,
    saveValue,
    mount,
    load,
    destroy,
  };
  if (options) init(options);
  return instance;
}

/** Shared default instance. Like any editor, it is inert until init() or mount(). */
export const editable = /* @__PURE__ */ createEditable();
