import { getCurrentWindow } from "@tauri-apps/api/window";
import brandMark from "../assets/convert-shapes.svg";

interface TitleBarProps {
  eyebrow: string;
  title: string;
  subtitle: string;
  queueCount: number;
  queueCountLabel: string;
  addFilesLabel: string;
  pickingLabel: string;
  convertLabel: string;
  cancelLabel: string;
  minimizeLabel: string;
  closeLabel: string;
  isPickingFiles: boolean;
  isRunning: boolean;
  onPickFiles: () => void;
  onRun: () => void;
  onCancel: () => void;
}

export default function TitleBar({
  eyebrow,
  title,
  subtitle,
  queueCount,
  queueCountLabel,
  addFilesLabel,
  pickingLabel,
  convertLabel,
  cancelLabel,
  minimizeLabel,
  closeLabel,
  isPickingFiles,
  isRunning,
  onPickFiles,
  onRun,
  onCancel,
}: TitleBarProps) {
  const appWindow = getCurrentWindow();

  return (
    <header className="title-bar" data-tauri-drag-region>
      <div className="title-copy" data-tauri-drag-region>
        <span className="title-mark">
          <img src={brandMark} alt="" aria-hidden="true" />
        </span>
        <div data-tauri-drag-region>
          <p className="eyebrow">{eyebrow}</p>
          <h1>{title}</h1>
          <p className="title-subtitle">{subtitle}</p>
        </div>
      </div>

      <div className="title-actions">
        <span className="queue-badge">{queueCountLabel}</span>
        <button
          type="button"
          className="toolbar-button toolbar-button-muted"
          onClick={onPickFiles}
          disabled={isPickingFiles}
        >
          {isPickingFiles ? pickingLabel : addFilesLabel}
        </button>
        <button
          type="button"
          className="toolbar-button toolbar-button-primary"
          onClick={onRun}
          disabled={queueCount === 0 || isRunning}
        >
          {convertLabel}
        </button>
        <button
          type="button"
          className="toolbar-button toolbar-button-danger"
          onClick={onCancel}
          disabled={!isRunning}
        >
          {cancelLabel}
        </button>

        <div className="window-controls">
          <button type="button" onClick={() => appWindow.minimize()} title={minimizeLabel}>
            <svg width="12" height="2" viewBox="0 0 12 2" fill="none">
              <rect width="12" height="2" rx="1" fill="currentColor" />
            </svg>
          </button>
          <button type="button" onClick={() => appWindow.close()} title={closeLabel}>
            <svg width="12" height="12" viewBox="0 0 12 12" fill="none">
              <path
                d="M2 2L10 10M10 2L2 10"
                stroke="currentColor"
                strokeWidth="1.4"
                strokeLinecap="round"
              />
            </svg>
          </button>
        </div>
      </div>
    </header>
  );
}
