/** A category's colour (spec 016). Decorative: its name always goes with it. */
import type { CategoryColor } from '@/application/catalogue/categories';
import { token } from '@/presentation/design/tokens';
import type { TokenName } from '@/presentation/design/tokens';
import './category.css';

const TOKENS: Record<CategoryColor, TokenName> = {
  blue: '--color-category-blue',
  orange: '--color-category-orange',
  teal: '--color-category-teal',
  plum: '--color-category-plum',
  green: '--color-category-green',
  violet: '--color-category-violet',
};

/** Grey without a category, or for a colour this version doesn't know. */
export function categoryFill(color: CategoryColor | undefined): string {
  return token(
    color && Object.hasOwn(TOKENS, color)
      ? TOKENS[color]
      : '--color-category-none',
  );
}

export function CategoryDot({ color }: { color: CategoryColor | undefined }) {
  return (
    <span
      className="category-dot"
      style={{ backgroundColor: categoryFill(color) }}
      aria-hidden="true"
    />
  );
}
