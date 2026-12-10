import { expect, fn, waitFor } from "storybook/test";
import preview from "../../../.storybook/preview";
import { collapseUnchanged, diffText, type DiffRow } from "@/tools/json-editor/logic/text-diff";
import { ROW_HEIGHT } from "./diff-line";
import { TextDiffView } from "./text-diff-view";

const OPTIONS = { ignoreWhitespace: false, ignoreCase: false, precision: "word" } as const;

const LEFT = ['{', '  "name": "devkit",', '  "version": 1,', '  "tags": ["a"],', '  "old": true', '}'].join("\n");
const RIGHT = ['{', '  "name": "devkit",', '  "version": 2,', '  "tags": ["a"],', '  "added": true', '  ,"extra": 1', '}'].join("\n");

const diff = diffText(LEFT, RIGHT, OPTIONS);

const meta = preview.meta({
  component: TextDiffView,
  decorators: [
    (Story) => (
      <div className="flex h-80 w-[64rem] flex-col">
        <Story />
      </div>
    ),
  ],
  args: {
    rows: diff.rows,
    layout: "split",
    wrap: false,
    activeHunkId: null,
    onMerge: fn(),
    onExpandCollapsed: fn(),
    ariaLabel: "Text differences",
  },
});

const items = (canvas: { getAllByRole(role: string): HTMLElement[] }) => canvas.getAllByRole("listitem");

export const SplitLayout = meta.story({
  play: async ({ canvas }) => {
    const rows = items(canvas);
    const changed = rows.find((row) => row.textContent?.includes("version"));
    if (!changed) throw new Error("the changed row is missing");
    // Removed on the left with a minus, inserted on the right with a plus, each with its line number.
    await expect(changed).toHaveTextContent(/3\s*-\s*"version": 1,\s*.*3\s*\+\s*"version": 2,/s);
    const equal = rows.find((row) => row.textContent?.includes('"name"'));
    await expect(equal).toHaveTextContent(/2\s*"name": "devkit",.*2\s*"name": "devkit",/s);
    await expect(equal).not.toHaveTextContent(/[+-]\s*"name"/);
    // An inserted line has nothing on the left.
    const inserted = rows.find((row) => row.textContent?.includes('"extra"'));
    await expect(inserted).toHaveTextContent(/\+\s*,"extra": 1/);
    await expect(inserted).not.toHaveTextContent(/-/);
  },
});

export const UnifiedLayout = meta.story({
  args: { layout: "unified" },
  play: async ({ canvas }) => {
    const rows = items(canvas);
    const texts = rows.map((row) => row.textContent ?? "");
    const removed = texts.findIndex((text) => /-\s*"version": 1,/.test(text));
    const inserted = texts.findIndex((text) => /\+\s*"version": 2,/.test(text));
    await expect(removed).toBeGreaterThan(-1);
    // A changed line is a removed line followed by its replacement, in one column.
    await expect(inserted).toBe(removed + 1);
    await expect(texts[removed]).toMatch(/3\s*-\s*"version": 1,/);
    await expect(texts[inserted]).toMatch(/3\s*\+\s*"version": 2,/);
  },
});

export const InlineChangesAreMarkedBeyondColour = meta.story({
  play: async ({ canvas }) => {
    const removed = canvas.getAllByText("1").find((node) => node.classList.contains("line-through"));
    const inserted = canvas.getAllByText("2").find((node) => node.classList.contains("underline"));
    await expect(removed).toBeDefined();
    await expect(inserted).toBeDefined();
  },
});

export const MergeArrowsCallBackWithTheHunk = meta.story({
  play: async ({ args, canvas, userEvent }) => {
    const toRight = canvas.getAllByRole("button", { name: "Copy change to right" });
    const toLeft = canvas.getAllByRole("button", { name: "Copy change to left" });
    await expect(toRight).toHaveLength(diff.hunks.length);
    await userEvent.click(toRight[0]!);
    await expect(args.onMerge).toHaveBeenLastCalledWith(0, "toRight");
    await userEvent.click(toLeft[1]!);
    await expect(args.onMerge).toHaveBeenLastCalledWith(1, "toLeft");
  },
});

