import {
  ColorSpace,
  ImageMagick,
  MagickFormat,
  MagickGeometry,
  Gravity,
  AlphaAction,
  initializeImageMagick,
  type IMagickImage,
} from "@imagemagick/magick-wasm";
import type { Settings } from "../logic/settings";

export interface MagickRequest {
  wasm: ArrayBuffer;
  bytes: Uint8Array;
  target: string;
  settings: Settings;
}
export type MagickResponse = { files: Uint8Array[] } | { error: string };

const COLOR_SPACES = { srgb: ColorSpace.sRGB, gray: ColorSpace.Gray, cmyk: ColorSpace.CMYK };
const ANIMATED = new Set(["gif", "webp", "apng", "mng"]);
const OPAQUE = new Set(["jpg", "jpeg", "jpe", "jfif", "pjpeg", "bmp", "ppm", "pnm"]);

function formatFor(ext: string): MagickFormat {
  const format = Object.values(MagickFormat).find((value) => String(value).toLowerCase() === ext);
  if (!format) throw new Error(`ImageMagick cannot write .${ext}`);
  return format as MagickFormat;
}

function apply(image: IMagickImage, target: string, settings: Settings) {
  image.autoOrient();
  const { width, height, resizeMode = "contain" } = settings;
  if (width || height) {
    const geometry = new MagickGeometry(width ?? height ?? 0, height ?? width ?? 0);
    if (resizeMode === "stretch") geometry.ignoreAspectRatio = true;
    if (resizeMode === "cover") geometry.fillArea = true;
    image.resize(geometry);
    if (resizeMode === "cover" && width && height) {
      image.crop(width, height, Gravity.Center);
      image.resetPage();
    }
  }
  if (target === "ico" && (image.width > 256 || image.height > 256)) image.resize(new MagickGeometry(256, 256));
  if (settings.quality) image.quality = settings.quality;
  if (settings.depth) image.depth = settings.depth;
  if (settings.colorSpace) image.colorSpace = COLOR_SPACES[settings.colorSpace];
  if (settings.transparency === false || OPAQUE.has(target)) image.alpha(AlphaAction.Remove);
  if (settings.metadata === "remove") image.strip();
}

self.onmessage = async (event: MessageEvent<MagickRequest>) => {
  const { wasm, bytes, target, settings } = event.data;
  try {
    await initializeImageMagick(new Uint8Array(wasm));
    const format = formatFor(target);
    const copy = (data: Uint8Array) => new Uint8Array(data);
    const files = settings.frames
      ? ImageMagick.readCollection(bytes, (frames) => {
          if (frames.length > 1) frames.coalesce();
          return frames.map((frame) => {
            apply(frame, target, settings);
            return frame.write(format, copy);
          });
        })
      : [ANIMATED.has(target) && !settings.singleSize
        ? ImageMagick.readCollection(bytes, (frames) => {
            if (frames.length > 1) frames.coalesce();
            frames.forEach((frame) => apply(frame, target, settings));
            return frames.write(format, copy);
          })
        : ImageMagick.read(bytes, (image) => {
            apply(image, target, settings);
            return image.write(format, copy);
          })];
    self.postMessage({ files } satisfies MagickResponse);
  } catch (error) {
    self.postMessage({ error: error instanceof Error ? error.message : String(error) } satisfies MagickResponse);
  }
};
