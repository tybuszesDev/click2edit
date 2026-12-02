import { type EditableInstance, editable } from "click2edit";
import type React from "react";
import { createContext, useContext, useEffect, useMemo, useRef, useState } from "react";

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
  const [saving, setSaving] = useState(false);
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
      const next = raw ?? draft;
      // An unchanged field is not saved, so defaults never get frozen into storage.
      if (commit && next !== current) {
        setSaving(true);
        await save(next);
      }
    } catch {
      // Already reported through onError by saveValue.
    } finally {
      setSaving(false);
      setActive(false);
    }
  };

  const fieldProps = {
    className: "c2e-input",
    value: draft,
    "data-c2e-saving": saving || undefined,
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setDraft(e.target.value),
    onBlur: (e: React.FocusEvent<HTMLInputElement | HTMLTextAreaElement>) => void finish(true, e.currentTarget.value),
    onKeyDown: (e: React.KeyboardEvent<HTMLInputElement | HTMLTextAreaElement>) => {
      if (e.key === "Escape") void finish(false, undefined, true);
      const isInput = e.currentTarget instanceof HTMLInputElement;
      if (e.key === "Enter" && isInput && !e.nativeEvent.isComposing) {
        void finish(true, e.currentTarget.value, true);
      }
    },
  };

  const triggerProps = {
    ref: (el: HTMLElement | null) => {
      trigger.current = el;
    },
    "data-c2e-editing": "",
    onClick: open,
    onKeyDown: (e: React.KeyboardEvent) => {
      if (e.key !== "Enter" && e.key !== " ") return;
      e.preventDefault();
      open();
    },
  };

  return { active, fieldProps, triggerProps };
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
  const { active, fieldProps, triggerProps } = useEditSession(value, (raw) => editor.saveValue(id, raw));

  if (!editing) return <>{value}</>;

  if (active) {
    // biome-ignore lint/a11y/noAutofocus: the editor opens on an explicit user action.
    return multiline ? <textarea autoFocus {...fieldProps} /> : <input autoFocus {...fieldProps} />;
  }

  return (
    // biome-ignore lint/a11y/useSemanticElements: a <button> would restyle inline text inside headings.
    <span role="button" tabIndex={0} {...triggerProps}>
      {value}
    </span>
  );
}

export function EditableList({ id, defaultValue }: EditableListProps) {
  const { editor, editing } = useEditableMode();
  useEditorState(editor);
  const value = editor.getValue<string[]>(id, defaultValue);
  const items = value?.length ? value : defaultValue;
  const { active, fieldProps, triggerProps } = useEditSession(items.join("\n"), (raw) =>
    editor.saveValue(id, toList(raw)),
  );

  const list = (
    <ul>
      {items.map((item, i) => (
        <li key={`${item}-${i}`}>{item}</li>
      ))}
    </ul>
  );

  if (!editing) return list;

  // biome-ignore lint/a11y/noAutofocus: the editor opens on an explicit user action.
  if (active) return <textarea autoFocus {...fieldProps} />;

  return (
    // biome-ignore lint/a11y/useSemanticElements: a <button> cannot contain the <ul>.
    <div role="button" tabIndex={0} {...triggerProps}>
      {list}
    </div>
  );
}
