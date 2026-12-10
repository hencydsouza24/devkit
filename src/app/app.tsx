import { UpdateNotice } from "@/app/update-notice";
import { Button } from "@/ui/button/button";

export function App() {
  return (
    <div className="flex h-full flex-col">
      <UpdateNotice />
      <main className="flex flex-1 flex-col items-center justify-center gap-4">
        <h1 className="text-xl font-bold">devkit</h1>
        <Button>Get started</Button>
      </main>
    </div>
  );
}
