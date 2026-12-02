# click2edit-react

React components for [click2edit](https://github.com/tybuszesDev/click2edit). The core package is framework-agnostic; install this one only if you use React.

![click2edit demo: unlock edit mode, change a headline and a list in place, and see the saved content](https://raw.githubusercontent.com/tybuszesDev/click2edit/main/docs/demo.gif)

```bash
npm i click2edit click2edit-react
```

```tsx
import { createEditable, httpAdapter } from "click2edit";
import { Editable, EditableList, EditableProvider } from "click2edit-react";
import "click2edit/styles.css";

const editor = createEditable({ storageAdapter: httpAdapter({ url: "/api/editable" }) });

export function App() {
  return (
    <EditableProvider editor={editor}>
      <h1><Editable id="hero.title" defaultValue="Hello" /></h1>
      <EditableList id="features" defaultValue={["Fast", "Tiny"]} />
    </EditableProvider>
  );
}
```

### Limits

`<Editable>` takes the native input limits `maxLength`, `minLength`, `required`, `type`, `pattern`, `min`, `max`, `step` and `title`. `type`, `pattern`, `min`, `max` and `step` apply to single-line fields only. `<EditableList>` takes `maxItems` and `maxLength` (per item).

```tsx
<Editable id="plan.price" defaultValue="$12 / month" pattern=".*\d.*" maxLength={16} required />
<EditableList id="features" defaultValue={["Fast", "Tiny"]} maxItems={6} maxLength={30} />
```

A changed value that breaks a limit is not saved: the editor stays open, marked with `aria-invalid` and `data-c2e-invalid`. Enter shows the browser's message; Esc cancels. See [Limits](https://github.com/tybuszesDev/click2edit#limits) in the main README.

`useEditableMode()` returns `{ editor, editing }` for custom UI such as a toggle button. All options (auth, storage, errors) are configured on the core editor; see the [main README](https://github.com/tybuszesDev/click2edit#readme).

MIT
