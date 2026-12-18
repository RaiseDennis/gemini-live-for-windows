/** What this extension keeps in chrome.storage.local; the service worker's shell and the runner read the same keys. */
export enum StorageKey {
  /** A random id, made once. */
  INSTANCE_ID = "instanceId",
  /** When the user last added this install. */
  CLAIMED_AT = "claimedAt",
  /** Set just before this extension reloads itself, so the reload is not taken for the user's. */
  SELF_RELOAD = "selfReload",
  /**
   * The latest onInstalled, kept by the shell until the runner takes it: a forwarded event can reach
   * the runner before its modules listen, and this one claims the session, so it must not be lost.
   */
  PENDING_INSTALL = "pendingInstall"
}
