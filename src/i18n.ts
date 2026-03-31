import type { QueuedJob } from "./types";

export type Copy = {
  locale: string;
  eyebrow: string;
  title: string;
  subtitle: string;
  queueBadge: (count: number) => string;
  addFiles: string;
  picking: string;
  convert: string;
  cancel: string;
  minimize: string;
  close: string;
  batchQueue: string;
  sourceVideos: string;
  clear: string;
  total: string;
  ready: string;
  done: string;
  warnings: string;
  dropCompact: string;
  dropActiveCompact: string;
  showTips: string;
  hideTips: string;
  dropIdle: string;
  dropActive: string;
  dropCopy: string;
  dropGuide: string;
  noVideosTitle: string;
  noVideosCopy: string;
  heroHeadline: string;
  heroCopy: string;
  selectedPreview: string;
  thumbnailPreview: string;
  noPreviewCopy: string;
  previewFlow: (source: string, target: string) => string;
  profile: string;
  targetFps: string;
  bitratePolicy: string;
  bitratePolicyValue: string;
  outputProfile: string;
  conversionTarget: string;
  showAdvanced: string;
  hideAdvanced: string;
  preset: string;
  custom: string;
  apply: string;
  keepResolution: string;
  videoReencode: string;
  audioCopy: string;
  defaultProfile: string;
  defaultProfileValue: string;
  fallbackCodec: string;
  fallbackCodecValue: string;
  outputPlacement: string;
  outputPlacementValue: string;
  inputMetadata: string;
  selectQueuedVideo: string;
  resolution: string;
  detectedFps: string;
  sourceBitrate: string;
  duration: string;
  container: string;
  audioCodec: string;
  sourceSize: string;
  targetPreview: string;
  noAudio: string;
  selectFromQueueTitle: string;
  selectFromQueueCopy: string;
  resultActivity: string;
  latestStatus: string;
  openOutput: string;
  status: string;
  progress: string;
  outputRule: string;
  noActivityTitle: string;
  noActivityCopy: string;
  open: string;
  remove: string;
  analyzing: string;
  waiting: string;
  stablePath: string;
  warningCount: (count: number) => string;
  idle: string;
  unknown: string;
  statuses: Record<QueuedJob["status"], string>;
};

const COPY: Copy = {
  locale: "en-US",
  eyebrow: "Frame Conversion",
  title: "Frame Conversion",
  subtitle: "Profile-based frame-rate conversion",
  queueBadge: (count) => `${count} queued`,
  addFiles: "Add files",
  picking: "Picking...",
  convert: "Convert",
  cancel: "Cancel",
  minimize: "Minimize",
  close: "Close",
  batchQueue: "Batch Queue",
  sourceVideos: "Source videos",
  clear: "Clear",
  total: "Total",
  ready: "Ready",
  done: "Done",
  warnings: "Warnings",
  dropCompact: "Browse or drop files",
  dropActiveCompact: "Release to add files",
  showTips: "Show tips",
  hideTips: "Hide tips",
  dropIdle: "Browse files or drag them into this window",
  dropActive: "Drop videos to add them to the queue",
  dropCopy: "Supported formats: MP4, MOV, MKV, WEBM, AVI, M4V, TS, and MTS.",
  dropGuide: "Tip: Drag clips from Explorer and drop them anywhere in this window. Analysis starts immediately.",
  noVideosTitle: "No videos queued yet.",
  noVideosCopy: "Add your source clips first, then convert them into a clean delivery-ready frame-rate profile.",
  heroHeadline: "Convert uneven source frame rates into a steady delivery format.",
  heroCopy:
    "Probe the source first, keep its resolution, match the average bitrate as CBR, and create a more consistent output file.",
  selectedPreview: "Selected preview",
  thumbnailPreview: "Click to add videos or drag clips here",
  noPreviewCopy:
    "Drop source clips onto this thumbnail stage or click anywhere in this card stack to open the file picker. Preview cards appear here as soon as analysis completes.",
  previewFlow: (source, target) => `Source ${source} -> Target ${target}`,
  profile: "Profile",
  targetFps: "Target FPS",
  bitratePolicy: "Bitrate policy",
  bitratePolicyValue: "Match source average bitrate as CBR",
  outputProfile: "Output Profile",
  conversionTarget: "Conversion target",
  showAdvanced: "Show advanced",
  hideAdvanced: "Hide advanced",
  preset: "Preset",
  custom: "Custom",
  apply: "Apply",
  keepResolution: "Keep resolution",
  videoReencode: "Video only re-encode",
  audioCopy: "Audio / subtitles copy",
  defaultProfile: "Default profile",
  defaultProfileValue: "Frame Conversion 24 fps",
  fallbackCodec: "Fallback video codec",
  fallbackCodecValue: "Use H.264 / MP4 when the source cannot be safely retained",
  outputPlacement: "Output placement",
  outputPlacementValue: "Save next to the source as a new file and never overwrite",
  inputMetadata: "Input Metadata",
  selectQueuedVideo: "Select a queued video",
  resolution: "Resolution",
  detectedFps: "Detected FPS",
  sourceBitrate: "Source bitrate",
  duration: "Duration",
  container: "Container",
  audioCodec: "Audio codec",
  sourceSize: "Source size",
  targetPreview: "Target preview",
  noAudio: "No audio stream",
  selectFromQueueTitle: "Select one item from the queue.",
  selectFromQueueCopy: "Its thumbnail, metadata, codec strategy, and output preview will appear here.",
  resultActivity: "Result & Activity",
  latestStatus: "Latest status",
  openOutput: "Open output",
  status: "Status",
  progress: "Progress",
  outputRule: "Output rule",
  noActivityTitle: "No activity yet.",
  noActivityCopy: "Probe and conversion events will stream here while the batch runs.",
  open: "Open",
  remove: "Remove",
  analyzing: "Analyzing...",
  waiting: "Ready for conversion",
  stablePath: "Stable path",
  warningCount: (count) => `${count} warning(s)`,
  idle: "Idle",
  unknown: "Unknown",
  statuses: {
    probing: "Probing",
    ready: "Ready",
    queued: "Queued",
    running: "Running",
    completed: "Done",
    failed: "Failed",
    cancelled: "Cancelled",
  },
};

export function getCopy(): Copy {
  return COPY;
}
