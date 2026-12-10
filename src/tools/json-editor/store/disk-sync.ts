export type DiskSyncAction = "in-sync" | "reload" | "conflict";

/**
 * Decides what to do when a file-backed document is checked against disk.
 * A draft exists exactly when the stored text no longer hashes to `baseHash`.
 */
export function resolveDiskChange(input: {
  baseHash: string;
  draftHash: string;
  diskHash: string;
}): DiskSyncAction {
  if (input.diskHash === input.baseHash) return "in-sync";
  if (input.draftHash === input.baseHash) return "reload";
  return "conflict";
}
