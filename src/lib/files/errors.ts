const NOT_FOUND_PATTERNS = [
  /no such file or directory/i,
  /\(os error 2\)/i,
  /the system cannot find the (?:file|path) specified/i,
];

export function isNotFoundError(error: unknown): boolean {
  const message =
    typeof error === "string"
      ? error
      : error instanceof Error
        ? error.message
        : undefined;
  return (
    message !== undefined &&
    NOT_FOUND_PATTERNS.some((pattern) => pattern.test(message))
  );
}
