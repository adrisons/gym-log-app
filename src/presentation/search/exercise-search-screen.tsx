/**
 * FR-007..012: search the catalogue by name/alias, navigate to a result's
 * progression screen.
 */
import { useCallback, useState } from 'react';
import { Link } from 'react-router-dom';
import { requireStorage } from '@/application/storage-access';
import { searchExercises } from '@/application/search/exercise-search';
import type { Exercise } from '@/application/logging/use-cases';
import { Icon } from '@/presentation/design/icons';
import { useSetScreenTitle } from '@/presentation/nav/screen-title';
import { LoadFailed } from '@/presentation/errors/load-failed';
import { useScreenLoad } from '@/presentation/errors/use-screen-load';
import './search.css';

export function ExerciseSearchScreen() {
  useSetScreenTitle('Search exercises');
  const [catalogue, setCatalogue] = useState<Exercise[]>([]);
  const [query, setQuery] = useState('');

  const { failed, retry } = useScreenLoad(
    useCallback(async () => {
      const exercises = await requireStorage().listExercises();
      return () => setCatalogue(exercises);
    }, []),
  );

  // Not the ones from before a failed load: they may be gone.
  const results = failed ? [] : searchExercises(query, catalogue);

  return (
    <main
      className="screen exercise-search-screen"
      aria-label="Exercise search"
    >
      {failed && <LoadFailed onRetry={retry} />}
      <label className="field-label">
        <span>Exercise name</span>
        <input
          type="text"
          className="field-input"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Search by name or alias"
        />
      </label>
      {!failed && query.trim() !== '' && results.length === 0 && (
        <p className="empty-text">No exercises match &ldquo;{query}&rdquo;.</p>
      )}
      <ul className="list exercise-search-screen__results">
        {results.map((exercise) => (
          <li key={exercise.id}>
            <Link
              to={`/exercises/${exercise.id}/progression`}
              state={{ from: '/search' }}
              className="list-row exercise-search-screen__result"
            >
              <Icon name="chart" />
              <span className="exercise-search-screen__result-name">
                {exercise.canonicalName}
              </span>
              <Icon name="chevron-right" />
            </Link>
          </li>
        ))}
      </ul>
    </main>
  );
}
