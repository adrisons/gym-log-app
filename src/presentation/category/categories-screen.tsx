/**
 * The categories in use (spec 016 FR-007), reached from Exercises. Each one is
 * edited here, for all its exercises at once; one is added by giving it to an
 * exercise. Deleting one, or several selected, leaves their exercises without
 * a category (spec 018 FR-004).
 */
import { useCallback, useRef, useState } from 'react';
import {
  categoryKey,
  findCategory,
  listCategories,
} from '@/application/catalogue/categories';
import type {
  CategoryInUse,
  ExerciseCategory,
} from '@/application/catalogue/categories';
import { useLoggingSession } from '@/application/logging/logging-store';
import { requireStorage } from '@/application/storage-access';
import { Icon } from '@/presentation/design/icons';
import {
  SelectionBar,
  SelectToggle,
  useSelection,
} from '@/presentation/design/selection';
import { Modal } from '@/presentation/design/modal';
import { LoadFailed } from '@/presentation/errors/load-failed';
import { useScreenLoad } from '@/presentation/errors/use-screen-load';
import { useSetScreenTitle } from '@/presentation/nav/screen-title';
import '../catalogue/catalogue.css';
import { CategoryDot } from './category-dot';
import { CategoryInput } from './category-input';

function countExercises(count: number): string {
  return count === 1 ? '1 exercise' : `${count} exercises`;
}

function DeleteCategoriesDialog({
  categories,
  onDelete,
  onClose,
}: {
  categories: CategoryInUse[];
  onDelete: () => Promise<void>;
  onClose: () => void;
}) {
  const [deleting, setDeleting] = useState(false);
  const [failed, setFailed] = useState(false);
  const exercises = categories.reduce((sum, c) => sum + c.exerciseCount, 0);
  const [only] = categories;

  const confirm = async () => {
    setDeleting(true);
    setFailed(false);
    try {
      await onDelete();
    } catch (error) {
      console.error('Failed to delete categories', error);
      setDeleting(false);
      setFailed(true);
    }
  };

  return (
    <Modal
      role="alertdialog"
      title={
        only && categories.length === 1
          ? `Delete “${only.name}”?`
          : `Delete ${categories.length} categories?`
      }
      onClose={onClose}
    >
      <p>
        {exercises === 1
          ? 'Its exercise stays, without a category.'
          : `The ${exercises} exercises in ${categories.length === 1 ? 'it' : 'them'} stay, without a category.`}{' '}
        This can&apos;t be undone.
      </p>
      {failed && <p role="alert">That wasn&rsquo;t deleted. Try again.</p>}
      <div className="dialog__actions">
        <button
          type="button"
          className="button button--danger button--icon-label"
          disabled={deleting}
          onClick={() => void confirm()}
        >
          <Icon name="trash" />
          Delete
        </button>
        <button
          type="button"
          className="button"
          disabled={deleting}
          onClick={onClose}
        >
          Cancel
        </button>
      </div>
    </Modal>
  );
}

function CategoryName({ category }: { category: CategoryInUse }) {
  return (
    <span className="catalogue-screen__name">
      <span className="category-label catalogue-screen__category">
        <CategoryDot color={category.color} />
        <span>{category.name}</span>
      </span>
      <span className="detail">{countExercises(category.exerciseCount)}</span>
    </span>
  );
}

function EditCategoryPanel({
  category,
  categories,
  onSave,
  onDelete,
  onClose,
}: {
  category: CategoryInUse;
  categories: CategoryInUse[];
  onSave: (changes: Partial<ExerciseCategory>) => Promise<void>;
  onDelete: () => void;
  onClose: () => void;
}) {
  const [name, setName] = useState(category.name);
  const [color, setColor] = useState(category.color);
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  // Its own name in another spelling is not taken.
  const taken = findCategory(
    name,
    categories.filter(
      (other) => categoryKey(other.name) !== categoryKey(category.name),
    ),
  );
  const note =
    name.trim() === ''
      ? 'A category needs a name.'
      : taken && `“${taken.name}” is already a category.`;
  const canSave = !note && !saving;
  const changed = name.trim() !== category.name || color !== category.color;
  const notice =
    changed &&
    (category.exerciseCount === 1
      ? 'This changes for the exercise in this category.'
      : `This changes for all ${category.exerciseCount} exercises in this category.`);

  const save = async () => {
    setSaving(true);
    setFailed(false);
    try {
      // Only what changed: the rest may have been edited in another tab.
      await onSave({
        ...(name.trim() !== category.name && { name }),
        ...(color !== category.color && { color }),
      });
    } catch (error) {
      console.error('Failed to edit a category', error);
      setSaving(false);
      setFailed(true);
    }
  };

  return (
    <Modal title="Edit category" initialFocusRef={inputRef} onClose={onClose}>
      <CategoryInput
        label="Name"
        name={name}
        onNameChange={setName}
        color={color}
        onColorChange={setColor}
        inputRef={inputRef}
      >
        {note || notice}
      </CategoryInput>
      {failed && (
        <p role="alert">That category wasn&rsquo;t saved. Try again.</p>
      )}
      <button
        type="button"
        className="button button--primary button--icon-label"
        disabled={!canSave}
        onClick={() => void save()}
      >
        <Icon name="check" />
        Save changes
      </button>
      <button
        type="button"
        className="button button--icon-label"
        disabled={saving}
        onClick={onDelete}
      >
        <Icon name="trash" />
        Delete category…
      </button>
      <button
        type="button"
        className="button button--icon-label"
        onClick={onClose}
      >
        <Icon name="close" />
        Cancel
      </button>
    </Modal>
  );
}

