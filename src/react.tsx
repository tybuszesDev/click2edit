import type React from "react";
import { createContext, useContext, useEffect, useMemo, useRef, useState } from "react";
import { type EditableInstance, editable } from "./core.js";

type EditableProviderProps = { children: React.ReactNode; editor?: EditableInstance };
type EditableContextValue = { editor: EditableInstance; editing: boolean };

const EditableContext = createContext<EditableContextValue>({
  editor: editable,
  editing: false,
});

const useEditorState = (editor: EditableInstance) => {
  const [tick, setTick] = useState(0);
  useEffect(() => editor.subscribe(() => setTick((x) => x + 1)), [editor]);
  return tick;
};

export function EditableProvider({ children, editor = editable }: EditableProviderProps) {
  useEditorState(editor);
  useEffect(() => {
    void editor.load();
  }, [editor]);
  const editing = editor.isEditing();
  const value = useMemo(() => ({ editor, editing }), [editor, editing]);
  return <EditableContext.Provider value={value}>{children}</EditableContext.Provider>;
}

export const useEditableMode = () => useContext(EditableContext);

// Finishes an edit exactly once: Enter + blur must not save twice and
// Escape must not save through the blur fired when the input unmounts.
// The committed value is read from the field itself, never from a stale closure.
// Keyboard exits return focus to the trigger so keyboard users keep their place.
const useEditSession = (current: string, save: (draft: string) => Promise<void>) => {
  const [active, setActive] = useState(false);
  const [draft, setDraft] = useState(current);
  const done = useRef(false);
  const trigger = useRef<HTMLElement | null>(null);
  const refocus = useRef(false);

  useEffect(() => {
    if (active || !refocus.current) return;
    refocus.current = false;
    trigger.current?.focus();
  }, [active]);

  const open = () => {
    done.current = false;
    setDraft(current);
    setActive(true);
  };
  const finish = async (commit: boolean, raw?: string, viaKeyboard = false) => {
    if (done.current) return;
    done.current = true;
    refocus.current = viaKeyboard;
    try {
      if (commit) await save(raw ?? draft);
    } catch {
      // Already reported through onError by saveValue.
    } finally {
      setActive(false);
    }
  };
  const triggerProps = {
    ref: (el: HTMLElement | null) => {
      trigger.current = el;
    },
    onClick: open,
    onKeyDown: (e: React.KeyboardEvent) => {
      if (e.key !== "Enter" && e.key !== " ") return;
      e.preventDefault();
      open();
    },
  };
  return { active, draft, setDraft, finish, triggerProps };
};

const toList = (raw: string) =>
  raw
    .split("\n")
    .map((x) => x.trim())
    .filter(Boolean);

type EditableProps = { id: string; defaultValue: string; multiline?: boolean };
type EditableListProps = { id: string; defaultValue: string[] };

export function Editable({ id, defaultValue, multiline }: EditableProps) {
  const { editor, editing } = useEditableMode();
  useEditorState(editor);
  const value = editor.getValue<string>(id, defaultValue);
  const [hover, setHover] = useState(false);
  const { active, draft, setDraft, finish, triggerProps } = useEditSession(value, (raw) => editor.saveValue(id, raw));

  if (!editing) return <>{value}</>;

  if (active) {
    const props = {
      autoFocus: true,
      value: draft,
      onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setDraft(e.target.value),
      onBlur: (e: React.FocusEvent<HTMLInputElement | HTMLTextAreaElement>) => void finish(true, e.currentTarget.value),
    };
    return multiline ? (
      <textarea {...props} onKeyDown={(e) => e.key === "Escape" && void finish(false, undefined, true)} />
    ) : (
      <input
        {...props}
        onKeyDown={(e) => {
          if (e.key === "Escape") void finish(false, undefined, true);
          if (e.key === "Enter" && !e.nativeEvent.isComposing) void finish(true, e.currentTarget.value, true);
        }}
      />
    );
  }

  return (
    // biome-ignore lint/a11y/useSemanticElements: a <button> would restyle inline text inside headings.
    <span
      role="button"
      tabIndex={0}
      {...triggerProps}
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
      style={{
        display: "inline-flex",
        gap: 8,
        padding: "2px 6px",
        borderRadius: 8,
        border: hover ? "1px solid rgba(59,130,246,0.35)" : "1px solid transparent",
        background: hover ? "rgba(59,130,246,0.07)" : "transparent",
        cursor: "text",
      }}
    >
      <span>{value}</span>
      <small style={{ opacity: hover ? 1 : 0.65, fontSize: 10, textTransform: "uppercase" }}>Edit</small>
    </span>
  );
}

export function EditableList({ id, defaultValue }: EditableListProps) {
  const { editor, editing } = useEditableMode();
  useEditorState(editor);
  const value = editor.getValue<string[]>(id, defaultValue);
  const items = value?.length ? value : defaultValue;
  const [hover, setHover] = useState(false);
  const { active, draft, setDraft, finish, triggerProps } = useEditSession(items.join("\n"), (raw) =>
    editor.saveValue(id, toList(raw)),
  );

  if (!editing)
    return (
      <ul>
        {items.map((item, i) => (
          <li key={`${item}-${i}`}>{item}</li>
        ))}
      </ul>
    );

  if (active) {
    return (
      <textarea
        // biome-ignore lint/a11y/noAutofocus: the editor opens on an explicit user action.
        autoFocus
        value={draft}
        onBlur={(e) => void finish(true, e.currentTarget.value)}
        onChange={(e) => setDraft(e.target.value)}
        onKeyDown={(e) => e.key === "Escape" && void finish(false, undefined, true)}
      />
    );
  }

  return (
    // biome-ignore lint/a11y/useSemanticElements: a <button> cannot contain the <ul>.
    <div
      role="button"
      tabIndex={0}
      {...triggerProps}
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
      style={{
        padding: 10,
        borderRadius: 12,
        border: hover ? "1px solid rgba(59,130,246,0.35)" : "1px solid transparent",
        background: hover ? "rgba(59,130,246,0.07)" : "transparent",
        cursor: "text",
      }}
    >
      <ul>
        {items.map((item, i) => (
          <li key={`${item}-${i}`}>{item}</li>
        ))}
      </ul>
      <small style={{ opacity: hover ? 1 : 0.65, fontSize: 10, textTransform: "uppercase" }}>Edit list</small>
    </div>
  );
}