export const MergeArrowsAreKeyboardReachable = meta.story({
  play: async ({ args, canvas, userEvent }) => {
    const [first] = canvas.getAllByRole("button", { name: "Copy change to left" });
    first?.focus();
    await expect(first).toHaveFocus();
    await userEvent.keyboard("{Enter}");
    await expect(args.onMerge).toHaveBeenCalledWith(0, "toLeft");
  },
});

export const MergeDisabledWithAReason = meta.story({
  args: { mergeDisabledReason: "Comparing: merge is available when the diff is up to date" },
  play: async ({ args, canvas, userEvent }) => {
    const [arrow] = canvas.getAllByRole("button", { name: "Copy change to right" });
    await expect(arrow).toHaveAttribute("aria-disabled", "true");
    await expect(arrow).toHaveAccessibleDescription("Comparing: merge is available when the diff is up to date");
    await userEvent.click(arrow!);
    await expect(args.onMerge).not.toHaveBeenCalled();
  },
});

const longEqual = (line: number): DiffRow => ({
  kind: "equal",
  left: { line, chunks: [{ value: `line ${line}`, type: "equal" }] },
  right: { line, chunks: [{ value: `line ${line}`, type: "equal" }] },
  hunkId: null,
});

const foldedSource = diffText(
  [...Array.from({ length: 12 }, (_, i) => `a${i}`), "X", ...Array.from({ length: 12 }, (_, i) => `b${i}`)].join("\n"),
  [...Array.from({ length: 12 }, (_, i) => `a${i}`), "Y", ...Array.from({ length: 12 }, (_, i) => `b${i}`)].join("\n"),
  OPTIONS,
);

export const CollapsedRowsExpandOnClick = meta.story({
  args: { rows: collapseUnchanged(foldedSource.rows, 3) },
  play: async ({ args, canvas, userEvent }) => {
    const folded = canvas.getAllByRole("button", { name: /unchanged lines$/ });
    await expect(folded).toHaveLength(2);
    await expect(folded[0]).toHaveTextContent("9 unchanged lines");
    await userEvent.click(folded[0]!);
    await expect(args.onExpandCollapsed).toHaveBeenCalledWith(0);
    folded[1]!.focus();
    await userEvent.keyboard("{Enter}");
    await expect(args.onExpandCollapsed).toHaveBeenLastCalledWith(16);
  },
});

export const ActiveHunkIsExposed = meta.story({
  args: { activeHunkId: 1 },
  play: async ({ canvas }) => {
    const current = items(canvas).filter((row) => row.getAttribute("aria-current") === "true");
    await expect(current.length).toBeGreaterThan(0);
    for (const row of current) await expect(row).toHaveTextContent(/old|added|extra/);
    await expect(items(canvas).find((row) => row.textContent?.includes("version"))).not.toHaveAttribute("aria-current");
  },
});

const wideLine = "word ".repeat(80);
const wideRows: DiffRow[] = [
  {
    kind: "modify",
    left: { line: 1, chunks: [{ value: wideLine, type: "remove" }] },
    right: { line: 1, chunks: [{ value: wideLine.replace("word", "wird"), type: "insert" }] },
    hunkId: 0,
  },
  longEqual(2),
];

export const WrapOff = meta.story({
  args: { rows: wideRows, wrap: false },
  play: async ({ canvas }) => {
    const [row] = items(canvas);
    await expect(row!.offsetHeight).toBe(ROW_HEIGHT);
    await expect(canvas.getByRole("region", { name: "Text differences" }).scrollWidth).toBeGreaterThan(
      canvas.getByRole("region", { name: "Text differences" }).clientWidth,
    );
  },
});

export const WrapOn = meta.story({
  args: { rows: wideRows, wrap: true },
  play: async ({ canvas }) => {
    const [row] = items(canvas);
    await expect(row!.offsetHeight).toBeGreaterThan(40);
    await expect(items(canvas)).toHaveLength(2);
  },
});

