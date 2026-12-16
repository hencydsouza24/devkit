import { FORMATS } from "./formats";
import type { Settings } from "./settings";

interface Codecs {
  video?: string;
  audio?: string;
  /** Output options the container needs. */
  extra?: string[];
}

const h264: Codecs = { video: "libx264", audio: "aac" };
const mpeg2: Codecs = { video: "mpeg2video", audio: "mp2" };

const CONTAINERS: Record<string, Codecs> = {
  mp4: h264, m4v: h264, mkv: h264, mov: h264, mts: h264, m2ts: h264, ts: h264, nut: h264,
  f4v: { ...h264, extra: ["-f", "mp4"] },
  "3gp": h264,
  "3g2": h264,
  flv: { ...h264, extra: ["-ar", "44100"] },
  webm: { video: "libvpx-vp9", audio: "libopus" },
  ogv: { video: "libtheora", audio: "libvorbis" },
  ogx: { video: "libtheora", audio: "libvorbis", extra: ["-f", "ogg"] },
  avi: { video: "mpeg4", audio: "libmp3lame" },
  divx: { video: "mpeg4", audio: "libmp3lame", extra: ["-f", "avi"] },
  wmv: { video: "wmv2", audio: "wmav2" },
  asf: { video: "wmv2", audio: "wmav2" },
  mpg: mpeg2, mpeg: mpeg2, vob: mpeg2,
  mxf: { video: "mpeg2video", audio: "pcm_s16le", extra: ["-r", "25", "-ar", "48000"] },
  gxf: { video: "mpeg2video", audio: "pcm_s16le", extra: ["-s", "720x576", "-r", "25", "-ar", "48000", "-ac", "1"] },
  h264: { video: "libx264", extra: ["-an", "-f", "h264"] },
  ivf: { video: "libvpx", extra: ["-an"] },
  y4m: { extra: ["-an", "-pix_fmt", "yuv420p"] },
  swf: { video: "flv", audio: "libmp3lame", extra: ["-ar", "44100"] },
  amv: { video: "amv", audio: "adpcm_ima_amv", extra: ["-ar", "22050", "-ac", "1", "-r", "25", "-block_size", "882", "-strict", "-1"] },

  mp3: { audio: "libmp3lame" },
  wav: { audio: "pcm_s16le" },
  flac: { audio: "flac" },
  ogg: { audio: "libvorbis" },
  oga: { audio: "libvorbis" },
  opus: { audio: "libopus" },
  aac: { audio: "aac" },
  m4a: { audio: "aac" },
  m4b: { audio: "aac", extra: ["-f", "mp4"] },
  alac: { audio: "alac", extra: ["-f", "ipod"] },
  wma: { audio: "wmav2" },
  ac3: { audio: "ac3" },
  aiff: { audio: "pcm_s16be" },
  aif: { audio: "pcm_s16be" },
  aifc: { audio: "pcm_s16be", extra: ["-f", "aiff"] },
  mp2: { audio: "mp2" },
  au: { audio: "pcm_s16be" },
  voc: { audio: "pcm_u8" },
  tta: { audio: "tta" },
};

const PRESET_CODECS = new Set(["libx264", "libx265"]);

function checkCodec(name: string | undefined) {
  if (name !== undefined && !/^[a-z0-9_-]+$/i.test(name)) throw new Error(`Not a codec name: ${name}`);
  return name;
}

function scaleFilter(settings: Settings, fallback: string | null): string | null {
  if (!settings.resolution) return fallback;
  const match = /^(\d+)\s*[x×]\s*(\d+)$/i.exec(settings.resolution.trim());
  if (!match) throw new Error("Resolution must look like 1920x1080.");
  return `scale=${match[1]}:${match[2]}`;
}

const categoryIn = (ext: string) => FORMATS.find((f) => f.engine === "ffmpeg" && f.ext === ext)?.category;

export function ffmpegArgs(sourceExt: string, targetExt: string, settings: Settings): string[] {
  const from = categoryIn(sourceExt);
  const to = categoryIn(targetExt);
  const args = ["-hide_banner", "-nostdin", "-y", "-nostats", "-progress", "pipe:1"];
  if (["mts", "ts", "flv", "nut"].includes(sourceExt)) args.push("-fflags", "+genpts");
  if (sourceExt === "sequence") args.push("-f", "image2", "-framerate", String(settings.fps ?? 30));
  args.push("-i", "{input}");

  if (settings.metadata === "remove") args.push("-map_metadata", "-1");

  const audioOptions: string[] = [];
  if (settings.audioBitrate) audioOptions.push("-b:a", `${settings.audioBitrate}k`);
  if (settings.sampleRate) audioOptions.push("-ar", String(settings.sampleRate));
  if (settings.channels) audioOptions.push("-ac", String(settings.channels));

  if (to === "image") {
    const filters = [settings.fps ? `fps=${settings.fps}` : null, scaleFilter(settings, null)].filter(Boolean);
    if (targetExt === "gif") {
      filters.push("split[s0][s1];[s0]palettegen[p];[s1][p]paletteuse");
      args.push("-loop", "0");
    } else if (targetExt === "webp") args.push("-c:v", "libwebp_anim", "-loop", "0");
    else if (targetExt === "apng") args.push("-f", "apng", "-plays", "0");
    else if (targetExt === "avif") args.push("-c:v", "libsvtav1", "-pix_fmt", "yuv420p");
    if (filters.length > 0) args.push("-vf", filters.join(","));
    args.push("-an", "{output}");
    return args;
  }

  const container = CONTAINERS[targetExt] ?? {};
  const audioCodec = checkCodec(settings.audioCodec) ?? container.audio;

  if (to === "audio") {
    args.push("-vn");
    if (audioCodec) args.push("-c:a", audioCodec);
    args.push(...(container.extra ?? []), ...audioOptions, "{output}");
    return args;
  }

  if (from === "audio") args.push("-f", "lavfi", "-i", "color=c=black:s=1280x720:r=25", "-map", "1:v", "-map", "0:a", "-shortest");

  const videoCodec = checkCodec(settings.videoCodec) ?? container.video;
  if (videoCodec) args.push("-c:v", videoCodec);
  if (videoCodec && PRESET_CODECS.has(videoCodec)) {
    if (!settings.videoBitrate) args.push("-preset", settings.speed ?? "medium");
    args.push("-pix_fmt", "yuv420p");
  }
  if (settings.videoBitrate) args.push("-b:v", `${settings.videoBitrate}k`);
  if (settings.fps) args.push("-r", String(settings.fps));
  // Most encoders refuse odd dimensions, which animated images often have.
  const scale = scaleFilter(settings, from === "image" || sourceExt === "sequence" ? "scale=trunc(iw/2)*2:trunc(ih/2)*2" : null);
  if (scale) args.push("-vf", scale);
  if (targetExt === "webm" && settings.transparency !== false && sourceExt === "sequence") args.push("-pix_fmt", "yuva420p");
  if (audioCodec && from !== "image" && sourceExt !== "sequence") args.push("-c:a", audioCodec);
  args.push(...(container.extra ?? []), ...audioOptions, "{output}");
  return args;
}
