const MB = 1024 * 1024;

export const SIZE_LIMITS = {
  openFileBytes: 100 * MB,
  autosaveBytes: 10 * MB,
  compareBytesPerSide: 5 * MB,
  lcsCells: 4_000_000,
} as const;

export type SizeUse = "open" | "autosave" | "compare";

const USE_LIMITS: Record<SizeUse, { bytes: number; label: string }> = {
  open: { bytes: SIZE_LIMITS.openFileBytes, label: "open" },
  autosave: { bytes: SIZE_LIMITS.autosaveBytes, label: "library autosave" },
  compare: { bytes: SIZE_LIMITS.compareBytesPerSide, label: "compare (per side)" },
};

export function byteLength(text: string): number {
  return new TextEncoder().encode(text).length;
}

export function checkSize(bytes: number, use: SizeUse): { allowed: boolean; reason?: string } {
  const { bytes: limit, label } = USE_LIMITS[use];
  if (bytes <= limit) return { allowed: true };
  return { allowed: false, reason: `Over the ${limit / MB} MB limit for ${label}` };
}