const hugeRows: DiffRow[] = Array.from({ length: 10_000 }, (_, i) => longEqual(i + 1));

export const WindowedHugeDiff = meta.story({
  args: { rows: hugeRows },
  play: async ({ canvas }) => {
    const rendered = items(canvas);
    await expect(rendered.length).toBeGreaterThan(0);
    await expect(rendered.length).toBeLessThan(200);
    await expect(canvas.getAllByText("line 1")[0]).toBeVisible();
    await expect(canvas.queryByText("line 9000")).not.toBeInTheDocument();
    // Scrolling to the end brings the last rows in and drops the first ones.
    const region = canvas.getByRole("region", { name: "Text differences" });
    region.scrollTop = region.scrollHeight;
    await waitFor(() => expect(canvas.getAllByText("line 10000").length).toBeGreaterThan(0));
    await expect(canvas.queryByText("line 1")).not.toBeInTheDocument();
    await expect(items(canvas).length).toBeLessThan(200);
  },
});

export const VeryLongLineIsCut = meta.story({
  args: {
    rows: [
      {
        kind: "equal",
        left: { line: 1, chunks: [{ value: "x".repeat(2_000_000), type: "equal" }] },
        right: { line: 1, chunks: [{ value: "x".repeat(2_000_000), type: "equal" }] },
        hunkId: null,
      },
    ],
  },
  play: async ({ canvas }) => {
    await expect(canvas.getAllByText(/more characters not shown/)).toHaveLength(2);
    await expect(canvas.getAllByText(/1,995,000 more characters not shown/)).toHaveLength(2);
  },
});

const tabbed = "\t".repeat(6) + "const value = compute(argument, another, third, fourth, fifth, sixth, seventh);";
const tabRows: DiffRow[] = [
  {
    kind: "modify",
    left: { line: 1, chunks: [{ value: tabbed, type: "remove" }] },
    right: { line: 1, chunks: [{ value: tabbed.replace("compute", "compose"), type: "insert" }] },
    hunkId: 0,
  },
  longEqual(2),
];

export const TabIndentedLinesStayInTheirOwnColumn = meta.story({
  args: { rows: tabRows },
  play: async ({ canvas }) => {
    const [row] = items(canvas);
    const left = row!.querySelector<HTMLElement>('[data-cell="left"]')!;
    const right = row!.querySelector<HTMLElement>('[data-cell="right"]')!;
    // Each cell is clipped, so a long line cannot bleed into its neighbour...
    await expect(getComputedStyle(left).overflow).toBe("hidden");
    await expect(left.getBoundingClientRect().right).toBeLessThanOrEqual(right.getBoundingClientRect().left);
    const content = left.firstElementChild as HTMLElement;
    await expect(getComputedStyle(content).tabSize).toBe("4");
    // ...and the cell is wide enough for the line with its tabs expanded to 4 columns: nothing is cut off.
    await expect(left.scrollWidth).toBeLessThanOrEqual(left.clientWidth);
    await expect(right.scrollWidth).toBeLessThanOrEqual(right.clientWidth);
    // The whole diff scrolls sideways to reach the line.
    const region = canvas.getByRole("region", { name: "Text differences" });
    await expect(region.scrollWidth).toBeGreaterThan(region.clientWidth);
  },
});

export const MergeArrowsHaveRoomToHit = meta.story({
  play: async ({ canvas }) => {
    const [toLeft] = canvas.getAllByRole("button", { name: "Copy change to left" });
    const [toRight] = canvas.getAllByRole("button", { name: "Copy change to right" });
    const a = toLeft!.getBoundingClientRect();
    const b = toRight!.getBoundingClientRect();
    await expect(Math.min(a.width, b.width)).toBeGreaterThanOrEqual(24);
    await expect(Math.min(a.height, b.height)).toBeGreaterThanOrEqual(24);
    await expect(Math.abs(b.left - a.right)).toBeGreaterThanOrEqual(8);
  },
});
