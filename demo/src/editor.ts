import {
  createEditable,
  type EditableContent,
  httpAdapter,
  localStorageAdapter,
  type StorageAdapter,
} from "click2edit";
import { askPassword, toast } from "./ui";

// One editor shared by both demo pages. With a backend (Vercel + api/editable.ts)
// content is global; on a static host (GitHub Pages, plain `vite`) it falls back
// to localStorage and any password unlocks edit mode.
const API = "/api/editable";
const LOCAL_KEY = "__editable_demo_content__";

const local = localStorageAdapter(LOCAL_KEY);
const remote = httpAdapter({ url: API });
// Set once the first load shows there is no backend, so the demo stops calling it.
let hasBackend = true;

// The inspector shows what the storage adapter loads and saves.
type ContentListener = (content: EditableContent) => void;
const contentListeners = new Set<ContentListener>();
export const onContent = (listener: ContentListener) => contentListeners.add(listener);
const publish = (content: EditableContent) => {
  for (const listener of contentListeners) listener(content);
};

const storage: StorageAdapter = {
  async load() {
    let content: EditableContent;
    try {
      content = await remote.load();
    } catch {
      hasBackend = false;
      content = local.load() as EditableContent;
    }
    publish(content);
    return content;
  },
  async save(content: EditableContent) {
    if (hasBackend) await remote.save(content);
    local.save(content);
    publish(content);
  },
};

const authorize = async (password: string) => {
  if (!hasBackend) return true;
  const res = await fetch(API, {
    method: "POST",
    credentials: "same-origin",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ password }),
  }).catch(() => null);
  const noBackend = !res || res.status === 404 || res.status === 405;
  return noBackend || res.ok;
};

export const editor = createEditable({
  storageAdapter: storage,
  authorize,
  promptPassword: askPassword,
  onSave: (id) => toast(`Saved ${id}`),
  onError: (_error, info) =>
    toast(
      info.type === "auth" ? "Could not check the password. Try again." : `Could not ${info.type}. Try again.`,
      "error",
    ),
});

export const resetDemo = () => {
  localStorage.removeItem(LOCAL_KEY);
  sessionStorage.removeItem("__editable_session__");
  window.location.reload();
};
