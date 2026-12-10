import { within, type userEvent as UserEventApi } from "storybook/test";
import { LEFT, RIGHT, getRuntime } from "./workspace-story-support";

export type Canvas = ReturnType<typeof within>;
export type UserEvent = Pick<typeof UserEventApi, "click" | "paste">;

export async function enterBoth(canvas: Canvas, userEvent: UserEvent, left: string, right: string) {
  await userEvent.click(await canvas.findByRole("switch", { name: "Compare" }));
  await userEvent.click(await canvas.findByRole("textbox", { name: RIGHT }));
  await userEvent.paste(right);
  await userEvent.click(canvas.getByRole("textbox", { name: LEFT }));
  await userEvent.paste(left);
}

export async function showTextView(canvas: Canvas, userEvent: UserEvent) {
  const views = await canvas.findByRole("radiogroup", { name: "Compare view" });
  await userEvent.click(within(views).getByRole("radio", { name: "Text" }));
  return canvas.findByRole("region", { name: "Text differences" });
}

export function documentTexts(): { left: string; right: string } {
  const runtime = getRuntime();
  if (!runtime) throw new Error("no runtime");
  const { layout } = runtime.tabsStore.getState();
  const tab = layout.tabs.find((item) => item.id === layout.activeTabId);
  const { documents } = runtime.documentsStore.getState();
  return {
    left: documents[tab?.left.documentId ?? ""]?.text ?? "",
    right: documents[tab?.right?.documentId ?? ""]?.text ?? "",
  };
}

export const THREE_CHANGES = {
  left: "a\nb\nc\nd\ne\nf\ng",
  right: "a\nB\nc\nD\ne\nF\ng",
};

