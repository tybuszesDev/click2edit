# click2edit

[![npm](https://img.shields.io/npm/v/click2edit.svg)](https://www.npmjs.com/package/click2edit)
[![CI](https://github.com/tybuszesDev/click2edit/actions/workflows/ci.yml/badge.svg)](https://github.com/tybuszesDev/click2edit/actions/workflows/ci.yml)
[![size](https://img.shields.io/bundlephobia/minzip/click2edit)](https://bundlephobia.com/package/click2edit)
[![license](https://img.shields.io/npm/l/click2edit.svg)](./LICENSE)

Click any text on your site, edit it, done. No CMS, no admin panel.

**[Live demo](https://tybuszesdev.github.io/click2edit/)**: press `Ctrl/Cmd + Shift + E`; any password works.

- ~1.7 kB, zero dependencies, framework-agnostic (plain HTML attributes)
- Pluggable storage: `localStorage`, any HTTP API, or your own adapter
- Server-side password check; a tiny Node server and a Vercel handler are included
- Keyboard accessible; content is always rendered as text, never as HTML

## Install

```bash
npm i click2edit
```

## Usage

```html
<h1 data-editable="hero.title">Hello</h1>
<p data-editable="hero.text" data-editable-multiline="true">Some text</p>
<ul data-editable-list="features" data-editable-default="Fast|Tiny"></ul>
```

```js
// Backend: e.g. the Vercel handler from "Storage backends" below.
import { createEditable, httpAdapter, httpPasswordAuth } from "click2edit";
import "click2edit/styles.css"; // optional default look

const editor = createEditable({
  storageAdapter: httpAdapter({ url: "/api/editable" }),
  authorize: httpPasswordAuth({ url: "/api/editable" }),
  onError: (error, info) => alert(`Could not ${info.type}`),
});

editor.mount(document);
```

Press `Ctrl/Cmd + Shift + E` (or call `editor.toggleEdit()`) and enter the password. Click a field to edit it: Enter or click away saves, Esc cancels.

## Options

| Option | Description |
| --- | --- |
| `storageAdapter` | Where content lives. Default: `localStorageAdapter()`. |
| `authorize(password)` | Server-side password check. Recommended. |
| `password` | Client-side password. Visible in your bundle: demos only. |
| `promptPassword()` | Your own password UI instead of `window.prompt`. |
| `onSave(id, value)` / `onError(error, info)` | Save and load/auth/save failure hooks. Failed saves are rolled back. |
| `hotkey` | `false` disables `Ctrl/Cmd + Shift + E`. |

`editor.destroy()` removes every listener. Importing the package has no side effects.

## Styling

Fields in edit mode get `[data-c2e-editing]`, fields being saved get `[data-c2e-saving]`, and inputs get `.c2e-input`. Use `click2edit/styles.css` and theme it with `--c2e-accent`, `--c2e-highlight` and `--c2e-radius`, or write your own CSS.

## Storage backends

- **Node:** `click2edit/server` stores content in a JSON file. It includes a password check, a rate limit and a body size limit. It checks the `x-editable-password` header, so pair it with `httpAdapter({ url, password })`. That password ships in your client bundle, so use this for local or internal sites.

  ```js
  import { createEditableServer } from "click2edit/server";
  createEditableServer({ password: process.env.EDITABLE_PASSWORD, corsOrigin: "https://my-site.com" }).start();
  ```

- **Vercel:** copy [`api/editable.ts`](./api/editable.ts) and set `EDITABLE_PASSWORD`, `EDITABLE_SESSION_SECRET` and `BLOB_READ_WRITE_TOKEN`. Use `vercelAdapter()` and `vercelPasswordAuth()` on the client.
- **Custom:** implement `{ load(): content, save(content) }`. Either method can be async.

## React

Install [`click2edit-react`](./packages/react) only if you need components. The core stays React-free.

```bash
npm i click2edit click2edit-react
```

## Security

The password unlocks the editing UI, but your backend decides who can save. Use `authorize` with a server check. This tool is for marketing copy, not sensitive data: it has no user accounts or roles.

## Development

```bash
npm install
npm test          # Vitest + happy-dom
npm run lint      # Biome
npm run demo      # http://localhost:5173
```

The repo is an npm workspace: [`packages/click2edit`](./packages/click2edit) (core) and [`packages/react`](./packages/react) (adapter). See [CHANGELOG.md](./CHANGELOG.md).

## License

MIT
