/** What this extension keeps in chrome.storage.local; the service worker's shell and the runner read the same keys. */
export enum StorageKey {
  /** A random id, made once. */
  INSTANCE_ID = "instanceId",
  /** When the user last added this install. */
  CLAIMED_AT = "claimedAt",
  /** Set just before this extension reloads itself, so the reload is not taken for the user's. */
  SELF_RELOAD = "selfReload"
}
