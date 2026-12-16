import { Suspense, type ComponentType } from "react";
import { requestUpdateCheck } from "@/lib/updater/updater";
import { ACCENTS, THEMES, useThemeStore } from "@/lib/theme/theme";
import { Button } from "@/ui/atoms/button/button";
import { SegmentedControl } from "@/ui/molecules/segmented-control/segmented-control";
import { version } from "../../../package.json";

const label = (value: string) => value[0].toUpperCase() + value.slice(1);
const themeOptions = THEMES.map((value) => ({ value, label: label(value) }));
const accentOptions = ACCENTS.map((value) => ({ value, label: label(value) }));

export function SettingsPage({
  onCheckForUpdates = requestUpdateCheck,
  sections = [],
}: {
  onCheckForUpdates?: () => void;
  /** Sections contributed by tools. */
  sections?: readonly ComponentType[];
}) {
  const theme = useThemeStore((state) => state.theme);
  const accent = useThemeStore((state) => state.accent);
  const setTheme = useThemeStore((state) => state.setTheme);
  const setAccent = useThemeStore((state) => state.setAccent);

  return (
    <div className="min-h-0 flex-1 overflow-y-auto p-7">
      <div className="flex max-w-xl flex-col gap-7">
        <section aria-labelledby="settings-appearance" className="flex flex-col gap-4">
          <h2 id="settings-appearance" className="text-lg font-bold">
            Appearance
          </h2>
          <div className="flex items-center justify-between gap-4">
            <span>Theme</span>
            <SegmentedControl ariaLabel="Theme" value={theme} options={themeOptions} onChange={setTheme} />
          </div>
          <div className="flex items-center justify-between gap-4">
            <span>Accent colour</span>
            <SegmentedControl
              ariaLabel="Accent colour"
              value={accent}
              options={accentOptions}
              onChange={setAccent}
            />
          </div>
        </section>
        <Suspense>
          {sections.map((Section, index) => (
            <Section key={index} />
          ))}
        </Suspense>
        <section aria-labelledby="settings-updates" className="flex flex-col gap-4 border-t border-rule pt-7">
          <h2 id="settings-updates" className="text-lg font-bold">
            Updates
          </h2>
          <div className="flex items-center justify-between gap-4">
            <span>devkit {version}</span>
            <Button variant="secondary" onClick={() => onCheckForUpdates()}>
              Check for updates
            </Button>
          </div>
        </section>
      </div>
    </div>
  );
}
