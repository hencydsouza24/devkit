import { spessaEngine, svgPdfEngine, vectorizerEngine } from "./engines/code-engines";
import { ffmpegEngine } from "./engines/ffmpeg";
import { magickEngine } from "./engines/magick";
import { pandocEngine } from "./engines/pandoc";
import { archiveIo, nativeServices } from "./services";
import { defaultSettings, useConvertDefaults } from "./store/defaults";
import { createQueue } from "./store/queue";
import { ConvertWorkspace } from "./view/convert-workspace";
import { SettingsDialog } from "./view/settings-dialog";

const defaults = useConvertDefaults.getState;
const template = () => defaults().template;

// Module level, so the queue survives switching to another tool and back.
const queue = createQueue({
  magick: magickEngine(template),
  ffmpeg: ffmpegEngine(template),
  pandoc: pandocEngine(template),
  vectorizer: vectorizerEngine(template),
  svgpdf: svgPdfEngine(template),
  midi: spessaEngine("midi", template),
  soundfont: spessaEngine("soundfont", template),
}, {
  defaultTarget: (category) => (category === "archive" ? null : (defaults().targets[category] ?? null)),
  defaultSettings: (category) => defaultSettings(defaults(), category),
}, archiveIo);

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
