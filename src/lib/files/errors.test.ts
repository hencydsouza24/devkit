import { describe, expect, it } from "vitest";
import { isNotFoundError } from "@/lib/files/errors";

describe("isNotFoundError", () => {
  it.each([
    "No such file or directory (os error 2)",
    "The system cannot find the file specified. (os error 2)",
    "The system cannot find the path specified. (os error 3)",
    "no such file or directory",
  ])("matches a missing-file message: %s", (message) => {
    expect(isNotFoundError(message)).toBe(true);
  });

  it.each([
    "Permission denied (os error 13)",
    "resource not found: window",
    "path not found in scope",
    "forbidden path: /Users/me/a.json",
    "No such process (os error 3)",
    "Too many open files (os error 24)",
    "Input/output error (os error 20)",
    "",
  ])("does not match an unrelated message: %s", (message) => {
    expect(isNotFoundError(message)).toBe(false);
  });

  it("reads the message of an Error", () => {
    expect(
      isNotFoundError(new Error("No such file or directory (os error 2)")),
    ).toBe(true);
    expect(isNotFoundError(new Error("Permission denied (os error 13)"))).toBe(
      false,
    );
  });

  it("returns false, without throwing, for non-string, non-Error values", () => {
    expect(isNotFoundError({ code: "ENOENT" })).toBe(false);
    expect(isNotFoundError(null)).toBe(false);
    expect(isNotFoundError(undefined)).toBe(false);
    expect(isNotFoundError(2)).toBe(false);
  });
});
