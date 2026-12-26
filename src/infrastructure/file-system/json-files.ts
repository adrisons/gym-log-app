/**
 * Reading, writing and removing the JSON files of the data folder. `path`
 * is relative to the folder, with at most one subfolder
 * (`sessions/<id>.json`).
 *
 * A write serializes everything before touching the file, and the platform
 * only swaps the new content in on `close()`, so a failed write never
 * damages the existing file (spec 003 research.md §4).
 */
import { StorageError } from '../../application/errors';

function isNotFound(error: unknown): boolean {
  return error instanceof DOMException && error.name === 'NotFoundError';
}

/** The platform can't read this file now, but may later. */
export function isLocked(error: unknown): boolean {
  return error instanceof DOMException && error.name === 'NotReadableError';
}

async function ifFound<T>(operation: () => Promise<T>): Promise<T | undefined> {
  try {
    return await operation();
  } catch (error) {
    if (isNotFound(error)) return undefined;
    throw error;
  }
}

async function locate(
  root: FileSystemDirectoryHandle,
  path: string,
  create: boolean,
): Promise<{ dir: FileSystemDirectoryHandle; name: string }> {
  const slash = path.indexOf('/');
  if (slash === -1) return { dir: root, name: path };
  // A second "/" stays in the name, which the platform refuses.
  const dir = await root.getDirectoryHandle(path.slice(0, slash), { create });
  return { dir, name: path.slice(slash + 1) };
}

/** `undefined` means the file doesn't exist. */
function openFile(
  root: FileSystemDirectoryHandle,
  path: string,
): Promise<File | undefined> {
  return ifFound(async () => {
    const { dir, name } = await locate(root, path, false);
    return (await dir.getFileHandle(name)).getFile();
  });
}

export async function readText(
  root: FileSystemDirectoryHandle,
  path: string,
): Promise<string | undefined> {
  return (await openFile(root, path))?.text();
}

/** Byte for byte: a damaged file may not even be text. Says whether there
 * was a file to copy. */
export async function copyFile(
  root: FileSystemDirectoryHandle,
  from: string,
  to: string,
): Promise<boolean> {
  const file = await openFile(root, from);
  if (!file) return false;
  await writeText(root, to, await file.arrayBuffer());
  return true;
}

/** Rejects with an `unreadable` `StorageError` when the content isn't JSON
 * or `isExpected` doesn't recognise it. */
export async function readJson<T>(
  root: FileSystemDirectoryHandle,
  path: string,
  isExpected: (value: unknown) => boolean = () => true,
): Promise<T | undefined> {
  let text: string | undefined;
  try {
    text = await readText(root, path);
  } catch (error) {
    // Only this file is affected, so the rest can still be shown.
    throw isLocked(error) ? unreadable(path, error) : error;
  }
  if (text === undefined) return undefined;
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch (error) {
    throw unreadable(path, error);
  }
  if (!isExpected(value)) throw unreadable(path);
  return value as T;
}

export function isUnreadable(error: unknown): boolean {
  return error instanceof StorageError && error.kind === 'unreadable';
}

/** For files the app can do without: a damaged one counts as missing. */
export async function ifReadable<T>(
  reading: Promise<T>,
): Promise<T | undefined> {
  try {
    return await reading;
  } catch (error) {
    if (!isUnreadable(error)) throw error;
    return undefined;
  }
}

function unreadable(path: string, cause?: unknown): StorageError {
  return new StorageError(
    `The file “${path}” in your data folder can’t be read. It has not been changed.`,
    cause,
    'unreadable',
  );
}

export async function writeText(
  root: FileSystemDirectoryHandle,
  path: string,
  content: string | ArrayBuffer,
): Promise<void> {
  const { dir, name } = await locate(root, path, true);
  const file = await dir.getFileHandle(name, { create: true });
  try {
    const writable = await file.createWritable();
    await writable.write(content);
    await writable.close();
  } catch (error) {
    await removeIfEmpty(dir, file);
    throw error;
  }
}

/** Creating a file and filling it are two steps: a new one that couldn't be
 * filled would look damaged later. */
async function removeIfEmpty(
  dir: FileSystemDirectoryHandle,
  file: FileSystemFileHandle,
): Promise<void> {
  try {
    if ((await file.getFile()).size === 0) await dir.removeEntry(file.name);
  } catch (error) {
    // The failed write is what matters to the caller.
    console.error('Failed to remove an empty file', error);
  }
}

/** Rejects if `path` can never be written: a name the platform refuses, or a
 * folder in its place. */
export async function checkWritable(
  root: FileSystemDirectoryHandle,
  path: string,
): Promise<void> {
  const { dir, name } = await locate(root, path, true);
  await ifFound(() => dir.getFileHandle(name));
}

export function writeJson(
  root: FileSystemDirectoryHandle,
  path: string,
  value: unknown,
): Promise<void> {
  return writeText(root, path, JSON.stringify(value));
}

/** Removing a file that isn't there is not an error. */
export async function removeFile(
  root: FileSystemDirectoryHandle,
  path: string,
): Promise<void> {
  await ifFound(async () => {
    const { dir, name } = await locate(root, path, false);
    await dir.removeEntry(name);
  });
}

/** Paths of the JSON files directly inside `folder`, or inside the data
 * folder itself. */
export async function listJsonFiles(
  root: FileSystemDirectoryHandle,
  folder?: string,
): Promise<string[]> {
  const paths = await ifFound(async () => {
    const found: string[] = [];
    const dir = folder ? await root.getDirectoryHandle(folder) : root;
    for await (const [name, handle] of dir.entries()) {
      if (handle.kind === 'file' && name.endsWith('.json')) {
        found.push(folder ? `${folder}/${name}` : name);
      }
    }
    return found;
  });
  return paths ?? [];
}

const KIND_BY_ERROR_NAME: Partial<Record<string, StorageError['kind']>> = {
  QuotaExceededError: 'quota-exceeded',
  NotAllowedError: 'permission-lost',
  SecurityError: 'permission-lost',
};

const MESSAGE_BY_KIND: Partial<Record<string, string>> = {
  'quota-exceeded':
    'There is no space left on this device. Free some up and try again.',
  'permission-lost':
    'File System Access permission was lost or revoked for this directory.',
};

/** No platform error crosses the port (spec 003 FR-012/FR-012a). */
export function toStorageError(error: unknown): StorageError {
  if (error instanceof StorageError) return error;
  const kind =
    error instanceof DOMException ? KIND_BY_ERROR_NAME[error.name] : undefined;
  return new StorageError(
    (kind && MESSAGE_BY_KIND[kind]) ??
      'File System Access storage operation failed.',
    error,
    kind,
  );
}
