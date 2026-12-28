/**
 * Whether the browser may throw the app's stored data away when the device
 * runs low on space (`docs/requirements.md` §7.3; spec 019 FR-006). Neither
 * call rejects: a browser that can't be asked has not agreed.
 */
export interface StorageDurabilityPort {
  isPersisted(): Promise<boolean>;
  /** Asks the browser to keep the data; `true` once it has agreed. Some
   * browsers ask the user first, so the answer may take as long as that. */
  requestPersistence(): Promise<boolean>;
}
