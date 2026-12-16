import { spessaEngine, vectorizerEngine } from "./engines/code-engines";
import { ffmpegEngine } from "./engines/ffmpeg";
import { magickEngine } from "./engines/magick";
import { pandocEngine } from "./engines/pandoc";
import { archiveIo, nativeServices } from "./services";
import { createQueue } from "./store/queue";
import { ConvertWorkspace } from "./view/convert-workspace";
import { SettingsDialog } from "./view/settings-dialog";

// Module level, so the queue survives switching to another tool and back.
const queue = createQueue({
  magick: magickEngine(() => "%name%"),
  ffmpeg: ffmpegEngine(() => "%name%"),
  pandoc: pandocEngine(() => "%name%"),
  vectorizer: vectorizerEngine(() => "%name%"),
  midi: spessaEngine("midi", () => "%name%"),
  soundfont: spessaEngine("soundfont", () => "%name%"),
}, {}, archiveIo);

export default function ConvertTool() {
  return (
    <ConvertWorkspace
      queue={queue}
      services={nativeServices}
      rowActions={(item) =>
        item.targets.length > 0 ? (
          <SettingsDialog
            item={item}
            onApply={(settings, engine) => {
              const { setSettings, setEngine, setTarget } = queue.getState();
              if (item.target) setTarget(item.id, item.target);
              setSettings(item.id, settings);
              if (engine) setEngine(item.id, engine);
            }}
          />
        ) : null
      }
    />
  );
}
