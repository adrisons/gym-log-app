/**
 * Reading and writing JSON files in a directory already open. Nothing here
 * knows about permissions, the picker or the write overlay: that is
 * `FileSystemStorageAdapter`'s job.
 *
 * Every write serializes its whole payload before a single `write()` and then
 * `close()`: File System Access swaps the file on close, so a failure before
 * it never touches the real file (spec 003 research.md §4).
 */
import { StorageError } from '../../application/errors';

/** Files read at the same time. Enough to overlap the waits, without opening
 * thousands of files at once on a long history. */
const PARALLEL_READS = 32;

function isNotFound(error: unknown): boolean {
  return error instanceof DOMException && error.name === 'NotFoundError';
}

/** Wraps a write in `StorageError`, classifying quota failures (spec 003
 * FR-012/FR-012a). */
export async function runWrite<T>(operation: () => Promise<T>): Promise<T> {
  try {
    return await operation();
  } catch (error) {
    if (error instanceof StorageError) throw error;
    const isQuotaExceeded =
      error instanceof DOMException && error.name === 'QuotaExceededError';
    throw new StorageError(
      isQuotaExceeded
        ? 'Storage quota exceeded — nothing was written.'
        : 'File System Access storage operation failed.',
      error,
      isQuotaExceeded ? 'quota-exceeded' : undefined,
    );
  }
}

export async function openDirectoryIfPresent(
  parent: FileSystemDirectoryHandle,
  name: string,
): Promise<FileSystemDirectoryHandle | undefined> {
  try {
    return await parent.getDirectoryHandle(name, { create: false });
  } catch (error) {
    if (isNotFound(error)) return undefined;
    throw error;
  }
}

/** `undefined` when the file doesn't exist. */
export async function readJsonFile<T>(
  dir: FileSystemDirectoryHandle,
  name: string,
): Promise<T | undefined> {
  let handle: FileSystemFileHandle;
  try {
    handle = await dir.getFileHandle(name, { create: false });
  } catch (error) {
    if (isNotFound(error)) return undefined;
    throw error;
  }
  const file = await handle.getFile();
  return JSON.parse(await file.text()) as T;
}

export async function writeJsonFile(
  dir: FileSystemDirectoryHandle,
  name: string,
  value: unknown,
): Promise<void> {
  await runWrite(async () => {
    const handle = await dir.getFileHandle(name, { create: true });
    const writable = await handle.createWritable();
    await writable.write(JSON.stringify(value));
    await writable.close();
  });
}

export async function removeFileIfPresent(
  dir: FileSystemDirectoryHandle,
  name: string,
): Promise<void> {
  await runWrite(async () => {
    try {
      await dir.removeEntry(name);
    } catch (error) {
      if (!isNotFound(error)) throw error;
    }
  });
}

/** Every JSON file directly inside `dir`, in the directory's own order. */
export async function readAllJsonFiles<T>(
  dir: FileSystemDirectoryHandle,
): Promise<{ name: string; value: T }[]> {
  const handles: [string, FileSystemFileHandle][] = [];
  for await (const [name, handle] of dir.entries()) {
    if (handle.kind === 'file' && name.endsWith('.json')) {
      handles.push([name, handle as FileSystemFileHandle]);
    }
  }
  const files: { name: string; value: T }[] = [];
  for (let start = 0; start < handles.length; start += PARALLEL_READS) {
    files.push(
      ...(await Promise.all(
        handles
          .slice(start, start + PARALLEL_READS)
          .map(async ([name, handle]) => ({
            name,
            value: JSON.parse(await (await handle.getFile()).text()) as T,
          })),
      )),
    );
  }
  return files;
}
