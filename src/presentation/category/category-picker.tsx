/**
 * The category of the exercises being edited (spec 018 FR-001): one in use, a
 * new one, or none. A category has one colour, so a new one for a category in
 * use says that it changes for its other exercises too.
 */
import { useId } from 'react';
import type { ReactNode } from 'react';
import {
  categoryKey,
  findCategory,
  isInCategory,
  listCategories,
  nextCategoryColor,
} from '@/application/catalogue/categories';
import type {
  CategoryChange,
  CategoryColor,
} from '@/application/catalogue/categories';
import type { Exercise } from '@/application/logging/use-cases';
import { Icon } from '@/presentation/design/icons';
import { CategoryDot } from './category-dot';
import { CategoryInput, ColorSelect } from './category-input';
import './category.css';

/** `color` is the one the user chose, if any. */
export type CategoryChoice =
  | { kind: 'unchanged' }
  | { kind: 'none' }
  | { kind: 'existing'; name: string; color?: CategoryColor }
  | { kind: 'new'; name: string; color?: CategoryColor };

/** What the form of an exercise opens on. */
export function currentChoice({ category }: Exercise): CategoryChoice {
  return category
    ? { kind: 'existing', name: category.name }
    : { kind: 'none' };
}

/** A new category needs a name before it can be saved. */
export function isCompleteChoice(choice: CategoryChoice): boolean {
  return choice.kind !== 'new' || choice.name.trim() !== '';
}

/** How many exercises, besides those being edited, are in a category. */
function countOthers(
  name: string,
  catalogue: Exercise[],
  editedIds: readonly string[],
): number {
  return catalogue.filter(
    (exercise) =>
      !editedIds.includes(exercise.id) && isInCategory(exercise, name),
  ).length;
}

/** What `choice` changes in exercises that were in `initial`, if anything. */
export function toCategoryChange(
  initial: string | undefined,
  choice: CategoryChoice,
  catalogue: Exercise[],
  editedIds: readonly string[],
): CategoryChange | undefined {
  const categories = listCategories(catalogue);
  if (choice.kind === 'unchanged') return undefined;
  if (choice.kind === 'none') return initial === undefined ? undefined : null;
  const known = findCategory(choice.name, categories);
  const isInitial =
    initial !== undefined && categoryKey(initial) === categoryKey(choice.name);
  if (
    choice.kind === 'existing' &&
    choice.color &&
    choice.color !== known?.color
  ) {
    return {
      recolored: choice.name,
      color: choice.color,
      joins: !isInitial,
      shared: countOthers(choice.name, catalogue, editedIds) > 0,
    };
  }
  if (isInitial) return undefined;
  return {
    name: known?.name ?? choice.name.trim(),
    color: known?.color ?? choice.color ?? nextCategoryColor(categories),
  };
}

export function CategoryPicker({
  choice,
  onChange,
  catalogue,
  editedIds,
  offerNoChange = false,
}: {
  choice: CategoryChoice;
  onChange: (choice: CategoryChoice) => void;
  catalogue: Exercise[];
  /** The exercises being edited, which don't count as "other". */
  editedIds: readonly string[];
  offerNoChange?: boolean;
}) {
  const noteId = useId();
  const categories = listCategories(catalogue);
  const option = (
    key: string,
    checked: boolean,
    select: CategoryChoice,
    content: ReactNode,
  ) => (
    <button
      key={key}
      type="button"
      role="radio"
      aria-checked={checked}
      className="button category-picker__option"
      onClick={() => {
        // Tapping the chosen one again keeps what was typed under it.
        if (!checked) onChange(select);
      }}
    >
      {content}
    </button>
  );

  const chosen =
    choice.kind === 'existing'
      ? findCategory(choice.name, categories)
      : undefined;
  const typed =
    choice.kind === 'new' ? findCategory(choice.name, categories) : undefined;
  const others = chosen ? countOthers(chosen.name, catalogue, editedIds) : 0;
  const recolors =
    choice.kind === 'existing' &&
    choice.color !== undefined &&
    choice.color !== chosen?.color &&
    others > 0;

  return (
    <>
      <div className="field-label">
        <span>Category</span>
        <div
          role="radiogroup"
          aria-label="Category"
          className="category-picker"
        >
          {offerNoChange &&
            option(
              'unchanged',
              choice.kind === 'unchanged',
              { kind: 'unchanged' },
              'No change',
            )}
          {option(
            'none',
            choice.kind === 'none',
            { kind: 'none' },
            'No category',
          )}
          {categories.map((category) =>
            option(
              `category ${categoryKey(category.name)}`,
              category === chosen,
              { kind: 'existing', name: category.name },
              <>
                <CategoryDot color={category.color} />
                <span>{category.name}</span>
              </>,
            ),
          )}
          {option(
            'new',
            choice.kind === 'new',
            { kind: 'new', name: '' },
            <>
              <Icon name="plus" size={18} />
              New category
            </>,
          )}
        </div>
      </div>

      {choice.kind === 'existing' && chosen && (
        <div className="field-label">
          <ColorSelect
            key={categoryKey(chosen.name)}
            color={choice.color ?? chosen.color}
            onChange={(color) => onChange({ ...choice, color })}
            noteId={recolors ? noteId : undefined}
          >
            <span className="category-input__name category-picker__color">
              Colour of “{chosen.name}”
            </span>
          </ColorSelect>
          {recolors && (
            <p id={noteId} role="status" className="category-notice">
              {others === 1
                ? `This also changes the colour of the other exercise in “${chosen.name}”.`
                : `This also changes the colour of the other ${others} exercises in “${chosen.name}”.`}
            </p>
          )}
        </div>
      )}

      {choice.kind === 'new' && (
        <CategoryInput
          label="New category name"
          name={choice.name}
          onNameChange={(name) => onChange({ ...choice, name })}
          color={typed?.color ?? choice.color ?? nextCategoryColor(categories)}
          onColorChange={(color) => onChange({ ...choice, color })}
          colorLocked={typed !== undefined}
          autoFocus
        >
          {typed
            ? `“${typed.name}” is already a category, so it keeps its colour.`
            : !isCompleteChoice(choice) &&
              'Give it a name, or choose another option.'}
        </CategoryInput>
      )}
    </>
  );
}
