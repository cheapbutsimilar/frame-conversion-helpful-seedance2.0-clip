import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import brandMark from "./assets/convert-shapes.svg";
import uploadMark from "./assets/document-circle-arrow-up.svg";
import TitleBar from "./components/TitleBar";
import { DEFAULT_PROFILE, FPS_PRESETS } from "./constants";
import { getCopy } from "./i18n";
import type {
  JobFinishedEvent,
  JobProgress,
  LogEntry,
  QueuedJob,
  TransformProfile,
  VideoProbe,
} from "./types";

type BannerState = {
  tone: "info" | "success" | "danger";
  message: string;
};

const text = getCopy();
const TERMINAL_STATUSES = new Set<QueuedJob["status"]>(["completed", "failed", "cancelled"]);

function trimFpsValue(value: number): string {
  return value.toFixed(3).replace(/\.?0+$/, "");
}

function fpsDisplay(value: number, locale: string): string {
  return `${new Intl.NumberFormat(locale, {
    minimumFractionDigits: 3,
    maximumFractionDigits: 3,
  }).format(value)} fps`;
}

function buildOutputSuffix(value: number): string {
  return `__fps${trimFpsValue(value).replace(".", "_")}_cbr`;
}

function makeProfile(fpsValue: number): TransformProfile {
  const preset = FPS_PRESETS.find((item) => Math.abs(item.value - fpsValue) < 0.0005);
  const fpsToken = trimFpsValue(fpsValue).replace(".", "-");

  return {
    ...DEFAULT_PROFILE,
    id: `frame-conversion-${fpsToken}`,
    name: `${text.title} ${trimFpsValue(fpsValue)} fps`,
    presetKey: preset?.key ?? "custom",
    fpsValue,
    outputSuffix: buildOutputSuffix(fpsValue),
  };
}

function makeQueueId(path: string): string {
  return `${path}:${Date.now()}:${Math.random().toString(36).slice(2, 8)}`;
}

function fileStem(fileName: string): string {
  return fileName.replace(/\.[^.]+$/, "");
}

function previewOutputName(probe: VideoProbe, profile: TransformProfile): string {
  return `${fileStem(probe.fileName)}${profile.outputSuffix}.${probe.outputContainerExtension}`;
}

function formatBitrate(value: number | null, locale: string, unknown: string): string {
  if (value == null) {
    return unknown;
  }

  return `${new Intl.NumberFormat(locale, { maximumFractionDigits: 0 }).format(value)} kbps`;
}

function formatFileSize(value: number | null, locale: string, unknown: string): string {
  if (value == null) {
    return unknown;
  }

  const units = ["B", "KB", "MB", "GB", "TB"];
  let current = value;
  let unitIndex = 0;

  while (current >= 1024 && unitIndex < units.length - 1) {
    current /= 1024;
    unitIndex += 1;
  }

  const digits = current >= 100 || unitIndex === 0 ? 0 : 1;
  return `${new Intl.NumberFormat(locale, {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(current)} ${units[unitIndex]}`;
}

function formatDuration(seconds: number | null, unknown: string): string {
  if (seconds == null || !Number.isFinite(seconds)) {
    return unknown;
  }

  const rounded = Math.round(seconds);
  const hours = Math.floor(rounded / 3600);
  const minutes = Math.floor((rounded % 3600) / 60);
  const remainder = rounded % 60;

  if (hours > 0) {
    return `${hours}h ${minutes}m ${remainder}s`;
  }
  if (minutes > 0) {
    return `${minutes}m ${remainder}s`;
  }
  return `${remainder}s`;
}

