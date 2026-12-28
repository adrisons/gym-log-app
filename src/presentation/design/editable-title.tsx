/**
 * A title that turns into a text field when tapped (ADR-0031): no separate
 * edit button. Enter or leaving the field saves, Escape discards. The title
 * itself is a `<button>`, so it is reachable and operable from the keyboard.
 */
import { useEffect, useRef, useState } from 'react';
import { MAX_NAME_LENGTH } from './input-limits';
import './editable-title.css';

export interface EditableTitleProps {
  /** What the title reads while not being edited. */
  text: string;
  /** The stored name, `''` when there is none and `text` is a fallback. */
  value: string;
  /** Names the field, e.g. "Block name". */
  label: string;
  /** Called only when the name changed; `undefined` clears it. */
  onRename: (name: string | undefined) => void;
}

export function EditableTitle({
  text,
  value,
  label,
  onRename,
}: EditableTitleProps) {
  const [input, setInput] = useState<string | undefined>(undefined);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const restoreFocus = useRef(false);
  const editing = input !== undefined;

  useEffect(() => {
    if (!editing && restoreFocus.current) {
      restoreFocus.current = false;
      buttonRef.current?.focus();
    }
  }, [editing]);

  function save() {
    if (input === undefined) return;
    const name = input.trim();
    if (name !== value) onRename(name === '' ? undefined : name);
    setInput(undefined);
  }

  if (input === undefined) {
    return (
      <button
        ref={buttonRef}
        type="button"
        className="editable-title hit-area"
        title="Rename"
        onClick={() => setInput(value)}
      >
        {/* Clips here, not on the button, whose tap area is taller. */}
        <span className="editable-title__text">{text}</span>
      </button>
    );
  }

  return (
    <input
      type="text"
      className="editable-title editable-title--input"
      aria-label={label}
      value={input}
      placeholder={text}
      maxLength={MAX_NAME_LENGTH}
      enterKeyHint="done"
      autoFocus
      onFocus={(event) => event.currentTarget.select()}
      onChange={(event) => setInput(event.target.value)}
      onBlur={save}
      onKeyDown={(event) => {
        if (event.key === 'Enter') {
          event.preventDefault();
          restoreFocus.current = true;
          save();
        } else if (event.key === 'Escape') {
          restoreFocus.current = true;
          setInput(undefined);
        }
      }}
    />
  );
}
