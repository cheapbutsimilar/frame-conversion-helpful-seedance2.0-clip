export interface FpsPreset {
  key: string;
  label: string;
  value: number;
}

export type Language = "en" | "ko";

export interface VideoProbe {
  path: string;
  fileName: string;
  thumbnailDataUrl: string | null;
  sizeBytes: number | null;
  durationSeconds: number | null;
  width: number;
  height: number;
  containerExtension: string;
  containerLabel: string;
  videoCodec: string;
  videoCodecLabel: string;
  audioCodec: string | null;
  audioCodecLabel: string | null;
  pixelFormat: string | null;
  sourceFrameRate: number | null;
  sourceBitrateBps: number | null;
  sourceBitrateKbps: number | null;
  codecStrategy: "keep" | "fallback";
  outputVideoCodec: string;
  outputVideoCodecLabel: string;
  outputContainerExtension: string;
  warnings: string[];
}

export interface TransformProfile {
  id: string;
  name: string;
  presetKey: string;
  fpsValue: number;
  outputSuffix: string;
  keepResolution: boolean;
  bitrateMode: "match-source-avg-cbr";
  audioMode: "copy";
  subtitleMode: "copy";
}

export interface TransformRequest {
  profile: TransformProfile;
  items: Array<{ path: string }>;
}

export interface JobProgress {
  batchId: string;
  itemPath: string;
  stage: "queued" | "preparing" | "running";
  percent: number | null;
  message: string;
  outputPath?: string;
  frame?: number;
  fps?: number;
  bitrateKbps?: number;
  speed?: number;
  itemIndex: number;
  totalItems: number;
}

export interface JobResult {
  batchId: string;
  itemPath: string;
  outputPath?: string;
  status: "completed" | "failed" | "cancelled";
  message: string;
  warnings: string[];
  durationSeconds: number | null;
}

export interface JobFinishedEvent {
  batchId: string;
  itemPath: string;
  fileName?: string;
  result: JobResult;
}

export interface QueuedJob {
  id: string;
  path: string;
  probe?: VideoProbe;
  status: "probing" | "ready" | "queued" | "running" | "completed" | "failed" | "cancelled";
  progressPercent: number | null;
  lastMessage?: string;
  outputPath?: string;
  outputPreview?: string;
  result?: JobResult;
  warnings: string[];
  batchId?: string;
  addedAt: string;
}

export interface LogEntry {
  id: string;
  message: string;
  tone: "info" | "success" | "warning" | "error";
  timestamp: string;
  jobId?: string;
  outputPath?: string;
}
