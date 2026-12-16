import { SettingsPage } from "@/app/settings/settings-page";
import { Shell } from "@/app/shell/shell";
import { tools } from "@/app/tools";
import { UpdateNotice } from "@/app/update-notice";

const sections = tools.flatMap((tool) => (tool.settings ? [tool.settings] : []));
const settings = {
  id: "settings",
  name: "Settings",
  component: () => <SettingsPage sections={sections} />,
};

export function App() {
  return (
    <div className="flex h-full flex-col">
      <Shell tools={tools} settings={settings} banner={<UpdateNotice />} />
    </div>
  );
}
