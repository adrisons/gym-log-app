/** What a workout was made of (spec 016 FR-006): one segment per category,
 * and each one's share in words, so no colour has to be told apart. */
import type { CategoryShare } from '@/application/diary/category-shares';
import { CategoryDot, categoryFill } from './category-dot';

export function CategoryBar({ shares }: { shares: CategoryShare[] }) {
  if (shares.length === 0) return null;
  return (
    <span className="category-bar">
      <span className="category-bar__track" aria-hidden="true">
        {shares.map(({ name, color, percent }) => (
          <span
            key={name ?? ''}
            className="category-bar__segment"
            style={{ flexGrow: percent, backgroundColor: categoryFill(color) }}
          />
        ))}
      </span>
      <span className="category-bar__legend detail">
        {shares.map(({ name, color, percent }) => (
          <span key={name ?? ''} className="category-label">
            <CategoryDot color={color} />
            <span>{`${name ?? 'No category'} ${percent}%`}</span>
          </span>
        ))}
      </span>
    </span>
  );
}
