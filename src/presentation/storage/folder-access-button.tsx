/** Opens the data folder. The browser only allows it from a tap, so every
 * place that asks shares this button. */
import { useStorageStatusStore } from '@/application/storage-status-store';

export function FolderAccessButton({
  label,
  busyLabel = 'Reconnecting…',
}: {
  label: string;
  busyLabel?: string;
}) {
  const reconfirming = useStorageStatusStore((s) => s.reconfirming);
  const reconfirm = useStorageStatusStore((s) => s.reconfirm);
  return (
    <button
      type="button"
      className="button button--primary"
      disabled={reconfirming}
      onClick={() => void reconfirm()}
    >
      {reconfirming ? busyLabel : label}
    </button>
  );
}