export function CategoriesScreen() {
  useSetScreenTitle('Categories', '/exercises');
  const editCategory = useLoggingSession((s) => s.editCategory);
  const [categories, setCategories] = useState<CategoryInUse[]>();
  const deleteCategories = useLoggingSession((s) => s.deleteCategories);
  const [editing, setEditing] = useState<CategoryInUse>();
  const [deleting, setDeleting] = useState<CategoryInUse[]>();
  const selection = useSelection();
  // A renamed category gets a new row, so the button that opened the form
  // goes away with the focus.
  const renamedTo = useRef<string>(undefined);

  const { failed, retry: refresh } = useScreenLoad(
    useCallback(async () => {
      const exercises = await requireStorage().listExercises();
      return () => setCategories(listCategories(exercises));
    }, []),
  );

  const selected = (categories ?? []).filter(({ name }) =>
    selection.selected.has(categoryKey(name)),
  );

  return (
    <main className="screen screen--floating-actions" aria-label="Categories">
      {failed && <LoadFailed onRetry={refresh} />}
      {!failed && categories?.length === 0 && (
        <p className="empty-text">
          No categories yet. Add one to an exercise, under its advanced
          settings.
        </p>
      )}
      {!failed && categories && categories.length > 0 && (
        <div className="categories-screen__select">
          {!selection.active && <SelectToggle selection={selection} />}
        </div>
      )}
      {selection.active && (
        <SelectionBar
          noun="category"
          plural="categories"
          selection={selection}
          onDelete={() => setDeleting(selected)}
        />
      )}
      {!failed && categories && categories.length > 0 && (
        <ul className="list">
          {categories.map((category) => (
            <li key={categoryKey(category.name)}>
              {selection.active ? (
                <button
                  type="button"
                  className="list-row catalogue-screen__row selectable-card"
                  aria-pressed={selection.selected.has(
                    categoryKey(category.name),
                  )}
                  onClick={() => selection.toggle(categoryKey(category.name))}
                >
                  <CategoryName category={category} />
                </button>
              ) : (
                <div className="list-row catalogue-screen__row">
                  <CategoryName category={category} />
                  <button
                    ref={(node) => {
                      if (!node) return;
                      if (renamedTo.current !== categoryKey(category.name)) {
                        return;
                      }
                      renamedTo.current = undefined;
                      if (document.activeElement === document.body)
                        node.focus();
                    }}
                    type="button"
                    className="button button--quiet button--icon-label catalogue-screen__manage"
                    aria-label={`Edit ${category.name}`}
                    onClick={() => setEditing({ ...category })}
                  >
                    <Icon name="pencil" />
                    <span className="detail">Edit</span>
                  </button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
      {editing && categories && (
        <EditCategoryPanel
          category={editing}
          categories={categories}
          onSave={async (changes) => {
            try {
              await editCategory(editing.name, changes);
            } finally {
              // Also after a failure: the list may be what is out of date.
              refresh();
            }
            const newKey = categoryKey(changes.name ?? editing.name);
            if (newKey !== categoryKey(editing.name)) {
              renamedTo.current = newKey;
            }
            // Another form may have been opened meanwhile.
            setEditing((open) => (open === editing ? undefined : open));
          }}
          onDelete={() => {
            setEditing(undefined);
            setDeleting([editing]);
          }}
          onClose={() => setEditing(undefined)}
        />
      )}
      {deleting && (
        <DeleteCategoriesDialog
          categories={deleting}
          onDelete={async () => {
            await deleteCategories(deleting.map(({ name }) => name));
            setDeleting(undefined);
            if (selection.active) selection.stop();
            refresh();
          }}
          onClose={() => setDeleting(undefined)}
        />
      )}
    </main>
  );
}
