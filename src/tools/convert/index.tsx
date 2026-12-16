import { magickEngine } from "./engines/magick";
import { nativeServices } from "./services";
import { createQueue } from "./store/queue";
import { ConvertWorkspace } from "./view/convert-workspace";

// Module level, so the queue survives switching to another tool and back.
const queue = createQueue({ magick: magickEngine(() => "%name%") });

export default function ConvertTool() {
  return <ConvertWorkspace queue={queue} services={nativeServices} />;
}