function formatDateTime(timestamp: string, locale: string): string {
  return new Intl.DateTimeFormat(locale, {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).format(new Date(timestamp));
}

function statusTone(status: QueuedJob["status"]): string {
  if (status === "completed") {
    return "success";
  }
  if (status === "failed") {
    return "danger";
  }
  if (status === "running" || status === "queued") {
    return "accent";
  }
  if (status === "cancelled") {
    return "muted";
  }
  return "neutral";
}

function localizeWarning(warning: string): string {
  if (warning.includes("codec is not safely retainable")) {
    return "The source video codec cannot be safely retained in v1, so this output falls back to H.264.";
  }
  if (warning.includes("container is not part of the stable retain list")) {
    return "The source container is outside the stable retain list, so this output falls back to MP4.";
  }
  return warning;
}

function localizeProgressMessage(payload: JobProgress, fileName: string): string {
  if (payload.stage === "preparing") {
    return `Preparing item ${payload.itemIndex} of ${payload.totalItems}: ${fileName}`;
  }
  if (payload.stage === "running") {
    return `Converting item ${payload.itemIndex} of ${payload.totalItems}: ${fileName}`;
  }
  return `Queued: ${fileName}`;
}

function localizeResultMessage(
  status: QueuedJob["status"],
  fileName: string,
  profile: TransformProfile,
): string {
  if (status === "completed") {
    return `Finished ${fileName} at ${fpsDisplay(profile.fpsValue, text.locale)}.`;
  }
  if (status === "cancelled") {
    return `Cancelled ${fileName}.`;
  }
  return `Failed to convert ${fileName}.`;
}

function tauriError(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export default function App() {
  const [jobs, setJobs] = useState<QueuedJob[]>([]);
  const [selectedJobId, setSelectedJobId] = useState<string | null>(null);
  const [emptyStackOffset, setEmptyStackOffset] = useState(0);
  const [profile, setProfile] = useState<TransformProfile>(() => makeProfile(DEFAULT_PROFILE.fpsValue));
  const [targetFpsInput, setTargetFpsInput] = useState(() => trimFpsValue(DEFAULT_PROFILE.fpsValue));
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [isDropGuideOpen, setIsDropGuideOpen] = useState(false);
  const [isPickingFiles, setIsPickingFiles] = useState(false);
  const [isRunning, setIsRunning] = useState(false);
  const [activeBatchId, setActiveBatchId] = useState<string | null>(null);
  const [isDragActive, setIsDragActive] = useState(false);
  const [banner, setBanner] = useState<BannerState | null>(null);
  const [logs, setLogs] = useState<LogEntry[]>([]);

  const jobsRef = useRef<QueuedJob[]>([]);
  const profileRef = useRef(profile);
  const enqueuePathsRef = useRef<(incomingPaths: string[]) => Promise<void>>(async () => {});
  const heroStackRef = useRef<HTMLDivElement | null>(null);
  const lastStackWheelAtRef = useRef(0);

  useEffect(() => {
    document.documentElement.lang = "en";
  }, []);

  useEffect(() => {
    jobsRef.current = jobs;
    const hasActiveJobs = jobs.some((job) => job.status === "queued" || job.status === "running");
    setIsRunning(hasActiveJobs);
    if (!hasActiveJobs) {
      setActiveBatchId(null);
    }
  }, [jobs]);

  useEffect(() => {
    profileRef.current = profile;
  }, [profile]);

  useEffect(() => {
    if (!banner) {
      return undefined;
    }
    const timer = window.setTimeout(() => setBanner(null), 3200);
    return () => window.clearTimeout(timer);
  }, [banner]);

  useEffect(() => {
    if (jobs.length === 0) {
      setSelectedJobId(null);
      return;
    }
    if (!selectedJobId || !jobs.some((job) => job.id === selectedJobId)) {
      setSelectedJobId(jobs[0].id);
    }
  }, [jobs, selectedJobId]);

  const appendLog = (message: string, tone: LogEntry["tone"], options?: Partial<LogEntry>) => {
    setLogs((current) =>
      [
        {
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
          message,
          tone,
          timestamp: new Date().toISOString(),
          ...options,
        },
        ...current,
      ].slice(0, 40),
    );
  };

  const enqueuePaths = async (incomingPaths: string[]) => {
    const trimmedPaths = Array.from(new Set(incomingPaths.map((path) => path.trim()).filter(Boolean)));
    const existing = new Set(jobsRef.current.map((job) => job.path));
    const freshPaths = trimmedPaths.filter((path) => !existing.has(path));

    if (freshPaths.length === 0) {
      return;
    }

    const probingJobs: QueuedJob[] = freshPaths.map((path) => ({
      id: makeQueueId(path),
      path,
      status: "probing",
      progressPercent: null,
      warnings: [],
      addedAt: new Date().toISOString(),
    }));

    jobsRef.current = [...probingJobs, ...jobsRef.current];
    setJobs((current) => [...probingJobs, ...current]);
    setSelectedJobId((current) => current ?? probingJobs[0].id);
    setBanner({
      tone: "info",
      message: `Started analyzing ${probingJobs.length} video(s).`,
    });

    await Promise.all(
      probingJobs.map(async (job) => {
        try {
          const probe = await invoke<VideoProbe>("probe_video", { path: job.path });
          setJobs((current) =>
            current.map((item) =>
              item.id === job.id
                ? {
                    ...item,
                    probe,
                    status: "ready",
                    lastMessage: "Ready for conversion.",
                    warnings: probe.warnings,
                  }
                : item,
            ),
          );

          if (probe.warnings.length > 0) {
            appendLog(`${probe.fileName}: ${probe.warnings.length} warning(s)`, "warning", { jobId: job.id });
          }
        } catch (error) {
          const message = tauriError(error);
          setJobs((current) =>
            current.map((item) =>
              item.id === job.id
                ? {
                    ...item,
                    status: "failed",
                    lastMessage: message,
                  }
                : item,
            ),
          );
          appendLog(message, "error", { jobId: job.id });
        }
      }),
    );
  };

  enqueuePathsRef.current = enqueuePaths;

  useEffect(() => {
    const unlistenCallbacks: Array<() => void> = [];

    const subscribe = async () => {
      unlistenCallbacks.push(
        await listen<JobProgress>("job-progress", ({ payload }) => {
          const fileName =
            jobsRef.current.find((job) => job.path === payload.itemPath)?.probe?.fileName ??
            payload.itemPath.split("\\").pop() ??
            payload.itemPath;

          setActiveBatchId(payload.batchId);
          setJobs((current) =>
            current.map((job) =>
              job.path === payload.itemPath
                ? {
                    ...job,
                    batchId: payload.batchId,
                    status: payload.stage === "running" ? "running" : "queued",
                    progressPercent: payload.percent,
                    outputPath: payload.outputPath ?? job.outputPath,
                    lastMessage: localizeProgressMessage(payload, fileName),
                  }
                : job,
            ),
          );
        }),
      );

      unlistenCallbacks.push(
        await listen<JobFinishedEvent>("job-finished", ({ payload }) => {
          const message = localizeResultMessage(
            payload.result.status as QueuedJob["status"],
            payload.fileName ?? payload.result.itemPath,
            profileRef.current,
          );

          setJobs((current) =>
            current.map((job) =>
              job.path === payload.itemPath
                ? {
                    ...job,
                    batchId: payload.result.batchId,
                    status: payload.result.status as QueuedJob["status"],
                    progressPercent: payload.result.status === "completed" ? 100 : job.progressPercent,
                    lastMessage: message,
                    outputPath: payload.result.outputPath ?? job.outputPath,
                    result: payload.result,
                    warnings: [...job.warnings, ...payload.result.warnings],
                  }
                : job,
            ),
          );

          appendLog(message, "success", {
            jobId: payload.itemPath,
            outputPath: payload.result.outputPath,
          });
        }),
      );

      unlistenCallbacks.push(
        await listen<JobFinishedEvent>("job-failed", ({ payload }) => {
          const tone = payload.result.status === "cancelled" ? "warning" : "error";
          const message =
            payload.result.status === "cancelled"
              ? localizeResultMessage(
                  "cancelled",
                  payload.fileName ?? payload.result.itemPath,
                  profileRef.current,
                )
              : payload.result.message;

          setJobs((current) =>
            current.map((job) =>
              job.path === payload.itemPath
                ? {
                    ...job,
                    batchId: payload.result.batchId,
                    status: payload.result.status as QueuedJob["status"],
                    lastMessage: message,
                    result: payload.result,
                    warnings: [...job.warnings, ...payload.result.warnings],
                  }
                : job,
            ),
          );

          appendLog(message, tone, { jobId: payload.itemPath });
        }),
      );

      unlistenCallbacks.push(
        await getCurrentWindow().onDragDropEvent(({ payload }) => {
          if (payload.type === "enter" || payload.type === "over") {
            setIsDragActive(true);
            return;
          }
          if (payload.type === "leave") {
            setIsDragActive(false);
            return;
          }
          setIsDragActive(false);
          void enqueuePathsRef.current(payload.paths);
        }),
      );
    };

    void subscribe();
    return () => {
      unlistenCallbacks.forEach((unlisten) => unlisten());
    };
  }, []);

  const pickFiles = async () => {
    try {
      setIsPickingFiles(true);
      const paths = await invoke<string[]>("pick_video_files");
      await enqueuePaths(paths);
    } catch (error) {
      setBanner({ tone: "danger", message: tauriError(error) });
    } finally {
      setIsPickingFiles(false);
    }
  };

  const convertibleJobs = jobs.filter(
    (job) => job.probe && job.status !== "probing" && job.status !== "queued" && job.status !== "running",
  );

  const runConversion = async () => {
    if (convertibleJobs.length === 0) {
      setBanner({
        tone: "danger",
        message: "There are no analyzed videos ready to convert.",
      });
      return;
    }

    try {
      const batchId = await invoke<string>("run_transcode", {
        request: {
          profile,
          items: convertibleJobs.map((job) => ({ path: job.path })),
        },
      });

      setActiveBatchId(batchId);
      setJobs((current) =>
        current.map((job) =>
          convertibleJobs.some((item) => item.id === job.id)
            ? {
                ...job,
                batchId,
                status: "queued",
                progressPercent: 0,
                lastMessage: "Added to the conversion batch.",
              }
            : job,
        ),
      );

      appendLog(`Started converting ${convertibleJobs.length} video(s).`, "info");
    } catch (error) {
      setBanner({ tone: "danger", message: tauriError(error) });
    }
  };

  const cancelConversion = async () => {
    if (!activeBatchId) {
      return;
    }

    try {
      await invoke("cancel_transcode", { jobId: activeBatchId });
      setBanner({
        tone: "info",
        message: "Cancellation requested.",
      });
    } catch (error) {
      setBanner({ tone: "danger", message: tauriError(error) });
    }
  };

  const removeJob = (jobId: string) => {
    setJobs((current) => current.filter((job) => job.id !== jobId));
  };

  const clearQueue = () => {
    if (isRunning) {
      return;
    }
    setJobs([]);
    setLogs([]);
    setBanner(null);
  };

  const openOutputPath = async (path: string | undefined) => {
    if (!path) {
      return;
    }

    try {
      await invoke("open_output_folder", { path });
    } catch (error) {
      setBanner({ tone: "danger", message: tauriError(error) });
    }
  };

  const applyPreset = (presetKey: string) => {
    if (presetKey === "custom") {
      setProfile((current) => ({ ...current, presetKey: "custom" }));
      return;
    }

    const preset = FPS_PRESETS.find((item) => item.key === presetKey);
    if (!preset) {
      return;
    }

    setTargetFpsInput(trimFpsValue(preset.value));
    setProfile(makeProfile(preset.value));
  };

  const applyCustomTarget = () => {
    const parsed = Number(targetFpsInput);
    if (!Number.isFinite(parsed) || parsed <= 0 || parsed > 240) {
      setBanner({
        tone: "danger",
        message: "Target FPS must be between 0 and 240.",
      });
      return;
    }

    const rounded = Number(parsed.toFixed(3));
    setTargetFpsInput(trimFpsValue(rounded));
    setProfile(makeProfile(rounded));
    setBanner({
      tone: "success",
      message: `Applied ${fpsDisplay(rounded, text.locale)} as the target frame rate.`,
    });
  };

  const selectedJob = useMemo(() => jobs.find((job) => job.id === selectedJobId) ?? null, [jobs, selectedJobId]);
  const selectedProbe = selectedJob?.probe ?? null;
  const queueCount = jobs.filter((job) => !TERMINAL_STATUSES.has(job.status)).length;
  const readyCount = jobs.filter((job) => job.status === "ready").length;
  const doneCount = jobs.filter((job) => job.status === "completed").length;
  const warningCount = jobs.reduce((sum, job) => sum + job.warnings.length, 0);
  const selectedOutputPath = selectedJob?.result?.outputPath ?? selectedJob?.outputPath;
  const selectedWarnings = selectedJob?.warnings ?? [];
  const sourceFpsLabel =
    selectedProbe?.sourceFrameRate != null ? fpsDisplay(selectedProbe.sourceFrameRate, text.locale) : text.unknown;
  const targetFpsLabel = fpsDisplay(profile.fpsValue, text.locale);
  const latestStatusLabel = selectedJob ? text.statuses[selectedJob.status] : text.idle;
  const latestProgressLabel = selectedJob
    ? selectedJob.progressPercent != null
      ? `${Math.round(selectedJob.progressPercent)}%`
      : selectedJob.status === "completed"
        ? "100%"
        : "0%"
    : text.unknown;
  const previewName = selectedProbe ? previewOutputName(selectedProbe, profile) : text.unknown;
  const probedJobs = useMemo(() => jobs.filter((job) => job.probe), [jobs]);
  const heroStackJobs = useMemo(() => {
    const selected = probedJobs.find((job) => job.id === selectedJobId) ?? null;
    if (!selected) {
      return probedJobs.slice(0, 3);
    }
    return [selected, ...probedJobs.filter((job) => job.id !== selected.id).slice(0, 2)];
  }, [probedJobs, selectedJobId]);

  const cycleHeroPreview = useCallback((direction: 1 | -1) => {
    if (probedJobs.length === 0) {
      setEmptyStackOffset((current) => (current + direction + 3) % 3);
      return;
    }

    if (probedJobs.length < 2) {
      return;
    }

    const currentIndex = selectedJobId ? probedJobs.findIndex((job) => job.id === selectedJobId) : 0;
    const normalizedIndex = currentIndex >= 0 ? currentIndex : 0;
    const nextIndex = (normalizedIndex + direction + probedJobs.length) % probedJobs.length;
    setSelectedJobId(probedJobs[nextIndex].id);
  }, [probedJobs, selectedJobId]);

  const canCycleHeroStack = probedJobs.length === 0 || probedJobs.length > 1;

  useEffect(() => {
    const stage = heroStackRef.current;
    if (!stage) {
      return undefined;
    }

    const handleStageWheel = (event: WheelEvent) => {
      if (event.deltaY === 0 || !canCycleHeroStack) {
        return;
      }

      const now = Date.now();
      if (now - lastStackWheelAtRef.current < 180) {
        event.preventDefault();
        event.stopPropagation();
        return;
      }

      lastStackWheelAtRef.current = now;
      event.preventDefault();
      event.stopPropagation();
      cycleHeroPreview(event.deltaY > 0 ? 1 : -1);
    };

    stage.addEventListener("wheel", handleStageWheel, { passive: false });
    return () => {
      stage.removeEventListener("wheel", handleStageWheel);
    };
  }, [canCycleHeroStack, cycleHeroPreview]);

  return (
    <div className="app-shell">
      <div className="app-backdrop" />
      <div className="frame-shell">
        <TitleBar
          eyebrow={text.eyebrow}
          title={text.title}
          subtitle={text.subtitle}
          queueCount={convertibleJobs.length}
          queueCountLabel={text.queueBadge(queueCount)}
          addFilesLabel={text.addFiles}
          pickingLabel={text.picking}
          convertLabel={text.convert}
          cancelLabel={text.cancel}
          minimizeLabel={text.minimize}
          closeLabel={text.close}
          isPickingFiles={isPickingFiles}
          isRunning={isRunning}
          onPickFiles={pickFiles}
          onRun={runConversion}
          onCancel={cancelConversion}
        />

        {banner ? <div className={`banner banner-${banner.tone}`}>{banner.message}</div> : null}

        <main className="workspace">
          <aside className={`queue-panel ${isDragActive ? "queue-panel-active" : ""}`}>
            <div className="panel-head">
              <div>
                <p className="eyebrow">{text.batchQueue}</p>
                <h2>{text.sourceVideos}</h2>
              </div>
              <button
                type="button"
                className="ghost-button"
                onClick={clearQueue}
                disabled={isRunning || jobs.length === 0}
              >
                {text.clear}
              </button>
            </div>

            <div className="queue-summary">
              <div>
                <span>{text.total}</span>
                <strong>{jobs.length}</strong>
              </div>
              <div>
                <span>{text.ready}</span>
                <strong>{readyCount}</strong>
              </div>
              <div>
                <span>{text.done}</span>
                <strong>{doneCount}</strong>
              </div>
              <div>
                <span>{text.warnings}</span>
                <strong>{warningCount}</strong>
              </div>
            </div>

            <div className={`drop-area ${isDragActive ? "drop-area-active" : ""}`}>
              <div className="drop-area-head">
                <button type="button" className="drop-area-launch" onClick={pickFiles}>
                  <span className="drop-icon">
                    <img src={uploadMark} alt="" aria-hidden="true" />
                  </span>
                  <span className="drop-head-label">
                    {isDragActive ? text.dropActiveCompact : text.dropCompact}
                  </span>
                </button>

                <button
                  type="button"
                  className={`drop-area-toggle ${isDropGuideOpen ? "drop-area-toggle-open" : ""}`}
                  onClick={() => setIsDropGuideOpen((current) => !current)}
                  aria-expanded={isDropGuideOpen}
                >
                  <span>{isDropGuideOpen ? text.hideTips : text.showTips}</span>
                  <svg width="12" height="12" viewBox="0 0 12 12" fill="none" aria-hidden="true">
                    <path
                      d="M3 4.5L6 7.5L9 4.5"
                      stroke="currentColor"
                      strokeWidth="1.5"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </svg>
                </button>
              </div>

              {isDropGuideOpen ? (
                <button type="button" className="drop-area-body" onClick={pickFiles}>
                  <span className="drop-title">{text.dropIdle}</span>
                  <span className="drop-copy">{text.dropCopy}</span>
                  <span className="drop-guide">{text.dropGuide}</span>
                  <div className="drop-story">
                    <span className="drop-story-label">{text.eyebrow}</span>
                    <strong>{text.heroHeadline}</strong>
                    <p>{text.heroCopy}</p>
                  </div>
                </button>
              ) : null}
            </div>

            <div className="queue-list">
              {jobs.length === 0 ? (
                <div className="empty-card">
                  <p>{text.noVideosTitle}</p>
                  <span>{text.noVideosCopy}</span>
                </div>
              ) : (
                jobs.map((job) => {
                  const queueProbe = job.probe;
                  const queueOutputPath = job.result?.outputPath ?? job.outputPath;
                  const queueMessage = job.lastMessage ?? (job.status === "probing" ? text.analyzing : text.waiting);
                  const queueFpsLabel =
                    queueProbe?.sourceFrameRate != null
                      ? fpsDisplay(queueProbe.sourceFrameRate, text.locale)
                      : text.unknown;

                  return (
                    <article
                      key={job.id}
                      className={`queue-card ${selectedJobId === job.id ? "queue-card-selected" : ""}`}
                      onClick={() => setSelectedJobId(job.id)}
                    >
                      <div className="queue-card-top">
                        <div>
                          <h3>{queueProbe?.fileName ?? job.path.split("\\").pop() ?? job.path}</h3>
                          <p>{queueProbe ? `${queueProbe.width}x${queueProbe.height}` : text.analyzing}</p>
                        </div>
                        <span className={`status-pill status-pill-${statusTone(job.status)}`}>
                          {text.statuses[job.status]}
                        </span>
                      </div>

                      <div className="queue-card-meta">
                        <span>{queueFpsLabel}</span>
                        <span>
                          {queueProbe
                            ? formatBitrate(queueProbe.sourceBitrateKbps, text.locale, text.unknown)
                            : text.unknown}
                        </span>
                      </div>

                      <p className="queue-message">{queueMessage}</p>

                      <div className="progress-strip">
                        <div
                          className="progress-fill"
                          style={{ width: `${job.progressPercent ?? (job.status === "completed" ? 100 : 4)}%` }}
                        />
                      </div>

                      <div className="queue-card-foot">
                        <span>{job.warnings.length > 0 ? text.warningCount(job.warnings.length) : text.stablePath}</span>
                        <div className="queue-actions">
                          <button
                            type="button"
                            className="mini-button"
                            onClick={(event) => {
                              event.stopPropagation();
                              void openOutputPath(queueOutputPath);
                            }}
                            disabled={!queueOutputPath}
                          >
                            {text.open}
                          </button>
                          <button
                            type="button"
                            className="mini-button"
                            onClick={(event) => {
                              event.stopPropagation();
                              removeJob(job.id);
                            }}
                            disabled={job.status === "probing" || job.status === "queued" || job.status === "running"}
                          >
                            {text.remove}
                          </button>
                        </div>
                      </div>
                    </article>
                  );
                })
              )}
            </div>
          </aside>

          <section className="detail-panel">
              <section className="hero-card hero-preview-card hero-preview-stage">
                <div className="hero-preview hero-preview-stage">
                  <div
                    ref={heroStackRef}
                    className="hero-stack hero-stack-stage"
                    onClick={() => void pickFiles()}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(event) => {
                      if (event.key === "Enter" || event.key === " ") {
                        event.preventDefault();
                        void pickFiles();
                      }
                    }}
                    aria-label={text.addFiles}
                  >
                    {heroStackJobs.length > 0 ? (
                      heroStackJobs.map((job, index) => {
                        const stackProbe = job.probe;
                      const stackFps =
                        stackProbe?.sourceFrameRate != null
                          ? fpsDisplay(stackProbe.sourceFrameRate, text.locale)
                          : text.unknown;

                      return (
                          <button
                            type="button"
                            key={job.id}
                            className={`hero-stack-card hero-stack-card-${index} ${
                              index === 0 ? "hero-stack-card-active" : ""
                            }`}
                            onClick={(event) => {
                              event.stopPropagation();
                              void pickFiles();
                            }}
                            aria-label={text.addFiles}
                          >
                            <div className="hero-stack-media">
                              {stackProbe?.thumbnailDataUrl ? (
                              <img src={stackProbe.thumbnailDataUrl} alt={stackProbe.fileName} />
                            ) : (
                              <div className="hero-preview-empty">
                                <span className="preview-mark">
                                  <img src={brandMark} alt="" aria-hidden="true" />
                                </span>
                                <p>{text.thumbnailPreview}</p>
                              </div>
                            )}
                          </div>
                          <div className="hero-stack-overlay">
                            <span>{index === 0 ? text.selectedPreview : `Queue ${index + 1}`}</span>
                            <strong>{stackProbe?.fileName ?? text.selectQueuedVideo}</strong>
                            <p>{text.previewFlow(stackFps, targetFpsLabel)}</p>
                          </div>
                        </button>
                      );
                    })
                  ) : (
                    <>
                      {[0, 1, 2].map((cardIndex) => {
                        const visualPosition = (cardIndex - emptyStackOffset + 3) % 3;
                        const isFront = visualPosition === 0;

                        return (
                            <button
                              type="button"
                              key={`empty-stack-${cardIndex}`}
                              className={`hero-stack-card hero-stack-card-${visualPosition} hero-stack-card-empty ${
                                isFront ? "hero-stack-card-launch" : ""
                              }`}
                              onClick={(event) => {
                                event.stopPropagation();
                                void pickFiles();
                              }}
                              aria-label={text.addFiles}
                            >
                            {isFront ? (
                              <div className="hero-preview-empty">
                                <span className="preview-mark">
                                  <img src={brandMark} alt="" aria-hidden="true" />
                                </span>
                                <p>{text.thumbnailPreview}</p>
                                <span>{text.noPreviewCopy}</span>
                              </div>
                            ) : null}
                          </button>
                        );
                      })}
                    </>
                  )}
                </div>
              </div>
            </section>

            <section className="card output-card">
              <div className="section-head">
                <div>
                  <p className="eyebrow">{text.outputProfile}</p>
                  <h2>{text.conversionTarget}</h2>
                </div>
                <button
                  type="button"
                  className="ghost-button"
                  onClick={() => setShowAdvanced((current) => !current)}
                >
                  {showAdvanced ? text.hideAdvanced : text.showAdvanced}
                </button>
              </div>

              <div className="profile-grid">
                <label className="field">
                  <span>{text.preset}</span>
                  <select value={profile.presetKey} onChange={(event) => applyPreset(event.target.value)}>
                    {FPS_PRESETS.map((preset) => (
                      <option key={preset.key} value={preset.key}>
                        {preset.label}
                      </option>
                    ))}
                    <option value="custom">{text.custom}</option>
                  </select>
                </label>

                <div className="field">
                  <span>{text.targetFps}</span>
                  <div className="field-row">
                    <input value={targetFpsInput} onChange={(event) => setTargetFpsInput(event.target.value)} />
                    <button type="button" className="field-button" onClick={applyCustomTarget}>
                      {text.apply}
                    </button>
                  </div>
                </div>
              </div>

              <div className="chip-row">
                <span className="chip">{text.keepResolution}</span>
                <span className="chip">{text.videoReencode}</span>
                <span className="chip">{text.audioCopy}</span>
                <span className="chip">{profile.outputSuffix}</span>
              </div>

              {showAdvanced ? (
                <div className="advanced-box">
                  <div>
                    <span>{text.defaultProfile}</span>
                    <strong>{text.defaultProfileValue}</strong>
                  </div>
                  <div>
                    <span>{text.fallbackCodec}</span>
                    <strong>{text.fallbackCodecValue}</strong>
                  </div>
                  <div>
                    <span>{text.outputPlacement}</span>
                    <strong>{text.outputPlacementValue}</strong>
                  </div>
                </div>
              ) : null}
            </section>

            <div className="detail-grid">
              <section className="card metadata-card">
                <div className={`section-head ${selectedProbe ? "" : "section-head-empty"}`}>
                  <div>
                    <p className="eyebrow">{text.inputMetadata}</p>
                    <h2>{selectedProbe?.fileName ?? text.selectQueuedVideo}</h2>
                  </div>
                  {selectedProbe ? (
                    <span
                      className={`status-pill status-pill-${
                        selectedProbe.codecStrategy === "keep" ? "success" : "accent"
                      }`}
                    >
                      {selectedProbe.outputVideoCodecLabel}
                    </span>
                  ) : null}
                </div>

                {selectedProbe ? (
                  <>
                    <div className="meta-grid">
                      <div>
                        <span>{text.resolution}</span>
                        <strong>{`${selectedProbe.width}x${selectedProbe.height}`}</strong>
                      </div>
                      <div>
                        <span>{text.detectedFps}</span>
                        <strong>{sourceFpsLabel}</strong>
                      </div>
                      <div>
                        <span>{text.sourceBitrate}</span>
                        <strong>{formatBitrate(selectedProbe.sourceBitrateKbps, text.locale, text.unknown)}</strong>
                      </div>
                      <div>
                        <span>{text.duration}</span>
                        <strong>{formatDuration(selectedProbe.durationSeconds, text.unknown)}</strong>
                      </div>
                      <div>
                        <span>{text.container}</span>
                        <strong>{selectedProbe.containerLabel}</strong>
                      </div>
                      <div>
                        <span>{text.audioCodec}</span>
                        <strong>{selectedProbe.audioCodecLabel ?? text.noAudio}</strong>
                      </div>
                      <div>
                        <span>{text.sourceSize}</span>
                        <strong>{formatFileSize(selectedProbe.sizeBytes, text.locale, text.unknown)}</strong>
                      </div>
                      <div>
                        <span>{text.targetPreview}</span>
                        <strong>{previewName}</strong>
                      </div>
                    </div>

                    {selectedWarnings.length > 0 ? (
                      <div className="warning-box">
                        {selectedWarnings.map((warning) => (
                          <p key={warning}>{localizeWarning(warning)}</p>
                        ))}
                      </div>
                    ) : null}
                  </>
                ) : (
                  <div className="empty-card empty-card-compact metadata-empty-card">
                    <p>{text.selectFromQueueTitle}</p>
                    <span>{text.selectFromQueueCopy}</span>
                  </div>
                )}
              </section>

              <section className="card activity-card">
                <div className="section-head">
                  <div>
                    <p className="eyebrow">{text.resultActivity}</p>
                    <h2>{text.latestStatus}</h2>
                  </div>
                  <button
                    type="button"
                    className="ghost-button"
                    onClick={() => void openOutputPath(selectedOutputPath)}
                    disabled={!selectedOutputPath}
                  >
                    {text.openOutput}
                  </button>
                </div>

                <div className="result-strip">
                  <div>
                    <span>{text.status}</span>
                    <strong>{latestStatusLabel}</strong>
                  </div>
                  <div>
                    <span>{text.progress}</span>
                    <strong>{latestProgressLabel}</strong>
                  </div>
                  <div>
                    <span>{text.outputRule}</span>
                    <strong>{profile.outputSuffix}</strong>
                  </div>
                </div>

                <div className="log-list">
                  {logs.length === 0 ? (
                    <div className="empty-card">
                      <p>{text.noActivityTitle}</p>
                      <span>{text.noActivityCopy}</span>
                    </div>
                  ) : (
                    logs.map((entry) => (
                      <article key={entry.id} className={`log-entry log-entry-${entry.tone}`}>
                        <div className="log-entry-head">
                          <strong>{entry.tone}</strong>
                          <span>{formatDateTime(entry.timestamp, text.locale)}</span>
                        </div>
                        <p>{entry.message}</p>
                      </article>
                    ))
                  )}
                </div>
              </section>
            </div>
          </section>
        </main>
      </div>
    </div>
  );
}
