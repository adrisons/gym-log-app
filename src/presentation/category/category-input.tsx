/**
 * A category's name and colour (spec 016). The circle shows the colour and
 * opens the predefined ones.
 */
import { useId, useRef, useState } from 'react';
import type { KeyboardEvent, ReactNode, RefObject } from 'react';
import {
  CATEGORY_COLORS,
  MAX_CATEGORY_NAME_LENGTH,
} from '@/application/catalogue/categories';
import type { CategoryColor } from '@/application/catalogue/categories';
import { Icon } from '@/presentation/design/icons';
import { categoryFill } from './category-dot';
import './category.css';

const COLOR_LABELS: Record<CategoryColor, string> = {
  blue: 'Blue',
  orange: 'Orange',
  teal: 'Teal',
  plum: 'Plum',
  green: 'Green',
  violet: 'Violet',
};

/** How far each key moves the choice. */
const ARROW_STEPS: Record<string, number> = {
  ArrowRight: 1,
  ArrowDown: 1,
  ArrowLeft: -1,
  ArrowUp: -1,
};

/** The circle, at the end of a row with `children`, and its colours below. */
export function ColorSelect({
  color,
  onChange,
  locked = false,
  noteId,
  children,
}: {
  color: CategoryColor;
  onChange: (color: CategoryColor) => void;
  /** It can't be changed here; the note says why. */
  locked?: boolean;
  noteId?: string | undefined;
  children: ReactNode;
}) {
  const [choosing, setChoosing] = useState(false);
  const circleRef = useRef<HTMLButtonElement>(null);
  const open = choosing && !locked;
  // One Tab stop, as in any radio group.
  const tabStop = CATEGORY_COLORS.includes(color) ? color : CATEGORY_COLORS[0];

  /** Arrows choose without closing the list. */
  const chooseWithArrows = (event: KeyboardEvent<HTMLDivElement>) => {
    const step = ARROW_STEPS[event.key];
    if (step === undefined) return;
    event.preventDefault();
    const count = CATEGORY_COLORS.length;
    const next = (CATEGORY_COLORS.indexOf(tabStop) + step + count) % count;
    const chosen = CATEGORY_COLORS[next];
    if (chosen) onChange(chosen);
    const option = event.currentTarget.children[next];
    if (option instanceof HTMLElement) option.focus();
  };

  return (
    <>
      <div className="category-input">
        {children}
        <button
          ref={circleRef}
          type="button"
          className="color-select"
          aria-label={`Category colour: ${COLOR_LABELS[color] ?? 'Grey'}`}
          aria-expanded={open}
          aria-describedby={noteId}
          disabled={locked}
          onClick={() => setChoosing(!choosing)}
        >
          <span
            className="color-circle"
            style={{ backgroundColor: categoryFill(color) }}
          />
          <Icon name={open ? 'chevron-up' : 'chevron-down'} />
        </button>
      </div>
      {open && (
        <div
          role="radiogroup"
          aria-label="Category colour"
          className="category-input__colors"
          onKeyDown={chooseWithArrows}
        >
          {CATEGORY_COLORS.map((option) => (
            <button
              key={option}
              type="button"
              role="radio"
              aria-checked={option === color}
              tabIndex={option === tabStop ? 0 : -1}
              aria-label={COLOR_LABELS[option]}
              className="color-option"
              onClick={() => {
                onChange(option);
                setChoosing(false);
                // The chosen circle is about to go away.
                circleRef.current?.focus();
              }}
            >
              <span
                className="color-circle"
                style={{ backgroundColor: categoryFill(option) }}
              />
            </button>
          ))}
        </div>
      )}
    </>
  );
}

export interface CategoryInputProps {
  label: string;
  name: string;
  onNameChange: (name: string) => void;
  color: CategoryColor;
  onColorChange: (color: CategoryColor) => void;
  /** The colour can't be changed here; `children` says why. */
  colorLocked?: boolean;
  inputRef?: RefObject<HTMLInputElement | null>;
  autoFocus?: boolean;
  /** Said under the field. */
  children?: ReactNode;
}

export function CategoryInput({
  label,
  name,
  onNameChange,
  color,
  onColorChange,
  colorLocked = false,
  inputRef,
  autoFocus = false,
  children,
}: CategoryInputProps) {
  const id = useId();
  const noteId = children ? `${id}-note` : undefined;
  return (
    <div className="field-label">
      <label htmlFor={`${id}-name`}>{label}</label>
      <ColorSelect
        color={color}
        onChange={onColorChange}
        locked={colorLocked}
        noteId={noteId}
      >
        <input
          ref={inputRef}
          id={`${id}-name`}
          type="text"
          className="field-input category-input__name"
          value={name}
          maxLength={MAX_CATEGORY_NAME_LENGTH}
          autoComplete="off"
          autoFocus={autoFocus}
          aria-describedby={noteId}
          onChange={(event) => onNameChange(event.target.value)}
        />
      </ColorSelect>
      {children && (
        <p id={noteId} role="status">
          {children}
        </p>
      )}
    </div>
  );
}
