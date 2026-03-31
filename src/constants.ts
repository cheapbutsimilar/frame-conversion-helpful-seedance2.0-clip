import type { FpsPreset, TransformProfile } from "./types";

export const FPS_PRESETS: FpsPreset[] = [
  { key: "preset-23-976", label: "23.976 fps", value: 23.976 },
  { key: "preset-24", label: "24.000 fps", value: 24 },
  { key: "preset-25", label: "25.000 fps", value: 25 },
  { key: "preset-29-97", label: "29.970 fps", value: 29.97 },
  { key: "preset-30", label: "30.000 fps", value: 30 },
  { key: "preset-50", label: "50.000 fps", value: 50 },
  { key: "preset-59-94", label: "59.940 fps", value: 59.94 },
  { key: "preset-60", label: "60.000 fps", value: 60 },
];

export const DEFAULT_PROFILE: TransformProfile = {
  id: "frame-conversion-24",
  name: "Frame Conversion 24 fps",
  presetKey: "preset-24",
  fpsValue: 24,
  outputSuffix: "__fps24_cbr",
  keepResolution: true,
  bitrateMode: "match-source-avg-cbr",
  audioMode: "copy",
  subtitleMode: "copy",
};
