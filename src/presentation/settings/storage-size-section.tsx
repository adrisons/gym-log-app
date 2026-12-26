/**
 * FR-001-004: a whole-number KB/MB readout of the device's stored data,
 * inside the Storage section — computed fresh whenever this
 * section mounts (the Data section's own on-mount-read convention), never
 * cached and never a live/background-polling counter (Non-Goals).
 */
import { useEffect, useState } from 'react';
import { requireStorage } from '@/application/storage-access';
import { computeStorageSizeLabel } from '@/application/settings/storage-size';

export function StorageSizeSection() {
  const [label, setLabel] = useState<string | undefined>(undefined);

  useEffect(() => {
    computeStorageSizeLabel(requireStorage()).then(
      setLabel,
      // No figure is better than a wrong one; `StorageNotice` says why.
      (error: unknown) => console.error('Failed to measure the data', error),
    );
  }, []);

  if (!label) return null;

  return (
    <p className="settings-size">
      <span className="settings-size__figure">{label}</span>{' '}
      <span className="detail">used by your data</span>
    </p>
  );
}
