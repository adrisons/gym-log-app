import type { StorageStatus } from '@/application/ports/storage-status';

type FileSystemStatus = Extract<StorageStatus, { kind: 'file-system' }>;

/** A connected folder with everything saved, unless told otherwise. */
export function fileSystemStatus(
  overrides: Partial<FileSystemStatus> = {},
): FileSystemStatus {
  return {
    kind: 'file-system',
    folderName: 'gym-log-data',
    permission: 'granted',
    unsavedChanges: false,
    unreadableFiles: [],
    ...overrides,
  };
}
