import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { afterEach } from 'vitest';
import { useDeletedWorkouts } from '@/application/diary/deleted-workouts-store';

afterEach(() => {
  cleanup();
});
// The pending undos outlive the screens (spec 022), so not the tests.
afterEach(() => {
  useDeletedWorkouts.setState({
    batches: [],
    hidden: new Map(),
    notRestored: [],
    restores: 0,
    superseded: 0,
  });
});
