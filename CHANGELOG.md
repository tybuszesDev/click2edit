# Changelog

## 0.3.1 (2026-12-02)

### Fixed

- Defaults read from page text no longer include the HTML source's indentation and line breaks.
- Closing an editor without changes no longer saves, so page defaults are not copied into storage. Applies to `click2edit-react` too.
- Fields without `data-editable-default` keep their text after Esc.

## 0.3.0 (2026-12-02)

### Breaking

- The React adapter moved to its own package. Run `npm i click2edit-react` and replace `click2edit/react` imports with `click2edit-react`.
- Inline styles were removed. Import `click2edit/styles.css` or style `[data-c2e-editing]` and `.c2e-input` yourself.
- The `Ctrl/Cmd + Shift + E` hotkey is attached by `init()`/`mount()`, not on import.
- `api/editable.ts` requires `EDITABLE_SESSION_SECRET`. It no longer falls back to the password.
- `click2edit/server` sends no CORS headers unless you pass `corsOrigin`.
- Node 22 or later is required for `click2edit/server`.

### Added

- `createEditable(options)` and `destroy()`. Importing the package has no side effects.
- `onSave`, `onError`, `promptPassword` and `hotkey` options. `toggleEdit()` resolves to the new edit state.
- `click2edit/styles.css` with CSS variables, plus `[data-c2e-saving]` while a save is in progress.
- Keyboard access: fields are focusable in edit mode, Enter opens the editor, and focus returns to the field after Enter or Esc.
- `maxBodySize` and `maxFailedAttempts` options for `click2edit/server`.

### Fixed

- Failed saves are no longer silently ignored. They are rolled back and reported, and `httpAdapter` throws on non-2xx responses.
- A failed load no longer lets the next save overwrite all remote content.
- Enter followed by blur saved twice, and Esc could still save through blur. Both are fixed in core and React.
- Clicking inside an open input no longer re-creates it.

### Security

- Constant-time password comparison, a rate limit on failed attempts and a request body size limit in both server implementations.
- `api/editable.ts` does not send wildcard CORS headers and does not expose internal error messages.
