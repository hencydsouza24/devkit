import { Shell } from "@/app/shell/shell";
import { tools } from "@/app/tools";
import { UpdateNotice } from "@/app/update-notice";

export function App() {
  return (
    <div className="flex h-full flex-col">
      <UpdateNotice />
      <Shell tools={tools} />
    </div>
  );
}
