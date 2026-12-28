/** One Undo offer for each pending deletion, over the diary wherever it is
 * scrolled (spec 022 FR-003). */
import { useDeletedWorkouts } from '@/application/diary/deleted-workouts-store';
import { UndoToast } from '@/presentation/logging/undo-toast';
import './diary.css';

export function DeletedWorkoutToasts() {
  const batches = useDeletedWorkouts((s) => s.batches);
  const undo = useDeletedWorkouts((s) => s.undo);
  if (batches.length === 0) return null;
  return (
    <div className="diary-screen__toasts">
      {batches.map(({ batchId, count, expiresAt }) => (
        <UndoToast
          key={batchId}
          message={`${count} session${count === 1 ? '' : 's'} deleted`}
          expiresAt={expiresAt}
          onUndo={() => void undo(batchId)}
        />
      ))}
    </div>
  );
}
