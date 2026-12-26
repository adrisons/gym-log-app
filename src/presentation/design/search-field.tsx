/**
 * A list's search line (ADR-0034): glyph, unboxed field, a × to clear what
 * is typed, and room for one action at the end, over a hairline.
 */
import { useRef } from 'react';
import type { ReactNode } from 'react';
import { Icon } from './icons';

export interface SearchFieldProps {
  /** Names the field for assistive tech. */
  label: string;
  placeholder: string;
  value: string;
  onChange: (value: string) => void;
  children?: ReactNode;
}

export function SearchField({
  label,
  placeholder,
  value,
  onChange,
  children,
}: SearchFieldProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  return (
    <div className="search-field">
      <Icon name="search" size={18} />
      <input
        ref={inputRef}
        type="text"
        enterKeyHint="search"
        autoComplete="off"
        className="search-field__input"
        aria-label={label}
        placeholder={placeholder}
        value={value}
        onChange={(event) => onChange(event.target.value)}
      />
      {value !== '' && (
        <button
          type="button"
          className="icon-button search-field__clear"
          aria-label="Clear search"
          onClick={() => {
            onChange('');
            inputRef.current?.focus();
          }}
        >
          <Icon name="close" size={18} />
        </button>
      )}
      {children}
    </div>
  );
}
