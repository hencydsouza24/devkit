// Runs every pandoc target against a real binary. Skipped unless DEVKIT_PANDOC is the path to one.
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { FORMATS } from "./formats";
import { pandocArgs } from "./pandoc-args";

const env = (globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env ?? {};
const binary = env.DEVKIT_PANDOC;

describe.skipIf(!binary)("pandoc, live", () => {
  const dir = binary ? mkdtempSync(join(tmpdir(), "devkit-pandoc-")) : "";
  afterAll(() => rmSync(dir, { recursive: true, force: true }));
  const input = join(dir, "in.md");
  if (binary) writeFileSync(input, "---\ntitle: Sample\n---\n\n# Heading\n\nSome *text* with a [link](https://example.com).\n\n- one\n- two\n");

  const targets = FORMATS.filter((f) => f.engine === "pandoc" && f.write && f.ext !== "md").map((f) => f.ext);
  it.each(targets)(
    "writes .%s",
    (ext) => {
      const output = join(dir, `out.${ext}`);
      const args = pandocArgs("md", ext).map((a) => (a === "{input}" ? input : a === "{output}" ? output : a));
      execFileSync(binary!, ["--sandbox", ...args], { stdio: "pipe" });
      expect(statSync(output).size).toBeGreaterThan(0);
    },
    60_000,
  );
});
