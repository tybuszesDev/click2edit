export type EditableContent = Record<string, unknown>;

export type StorageAdapter = {
  load: () => Promise<EditableContent> | EditableContent;
  save: (content: EditableContent) => Promise<void> | void;
};

const isBrowser = () => typeof window !== "undefined";

const safeParse = (input: string | null): EditableContent => {
  if (!input) return {};
  try {
    const parsed = JSON.parse(input) as EditableContent;
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
};

export const localStorageAdapter = (storageKey = "__editable_content__"): StorageAdapter => ({
  load: () => {
    if (!isBrowser()) return {};
    return safeParse(localStorage.getItem(storageKey));
  },
  save: (content) => {
    if (!isBrowser()) return;
    localStorage.setItem(storageKey, JSON.stringify(content));
  },
});

type HttpAdapterOptions = { url: string; password?: string };

export const httpAdapter = ({ url, password }: HttpAdapterOptions): StorageAdapter => {
  const headers: HeadersInit = { "content-type": "application/json" };
  if (password) headers["x-editable-password"] = password;

  return {
    load: async () => {
      const res = await fetch(url, { method: "GET", headers, credentials: "same-origin" });
      if (!res.ok) throw new Error(`GET ${url} failed with HTTP ${res.status}`);
      const data = (await res.json()) as EditableContent;
      return data && typeof data === "object" && !Array.isArray(data) ? data : {};
    },
    save: async (content) => {
      const res = await fetch(url, {
        method: "PUT",
        headers,
        credentials: "same-origin",
        body: JSON.stringify(content),
      });
      if (!res.ok) throw new Error(`PUT ${url} failed with HTTP ${res.status}`);
    },
  };
};

type HttpPasswordAuthOptions = {
  url: string;
  passwordField?: string;
};

export const httpPasswordAuth =
  ({ url, passwordField = "password" }: HttpPasswordAuthOptions) =>
  async (password: string): Promise<boolean> => {
    const res = await fetch(url, {
      method: "POST",
      credentials: "same-origin",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ [passwordField]: password }),
    });
    return res.ok;
  };

type VercelAdapterOptions = {
  password?: string;
  endpoint?: string;
};

export const vercelAdapter = ({ password, endpoint = "/api/editable" }: VercelAdapterOptions = {}): StorageAdapter =>
  httpAdapter({
    url: endpoint,
    password,
  });

type VercelPasswordAuthOptions = { endpoint?: string };

export const vercelPasswordAuth = ({ endpoint = "/api/editable" }: VercelPasswordAuthOptions = {}) =>
  httpPasswordAuth({
    url: endpoint,
  });
