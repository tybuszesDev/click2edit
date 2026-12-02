# click2edit-react

React components for [click2edit](https://github.com/tybuszesDev/click2edit). The core package is framework-agnostic; install this one only if you use React.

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

`useEditableMode()` returns `{ editor, editing }` for custom UI such as a toggle button. All options (auth, storage, errors) are configured on the core editor; see the [main README](https://github.com/tybuszesDev/click2edit#readme).

MIT
