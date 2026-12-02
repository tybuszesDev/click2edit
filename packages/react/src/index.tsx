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

type Field = HTMLInputElement | HTMLTextAreaElement;

// Finishes an edit exactly once: Enter + blur must not save twice and
// Escape must not save through the blur fired when the input unmounts.
// The committed value is read from the field itself, never from a stale closure.
// Keyboard exits return focus to the trigger so keyboard users keep their place.
// A changed value that breaks a limit is not saved: the editor stays open and
// is marked invalid, so nothing typed is lost. Escape still cancels.
const useEditSession = (current: string, save: (draft: string) => Promise<void>, check?: (draft: string) => string) => {
  const [active, setActive] = useState(false);
  const [saving, setSaving] = useState(false);
  const [invalid, setInvalid] = useState(false);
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
    setInvalid(false);
    setDraft(current);
    setActive(true);
  };

  const finish = async (commit: boolean, field?: Field, viaKeyboard = false) => {
    if (done.current) return;
    const next = field ? field.value : draft;
    // An unchanged field is not saved, so defaults never get frozen into storage.
    const changed = commit && next !== current;
    if (changed && field && !field.checkValidity()) {
      setInvalid(true);
      // Only on Enter: on blur, showing the message could pull focus back into the field.
      if (viaKeyboard) field.reportValidity();
      return;
    }
    done.current = true;
    refocus.current = viaKeyboard;
    try {
      if (changed) {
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
    "data-c2e-invalid": invalid || undefined,
    "aria-invalid": invalid || undefined,
    onChange: (e: React.ChangeEvent<Field>) => {
      const field = e.currentTarget;
      if (check) field.setCustomValidity(check(field.value));
      if (invalid) setInvalid(!field.checkValidity());
      setDraft(field.value);
    },
    onBlur: (e: React.FocusEvent<Field>) => void finish(true, e.currentTarget),
    onKeyDown: (e: React.KeyboardEvent<Field>) => {
      if (e.key === "Escape") void finish(false, undefined, true);
      const isInput = e.currentTarget instanceof HTMLInputElement;
      if (e.key === "Enter" && isInput && !e.nativeEvent.isComposing) {
        void finish(true, e.currentTarget, true);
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

/** Native constraints for the editor. type, pattern, min, max and step apply to single-line fields only. */
type EditableLimits = Pick<
  React.InputHTMLAttributes<HTMLInputElement>,
  "maxLength" | "minLength" | "required" | "type" | "pattern" | "min" | "max" | "step" | "title"
>;
type EditableProps = EditableLimits & { id: string; defaultValue: string; multiline?: boolean };
type EditableListProps = {
  id: string;
  defaultValue: string[];
  /** Most items the list may have. */
  maxItems?: number;
  /** Most characters per item. */
  maxLength?: number;
};

export function Editable({ id, defaultValue, multiline, ...limits }: EditableProps) {
  const { editor, editing } = useEditableMode();
  useEditorState(editor);
  const value = editor.getValue<string>(id, defaultValue);
  const { active, fieldProps, triggerProps } = useEditSession(value, (raw) => editor.saveValue(id, raw));

  if (!editing) return <>{value}</>;

  if (active) {
    const { maxLength, minLength, required, title } = limits;
    return multiline ? (
      // biome-ignore lint/a11y/noAutofocus: the editor opens on an explicit user action.
      <textarea autoFocus {...{ maxLength, minLength, required, title }} {...fieldProps} />
    ) : (
      // biome-ignore lint/a11y/noAutofocus: the editor opens on an explicit user action.
      <input autoFocus {...limits} {...fieldProps} />
    );
  }

  return (
    // biome-ignore lint/a11y/useSemanticElements: a <button> would restyle inline text inside headings.
    <span role="button" tabIndex={0} {...triggerProps}>
      {value}
    </span>
  );
}

export function EditableList({ id, defaultValue, maxItems = Infinity, maxLength = Infinity }: EditableListProps) {
  const { editor, editing } = useEditableMode();
  useEditorState(editor);
  const value = editor.getValue<string[]>(id, defaultValue);
  const items = value?.length ? value : defaultValue;
  const { active, fieldProps, triggerProps } = useEditSession(
    items.join("\n"),
    (raw) => editor.saveValue(id, toList(raw)),
    (raw) => {
      const list = toList(raw);
      return list.length > maxItems
        ? `Max ${maxItems} items`
        : list.some((item) => item.length > maxLength)
          ? `Max ${maxLength} characters per item`
          : "";
    },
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
