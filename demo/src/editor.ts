import {
  createEditable,
  type EditableContent,
  httpAdapter,
  localStorageAdapter,
  type StorageAdapter,
} from "click2edit";

// One editor shared by both demo pages. With a backend (Vercel + api/editable.ts)
// content is global; on a static host (GitHub Pages, plain `vite`) it falls back
// to localStorage and any password unlocks edit mode.
const API = "/api/editable";
export const LOCAL_KEY = "__editable_demo_content__";

const local = localStorageAdapter(LOCAL_KEY);
const remote = httpAdapter({ url: API });

const storage: StorageAdapter = {
  async load() {
    try {
      return await remote.load();
    } catch {
      return local.load();
    }
  },
  async save(content: EditableContent) {
    local.save(content);
    try {
      await remote.save(content);
    } catch {
      // No backend in the static demo: localStorage is the source of truth.
    }
  },
};

const authorize = async (password: string) => {
  const res = await fetch(API, {
    method: "POST",
    credentials: "same-origin",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ password }),
  }).catch(() => null);
  const noBackend = !res || res.status === 404 || res.status === 405;
  return noBackend || res.ok;
};

export const editor = createEditable({ storageAdapter: storage, authorize });

export const resetDemo = () => {
  localStorage.removeItem(LOCAL_KEY);
  sessionStorage.removeItem("__editable_session__");
  window.location.reload();
};
