import { nativeServices } from "./services";
import { DatabasesWorkspace } from "./view/databases-workspace";

export default function DatabasesTool() {
  return <DatabasesWorkspace services={nativeServices} />;
}
