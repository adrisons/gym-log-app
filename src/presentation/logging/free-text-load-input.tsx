/**
 * FR-012: a Free text load. Capped at 40 characters with a visible
 * counter (not just a submit-time rejection). Values already used for this
 * exercise are offered as chips that fill the field, narrowed by what is
 * typed (ADR-0034).
 */
import { useId } from 'react';
import './logging.css';

const MAX_LENGTH = 40;
const MAX_CHIPS = 6;

export interface FreeTextLoadInputProps {
  text: string;
  suggestions: string[];
  onChange: (text: string) => void;
}

export function FreeTextLoadInput({
  text,
  suggestions,
  onChange,
}: FreeTextLoadInputProps) {
  const id = useId();
  const typed = text.trim().toLowerCase();
  const matching = suggestions
    .filter((s) => s !== text && s.toLowerCase().includes(typed))
    .slice(0, MAX_CHIPS);
  return (
    <div className="set-field">
      <span className="set-field__label">
        <label className="detail" htmlFor={id}>
          Machine / setting
        </label>
        <span className="set-field__count">
          {text.length}/{MAX_LENGTH}
        </span>
      </span>
      <span className="set-field__well">
        <input
          id={id}
          type="text"
          maxLength={MAX_LENGTH}
          enterKeyHint="done"
          autoComplete="off"
          className="set-field__text"
          value={text}
          onChange={(event) =>
            onChange(event.target.value.slice(0, MAX_LENGTH))
          }
        />
      </span>
      {matching.length > 0 && (
        <span className="set-field__chips">
          {matching.map((suggestion) => (
            <button
              key={suggestion}
              type="button"
              className="set-field__chip"
              // An imported load may be longer than the field allows.
              onClick={() => onChange(suggestion.slice(0, MAX_LENGTH))}
            >
              {suggestion}
            </button>
          ))}
        </span>
      )}
    </div>
  );
}
