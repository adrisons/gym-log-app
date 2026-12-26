import { expect, it } from 'vitest';
import { StorageError } from '@/application/errors';
import { finishesLaterMessage } from '@/presentation/settings/finishes-later';

it('says what to do for the change to finish (spec 014 FR-002)', () => {
  const message = (kind?: 'quota-exceeded') =>
    finishesLaterMessage('The import', new StorageError('no', undefined, kind));
  expect(message('quota-exceeded')).toMatch(/import started.*free some up/);
  expect(message()).toMatch(/import started.*folder can be used/);
});
