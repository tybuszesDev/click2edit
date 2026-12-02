# click2edit

[![npm](https://img.shields.io/npm/v/click2edit.svg)](https://www.npmjs.com/package/click2edit)
[![CI](https://github.com/tybuszesDev/click2edit/actions/workflows/ci.yml/badge.svg)](https://github.com/tybuszesDev/click2edit/actions/workflows/ci.yml)
[![size](https://img.shields.io/bundlephobia/minzip/click2edit)](https://bundlephobia.com/package/click2edit)
[![license](https://img.shields.io/npm/l/click2edit.svg)](./LICENSE)

Click any text on your site, edit it, done. No CMS, no admin panel.

![click2edit demo: unlock edit mode, change a headline and a list in place, and see the saved content](https://raw.githubusercontent.com/tybuszesDev/click2edit/main/docs/demo.gif)

**[Live demo](https://tybuszesdev.github.io/click2edit/)**: press `Ctrl/Cmd + Shift + E`; any password works. Switch to **Developer** view to set limits on the example fields.

- ~2 kB, zero dependencies, framework-agnostic (plain HTML attributes)
- Pluggable storage: `localStorage`, any HTTP API, or your own adapter
- Per-field limits (length, type, pattern, list size), so an edit cannot break your layout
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

## Limits

Limits stop an edit from breaking your layout: a sentence where a heading belongs, letters in a price, ten items in a four-card grid. Add them as attributes; the browser enforces them on the editor.

```html
<h2 data-editable="hero.title" data-editable-maxlength="60" data-editable-required>Hello</h2>
<p data-editable="plan.price" data-editable-pattern=".*\d.*" data-editable-title="Include the price">$12 / month</p>
<span data-editable="contact.email" data-editable-type="email">hi@example.com</span>
<ul data-editable-list="features" data-editable-maxitems="6" data-editable-maxlength="30"></ul>
```

| Attribute | Effect |
| --- | --- |
| `data-editable-maxlength` | Most characters. The browser stops typing and pasting past it. On lists, it applies to each item. |
| `data-editable-minlength` | Fewest characters. |
| `data-editable-required` | The field may not be left empty. |
| `data-editable-type` | `number`, `email`, `url` or `tel`. Single-line fields only. |
| `data-editable-pattern` | A regular expression the whole value must match. Single-line fields only. |
| `data-editable-min` / `-max` / `-step` | Bounds for `data-editable-type="number"`. |
| `data-editable-title` | A hint the browser adds to its message when the pattern does not match. |
| `data-editable-maxitems` | Most items in a list. |

A changed value that breaks a limit is not saved. The editor stays open with what was typed and is marked invalid. Enter shows the browser's message; Esc cancels. Turning edit mode off saves valid open edits and drops invalid ones.

Limits guard the layout against mistakes. They are not a security check: someone with the password can still send any content to your backend.

### Suggesting limits

`click2edit/suggest` proposes limits from each field's current text and layout. It is a separate import, so it adds nothing to the core bundle. Run it in development and paste the result, or apply it at runtime.

```js
import { suggestLimits } from "click2edit/suggest";

console.table(suggestLimits()); // id, attributes to paste, reason
suggestLimits(document, { apply: true }); // or set them on fields that have no limits yet
```

Pass a container to check every field in it, or a single field to check only that one.

It suggests:

- a number input for plain numbers, and `email`, `url` or `tel` for those values;
- a "must contain a number" pattern for short text with a number, such as a price;
- `maxlength` of 1.5 times the current length (change it with the `slack` option), at least 10 characters more, capped to what fits on the field's line when it renders on one line;
- `required` for fields that have text;
- item count and per-item length for lists.

Limits you set yourself always win over `apply`. The helper reads `data-editable` attributes, so it does not see `click2edit-react` fields.

## Styling

Fields in edit mode get `[data-c2e-editing]`, fields being saved get `[data-c2e-saving]`, fields with a value that breaks a limit get `[data-c2e-invalid]`, and inputs get `.c2e-input` (plus `aria-invalid="true"` when invalid). Use `click2edit/styles.css` and theme it with `--c2e-accent`, `--c2e-highlight`, `--c2e-invalid` and `--c2e-radius`, or write your own CSS.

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

The password unlocks the editing UI, but your backend decides who can save. Use `authorize` with a server check. This tool is for marketing copy, not sensitive data: it has no user accounts or roles. [Limits](#limits) run in the browser only, so validate on your server too if bad content must never be stored.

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
