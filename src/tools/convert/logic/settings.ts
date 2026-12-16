/** Every option is optional: unset means "let the engine decide". */
export interface Settings {
  metadata: "keep" | "remove";
  quality?: number;
  width?: number;
  height?: number;
  resizeMode?: "contain" | "cover" | "stretch";
  depth?: number;
  colorSpace?: "srgb" | "gray" | "cmyk";
  transparency?: boolean;
  singleSize?: boolean;
  /** Write each frame of an animation as its own file. */
  frames?: boolean;
  vectorize?: "bw" | "poster" | "photo";
  optimizeSvg?: boolean;
  audioBitrate?: number;
  sampleRate?: number;
  channels?: number;
  videoBitrate?: number;
  fps?: number;
  resolution?: string;
  speed?: "veryslow" | "slower" | "slow" | "medium" | "fast" | "ultrafast";
  videoCodec?: string;
  audioCodec?: string;
}

export const DEFAULT_SETTINGS: Settings = { metadata: "keep" };
