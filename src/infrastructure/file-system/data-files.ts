/**
 * The app's files, as the storage operations see them. The same operation
 * runs on the real folder (`StoredFiles`) or on changes held in memory
 * (`LayeredFiles`): with no folder yet, or to show the result of a change
 * that couldn't be finished (ADR-0035). Neither takes the folder lock.
 */
import type { Session } from '../../domain/session';
import {
  checkWritable,
  copyFile,
  ifReadable,
  isUnreadable,
  listJsonFiles,
  readJson,
  removeFile,
  writeJson,
} from './json-files';
import { isKeptFile, keptCopyName, META_FILE, SESSIONS_DIR } from './layout';
import { isExpectedAt } from './stored-shapes';

/** Files read at the same time. Enough to overlap the waits, without opening
 * thousands of files at once on a long history. */
const PARALLEL_READS = 32;

export interface DataFiles {
  /** Rejects with an `unreadable` `StorageError` on a damaged file. */
  get<T>(path: string): Promise<T | undefined>;
  /** Sessions that can be read, by path. */
  sessions(): Promise<Map<string, Session>>;
  /** Every session file and kept copy, readable or not. */
  listDisposable(): Promise<string[]>;
  put(path: string, value: unknown): Promise<void>;
  remove(path: string): Promise<void>;
  /** Removes a file even if it is damaged, without keeping a copy. */
  erase(path: string): Promise<void>;
}

const isSessionPath = (path: string) => path.startsWith(`${SESSIONS_DIR}/`);

export class StoredFiles implements DataFiles {
  readonly #root: FileSystemDirectoryHandle;
  readonly #unreadable: Set<string>;

  /** `unreadable` is kept up to date with the files that can't be used. */
  constructor(root: FileSystemDirectoryHandle, unreadable: Set<string>) {
    this.#root = root;
    this.#unreadable = unreadable;
  }

  async get<T>(path: string): Promise<T | undefined> {
    try {
      const value = await readJson<T>(this.#root, path, (v) =>
        isExpectedAt(path, v),
      );
      this.#unreadable.delete(path);
      return value;
    } catch (error) {
      if (isUnreadable(error)) this.#unreadable.add(path);
      throw error;
    }
  }

  /** A kept copy names another file inside, so it never counts as one. */
  async sessions(): Promise<Map<string, Session>> {
    const paths = await listJsonFiles(this.#root, SESSIONS_DIR);
    for (const path of this.#unreadable) {
      if (isSessionPath(path) && !paths.includes(path)) {
        this.#unreadable.delete(path);
      }
    }
    const sessions = new Map<string, Session>();
    for (let start = 0; start < paths.length; start += PARALLEL_READS) {
      const batch = paths.slice(start, start + PARALLEL_READS);
      const values = await Promise.all(
        batch.map((path) => ifReadable(this.get<Session>(path))),
      );
      values.forEach((session, i) => {
        if (session) sessions.set(batch[i]!, session);
      });
    }
    return sessions;
  }

  async listDisposable(): Promise<string[]> {
    return [
      ...(await listJsonFiles(this.#root, SESSIONS_DIR)),
      ...(await listJsonFiles(this.#root)).filter(isKeptFile),
    ];
  }

  /** Whether the folder holds anything the user would recognise. */
  async hasData(): Promise<boolean> {
    const paths = [
      ...(await listJsonFiles(this.#root, SESSIONS_DIR)),
      ...(await listJsonFiles(this.#root)),
    ];
    return paths.some((path) => path !== META_FILE);
  }

  checkWritable(path: string): Promise<void> {
    return checkWritable(this.#root, path);
  }

  async put(path: string, value: unknown): Promise<void> {
    await this.#keepIfDamaged(path);
    await writeJson(this.#root, path, value);
  }

  async remove(path: string): Promise<void> {
    await this.#keepIfDamaged(path);
    await removeFile(this.#root, path);
  }

  async erase(path: string): Promise<void> {
    await removeFile(this.#root, path);
    this.#unreadable.delete(path);
  }

  /** Copies the file next to itself, or to `copy`, and reports the copy. */
  async keep(path: string, copy = keptCopyName(path)): Promise<void> {
    if (!(await copyFile(this.#root, path, copy))) return;
    this.#unreadable.add(copy);
    this.#unreadable.delete(path);
  }

  /** Reports what earlier launches kept, which nobody has solved yet. */
  async reportKept(): Promise<void> {
    for (const path of await this.listDisposable()) {
      if (isKeptFile(path)) this.#unreadable.add(path);
    }
  }

  async #keepIfDamaged(path: string): Promise<void> {
    try {
      await this.get(path);
    } catch (error) {
      if (!isUnreadable(error)) throw error;
      await this.keep(path);
    }
  }
}

export type FileChanges = Map<
  string,
  { kind: 'value'; value: unknown } | { kind: 'deleted' }
>;

/** `changes` on top of `below`; writing only ever adds to `changes`. */
export class LayeredFiles implements DataFiles {
  readonly #changes: FileChanges;
  readonly #below: DataFiles | undefined;
  readonly #fallback: (path: string) => unknown;

  /** `fallback` answers `get` for a file that neither layer has. It isn't a
   * layer: a removal is not recorded against it. */
  constructor(
    changes: FileChanges,
    below?: DataFiles,
    fallback: (path: string) => unknown = () => undefined,
  ) {
    this.#changes = changes;
    this.#below = below;
    this.#fallback = fallback;
  }

  async get<T>(path: string): Promise<T | undefined> {
    const change = this.#changes.get(path);
    if (!change) {
      return (await this.#below?.get<T>(path)) ?? (this.#fallback(path) as T);
    }
    return change.kind === 'deleted' ? undefined : (change.value as T);
  }

  async sessions(): Promise<Map<string, Session>> {
    const sessions = new Map(await this.#below?.sessions());
    for (const [path, change] of this.#changes) {
      if (!isSessionPath(path)) continue;
      if (change.kind === 'deleted') sessions.delete(path);
      else sessions.set(path, change.value as Session);
    }
    return sessions;
  }

  async listDisposable(): Promise<string[]> {
    return [
      ...((await this.#below?.listDisposable()) ?? []),
      ...[...this.#changes.keys()].filter(isSessionPath),
    ];
  }

  put(path: string, value: unknown): Promise<void> {
    this.#changes.set(path, { kind: 'value', value });
    return Promise.resolve();
  }

  /** With nothing below, forgetting the file is enough. */
  remove(path: string): Promise<void> {
    if (this.#below) this.#changes.set(path, { kind: 'deleted' });
    else this.#changes.delete(path);
    return Promise.resolve();
  }

  erase(path: string): Promise<void> {
    return this.remove(path);
  }
}
